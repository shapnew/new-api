package model

import (
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

// ModelHealthSlot aggregates scheduled channel-test rounds per model and hour
// for the model-square status bar. One round adds one check: it passes when at
// least one enabled channel serving the model passed that round's test.
// Real customer traffic lives in PerfMetric; the two are never mixed.
type ModelHealthSlot struct {
	Id         int    `json:"-" gorm:"primaryKey"`
	ModelName  string `json:"model_name" gorm:"size:128;uniqueIndex:idx_model_health_model_slot,priority:1"`
	SlotTs     int64  `json:"slot_ts" gorm:"uniqueIndex:idx_model_health_model_slot,priority:2;index:idx_model_health_slot_ts"`
	CheckCount int64  `json:"check_count" gorm:"default:0"`
	PassCount  int64  `json:"pass_count" gorm:"default:0"`
	// PassProbeMs sums the probe time of passing rounds (average over PassCount).
	PassProbeMs int64 `json:"pass_probe_ms" gorm:"default:0"`
	LastCheckTs int64 `json:"last_check_ts" gorm:"default:0"`
	LastPassed  bool  `json:"last_passed" gorm:"default:false"`
}

func (ModelHealthSlot) TableName() string {
	return "model_health_slots"
}

// RecordModelHealthChecks adds one round's results in a single transaction.
// Rounds never overlap (the channel-test system task holds a lock), so the
// last-check fields can simply be overwritten.
func RecordModelHealthChecks(slots []ModelHealthSlot) error {
	if len(slots) == 0 {
		return nil
	}
	return DB.Transaction(func(tx *gorm.DB) error {
		for i := range slots {
			slot := slots[i]
			err := tx.Clauses(clause.OnConflict{
				Columns: []clause.Column{{Name: "model_name"}, {Name: "slot_ts"}},
				DoUpdates: clause.Assignments(map[string]any{
					"check_count":   gorm.Expr("model_health_slots.check_count + ?", slot.CheckCount),
					"pass_count":    gorm.Expr("model_health_slots.pass_count + ?", slot.PassCount),
					"pass_probe_ms": gorm.Expr("model_health_slots.pass_probe_ms + ?", slot.PassProbeMs),
					"last_check_ts": slot.LastCheckTs,
					"last_passed":   slot.LastPassed,
				}),
			}).Create(&slot).Error
			if err != nil {
				return err
			}
		}
		return nil
	})
}

// GetModelHealthSlots returns every slot in [startTs, endTs], oldest first.
func GetModelHealthSlots(startTs int64, endTs int64) ([]ModelHealthSlot, error) {
	var slots []ModelHealthSlot
	err := DB.Where("slot_ts >= ? AND slot_ts <= ?", startTs, endTs).
		Order("slot_ts ASC").
		Find(&slots).Error
	return slots, err
}

func DeleteModelHealthSlotsBefore(cutoffTs int64) error {
	if cutoffTs <= 0 {
		return nil
	}
	return DB.Where("slot_ts < ?", cutoffTs).Delete(&ModelHealthSlot{}).Error
}
