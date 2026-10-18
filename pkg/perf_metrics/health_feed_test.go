package perfmetrics

import (
	"testing"
	"time"

	"github.com/QuantumNous/new-api/model"

	"github.com/glebarez/sqlite"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

func TestHourlyCallsMergesStoredAndUnflushedBuckets(t *testing.T) {
	previousDB := model.DB
	db, err := gorm.Open(sqlite.Open("file:perf-health-feed?mode=memory&cache=shared"), &gorm.Config{})
	require.NoError(t, err)
	require.NoError(t, db.AutoMigrate(&model.PerfMetric{}))
	model.DB = db
	t.Cleanup(func() {
		model.DB = previousDB
		clearHotBuckets()
	})
	clearHotBuckets()

	hour := time.Now().Unix()/3600*3600 - 3*3600
	require.NoError(t, db.Create(&[]model.PerfMetric{
		{ModelName: "gpt-4o", Group: "default", BucketTs: hour, RequestCount: 10, SuccessCount: 9},
		{ModelName: "gpt-4o", Group: "vip", BucketTs: hour, RequestCount: 5, SuccessCount: 5},
		{ModelName: "glm-4.6", Group: "default", BucketTs: hour - 40*3600, RequestCount: 3, SuccessCount: 3},
	}).Error)
	unflushed := &atomicBucket{}
	unflushed.add(Sample{Success: true})
	unflushed.add(Sample{Success: false})
	hotBuckets.Store(bucketKey{model: "gpt-4o", group: "default", bucketTs: hour + 1800}, unflushed)

	// The group filter is the same as QuerySummaryAll's; it needs the
	// production column setup, so this test reads every group.
	calls, err := HourlyCalls(hour-3600, time.Now().Unix(), nil)
	require.NoError(t, err)
	assert.Equal(t, map[string]map[int64]CallCounts{
		"gpt-4o": {hour: {Total: 17, OK: 15}},
	}, calls, "stored and unflushed buckets inside one hour add up; older hours are left out")

	none, err := HourlyCalls(hour-3600, time.Now().Unix(), []string{})
	require.NoError(t, err)
	assert.Empty(t, none, "an empty group list allows nothing")
}

func TestRecentCallsCoversTheLastMinutes(t *testing.T) {
	resetRecentCalls()
	t.Cleanup(resetRecentCalls)
	now := time.Date(2026, 10, 12, 15, 30, 20, 0, time.UTC)

	recordRecent("gpt-4o", true, now.Add(-20*time.Minute))
	recordRecent("gpt-4o", false, now.Add(-10*time.Minute))
	recordRecent("gpt-4o", true, now.Add(-1*time.Minute))
	recordRecent("gpt-4o", true, now)
	recordRecent("claude", false, now.Add(-14*time.Minute))
	recordRecent("old", true, now.Add(-45*time.Minute))

	assert.Equal(t, map[string]CallCounts{
		"gpt-4o": {Total: 3, OK: 2},
		"claude": {Total: 1, OK: 0},
	}, RecentCalls(15*time.Minute, now))
	assert.Equal(t, map[string]CallCounts{"gpt-4o": {Total: 2, OK: 2}}, RecentCalls(2*time.Minute, now))

	recentMu.Lock()
	_, kept := recentCalls["old"]
	recentMu.Unlock()
	assert.False(t, kept, "models without calls in the last 30 minutes are forgotten")
}

func TestRecentCallsReusesMinuteSlots(t *testing.T) {
	resetRecentCalls()
	t.Cleanup(resetRecentCalls)
	now := time.Date(2026, 10, 12, 15, 30, 0, 0, time.UTC)
	recordRecent("gpt-4o", false, now.Add(-30*time.Minute))
	recordRecent("gpt-4o", true, now)
	assert.Equal(t, map[string]CallCounts{"gpt-4o": {Total: 1, OK: 1}}, RecentCalls(30*time.Minute, now),
		"a call from 30 minutes ago shares the slot and is replaced")
}

func TestRecordFeedsRecentCalls(t *testing.T) {
	resetRecentCalls()
	clearHotBuckets()
	t.Cleanup(func() {
		resetRecentCalls()
		clearHotBuckets()
	})
	Record(Sample{Model: "gpt-4o", Group: "default", Success: true})
	Record(Sample{Model: "gpt-4o", Group: "default", Success: false})
	Record(Sample{Model: "", Group: "default", Success: true})
	assert.Equal(t, map[string]CallCounts{"gpt-4o": {Total: 2, OK: 1}}, RecentCalls(time.Minute, time.Now()))
}
