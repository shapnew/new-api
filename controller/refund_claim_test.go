package controller

import (
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/service"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestValidateRefundClaimOption(t *testing.T) {
	require.NoError(t, operation_setting.ValidateRefundClaimOption(operation_setting.RefundClaimTabTitleOptionKey, ""))
	require.NoError(t, operation_setting.ValidateRefundClaimOption(operation_setting.RefundClaimTabTitleOptionKey, "异常补款"))
	require.Error(t, operation_setting.ValidateRefundClaimOption(operation_setting.RefundClaimTabTitleOptionKey, strings.Repeat("a", 65)))
	require.Error(t, operation_setting.ValidateRefundClaimOption(operation_setting.RefundClaimTabTitleOptionKey, "bad\ntitle"))

	require.NoError(t, operation_setting.ValidateRefundClaimOption(operation_setting.RefundClaimDailyLimitOptionKey, "0"))
	require.NoError(t, operation_setting.ValidateRefundClaimOption(operation_setting.RefundClaimDailyLimitOptionKey, "3"))
	require.Error(t, operation_setting.ValidateRefundClaimOption(operation_setting.RefundClaimDailyLimitOptionKey, "-1"))
	require.Error(t, operation_setting.ValidateRefundClaimOption(operation_setting.RefundClaimDailyLimitOptionKey, "1001"))

	require.NoError(t, operation_setting.ValidateRefundClaimOption(operation_setting.RefundClaimLookbackDaysOptionKey, "3"))
	require.Error(t, operation_setting.ValidateRefundClaimOption(operation_setting.RefundClaimLookbackDaysOptionKey, "0"))
	require.Error(t, operation_setting.ValidateRefundClaimOption(operation_setting.RefundClaimLookbackDaysOptionKey, "31"))
}

func TestDetectRefundAnomaly(t *testing.T) {
	now := time.Now().Unix()
	cfg := &operation_setting.RefundClaimSetting{
		Enabled:            true,
		DailyLimit:         3,
		LookbackDays:       3,
		AllowEmptyReply:    true,
		AllowSafetyBlocked: true,
		AllowTruncated:     true,
	}

	tests := []struct {
		name              string
		log               *model.Log
		cfg               *operation_setting.RefundClaimSetting
		wantEligible      bool
		wantType          string
		wantReasoningOnly bool
	}{
		{
			name: "reasoning only empty reply eligible",
			log: &model.Log{
				Type: model.LogTypeConsume, Quota: 5000, RequestId: "req-reasoning-empty",
				CompletionTokens: 120, CreatedAt: now - 60,
				Other: `{"response_quality":{"empty":true,"reasoning_only":true}}`,
			},
			wantEligible: true, wantType: service.RefundAnomalyEmptyReply, wantReasoningOnly: true,
		},
		{
			name: "safety blocked via response_quality eligible",
			log: &model.Log{
				Type: model.LogTypeConsume, Quota: 5000, RequestId: "req-safety",
				CompletionTokens: 5, CreatedAt: now - 60,
				Other: `{"response_quality":{"safety_blocked":true,"safety_reason":"openai_finish_reason=content_filter"}}`,
			},
			wantEligible: true, wantType: service.RefundAnomalySafetyBlocked,
		},
		{
			name: "safety blocked via legacy admin_info reject_reason eligible",
			log: &model.Log{
				Type: model.LogTypeConsume, Quota: 5000, RequestId: "req-legacy-safety",
				CompletionTokens: 10, CreatedAt: now - 60,
				Other: `{"admin_info":{"reject_reason":"gemini_block_reason=SAFETY"}}`,
			},
			wantEligible: true, wantType: service.RefundAnomalySafetyBlocked,
		},
		{
			name: "upstream stream timeout truncated eligible",
			log: &model.Log{
				Type: model.LogTypeConsume, Quota: 5000, RequestId: "req-timeout",
				CompletionTokens: 40, IsStream: true, CreatedAt: now - 60,
				Other: `{"stream_status":{"status":"error","end_reason":"timeout"}}`,
			},
			wantEligible: true, wantType: service.RefundAnomalyTruncated,
		},
		{
			name: "client canceled excluded",
			log: &model.Log{
				Type: model.LogTypeConsume, Quota: 5000, RequestId: "req-client-gone",
				CompletionTokens: 0, IsStream: true, CreatedAt: now - 60,
				Other: `{"response_quality":{"empty":true},"stream_status":{"status":"error","end_reason":"client_gone"}}`,
			},
			wantEligible: false,
		},
		{
			name: "max_tokens length finish excluded",
			log: &model.Log{
				Type: model.LogTypeConsume, Quota: 5000, RequestId: "req-max-tokens",
				CompletionTokens: 64, IsStream: true, CreatedAt: now - 60,
				Other: `{"response_quality":{"finish_reason":"length"},"stream_status":{"status":"error","end_reason":"eof","response_status":"incomplete","incomplete_reason":"max_output_tokens"}}`,
			},
			wantEligible: false,
		},
		{
			name: "subscription billed excluded",
			log: &model.Log{
				Type: model.LogTypeConsume, Quota: 5000, RequestId: "req-sub",
				CompletionTokens: 0, CreatedAt: now - 60,
				Other: `{"billing_source":"subscription","response_quality":{"empty":true}}`,
			},
			wantEligible: false,
		},
		{
			name: "embedding request with zero completion tokens excluded",
			log: &model.Log{
				Type: model.LogTypeConsume, Quota: 500, RequestId: "req-embed",
				PromptTokens: 200, CompletionTokens: 0, CreatedAt: now - 60,
				Other: `{"request_path":"/v1/embeddings"}`,
			},
			wantEligible: false,
		},
		{
			name: "rerank request with zero completion tokens excluded",
			log: &model.Log{
				Type: model.LogTypeConsume, Quota: 500, RequestId: "req-rerank",
				PromptTokens: 200, CompletionTokens: 0, CreatedAt: now - 60,
				Other: `{"request_path":"/v1/rerank"}`,
			},
			wantEligible: false,
		},
		{
			name: "violation fee log excluded",
			log: &model.Log{
				Type: model.LogTypeConsume, Quota: 5000, RequestId: "req-violation",
				CompletionTokens: 0, CreatedAt: now - 60,
				Other: `{"violation_fee":true}`,
			},
			wantEligible: false,
		},
		{
			name: "async task log excluded",
			log: &model.Log{
				Type: model.LogTypeConsume, Quota: 5000, RequestId: "req-task",
				CompletionTokens: 0, CreatedAt: now - 60,
				Other: `{"task_id":"task-123"}`,
			},
			wantEligible: false,
		},
		{
			name: "outside lookback window excluded",
			log: &model.Log{
				Type: model.LogTypeConsume, Quota: 5000, RequestId: "req-old",
				CompletionTokens: 0, CreatedAt: now - 4*86400,
				Other: `{"response_quality":{"empty":true}}`,
			},
			wantEligible: false,
		},
		{
			name: "normal healthy completion excluded",
			log: &model.Log{
				Type: model.LogTypeConsume, Quota: 5000, RequestId: "req-ok",
				CompletionTokens: 80, IsStream: true, CreatedAt: now - 60,
				Other: `{"stream_status":{"status":"ok","end_reason":"done"}}`,
			},
			wantEligible: false,
		},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			activeCfg := tc.cfg
			if activeCfg == nil {
				activeCfg = cfg
			}
			got := service.DetectRefundAnomaly(tc.log, activeCfg, now)
			assert.Equal(t, tc.wantEligible, got.Eligible)
			if tc.wantEligible {
				assert.Equal(t, tc.wantType, got.AnomalyType)
				assert.Equal(t, tc.wantReasoningOnly, got.ReasoningOnly)
			}
		})
	}
}

func setupRefundClaimTestDB(t *testing.T) {
	t.Helper()
	gin.SetMode(gin.TestMode)

	oldDB := model.DB
	oldLogDB := model.LOG_DB
	oldMaster := common.IsMasterNode
	oldMemCache := common.MemoryCacheEnabled
	oldRedis := common.RedisEnabled
	oldSQLitePath := common.SQLitePath
	oldCfg := *operation_setting.GetRefundClaimSetting()

	common.IsMasterNode = false
	common.MemoryCacheEnabled = false
	common.RedisEnabled = false
	common.SQLitePath = filepath.Join(t.TempDir(), "refund_claim.db")
	require.NoError(t, model.InitDB())
	model.LOG_DB = model.DB
	// Verify double AutoMigrate idempotency on RefundClaim table alongside User/Log/Option.
	require.NoError(t, model.DB.AutoMigrate(&model.User{}, &model.Option{}, &model.Log{}, &model.RefundClaim{}))
	require.NoError(t, model.DB.AutoMigrate(&model.RefundClaim{}))

	cfg := operation_setting.GetRefundClaimSetting()
	cfg.Enabled = true
	cfg.DailyLimit = 2
	cfg.LookbackDays = 3
	cfg.AllowEmptyReply = true
	cfg.AllowSafetyBlocked = true
	cfg.AllowTruncated = true

	t.Cleanup(func() {
		*operation_setting.GetRefundClaimSetting() = oldCfg
		if model.DB != nil {
			if sqlDB, err := model.DB.DB(); err == nil {
				_ = sqlDB.Close()
			}
		}
		model.DB = oldDB
		model.LOG_DB = oldLogDB
		common.IsMasterNode = oldMaster
		common.MemoryCacheEnabled = oldMemCache
		common.RedisEnabled = oldRedis
		common.SQLitePath = oldSQLitePath
	})
}

func TestRefundClaimEndToEndGuardsAndIdempotency(t *testing.T) {
	setupRefundClaimTestDB(t)

	user1 := &model.User{Username: "alice_refund", Password: "x", AffCode: "AF1", Role: common.RoleCommonUser, Status: common.UserStatusEnabled, Quota: 10000, UsedQuota: 15000}
	user2 := &model.User{Username: "bob_refund", Password: "x", AffCode: "AF2", Role: common.RoleCommonUser, Status: common.UserStatusEnabled, Quota: 10000}
	require.NoError(t, model.DB.Create(user1).Error)
	require.NoError(t, model.DB.Create(user2).Error)

	now := time.Now().Unix()
	logs := []*model.Log{
		{
			UserId: user1.Id, Username: user1.Username, CreatedAt: now - 300, Type: model.LogTypeConsume,
			ModelName: "o3-mini", Quota: 2000, CompletionTokens: 80, RequestId: "REQ_EMPTY_1",
			Other: `{"response_quality":{"empty":true,"reasoning_only":true}}`,
		},
		{
			UserId: user1.Id, Username: user1.Username, CreatedAt: now - 200, Type: model.LogTypeConsume,
			ModelName: "gemini-2.5-pro", Quota: 3000, CompletionTokens: 0, RequestId: "REQ_SAFETY_2",
			Other: `{"response_quality":{"safety_blocked":true,"safety_reason":"gemini_finish_reason=SAFETY"}}`,
		},
		{
			UserId: user1.Id, Username: user1.Username, CreatedAt: now - 100, Type: model.LogTypeConsume,
			ModelName: "claude-sonnet-4", Quota: 4000, CompletionTokens: 20, IsStream: true, RequestId: "REQ_TRUNC_3",
			Other: `{"stream_status":{"status":"error","end_reason":"scanner_error"}}`,
		},
		{
			UserId: user1.Id, Username: user1.Username, CreatedAt: now - 90, Type: model.LogTypeConsume,
			ModelName: "gpt-4o", Quota: 1000, CompletionTokens: 0, RequestId: "REQ_SUB_EXCLUDED",
			Other: `{"billing_source":"subscription","response_quality":{"empty":true}}`,
		},
	}
	for _, entry := range logs {
		require.NoError(t, model.LOG_DB.Create(entry).Error)
	}

	// 1. Eligible listing returns only the 3 wallet anomalies (excludes subscription).
	listRec := httptest.NewRecorder()
	listCtx, _ := gin.CreateTestContext(listRec)
	listCtx.Set("id", user1.Id)
	listCtx.Set("username", user1.Username)
	listCtx.Request = httptest.NewRequest(http.MethodGet, "/api/user/refund-claims/eligible", nil)
	GetEligibleRefundClaims(listCtx)
	require.Equal(t, http.StatusOK, listRec.Code)
	assert.Contains(t, listRec.Body.String(), "REQ_EMPTY_1")
	assert.Contains(t, listRec.Body.String(), "REQ_SAFETY_2")
	assert.Contains(t, listRec.Body.String(), "REQ_TRUNC_3")
	assert.NotContains(t, listRec.Body.String(), "REQ_SUB_EXCLUDED")

	// 2. Cross-user claim attempt is rejected.
	crossRec := httptest.NewRecorder()
	crossCtx, _ := gin.CreateTestContext(crossRec)
	crossCtx.Set("id", user2.Id)
	crossCtx.Set("username", user2.Username)
	crossCtx.Request = httptest.NewRequest(http.MethodPost, "/api/user/refund-claims", strings.NewReader(`{"request_id":"REQ_EMPTY_1"}`))
	SubmitRefundClaim(crossCtx)
	assert.Contains(t, crossRec.Body.String(), `"success":false`)

	// 3. First claim succeeds and credits quota + writes LogTypeRefund.
	claim1Rec := httptest.NewRecorder()
	claim1Ctx, _ := gin.CreateTestContext(claim1Rec)
	claim1Ctx.Set("id", user1.Id)
	claim1Ctx.Set("username", user1.Username)
	claim1Ctx.Request = httptest.NewRequest(http.MethodPost, "/api/user/refund-claims", strings.NewReader(`{"request_id":"REQ_EMPTY_1"}`))
	SubmitRefundClaim(claim1Ctx)
	require.Contains(t, claim1Rec.Body.String(), `"success":true`)

	var reloaded model.User
	require.NoError(t, model.DB.First(&reloaded, user1.Id).Error)
	assert.Equal(t, 12000, reloaded.Quota)

	var refundLogs int64
	require.NoError(t, model.LOG_DB.Model(&model.Log{}).Where("user_id = ? AND type = ?", user1.Id, model.LogTypeRefund).Count(&refundLogs).Error)
	assert.Equal(t, int64(1), refundLogs)

	// 4. Duplicate claim for same request_id is rejected and does not double-credit.
	dupRec := httptest.NewRecorder()
	dupCtx, _ := gin.CreateTestContext(dupRec)
	dupCtx.Set("id", user1.Id)
	dupCtx.Set("username", user1.Username)
	dupCtx.Request = httptest.NewRequest(http.MethodPost, "/api/user/refund-claims", strings.NewReader(`{"request_id":"REQ_EMPTY_1"}`))
	SubmitRefundClaim(dupCtx)
	assert.Contains(t, dupRec.Body.String(), `"success":false`)
	require.NoError(t, model.DB.First(&reloaded, user1.Id).Error)
	assert.Equal(t, 12000, reloaded.Quota)

	// 5. Second claim succeeds (reaches DailyLimit=2); third claim is rejected by daily limit.
	claim2Rec := httptest.NewRecorder()
	claim2Ctx, _ := gin.CreateTestContext(claim2Rec)
	claim2Ctx.Set("id", user1.Id)
	claim2Ctx.Set("username", user1.Username)
	claim2Ctx.Request = httptest.NewRequest(http.MethodPost, "/api/user/refund-claims", strings.NewReader(`{"request_id":"REQ_SAFETY_2"}`))
	SubmitRefundClaim(claim2Ctx)
	require.Contains(t, claim2Rec.Body.String(), `"success":true`)

	claim3Rec := httptest.NewRecorder()
	claim3Ctx, _ := gin.CreateTestContext(claim3Rec)
	claim3Ctx.Set("id", user1.Id)
	claim3Ctx.Set("username", user1.Username)
	claim3Ctx.Request = httptest.NewRequest(http.MethodPost, "/api/user/refund-claims", strings.NewReader(`{"request_id":"REQ_TRUNC_3"}`))
	SubmitRefundClaim(claim3Ctx)
	assert.Contains(t, claim3Rec.Body.String(), `"success":false`)
	assert.Contains(t, claim3Rec.Body.String(), "Daily refund claim limit reached")

	require.NoError(t, model.DB.First(&reloaded, user1.Id).Error)
	assert.Equal(t, 15000, reloaded.Quota)
}
