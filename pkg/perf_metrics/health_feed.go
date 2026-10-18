package perfmetrics

import (
	"sync"
	"time"

	"github.com/QuantumNous/new-api/model"
)

// Feeds for the model-square status bar (pkg/model_health). They read the
// same counted calls as the success rate: business rejections and client
// cancellations are never samples (see ClassifyRelayOutcome).

// CallCounts is a number of counted customer calls and how many succeeded.
type CallCounts struct {
	Total int64
	OK    int64
}

// HourlyCalls returns counted customer calls per model and hour (unix start
// of the hour) in [startTs, endTs], including buckets not yet flushed.
// groups restricts the groups like QuerySummaryAll; nil allows every group.
func HourlyCalls(startTs int64, endTs int64, groups []string) (map[string]map[int64]CallCounts, error) {
	rows, err := model.GetPerfMetricsSummaryBucketsAll(startTs, endTs, groups)
	if err != nil {
		return nil, err
	}
	out := map[string]map[int64]CallCounts{}
	add := func(modelName string, bucketTs int64, total int64, ok int64) {
		if total <= 0 || modelName == "" {
			return
		}
		hour := bucketTs - bucketTs%3600
		if out[modelName] == nil {
			out[modelName] = map[int64]CallCounts{}
		}
		current := out[modelName][hour]
		current.Total += total
		current.OK += ok
		out[modelName][hour] = current
	}
	for _, row := range rows {
		add(row.ModelName, row.BucketTs, row.RequestCount, row.SuccessCount)
	}
	allowed := allowedGroupSet(groups)
	hotBuckets.Range(func(key, value any) bool {
		k := key.(bucketKey)
		if k.bucketTs < startTs || k.bucketTs > endTs {
			return true
		}
		if allowed != nil {
			if _, ok := allowed[k.group]; !ok {
				return true
			}
		}
		snap := value.(*atomicBucket).snapshot()
		add(k.model, k.bucketTs, snap.requestCount, snap.successCount)
		return true
	})
	return out, nil
}

// The last recentMinutes minutes of counted calls per model, one slot per
// minute, kept in this process only. It answers "can this model be called
// right now" without waiting for an hourly bucket.
const recentMinutes = 30

type recentSlot struct {
	minute int64
	total  int64
	ok     int64
}

var (
	recentMu    sync.Mutex
	recentCalls = map[string]*[recentMinutes]recentSlot{}
)

func recordRecent(modelName string, success bool, now time.Time) {
	if modelName == "" {
		return
	}
	minute := now.Unix() / 60
	recentMu.Lock()
	defer recentMu.Unlock()
	slots := recentCalls[modelName]
	if slots == nil {
		slots = &[recentMinutes]recentSlot{}
		recentCalls[modelName] = slots
	}
	slot := &slots[minute%recentMinutes]
	if slot.minute != minute {
		*slot = recentSlot{minute: minute}
	}
	slot.total++
	if success {
		slot.ok++
	}
}

// RecentCalls sums counted calls per model over the last window (at most 30
// minutes), counting the current minute.
func RecentCalls(window time.Duration, now time.Time) map[string]CallCounts {
	minutes := int64(window / time.Minute)
	minutes = max(1, min(minutes, recentMinutes))
	current := now.Unix() / 60
	out := map[string]CallCounts{}
	recentMu.Lock()
	defer recentMu.Unlock()
	for modelName, slots := range recentCalls {
		fresh := false
		counts := CallCounts{}
		for _, slot := range slots {
			if slot.total == 0 || slot.minute > current {
				continue
			}
			if slot.minute > current-recentMinutes {
				fresh = true
			}
			if slot.minute > current-minutes {
				counts.Total += slot.total
				counts.OK += slot.ok
			}
		}
		if !fresh {
			delete(recentCalls, modelName)
			continue
		}
		if counts.Total > 0 {
			out[modelName] = counts
		}
	}
	return out
}

func resetRecentCalls() {
	recentMu.Lock()
	recentCalls = map[string]*[recentMinutes]recentSlot{}
	recentMu.Unlock()
}
