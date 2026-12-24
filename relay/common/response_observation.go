package common

import (
	"strings"
	"unicode"
)

// HasVisibleText reports whether s contains at least one rune that is neither
// Unicode whitespace nor an invisible format/control character (such as
// zero-width spaces, joiners, or BOMs).
func HasVisibleText(s string) bool {
	for _, r := range s {
		if unicode.IsSpace(r) || unicode.Is(unicode.Cf, r) || unicode.IsControl(r) {
			continue
		}
		return true
	}
	return false
}

// ResponseObservation captures lightweight, content-free response outcome flags
// during upstream relay handling so consume logs can accurately distinguish
// empty replies (including reasoning-only responses), official safety blocks,
// and user-induced length cutoffs without storing any conversation text.
type ResponseObservation struct {
	Observed           bool
	HasVisibleOutput   bool
	HasReasoningOutput bool
	SafetyBlocked      bool
	SafetyReason       string
	FinishReason       string
}

func (info *RelayInfo) ResetResponseObservation() {
	if info == nil {
		return
	}
	info.ResponseObservation = &ResponseObservation{Observed: true}
}

func (info *RelayInfo) ensureResponseObservation() *ResponseObservation {
	if info == nil {
		return nil
	}
	if info.ResponseObservation == nil {
		info.ResponseObservation = &ResponseObservation{Observed: true}
	} else {
		info.ResponseObservation.Observed = true
	}
	return info.ResponseObservation
}

func (info *RelayInfo) MarkVisibleOutput() {
	if obs := info.ensureResponseObservation(); obs != nil {
		obs.HasVisibleOutput = true
	}
}

func (info *RelayInfo) MarkReasoningOutput() {
	if obs := info.ensureResponseObservation(); obs != nil {
		obs.HasReasoningOutput = true
	}
}

func (info *RelayInfo) MarkSafetyBlocked(reason string) {
	if obs := info.ensureResponseObservation(); obs != nil {
		obs.SafetyBlocked = true
		if trimmed := strings.TrimSpace(reason); trimmed != "" {
			obs.SafetyReason = trimmed
		}
	}
}

func (info *RelayInfo) SetObservedFinishReason(reason string) {
	trimmed := strings.TrimSpace(reason)
	if trimmed == "" {
		return
	}
	if obs := info.ensureResponseObservation(); obs != nil {
		obs.FinishReason = trimmed
	}
}

func (info *RelayInfo) GetResponseObservation() *ResponseObservation {
	if info == nil {
		return nil
	}
	return info.ResponseObservation
}
