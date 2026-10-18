package modelhealth

import (
	"sort"
	"sync"
	"time"

	"github.com/QuantumNous/new-api/model"
	perfmetrics "github.com/QuantumNous/new-api/pkg/perf_metrics"
)

// WindowSlots is how many hourly slots the model square shows.
const WindowSlots = 24

// RecentWindow is how far back "now" looks at customer calls.
const RecentWindow = 15 * time.Minute

// CheckFreshness is how old the last scheduled check may be to stand for
// "now" when nobody called the model recently.
const CheckFreshness = 30 * time.Minute

const summaryCacheTTL = 15 * time.Second

// Now sources, in priority order.
const (
	SourceCalls  = "calls"
	SourceChecks = "checks"
	SourceNone   = "none"
)

// NowStatus answers "can this model be called right now". Calls: counted
// customer calls in the last RecentWindow. Checks: the last scheduled check
// (Total 1). None: neither is recent.
type NowStatus struct {
	Source string `json:"source"`
	Total  int64  `json:"total"`
	OK     int64  `json:"ok"`
	At     int64  `json:"at"`
}

// ModelHealth is one model's last-24-hour status bar. Every array holds one
// entry per hourly slot, oldest first, aligned to Summary.WindowStart.
// Calls/CallOK are counted customer calls (the success-rate data); a slot
// with calls is judged by them. Checks/Passed are scheduled channel tests,
// used for slots without calls. Channel names and counts are never exposed.
type ModelHealth struct {
	ModelName   string    `json:"model_name"`
	Calls       []int64   `json:"calls"`
	CallOK      []int64   `json:"call_ok"`
	Checks      []int64   `json:"checks"`
	Passed      []int64   `json:"passed"`
	AvgProbeMs  int64     `json:"avg_probe_ms"`
	LastCheckAt int64     `json:"last_check_at"`
	LastPassed  bool      `json:"last_passed"`
	Now         NowStatus `json:"now"`
}

type Summary struct {
	WindowStart int64         `json:"window_start"`
	WindowEnd   int64         `json:"window_end"`
	SlotSeconds int64         `json:"slot_seconds"`
	Models      []ModelHealth `json:"models"`
}

var (
	cacheMu   sync.Mutex
	cached    *Summary
	cachedAt  time.Time
	cacheSlot int64
)

func invalidateSummaryCache() {
	cacheMu.Lock()
	cached = nil
	cacheMu.Unlock()
}

// windowStart is the first hourly slot of the 24 slots ending with the
// current, partial hour.
func windowStart(now time.Time) int64 {
	ts := now.Unix()
	return ts - ts%SlotSeconds - (WindowSlots-1)*SlotSeconds
}

func newModelHealth(name string) *ModelHealth {
	return &ModelHealth{
		ModelName: name,
		Calls:     make([]int64, WindowSlots),
		CallOK:    make([]int64, WindowSlots),
		Checks:    make([]int64, WindowSlots),
		Passed:    make([]int64, WindowSlots),
		Now:       NowStatus{Source: SourceNone},
	}
}

// BuildSummary merges scheduled checks (slots), counted customer calls per
// hour (calls) and the last minutes of calls (recent) into per-model bars
// for the window [start, end]. Data outside the window is ignored.
func BuildSummary(
	slots []model.ModelHealthSlot,
	calls map[string]map[int64]perfmetrics.CallCounts,
	recent map[string]perfmetrics.CallCounts,
	start int64,
	end int64,
) *Summary {
	byModel := make(map[string]*ModelHealth)
	get := func(name string) *ModelHealth {
		health := byModel[name]
		if health == nil {
			health = newModelHealth(name)
			byModel[name] = health
		}
		return health
	}
	slotIndex := func(ts int64) (int64, bool) {
		index := (ts - start) / SlotSeconds
		return index, ts >= start && index < WindowSlots
	}

	probeSum := make(map[string]int64)
	passTotal := make(map[string]int64)
	for _, slot := range slots {
		index, ok := slotIndex(slot.SlotTs)
		if !ok || slot.CheckCount <= 0 {
			continue
		}
		health := get(slot.ModelName)
		health.Checks[index] += slot.CheckCount
		health.Passed[index] += slot.PassCount
		probeSum[slot.ModelName] += slot.PassProbeMs
		passTotal[slot.ModelName] += slot.PassCount
		if slot.LastCheckTs >= health.LastCheckAt {
			health.LastCheckAt = slot.LastCheckTs
			health.LastPassed = slot.LastPassed
		}
	}
	for name, hours := range calls {
		for hourTs, counts := range hours {
			index, ok := slotIndex(hourTs)
			if !ok || counts.Total <= 0 {
				continue
			}
			health := get(name)
			health.Calls[index] += counts.Total
			health.CallOK[index] += counts.OK
		}
	}
	for name, counts := range recent {
		if counts.Total > 0 {
			get(name).Now = NowStatus{Source: SourceCalls, Total: counts.Total, OK: counts.OK, At: end}
		}
	}

	freshCheck := end - int64(CheckFreshness/time.Second)
	models := make([]ModelHealth, 0, len(byModel))
	for name, health := range byModel {
		if passTotal[name] > 0 {
			health.AvgProbeMs = probeSum[name] / passTotal[name]
		}
		if health.Now.Source == SourceNone && health.LastCheckAt > 0 && health.LastCheckAt >= freshCheck {
			passed := int64(0)
			if health.LastPassed {
				passed = 1
			}
			health.Now = NowStatus{Source: SourceChecks, Total: 1, OK: passed, At: health.LastCheckAt}
		}
		models = append(models, *health)
	}
	sort.Slice(models, func(i, j int) bool { return models[i].ModelName < models[j].ModelName })
	return &Summary{WindowStart: start, WindowEnd: end, SlotSeconds: SlotSeconds, Models: models}
}

// QuerySummary returns the last-24-hour bars, cached briefly because the
// model square is public. groups restricts customer calls to the same groups
// as the success rate.
func QuerySummary(now time.Time, groups []string) (*Summary, error) {
	start := windowStart(now)
	cacheMu.Lock()
	if cached != nil && cacheSlot == start && now.Sub(cachedAt) < summaryCacheTTL {
		result := cached
		cacheMu.Unlock()
		return result, nil
	}
	cacheMu.Unlock()

	slots, err := model.GetModelHealthSlots(start, now.Unix())
	if err != nil {
		return nil, err
	}
	calls, err := perfmetrics.HourlyCalls(start, now.Unix(), groups)
	if err != nil {
		return nil, err
	}
	result := BuildSummary(slots, calls, perfmetrics.RecentCalls(RecentWindow, now), start, now.Unix())
	cacheMu.Lock()
	cached, cachedAt, cacheSlot = result, now, start
	cacheMu.Unlock()
	return result, nil
}

// Visible keeps only the models the viewer can see in the model square.
func (s *Summary) Visible(allowed map[string]struct{}) *Summary {
	if s == nil {
		return nil
	}
	models := make([]ModelHealth, 0, len(s.Models))
	for _, health := range s.Models {
		if _, ok := allowed[health.ModelName]; ok {
			models = append(models, health)
		}
	}
	return &Summary{WindowStart: s.WindowStart, WindowEnd: s.WindowEnd, SlotSeconds: s.SlotSeconds, Models: models}
}
