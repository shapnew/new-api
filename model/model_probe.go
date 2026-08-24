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

// GetModelProbeStats 获取模型深度探测连通率统计。
// Route-only probes are intentionally excluded: they only prove local routing
// and must never be presented as upstream health.
func GetModelProbeStats(modelName string, window int) (successCount int, totalCount int, avgLatencyMs int) {
	query := DB.Where("model_name = ? AND probe_type = ?", modelName, "deep").
		Order("created_at DESC")
	if window > 0 {
		query = query.Limit(window)
	}

	var probes []ModelProbe
	if err := query.Find(&probes).Error; err != nil {
		return 0, 0, 0
	}
	for _, probe := range probes {
		totalCount++
		if probe.Success {
			successCount++
		}
		avgLatencyMs += probe.LatencyMs
	}
	if totalCount > 0 {
		avgLatencyMs /= totalCount
	}
	return successCount, totalCount, avgLatencyMs
}

// CleanupOldProbes 删除超过指定天数的历史记录。
func CleanupOldProbes(daysOld int) error {
	return DB.Where("created_at < ?", time.Now().AddDate(0, 0, -daysOld)).Delete(&ModelProbe{}).Error
}
