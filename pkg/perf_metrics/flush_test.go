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

func TestFlushPersistsActiveBucket(t *testing.T) {
	previousDB := model.DB
	db, err := gorm.Open(sqlite.Open("file:perf-flush?mode=memory&cache=shared"), &gorm.Config{})
	require.NoError(t, err)
	require.NoError(t, db.AutoMigrate(&model.PerfMetric{}))
	model.DB = db
	t.Cleanup(func() {
		model.DB = previousDB
		clearHotBuckets()
	})
	clearHotBuckets()

	key := bucketKey{
		model:    "active-model",
		group:    "default",
		bucketTs: bucketStart(time.Now().Unix()),
	}
	bucket := &atomicBucket{}
	bucket.add(Sample{
		LatencyMs:    120,
		Success:      true,
		OutputTokens: 20,
		GenerationMs: 100,
	})
	hotBuckets.Store(key, bucket)

	Flush()

	var metric model.PerfMetric
	require.NoError(t, db.First(&metric).Error)
	assert.Equal(t, int64(1), metric.RequestCount)
	assert.Equal(t, int64(1), metric.SuccessCount)
	assert.Equal(t, int64(120), metric.TotalLatencyMs)
	assert.Equal(t, int64(0), bucket.snapshot().requestCount)
}

func clearHotBuckets() {
	hotBuckets.Range(func(key, _ any) bool {
		hotBuckets.Delete(key)
		return true
	})
}
