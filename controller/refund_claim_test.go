package controller

import (
	"io"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/relay/channel/claude"
	"github.com/QuantumNous/new-api/relay/channel/openai"
	relaycommon "github.com/QuantumNous/new-api/relay/common"
	"github.com/QuantumNous/new-api/relaykit/types"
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

	require.NoError(t, operation_setting.ValidateRefundClaimOption(operation_setting.RefundClaimGroupDailyLimitsOptionKey, ""))
	require.NoError(t, operation_setting.ValidateRefundClaimOption(operation_setting.RefundClaimGroupDailyLimitsOptionKey, `{}`))
	require.NoError(t, operation_setting.ValidateRefundClaimOption(operation_setting.RefundClaimGroupDailyLimitsOptionKey, `{"default":2,"vip":5,"svip":10,"blocked":0}`))
	require.Error(t, operation_setting.ValidateRefundClaimOption(operation_setting.RefundClaimGroupDailyLimitsOptionKey, `null`))
	require.Error(t, operation_setting.ValidateRefundClaimOption(operation_setting.RefundClaimGroupDailyLimitsOptionKey, `[{"group":"vip","daily_limit":5}]`))
	require.Error(t, operation_setting.ValidateRefundClaimOption(operation_setting.RefundClaimGroupDailyLimitsOptionKey, `{"vip":3.5}`))
	require.Error(t, operation_setting.ValidateRefundClaimOption(operation_setting.RefundClaimGroupDailyLimitsOptionKey, `{"vip":"5"}`))
	require.Error(t, operation_setting.ValidateRefundClaimOption(operation_setting.RefundClaimGroupDailyLimitsOptionKey, `{"vip":null}`))
	require.Error(t, operation_setting.ValidateRefundClaimOption(operation_setting.RefundClaimGroupDailyLimitsOptionKey, `{"vip":-1}`))
	require.Error(t, operation_setting.ValidateRefundClaimOption(operation_setting.RefundClaimGroupDailyLimitsOptionKey, `{"vip":1001}`))
	require.Error(t, operation_setting.ValidateRefundClaimOption(operation_setting.RefundClaimGroupDailyLimitsOptionKey, `{"":5}`))
	require.Error(t, operation_setting.ValidateRefundClaimOption(operation_setting.RefundClaimGroupDailyLimitsOptionKey, `{"bad group":5}`))
	require.Error(t, operation_setting.ValidateRefundClaimOption(operation_setting.RefundClaimGroupDailyLimitsOptionKey, `{"vip":5," vip ":6}`))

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
			name: "upstream empty_failure stream eligible as empty reply",
			log: &model.Log{
				Type: model.LogTypeConsume, Quota: 5000, RequestId: "req-empty-failure",
				CompletionTokens: 10, IsStream: true, CreatedAt: now - 60,
				Other: `{"empty_failure":true,"stream_status":{"status":"error","end_reason":"eof"}}`,
			},
			wantEligible: true, wantType: service.RefundAnomalyEmptyReply,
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
			name: "empty reply with finish_reason=length excluded",
			log: &model.Log{
				Type: model.LogTypeConsume, Quota: 5000, RequestId: "req-empty-length",
				PromptTokens: 20000, CompletionTokens: 1, IsStream: true, CreatedAt: now - 60,
				Other: `{"response_quality":{"empty":true,"finish_reason":"length"}}`,
			},
			wantEligible: false,
		},
		{
			name: "reasoning-only empty reply with finish_reason=max_tokens excluded",
			log: &model.Log{
				Type: model.LogTypeConsume, Quota: 5000, RequestId: "req-empty-max-tokens",
				PromptTokens: 10000, CompletionTokens: 16, IsStream: false, CreatedAt: now - 60,
				Other: `{"response_quality":{"empty":true,"reasoning_only":true,"finish_reason":"max_tokens"}}`,
			},
			wantEligible: false,
		},
		{
			name: "empty reply with gemini finish_reason=MAX_TOKENS excluded",
			log: &model.Log{
				Type: model.LogTypeConsume, Quota: 5000, RequestId: "req-empty-gemini-max-tokens",
				PromptTokens: 10000, CompletionTokens: 1, IsStream: false, CreatedAt: now - 60,
				Other: `{"response_quality":{"empty":true,"finish_reason":"MAX_TOKENS"}}`,
			},
			wantEligible: false,
		},
		{
			name: "empty reply with stream incomplete_reason=max_output_tokens excluded",
			log: &model.Log{
				Type: model.LogTypeConsume, Quota: 5000, RequestId: "req-empty-max-output-tokens",
				PromptTokens: 15000, CompletionTokens: 1, IsStream: true, CreatedAt: now - 60,
				Other: `{"response_quality":{"empty":true},"stream_status":{"status":"error","end_reason":"eof","response_status":"incomplete","incomplete_reason":"max_output_tokens"}}`,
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
	cfg.GroupDailyLimits = "{}"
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

func TestRefundClaimGroupDailyLimits(t *testing.T) {
	setupRefundClaimTestDB(t)

	// Persist through real UpdateOption -> OptionMap -> GlobalConfig hot-reload path.
	common.OptionMapRWMutex.Lock()
	if common.OptionMap == nil {
		common.OptionMap = make(map[string]string)
	}
	common.OptionMapRWMutex.Unlock()
	require.NoError(t, model.UpdateOption(operation_setting.RefundClaimDailyLimitOptionKey, "0"))
	require.NoError(t, model.UpdateOption(operation_setting.RefundClaimGroupDailyLimitsOptionKey, `{"vip":3,"restricted":0}`))
	require.Error(t, model.UpdateOption(operation_setting.RefundClaimGroupDailyLimitsOptionKey, `{"vip":-2}`))

	defaultUser := &model.User{Username: "normal_user", Password: "x", AffCode: "AFN", Role: common.RoleCommonUser, Status: common.UserStatusEnabled, Group: "default", Quota: 10000}
	vipUser := &model.User{Username: "vip_user", Password: "x", AffCode: "AFV", Role: common.RoleCommonUser, Status: common.UserStatusEnabled, Group: "vip", Quota: 10000}
	restrictedUser := &model.User{Username: "restricted_user", Password: "x", AffCode: "AFR", Role: common.RoleCommonUser, Status: common.UserStatusEnabled, Group: "restricted", Quota: 10000}
	require.NoError(t, model.DB.Create(defaultUser).Error)
	require.NoError(t, model.DB.Create(vipUser).Error)
	require.NoError(t, model.DB.Create(restrictedUser).Error)

	now := time.Now().Unix()
	createEmptyLog := func(user *model.User, reqID string) {
		require.NoError(t, model.LOG_DB.Create(&model.Log{
			UserId: user.Id, Username: user.Username, CreatedAt: now - 60, Type: model.LogTypeConsume,
			ModelName: "o3-mini", Quota: 1000, CompletionTokens: 0, RequestId: reqID,
			Other: `{"response_quality":{"empty":true}}`,
		}).Error)
	}
	createEmptyLog(defaultUser, "REQ_DEF_1")
	createEmptyLog(vipUser, "REQ_VIP_1")
	createEmptyLog(vipUser, "REQ_VIP_2")
	createEmptyLog(vipUser, "REQ_VIP_3")
	createEmptyLog(vipUser, "REQ_VIP_4")
	createEmptyLog(restrictedUser, "REQ_RES_1")

	// 1. Global DailyLimit=0 still allows VIP user with group override=3.
	vipListRec := httptest.NewRecorder()
	vipListCtx, _ := gin.CreateTestContext(vipListRec)
	vipListCtx.Set("id", vipUser.Id)
	vipListCtx.Set("username", vipUser.Username)
	vipListCtx.Request = httptest.NewRequest(http.MethodGet, "/api/user/refund-claims/eligible", nil)
	GetEligibleRefundClaims(vipListCtx)
	require.Equal(t, http.StatusOK, vipListRec.Code)

	var vipListResp struct {
		Success bool `json:"success"`
		Data    struct {
			DailyLimit             int    `json:"daily_limit"`
			DefaultDailyLimit      int    `json:"default_daily_limit"`
			UserGroup              string `json:"user_group"`
			GroupDailyLimitMatched bool   `json:"group_daily_limit_matched"`
			RemainingToday         int    `json:"remaining_today"`
		} `json:"data"`
	}
	require.NoError(t, common.Unmarshal(vipListRec.Body.Bytes(), &vipListResp))
	assert.True(t, vipListResp.Success)
	assert.Equal(t, 3, vipListResp.Data.DailyLimit)
	assert.Equal(t, 0, vipListResp.Data.DefaultDailyLimit)
	assert.Equal(t, "vip", vipListResp.Data.UserGroup)
	assert.True(t, vipListResp.Data.GroupDailyLimitMatched)
	assert.Equal(t, 3, vipListResp.Data.RemainingToday)

	// 2. Default user falls back to global DailyLimit=0 and cannot claim.
	defClaimRec := httptest.NewRecorder()
	defClaimCtx, _ := gin.CreateTestContext(defClaimRec)
	defClaimCtx.Set("id", defaultUser.Id)
	defClaimCtx.Set("username", defaultUser.Username)
	defClaimCtx.Request = httptest.NewRequest(http.MethodPost, "/api/user/refund-claims", strings.NewReader(`{"request_id":"REQ_DEF_1"}`))
	SubmitRefundClaim(defClaimCtx)
	assert.Contains(t, defClaimRec.Body.String(), `"success":false`)
	assert.Contains(t, defClaimRec.Body.String(), "Daily refund claim limit reached")

	// 3. VIP user claims 3 times successfully; 4th claim is rejected at group limit 3.
	for _, reqID := range []string{"REQ_VIP_1", "REQ_VIP_2", "REQ_VIP_3"} {
		rec := httptest.NewRecorder()
		ctx, _ := gin.CreateTestContext(rec)
		ctx.Set("id", vipUser.Id)
		ctx.Set("username", vipUser.Username)
		ctx.Request = httptest.NewRequest(http.MethodPost, "/api/user/refund-claims", strings.NewReader(`{"request_id":"`+reqID+`"}`))
		SubmitRefundClaim(ctx)
		require.Contains(t, rec.Body.String(), `"success":true`)
		assert.Contains(t, rec.Body.String(), `"daily_limit":3`)
		assert.Contains(t, rec.Body.String(), `"user_group":"vip"`)
	}

	vip4Rec := httptest.NewRecorder()
	vip4Ctx, _ := gin.CreateTestContext(vip4Rec)
	vip4Ctx.Set("id", vipUser.Id)
	vip4Ctx.Set("username", vipUser.Username)
	vip4Ctx.Request = httptest.NewRequest(http.MethodPost, "/api/user/refund-claims", strings.NewReader(`{"request_id":"REQ_VIP_4"}`))
	SubmitRefundClaim(vip4Ctx)
	assert.Contains(t, vip4Rec.Body.String(), `"success":false`)
	assert.Contains(t, vip4Rec.Body.String(), "Daily refund claim limit reached")

	// 4. Explicit 0 override on restricted group blocks claims even when global DailyLimit > 0.
	require.NoError(t, model.UpdateOption(operation_setting.RefundClaimDailyLimitOptionKey, "2"))
	resClaimRec := httptest.NewRecorder()
	resClaimCtx, _ := gin.CreateTestContext(resClaimRec)
	resClaimCtx.Set("id", restrictedUser.Id)
	resClaimCtx.Set("username", restrictedUser.Username)
	resClaimCtx.Request = httptest.NewRequest(http.MethodPost, "/api/user/refund-claims", strings.NewReader(`{"request_id":"REQ_RES_1"}`))
	SubmitRefundClaim(resClaimCtx)
	assert.Contains(t, resClaimRec.Body.String(), `"success":false`)
	assert.Contains(t, resClaimRec.Body.String(), "Daily refund claim limit reached")

	// Meanwhile default user now inherits global DailyLimit=2 and succeeds.
	defClaim2Rec := httptest.NewRecorder()
	defClaim2Ctx, _ := gin.CreateTestContext(defClaim2Rec)
	defClaim2Ctx.Set("id", defaultUser.Id)
	defClaim2Ctx.Set("username", defaultUser.Username)
	defClaim2Ctx.Request = httptest.NewRequest(http.MethodPost, "/api/user/refund-claims", strings.NewReader(`{"request_id":"REQ_DEF_1"}`))
	SubmitRefundClaim(defClaim2Ctx)
	require.Contains(t, defClaim2Rec.Body.String(), `"success":true`)
	assert.Contains(t, defClaim2Rec.Body.String(), `"daily_limit":2`)
	assert.Contains(t, defClaim2Rec.Body.String(), `"group_daily_limit_matched":false`)
}

func TestHasVisibleTextAndEmptyReplyStreams(t *testing.T) {
	gin.SetMode(gin.TestMode)
	origTimeout := constant.StreamingTimeout
	constant.StreamingTimeout = 30
	t.Cleanup(func() {
		constant.StreamingTimeout = origTimeout
	})

	assert.False(t, relaycommon.HasVisibleText(""))
	assert.False(t, relaycommon.HasVisibleText(" "))
	assert.False(t, relaycommon.HasVisibleText(" \t\r\n\u00a0\u3000"))
	assert.False(t, relaycommon.HasVisibleText("\u200b\u200c\u200d\u2060\ufeff"))
	assert.True(t, relaycommon.HasVisibleText("ok"))
	assert.True(t, relaycommon.HasVisibleText("好"))

	now := time.Now().Unix()
	cfg := &operation_setting.RefundClaimSetting{
		Enabled:            true,
		DailyLimit:         3,
		LookbackDays:       3,
		AllowEmptyReply:    true,
		AllowSafetyBlocked: true,
		AllowTruncated:     true,
	}

	newSSE := func(body string) *http.Response {
		return &http.Response{
			StatusCode: http.StatusOK,
			Header:     http.Header{"Content-Type": []string{"text/event-stream"}},
			Body:       io.NopCloser(strings.NewReader(body)),
		}
	}

	newTestInfo := func(format types.RelayFormat) *relaycommon.RelayInfo {
		return &relaycommon.RelayInfo{
			RelayFormat:       format,
			OriginModelName:   "claude-sonnet-4-6",
			IsStream:          true,
			StartTime:         time.Now(),
			FirstResponseTime: time.Now(),
			ChannelMeta: &relaycommon.ChannelMeta{
				UpstreamModelName: "claude-sonnet-4-6",
			},
			StreamStatus: relaycommon.NewStreamStatus(),
		}
	}

	t.Run("claude stream with single space and output_tokens=1 is empty_reply", func(t *testing.T) {
		body := strings.Join([]string{
			`data: {"type":"message_start","message":{"id":"msg_1","type":"message","role":"assistant","model":"claude-sonnet-4-6","content":[],"usage":{"input_tokens":4,"cache_creation_input_tokens":4181,"cache_read_input_tokens":14821,"output_tokens":0}}}`,
			`data: {"type":"content_block_start","index":0,"content_block":{"type":"text","text":""}}`,
			`data: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":" "}}`,
			`data: {"type":"content_block_stop","index":0}`,
			`data: {"type":"message_delta","delta":{"stop_reason":"end_turn"},"usage":{"output_tokens":1}}`,
			`data: {"type":"message_stop"}`,
			"",
		}, "\n\n")
		rec := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(rec)
		c.Request = httptest.NewRequest(http.MethodPost, "/v1/chat/completions", nil)
		info := newTestInfo(types.RelayFormatOpenAI)

		_, apiErr := claude.ClaudeStreamHandler(c, newSSE(body), info)
		require.Nil(t, apiErr)

		other := service.GenerateClaudeOtherInfo(c, info, 1, 1, 1, 14821, 0.1, 4181, 1.25, 0, 0, 4181, 2, 0, 1)
		got := service.DetectRefundAnomaly(&model.Log{
			Type: model.LogTypeConsume, Quota: 11824, RequestId: "req-claude-space",
			PromptTokens: 19006, CompletionTokens: 1, IsStream: true, CreatedAt: now - 10,
			Other: other.JSONString(),
		}, cfg, now)
		assert.True(t, got.Eligible)
		assert.Equal(t, service.RefundAnomalyEmptyReply, got.AnomalyType)
	})

	t.Run("openai stream matching 3 samples with single space and completion_tokens=1 is empty_reply", func(t *testing.T) {
		body := strings.Join([]string{
			`data: {"id":"msg_01tKo4pPPkSOqYtLKQrR4MzYrT","object":"chat.completion.chunk","created":1797836753,"model":"claude-sonnet-4-6","system_fingerprint":null,"choices":[{"delta":{"content":"","role":"assistant"},"logprobs":null,"finish_reason":null,"index":0}],"usage":null}`,
			`data: {"id":"msg_01tKo4pPPkSOqYtLKQrR4MzYrT","object":"chat.completion.chunk","created":1797836753,"model":"claude-sonnet-4-6","system_fingerprint":null,"choices":[{"delta":{"content":""},"logprobs":null,"finish_reason":null,"index":0}],"usage":null}`,
			`data: {"id":"msg_01tKo4pPPkSOqYtLKQrR4MzYrT","object":"chat.completion.chunk","created":1797836753,"model":"claude-sonnet-4-6","system_fingerprint":null,"choices":[{"delta":{"content":" "},"logprobs":null,"finish_reason":null,"index":0}],"usage":null}`,
			`data: {"id":"msg_01tKo4pPPkSOqYtLKQrR4MzYrT","object":"chat.completion.chunk","created":1797836753,"model":"claude-sonnet-4-6","system_fingerprint":null,"choices":[{"delta":{},"logprobs":null,"finish_reason":"stop","index":0}],"usage":null}`,
			`data: {"id":"msg_01tKo4pPPkSOqYtLKQrR4MzYrT","object":"chat.completion.chunk","created":1797836753,"model":"claude-sonnet-4-6","system_fingerprint":null,"choices":[],"usage":{"prompt_tokens":19006,"completion_tokens":1,"total_tokens":19007}}`,
			`data: [DONE]`,
			"",
		}, "\n\n")
		rec := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(rec)
		c.Request = httptest.NewRequest(http.MethodPost, "/v1/chat/completions", nil)
		info := newTestInfo(types.RelayFormatOpenAI)

		_, apiErr := openai.OaiStreamHandler(c, info, newSSE(body))
		require.Nil(t, apiErr)

		other := service.GenerateTextOtherInfo(c, info, 1, 1, 1, 0, 0, 0, 1)
		got := service.DetectRefundAnomaly(&model.Log{
			Type: model.LogTypeConsume, Quota: 11824, RequestId: "req-oai-space",
			PromptTokens: 19006, CompletionTokens: 1, IsStream: true, CreatedAt: now - 10,
			Other: other.JSONString(),
		}, cfg, now)
		assert.True(t, got.Eligible)
		assert.Equal(t, service.RefundAnomalyEmptyReply, got.AnomalyType)
	})

	t.Run("claude responses stream with zero-width text only is empty_reply", func(t *testing.T) {
		body := strings.Join([]string{
			`data: {"type":"message_start","message":{"id":"msg_r","type":"message","role":"assistant","model":"claude-sonnet-4-6","content":[],"usage":{"input_tokens":10,"output_tokens":0}}}`,
			`data: {"type":"content_block_start","index":0,"content_block":{"type":"text","text":""}}`,
			`data: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"\u200b"}}`,
			`data: {"type":"content_block_stop","index":0}`,
			`data: {"type":"message_delta","delta":{"stop_reason":"end_turn"},"usage":{"output_tokens":1}}`,
			`data: {"type":"message_stop"}`,
			"",
		}, "\n\n")
		rec := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(rec)
		c.Request = httptest.NewRequest(http.MethodPost, "/v1/responses", nil)
		info := newTestInfo(types.RelayFormatOpenAIResponses)

		_, apiErr := claude.ClaudeResponsesStreamHandler(c, newSSE(body), info)
		require.Nil(t, apiErr)

		other := service.GenerateClaudeOtherInfo(c, info, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1)
		got := service.DetectRefundAnomaly(&model.Log{
			Type: model.LogTypeConsume, Quota: 500, RequestId: "req-claude-resp-zwsp",
			PromptTokens: 10, CompletionTokens: 1, IsStream: true, CreatedAt: now - 10,
			Other: other.JSONString(),
		}, cfg, now)
		assert.True(t, got.Eligible)
		assert.Equal(t, service.RefundAnomalyEmptyReply, got.AnomalyType)
	})

	t.Run("openai stream with single space cut off by finish_reason=length is excluded", func(t *testing.T) {
		body := strings.Join([]string{
			`data: {"id":"msg_len","object":"chat.completion.chunk","created":1797836753,"model":"gpt-4o","choices":[{"delta":{"content":" ","role":"assistant"},"finish_reason":"length","index":0}]}`,
			`data: {"id":"msg_len","object":"chat.completion.chunk","created":1797836753,"model":"gpt-4o","choices":[],"usage":{"prompt_tokens":20000,"completion_tokens":1,"total_tokens":20001}}`,
			`data: [DONE]`,
			"",
		}, "\n\n")
		rec := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(rec)
		c.Request = httptest.NewRequest(http.MethodPost, "/v1/chat/completions", nil)
		info := newTestInfo(types.RelayFormatOpenAI)

		_, apiErr := openai.OaiStreamHandler(c, info, newSSE(body))
		require.Nil(t, apiErr)

		other := service.GenerateTextOtherInfo(c, info, 1, 1, 1, 0, 0, 0, 1)
		got := service.DetectRefundAnomaly(&model.Log{
			Type: model.LogTypeConsume, Quota: 15000, RequestId: "req-oai-space-length",
			PromptTokens: 20000, CompletionTokens: 1, IsStream: true, CreatedAt: now - 10,
			Other: other.JSONString(),
		}, cfg, now)
		assert.False(t, got.Eligible)
	})

	t.Run("non-empty one-token reply is not empty_reply", func(t *testing.T) {
		body := strings.Join([]string{
			`data: {"id":"msg_ok","object":"chat.completion.chunk","created":1797836753,"model":"claude-sonnet-4-6","choices":[{"delta":{"content":"好","role":"assistant"},"finish_reason":"stop","index":0}]}`,
			`data: {"id":"msg_ok","object":"chat.completion.chunk","created":1797836753,"model":"claude-sonnet-4-6","choices":[],"usage":{"prompt_tokens":10,"completion_tokens":1,"total_tokens":11}}`,
			`data: [DONE]`,
			"",
		}, "\n\n")
		rec := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(rec)
		c.Request = httptest.NewRequest(http.MethodPost, "/v1/chat/completions", nil)
		info := newTestInfo(types.RelayFormatOpenAI)

		_, apiErr := openai.OaiStreamHandler(c, info, newSSE(body))
		require.Nil(t, apiErr)

		other := service.GenerateTextOtherInfo(c, info, 1, 1, 1, 0, 0, 0, 1)
		got := service.DetectRefundAnomaly(&model.Log{
			Type: model.LogTypeConsume, Quota: 500, RequestId: "req-oai-ok",
			PromptTokens: 10, CompletionTokens: 1, IsStream: true, CreatedAt: now - 10,
			Other: other.JSONString(),
		}, cfg, now)
		assert.False(t, got.Eligible)
	})
}
