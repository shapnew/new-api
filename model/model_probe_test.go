package model

import (
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestGetModelProbeStatsUsesWindowAndExcludesRouteOnlySamples(t *testing.T) {
	require.NoError(t, DB.AutoMigrate(&ModelProbe{}))
	require.NoError(t, DB.Where("model_name = ?", "probe-stats-model").Delete(&ModelProbe{}).Error)
	t.Cleanup(func() { _ = DB.Where("model_name = ?", "probe-stats-model").Delete(&ModelProbe{}).Error })

	baseTime := time.Now().Add(-time.Minute)
	probes := []ModelProbe{
		{ModelName: "probe-stats-model", GroupName: "default", ProbeType: "deep", Success: true, LatencyMs: 100, CreatedAt: baseTime},
		{ModelName: "probe-stats-model", GroupName: "default", ProbeType: "deep", Success: false, LatencyMs: 300, CreatedAt: baseTime.Add(time.Second)},
		{ModelName: "probe-stats-model", GroupName: "default", ProbeType: "deep", Success: true, LatencyMs: 500, CreatedAt: baseTime.Add(2 * time.Second)},
		{ModelName: "probe-stats-model", GroupName: "default", ProbeType: "route", Success: true, LatencyMs: 1, CreatedAt: baseTime.Add(3 * time.Second)},
	}
	require.NoError(t, DB.Create(&probes).Error)

	successCount, totalCount, avgLatency := GetModelProbeStats("probe-stats-model", 2)
	assert.Equal(t, 1, successCount)
	assert.Equal(t, 2, totalCount)
	assert.Equal(t, 400, avgLatency)
}
