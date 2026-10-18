// Package modelhealth turns scheduled channel tests (lightweight or real) into
// per-model hourly availability for the model-square status bar.
package modelhealth

import (
	"strings"
	"sync"
	"time"

	"github.com/QuantumNous/new-api/model"
)

// SlotSeconds is the width of one status-bar slot.
const SlotSeconds int64 = 3600

// RetentionHours bounds the table; the model square shows the last 24 hours.
const RetentionHours = 72

// Round collects one channel-test round. Channels report concurrently; Flush
// saves one check per model: passed when at least one enabled channel serving
// the model passed this round.
type Round struct {
	mu     sync.Mutex
	models map[string]*modelResult
}

type modelResult struct {
	passed    bool
	probeSum  int64
	probeSeen int64
}

func NewRound() *Round {
	return &Round{models: make(map[string]*modelResult)}
}

// AddChannel records one channel's result for every model it serves.
// probeMs is the test's duration (the /v1/models probe for lightweight tests).
func (r *Round) AddChannel(models []string, passed bool, probeMs int64) {
	if r == nil {
		return
	}
	r.mu.Lock()
	defer r.mu.Unlock()
	seen := make(map[string]struct{}, len(models))
	for _, raw := range models {
		name := strings.TrimSpace(raw)
		if name == "" {
			continue
		}
		if _, dup := seen[name]; dup {
			continue
		}
		seen[name] = struct{}{}
		result := r.models[name]
		if result == nil {
			result = &modelResult{}
			r.models[name] = result
		}
		if !passed {
			continue
		}
		result.passed = true
		if probeMs > 0 {
			result.probeSum += probeMs
			result.probeSeen++
		}
	}
}

// Slots converts the round into rows for the hourly slot containing now.
func (r *Round) Slots(now time.Time) []model.ModelHealthSlot {
	if r == nil {
		return nil
	}
	r.mu.Lock()
	defer r.mu.Unlock()
	ts := now.Unix()
	slotTs := ts - ts%SlotSeconds
	slots := make([]model.ModelHealthSlot, 0, len(r.models))
	for name, result := range r.models {
		slot := model.ModelHealthSlot{
			ModelName:   name,
			SlotTs:      slotTs,
			CheckCount:  1,
			LastCheckTs: ts,
			LastPassed:  result.passed,
		}
		if result.passed {
			slot.PassCount = 1
			if result.probeSeen > 0 {
				slot.PassProbeMs = result.probeSum / result.probeSeen
			}
		}
		slots = append(slots, slot)
	}
	return slots
}

// Flush saves the round and drops slots older than RetentionHours.
func (r *Round) Flush(now time.Time) error {
	slots := r.Slots(now)
	if len(slots) == 0 {
		return nil
	}
	if err := model.RecordModelHealthChecks(slots); err != nil {
		return err
	}
	invalidateSummaryCache()
	cutoff := now.Add(-RetentionHours * time.Hour).Unix()
	return model.DeleteModelHealthSlotsBefore(cutoff - cutoff%SlotSeconds)
}
