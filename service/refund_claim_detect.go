package service

import (
	"strings"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/setting/operation_setting"
)

const (
	RefundAnomalyEmptyReply    = "empty_reply"
	RefundAnomalySafetyBlocked = "safety_blocked"
	RefundAnomalyTruncated     = "truncated"
)

type RefundAnomalyResult struct {
	Eligible      bool     `json:"eligible"`
	AnomalyType   string   `json:"anomaly_type"`
	AnomalyTypes  []string `json:"anomaly_types,omitempty"`
	AnomalyDetail string   `json:"anomaly_detail"`
	ReasoningOnly bool     `json:"reasoning_only"`
	RejectMessage string   `json:"-"`
}

type refundLogOtherView struct {
	BillingSource   string                  `json:"billing_source"`
	RequestPath     string                  `json:"request_path"`
	TaskId          string                  `json:"task_id"`
	ViolationFee    bool                    `json:"violation_fee"`
	EmptyFailure    bool                    `json:"empty_failure"`
	Image           bool                    `json:"image"`
	Audio           bool                    `json:"audio"`
	ResponseQuality *refundResponseQuality  `json:"response_quality"`
	StreamStatus    *refundStreamStatusView `json:"stream_status"`
	AdminInfo       *refundAdminInfoView    `json:"admin_info"`
	RejectReason    string                  `json:"reject_reason"`
}

type refundResponseQuality struct {
	Empty         bool   `json:"empty"`
	ReasoningOnly bool   `json:"reasoning_only"`
	SafetyBlocked bool   `json:"safety_blocked"`
	SafetyReason  string `json:"safety_reason"`
	FinishReason  string `json:"finish_reason"`
}

type refundStreamStatusView struct {
	Status           string `json:"status"`
	EndReason        string `json:"end_reason"`
	ResponseStatus   string `json:"response_status"`
	IncompleteReason string `json:"incomplete_reason"`
	ErrorCount       int    `json:"error_count"`
}

type refundAdminInfoView struct {
	RejectReason string `json:"reject_reason"`
}

// DetectRefundAnomaly evaluates whether a raw consume log qualifies for a
// self-service refund claim under the active RefundClaimSetting.
func DetectRefundAnomaly(logEntry *model.Log, cfg *operation_setting.RefundClaimSetting, nowUnix int64) RefundAnomalyResult {
	if logEntry == nil || cfg == nil {
		return RefundAnomalyResult{RejectMessage: "Request log not found"}
	}
	if logEntry.Type != model.LogTypeConsume {
		return RefundAnomalyResult{RejectMessage: "Only consumption logs are eligible for refund claims"}
	}
	if logEntry.Quota <= 0 {
		return RefundAnomalyResult{RejectMessage: "This request was not charged"}
	}
	if strings.TrimSpace(logEntry.RequestId) == "" {
		return RefundAnomalyResult{RejectMessage: "This request has no valid request ID"}
	}

	lookbackDays := cfg.LookbackDays
	if lookbackDays <= 0 {
		lookbackDays = operation_setting.DefaultRefundClaimLookbackDays
	}
	minCreatedAt := nowUnix - int64(lookbackDays)*86400
	if logEntry.CreatedAt < minCreatedAt {
		return RefundAnomalyResult{RejectMessage: "This request is outside the allowed refund claim window"}
	}

	var other refundLogOtherView
	if strings.TrimSpace(logEntry.Other) != "" {
		_ = common.UnmarshalJsonStr(logEntry.Other, &other)
	}

	if strings.EqualFold(strings.TrimSpace(other.BillingSource), "subscription") {
		return RefundAnomalyResult{RejectMessage: "Subscription-billed requests are not eligible for wallet refund claims"}
	}
	if other.ViolationFee || strings.TrimSpace(other.TaskId) != "" {
		return RefundAnomalyResult{RejectMessage: "This request did not match any refundable anomaly"}
	}

	if other.StreamStatus != nil && other.StreamStatus.EndReason == "client_gone" {
		return RefundAnomalyResult{RejectMessage: "Client-canceled requests are not eligible for refund claims"}
	}

	rejectReason := other.RejectReason
	if other.AdminInfo != nil && other.AdminInfo.RejectReason != "" {
		rejectReason = other.AdminInfo.RejectReason
	}

	isSafety, safetyDetail := detectSafetyBlocked(&other, rejectReason)
	isEmpty, reasoningOnly, emptyDetail := detectEmptyReply(logEntry, &other, rejectReason)
	isTruncated, truncatedDetail := detectTruncatedStream(logEntry, &other)

	matchedTypes := make([]string, 0, 3)
	if isSafety && cfg.AllowSafetyBlocked {
		matchedTypes = append(matchedTypes, RefundAnomalySafetyBlocked)
	}
	if isEmpty && cfg.AllowEmptyReply {
		matchedTypes = append(matchedTypes, RefundAnomalyEmptyReply)
	}
	if isTruncated && cfg.AllowTruncated {
		matchedTypes = append(matchedTypes, RefundAnomalyTruncated)
	}

	if len(matchedTypes) == 0 {
		return RefundAnomalyResult{RejectMessage: "This request did not match any refundable anomaly"}
	}

	primaryType := matchedTypes[0]
	primaryDetail := ""
	switch primaryType {
	case RefundAnomalySafetyBlocked:
		primaryDetail = safetyDetail
	case RefundAnomalyEmptyReply:
		primaryDetail = emptyDetail
	case RefundAnomalyTruncated:
		primaryDetail = truncatedDetail
	}

	return RefundAnomalyResult{
		Eligible:      true,
		AnomalyType:   primaryType,
		AnomalyTypes:  matchedTypes,
		AnomalyDetail: primaryDetail,
		ReasoningOnly: reasoningOnly,
	}
}

func detectSafetyBlocked(other *refundLogOtherView, rejectReason string) (bool, string) {
	if other.ResponseQuality != nil && other.ResponseQuality.SafetyBlocked {
		return true, "safety_filter"
	}
	if other.StreamStatus != nil && strings.EqualFold(other.StreamStatus.IncompleteReason, "content_filter") {
		return true, "safety_filter"
	}
	lowerReject := strings.ToLower(strings.TrimSpace(rejectReason))
	if strings.Contains(lowerReject, "content_filter") ||
		strings.Contains(lowerReject, "refusal") ||
		strings.HasPrefix(lowerReject, "gemini_block_reason=") ||
		strings.HasPrefix(lowerReject, "gemini_finish_reason=") {
		return true, "safety_filter"
	}
	return false, ""
}

func detectEmptyReply(logEntry *model.Log, other *refundLogOtherView, rejectReason string) (bool, bool, string) {
	if hasLengthLimitCutoff(other) {
		return false, false, ""
	}
	if other.EmptyFailure {
		return true, false, "empty_output"
	}
	if other.ResponseQuality != nil {
		if other.ResponseQuality.Empty {
			if other.ResponseQuality.ReasoningOnly {
				return true, true, "reasoning_only"
			}
			return true, false, "empty_output"
		}
		// Observed response had visible output; do not treat as empty.
		return false, false, ""
	}
	if strings.EqualFold(strings.TrimSpace(rejectReason), "gemini_empty_candidates") {
		return true, false, "empty_output"
	}
	// Legacy logs without response_quality metadata: fall back to zero completion
	// tokens only for text-generation paths (never embeddings/rerank/moderations/media).
	if !other.Image && !other.Audio && !isNonTextGenerationPath(other.RequestPath) && logEntry.CompletionTokens == 0 {
		return true, false, "empty_output"
	}
	return false, false, ""
}

func isNonTextGenerationPath(path string) bool {
	lower := strings.ToLower(strings.TrimSpace(path))
	if lower == "" {
		return false
	}
	nonTextMarkers := []string{
		"/embeddings",
		":embedcontent",
		":batchembedcontents",
		"/rerank",
		"/moderations",
		"/images/",
		"/audio/",
		"/videos",
		"/video/",
		"/realtime",
		"/files",
		"/batches",
		"/mj/",
		"/suno/",
		"/kling/",
	}
	for _, marker := range nonTextMarkers {
		if strings.Contains(lower, marker) {
			return true
		}
	}
	return false
}

func isLengthLimitFinish(reason string) bool {
	switch strings.ToLower(strings.TrimSpace(reason)) {
	case "length", "max_tokens", "max_output_tokens":
		return true
	default:
		return false
	}
}

func hasLengthLimitCutoff(other *refundLogOtherView) bool {
	if other == nil {
		return false
	}
	if other.ResponseQuality != nil && isLengthLimitFinish(other.ResponseQuality.FinishReason) {
		return true
	}
	if other.StreamStatus != nil && isLengthLimitFinish(other.StreamStatus.IncompleteReason) {
		return true
	}
	return false
}

func detectTruncatedStream(logEntry *model.Log, other *refundLogOtherView) (bool, string) {
	if !logEntry.IsStream || other.StreamStatus == nil {
		return false, ""
	}
	ss := other.StreamStatus
	if ss.EndReason == "client_gone" || hasLengthLimitCutoff(other) {
		return false, ""
	}

	switch ss.EndReason {
	case "timeout":
		return true, "stream_timeout"
	case "scanner_error", "ping_fail", "panic":
		return true, "stream_interrupted"
	}
	if ss.ErrorCount > 0 {
		return true, "stream_error"
	}
	if ss.ResponseStatus == "failed" || ss.ResponseStatus == "incomplete" {
		return true, "stream_incomplete"
	}
	if ss.Status == "error" {
		return true, "stream_interrupted"
	}
	return false, ""
}
