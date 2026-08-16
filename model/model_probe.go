package model

import "time"

// ModelProbe 记录单次模型探测结果。
type ModelProbe struct {
	ID          int64     `json:"id" gorm:"primaryKey;autoIncrement"`
	ModelName   string    `json:"model_name" gorm:"size:128;index;not null"`
	GroupName   string    `json:"group_name" gorm:"size:64;index;not null"`
	Success     bool      `json:"success" gorm:"index"`
	LatencyMs   int       `json:"latency_ms"`
	ProbeType   string    `json:"probe_type" gorm:"size:16;not null"` // "route" or "deep"
	ChannelID   int       `json:"channel_id"`
	ChannelName string    `json:"channel_name" gorm:"size:128"`
	ErrorMsg    string    `json:"error_msg" gorm:"type:text"`
	StatusCode  int       `json:"status_code"`
	CreatedAt   time.Time `json:"created_at" gorm:"index"`
}

func (ModelProbe) TableName() string {
	return "model_probes"
}

// RecordProbe 记录探测结果。
func RecordProbe(probe *ModelProbe) error {
	return DB.Create(probe).Error
}

// GetModelProbes 获取指定模型的探测历史（最近 N 条）。
func GetModelProbes(modelName string, limit int) ([]ModelProbe, error) {
	var probes []ModelProbe
	err := DB.Where("model_name = ?", modelName).Order("created_at DESC").Limit(limit).Find(&probes).Error
	return probes, err
}

// GetModelProbeStats 获取模型连通率统计。
func GetModelProbeStats(modelName string, window int) (successCount int, totalCount int, avgLatencyMs int) {
	var stats struct {
		SuccessCount int
		TotalCount   int
		AvgLatency   int
	}
	DB.Model(&ModelProbe{}).Where("model_name = ? AND probe_type = 'deep'", modelName).
		Select("COUNT(*) as total_count, SUM(CASE WHEN success THEN 1 ELSE 0 END) as success_count, AVG(latency_ms) as avg_latency").
		Scan(&stats)
	return stats.SuccessCount, stats.TotalCount, stats.AvgLatency
}

// CleanupOldProbes 删除超过指定天数的历史记录。
func CleanupOldProbes(daysOld int) error {
	return DB.Where("created_at < ?", time.Now().AddDate(0, 0, -daysOld)).Delete(&ModelProbe{}).Error
}
