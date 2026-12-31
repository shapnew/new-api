package controller

import (
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"testing"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestValidateCheckinOption(t *testing.T) {
	require.NoError(t, operation_setting.ValidateCheckinOption(operation_setting.CheckinEnabledOptionKey, "true"))
	require.NoError(t, operation_setting.ValidateCheckinOption(operation_setting.CheckinIncludeRedemptionOptionKey, "false"))
	require.Error(t, operation_setting.ValidateCheckinOption(operation_setting.CheckinIncludeRedemptionOptionKey, "not-bool"))

	require.NoError(t, operation_setting.ValidateCheckinOption(operation_setting.CheckinMinQuotaOptionKey, "0"))
	require.NoError(t, operation_setting.ValidateCheckinOption(operation_setting.CheckinMaxQuotaOptionKey, "10000"))
	require.Error(t, operation_setting.ValidateCheckinOption(operation_setting.CheckinMinQuotaOptionKey, "-1"))
	require.Error(t, operation_setting.ValidateCheckinOption(operation_setting.CheckinMaxQuotaOptionKey, "1.5"))
	require.Error(t, operation_setting.ValidateCheckinOption(operation_setting.CheckinMaxQuotaOptionKey, "2147483648"))

	require.NoError(t, operation_setting.ValidateCheckinOption(operation_setting.CheckinMinTopUpUSDOptionKey, "0"))
	require.NoError(t, operation_setting.ValidateCheckinOption(operation_setting.CheckinMinTopUpUSDOptionKey, "5"))
	require.NoError(t, operation_setting.ValidateCheckinOption(operation_setting.CheckinMinTopUpUSDOptionKey, "12.5"))
	require.Error(t, operation_setting.ValidateCheckinOption(operation_setting.CheckinMinTopUpUSDOptionKey, "-0.01"))
	require.Error(t, operation_setting.ValidateCheckinOption(operation_setting.CheckinMinTopUpUSDOptionKey, "NaN"))
	require.Error(t, operation_setting.ValidateCheckinOption(operation_setting.CheckinMinTopUpUSDOptionKey, "Inf"))
	require.Error(t, operation_setting.ValidateCheckinOption(operation_setting.CheckinMinTopUpUSDOptionKey, "abc"))

	assert.Equal(t, int64(0), operation_setting.ResolveCheckinMinTopUpQuota(0, 500000))
	assert.Equal(t, int64(2500000), operation_setting.ResolveCheckinMinTopUpQuota(5, 500000))
}

func setupCheckinTestDB(t *testing.T) {
	t.Helper()
	gin.SetMode(gin.TestMode)

	oldDB := model.DB
	oldLogDB := model.LOG_DB
	oldMaster := common.IsMasterNode
	oldMemCache := common.MemoryCacheEnabled
	oldRedis := common.RedisEnabled
	oldSQLitePath := common.SQLitePath
	oldQuotaPerUnit := common.QuotaPerUnit
	oldCfg := operation_setting.GetCheckinSettingSnapshot()

	common.IsMasterNode = false
	common.MemoryCacheEnabled = false
	common.RedisEnabled = false
	common.QuotaPerUnit = 500000
	common.SQLitePath = filepath.Join(t.TempDir(), "checkin.db")
	require.NoError(t, model.InitDB())
	model.LOG_DB = model.DB
	require.NoError(t, model.DB.AutoMigrate(&model.User{}, &model.Option{}, &model.Log{}, &model.TopUp{}, &model.Redemption{}, &model.Checkin{}))

	common.OptionMapRWMutex.Lock()
	if common.OptionMap == nil {
		common.OptionMap = make(map[string]string)
	}
	common.OptionMapRWMutex.Unlock()

	require.NoError(t, model.UpdateOption(operation_setting.CheckinEnabledOptionKey, "true"))
	require.NoError(t, model.UpdateOption(operation_setting.CheckinMinQuotaOptionKey, "1000"))
	require.NoError(t, model.UpdateOption(operation_setting.CheckinMaxQuotaOptionKey, "1000"))
	require.NoError(t, model.UpdateOption(operation_setting.CheckinMinTopUpUSDOptionKey, "5"))
	require.NoError(t, model.UpdateOption(operation_setting.CheckinIncludeRedemptionOptionKey, "false"))

	t.Cleanup(func() {
		common.OptionMapRWMutex.Lock()
		*operation_setting.GetCheckinSetting() = oldCfg
		common.OptionMapRWMutex.Unlock()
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
		common.QuotaPerUnit = oldQuotaPerUnit
	})
}

func TestCheckinMinTopUpThresholdFlow(t *testing.T) {
	setupCheckinTestDB(t)

	user1 := &model.User{Username: "checkin_u1", Password: "x", AffCode: "CK1", Role: common.RoleCommonUser, Status: common.UserStatusEnabled, Quota: 0}
	user2 := &model.User{Username: "checkin_u2", Password: "x", AffCode: "CK2", Role: common.RoleCommonUser, Status: common.UserStatusEnabled, Quota: 0}
	user3 := &model.User{Username: "checkin_u3", Password: "x", AffCode: "CK3", Role: common.RoleCommonUser, Status: common.UserStatusEnabled, Quota: 0}
	require.NoError(t, model.DB.Create(user1).Error)
	require.NoError(t, model.DB.Create(user2).Error)
	require.NoError(t, model.DB.Create(user3).Error)

	getStatus := func(userId int) struct {
		Success bool `json:"success"`
		Data    struct {
			MinTopUpUSD          float64 `json:"min_topup_usd"`
			MinTopUpQuota        int64   `json:"min_topup_quota"`
			CumulativeTopUpQuota int64   `json:"cumulative_topup_quota"`
			RemainingTopUpQuota  int64   `json:"remaining_topup_quota"`
			EligibleToCheckin    bool    `json:"eligible_to_checkin"`
		} `json:"data"`
	} {
		rec := httptest.NewRecorder()
		ctx, _ := gin.CreateTestContext(rec)
		ctx.Set("id", userId)
		ctx.Request = httptest.NewRequest(http.MethodGet, "/api/user/checkin?month="+time.Now().Format("2006-01"), nil)
		GetCheckinStatus(ctx)
		require.Equal(t, http.StatusOK, rec.Code)

		var resp struct {
			Success bool `json:"success"`
			Data    struct {
				MinTopUpUSD          float64 `json:"min_topup_usd"`
				MinTopUpQuota        int64   `json:"min_topup_quota"`
				CumulativeTopUpQuota int64   `json:"cumulative_topup_quota"`
				RemainingTopUpQuota  int64   `json:"remaining_topup_quota"`
				EligibleToCheckin    bool    `json:"eligible_to_checkin"`
			} `json:"data"`
		}
		require.NoError(t, common.Unmarshal(rec.Body.Bytes(), &resp))
		return resp
	}

	doCheckin := func(userId int) *httptest.ResponseRecorder {
		rec := httptest.NewRecorder()
		ctx, _ := gin.CreateTestContext(rec)
		ctx.Set("id", userId)
		ctx.Request = httptest.NewRequest(http.MethodPost, "/api/user/checkin", nil)
		DoCheckin(ctx)
		return rec
	}

	// 1. User with 0 top-up is ineligible and rejected by server.
	st0 := getStatus(user1.Id)
	assert.True(t, st0.Success)
	assert.Equal(t, 5.0, st0.Data.MinTopUpUSD)
	assert.Equal(t, int64(2500000), st0.Data.MinTopUpQuota)
	assert.Equal(t, int64(0), st0.Data.CumulativeTopUpQuota)
	assert.Equal(t, int64(2500000), st0.Data.RemainingTopUpQuota)
	assert.False(t, st0.Data.EligibleToCheckin)

	failRec := doCheckin(user1.Id)
	assert.Contains(t, failRec.Body.String(), `"success":false`)
	assert.Contains(t, failRec.Body.String(), "You need a cumulative top-up of at least")

	// 2. Partial top-up ($3) is still below $5 threshold.
	credit3 := 1500000
	require.NoError(t, model.DB.Create(&model.TopUp{
		UserId:          user1.Id,
		Amount:          3,
		Money:           3,
		CreditQuota:     &credit3,
		TradeNo:         "CK_TOPUP_1",
		PaymentMethod:   "alipay",
		PaymentProvider: "epay",
		Status:          common.TopUpStatusSuccess,
		CreateTime:      time.Now().Unix(),
		CompleteTime:    time.Now().Unix(),
	}).Error)

	st3 := getStatus(user1.Id)
	assert.Equal(t, int64(1500000), st3.Data.CumulativeTopUpQuota)
	assert.Equal(t, int64(1000000), st3.Data.RemainingTopUpQuota)
	assert.False(t, st3.Data.EligibleToCheckin)
	assert.Contains(t, doCheckin(user1.Id).Body.String(), `"success":false`)

	// 3. Additional $2 reaches $5 cumulative top-up -> check-in succeeds and credits quota.
	credit2 := 1000000
	require.NoError(t, model.DB.Create(&model.TopUp{
		UserId:          user1.Id,
		Amount:          2,
		Money:           2,
		CreditQuota:     &credit2,
		TradeNo:         "CK_TOPUP_2",
		PaymentMethod:   "alipay",
		PaymentProvider: "epay",
		Status:          common.TopUpStatusSuccess,
		CreateTime:      time.Now().Unix(),
		CompleteTime:    time.Now().Unix(),
	}).Error)

	st5 := getStatus(user1.Id)
	assert.Equal(t, int64(2500000), st5.Data.CumulativeTopUpQuota)
	assert.Equal(t, int64(0), st5.Data.RemainingTopUpQuota)
	assert.True(t, st5.Data.EligibleToCheckin)

	okRec := doCheckin(user1.Id)
	require.Contains(t, okRec.Body.String(), `"success":true`)
	var reloadedUser1 model.User
	require.NoError(t, model.DB.First(&reloadedUser1, user1.Id).Error)
	assert.Equal(t, 1000, reloadedUser1.Quota)

	// 4. Redemption code quota is excluded unless include_redemption=true.
	require.NoError(t, model.DB.Create(&model.Redemption{
		UserId:       user1.Id,
		Key:          "CK_REDEEM_5USD",
		Status:       common.RedemptionCodeStatusUsed,
		Name:         "5 USD code",
		Quota:        2500000,
		CreatedTime:  time.Now().Unix(),
		RedeemedTime: time.Now().Unix(),
		UsedUserId:   user2.Id,
	}).Error)

	assert.False(t, getStatus(user2.Id).Data.EligibleToCheckin)
	assert.Contains(t, doCheckin(user2.Id).Body.String(), `"success":false`)

	require.NoError(t, model.UpdateOption(operation_setting.CheckinIncludeRedemptionOptionKey, "true"))
	assert.True(t, getStatus(user2.Id).Data.EligibleToCheckin)
	require.Contains(t, doCheckin(user2.Id).Body.String(), `"success":true`)

	// 5. Setting min_topup_usd=0 disables the threshold immediately.
	require.NoError(t, model.UpdateOption(operation_setting.CheckinMinTopUpUSDOptionKey, "0"))
	stFree := getStatus(user3.Id)
	assert.Equal(t, int64(0), stFree.Data.MinTopUpQuota)
	assert.True(t, stFree.Data.EligibleToCheckin)
	require.Contains(t, doCheckin(user3.Id).Body.String(), `"success":true`)
}
