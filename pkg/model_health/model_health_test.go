package modelhealth

import (
	"testing"
	"time"

	"github.com/QuantumNous/new-api/model"
	perfmetrics "github.com/QuantumNous/new-api/pkg/perf_metrics"

	"github.com/glebarez/sqlite"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

func useTestDB(t *testing.T, name string) *gorm.DB {
	t.Helper()
	previousDB := model.DB
	db, err := gorm.Open(sqlite.Open("file:"+name+"?mode=memory&cache=shared"), &gorm.Config{})
	require.NoError(t, err)
	require.NoError(t, db.AutoMigrate(&model.ModelHealthSlot{}, &model.PerfMetric{}))
	model.DB = db
	invalidateSummaryCache()
	t.Cleanup(func() {
		model.DB = previousDB
		invalidateSummaryCache()
	})
	return db
}

func slotsByModel(slots []model.ModelHealthSlot) map[string]model.ModelHealthSlot {
	out := make(map[string]model.ModelHealthSlot, len(slots))
	for _, slot := range slots {
		out[slot.ModelName] = slot
	}
	return out
}

func TestRoundPassesWhenAnyChannelServingTheModelPasses(t *testing.T) {
	round := NewRound()
	round.AddChannel([]string{"gpt-4o", "gpt-4o-mini", " gpt-4o "}, false, 900)
	round.AddChannel([]string{"gpt-4o"}, true, 200)
	round.AddChannel([]string{"gpt-4o", ""}, true, 400)
	round.AddChannel([]string{"claude"}, false, 0)

	now := time.Date(2026, 10, 12, 15, 42, 7, 0, time.UTC)
	got := slotsByModel(round.Slots(now))
	require.Len(t, got, 3)

	slotTs := now.Unix() - now.Unix()%3600
	assert.Equal(t, model.ModelHealthSlot{
		ModelName: "gpt-4o", SlotTs: slotTs, CheckCount: 1, PassCount: 1,
		PassProbeMs: 300, LastCheckTs: now.Unix(), LastPassed: true,
	}, got["gpt-4o"])
	assert.Equal(t, int64(0), got["gpt-4o-mini"].PassCount)
	assert.False(t, got["gpt-4o-mini"].LastPassed)
	assert.Equal(t, int64(1), got["claude"].CheckCount)
	assert.Equal(t, int64(0), got["claude"].PassProbeMs)
}

func TestNilRoundIsANoop(t *testing.T) {
	var round *Round
	round.AddChannel([]string{"gpt-4o"}, true, 10)
	assert.Empty(t, round.Slots(time.Now()))
	assert.NoError(t, round.Flush(time.Now()))
}

func TestBuildSummaryAlignsTwentyFourHourlySlots(t *testing.T) {
	now := time.Date(2026, 10, 12, 15, 42, 0, 0, time.UTC)
	start := windowStart(now)
	assert.Equal(t, now.Unix()-now.Unix()%3600-23*3600, start)

	slots := []model.ModelHealthSlot{
		{ModelName: "gpt-4o", SlotTs: start - 3600, CheckCount: 5, PassCount: 0},
		{ModelName: "gpt-4o", SlotTs: start, CheckCount: 6, PassCount: 6, PassProbeMs: 600, LastCheckTs: start + 3000, LastPassed: true},
		{ModelName: "gpt-4o", SlotTs: start + 23*3600, CheckCount: 2, PassCount: 1, PassProbeMs: 400, LastCheckTs: now.Unix(), LastPassed: false},
		{ModelName: "glm-4.6", SlotTs: start + 3600, CheckCount: 1, PassCount: 1, PassProbeMs: 50, LastCheckTs: start + 3700, LastPassed: true},
	}
	summary := BuildSummary(slots, nil, nil, start, now.Unix())
	require.Len(t, summary.Models, 2)
	assert.Equal(t, int64(3600), summary.SlotSeconds)

	glm, gpt := summary.Models[0], summary.Models[1]
	assert.Equal(t, "glm-4.6", glm.ModelName)
	assert.Equal(t, int64(1), glm.Checks[1])
	assert.Equal(t, int64(50), glm.AvgProbeMs)
	assert.Equal(t, SourceNone, glm.Now.Source, "a check from 22 hours ago does not stand for now")

	for _, series := range [][]int64{gpt.Calls, gpt.CallOK, gpt.Checks, gpt.Passed} {
		assert.Len(t, series, WindowSlots)
	}
	assert.Equal(t, int64(6), gpt.Checks[0], "slot before the window is ignored")
	assert.Equal(t, int64(6), gpt.Passed[0])
	assert.Equal(t, int64(2), gpt.Checks[23])
	assert.Equal(t, int64(1), gpt.Passed[23])
	assert.Equal(t, int64(1000/7), gpt.AvgProbeMs)
	assert.Equal(t, now.Unix(), gpt.LastCheckAt)
	assert.False(t, gpt.LastPassed)
	assert.Equal(t, NowStatus{Source: SourceChecks, Total: 1, OK: 0, At: now.Unix()}, gpt.Now,
		"without recent calls, a fresh check stands for now")
}

func TestBuildSummaryAddsCustomerCallsAndPrefersThemForNow(t *testing.T) {
	now := time.Date(2026, 10, 12, 15, 42, 0, 0, time.UTC)
	start := windowStart(now)
	current := start + 23*3600

	slots := []model.ModelHealthSlot{
		{ModelName: "gpt-4o", SlotTs: current, CheckCount: 4, PassCount: 4, LastCheckTs: now.Unix() - 60, LastPassed: true},
	}
	calls := map[string]map[int64]perfmetrics.CallCounts{
		"gpt-4o":   {current: {Total: 20, OK: 15}, start + 2*3600: {Total: 3, OK: 3}, start - 3600: {Total: 9, OK: 0}},
		"claude":   {start + 5*3600: {Total: 4, OK: 0}},
		"zero-row": {current: {Total: 0, OK: 0}},
	}
	recent := map[string]perfmetrics.CallCounts{
		"gpt-4o": {Total: 6, OK: 5},
	}
	summary := BuildSummary(slots, calls, recent, start, now.Unix())
	require.Len(t, summary.Models, 2, "models with calls appear even without checks; empty rows do not")

	claude, gpt := summary.Models[0], summary.Models[1]
	assert.Equal(t, "claude", claude.ModelName)
	assert.Equal(t, int64(4), claude.Calls[5])
	assert.Equal(t, int64(0), claude.CallOK[5])
	assert.Equal(t, int64(0), claude.Checks[5])
	assert.Equal(t, SourceNone, claude.Now.Source, "calls 18 hours ago do not stand for now")

	assert.Equal(t, int64(20), gpt.Calls[23])
	assert.Equal(t, int64(15), gpt.CallOK[23])
	assert.Equal(t, int64(4), gpt.Checks[23], "checks are kept next to calls")
	assert.Equal(t, int64(3), gpt.Calls[2])
	assert.Equal(t, NowStatus{Source: SourceCalls, Total: 6, OK: 5, At: now.Unix()}, gpt.Now,
		"recent customer calls win over a fresher check")
}

func TestNowFallsBackToNoneWhenTheLastCheckIsStale(t *testing.T) {
	now := time.Date(2026, 10, 12, 15, 42, 0, 0, time.UTC)
	start := windowStart(now)
	stale := now.Add(-CheckFreshness - time.Minute).Unix()
	fresh := now.Add(-CheckFreshness + time.Minute).Unix()
	slots := []model.ModelHealthSlot{
		{ModelName: "stale", SlotTs: stale - stale%3600, CheckCount: 1, PassCount: 1, LastCheckTs: stale, LastPassed: true},
		{ModelName: "fresh", SlotTs: fresh - fresh%3600, CheckCount: 1, PassCount: 1, LastCheckTs: fresh, LastPassed: true},
	}
	summary := BuildSummary(slots, nil, map[string]perfmetrics.CallCounts{"idle": {}}, start, now.Unix())
	require.Len(t, summary.Models, 2, "an empty recent entry adds no model")
	assert.Equal(t, NowStatus{Source: SourceChecks, Total: 1, OK: 1, At: fresh}, summary.Models[0].Now)
	assert.Equal(t, SourceNone, summary.Models[1].Now.Source)
}

func TestVisibleHidesModelsOutsideTheModelSquare(t *testing.T) {
	summary := &Summary{Models: []ModelHealth{{ModelName: "public"}, {ModelName: "hidden"}}}
	visible := summary.Visible(map[string]struct{}{"public": {}})
	require.Len(t, visible.Models, 1)
	assert.Equal(t, "public", visible.Models[0].ModelName)
}

func TestFlushAccumulatesRoundsAndCleansUp(t *testing.T) {
	db := useTestDB(t, "model-health-flush")
	// Mid-hour, so both rounds land in the same (current) slot.
	now := time.Now().Truncate(time.Hour).Add(30 * time.Minute)

	old := model.ModelHealthSlot{ModelName: "gpt-4o", SlotTs: now.Add(-100*time.Hour).Unix() / 3600 * 3600, CheckCount: 1}
	require.NoError(t, db.Create(&old).Error)

	first := NewRound()
	first.AddChannel([]string{"gpt-4o"}, true, 200)
	require.NoError(t, first.Flush(now))

	second := NewRound()
	second.AddChannel([]string{"gpt-4o"}, false, 0)
	require.NoError(t, second.Flush(now.Add(time.Second)))

	var slots []model.ModelHealthSlot
	require.NoError(t, db.Order("slot_ts").Find(&slots).Error)
	require.Len(t, slots, 1, "slots older than the retention window are deleted")
	assert.Equal(t, int64(2), slots[0].CheckCount)
	assert.Equal(t, int64(1), slots[0].PassCount)
	assert.Equal(t, int64(200), slots[0].PassProbeMs)
	assert.False(t, slots[0].LastPassed, "the latest round wins")

	summary, err := QuerySummary(now.Add(2*time.Second), nil)
	require.NoError(t, err)
	require.Len(t, summary.Models, 1)
	assert.Equal(t, int64(2), summary.Models[0].Checks[WindowSlots-1])
	assert.Equal(t, int64(200), summary.Models[0].AvgProbeMs)
}
