package controller

import (
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestProbeRouteLayerReportsLocalRouteWithoutUpstreamCharge(t *testing.T) {
	previousDB := model.DB
	previousLogDB := model.LOG_DB
	previousMemoryCache := common.MemoryCacheEnabled
	previousSQLitePath := common.SQLitePath
	previousMainDatabaseType := common.MainDatabaseType()
	previousLogDatabaseType := common.LogDatabaseType()
	previousDSN, hadDSN := os.LookupEnv("SQL_DSN")
	common.SQLitePath = "file:probe-route-test?mode=memory&cache=shared"
	common.SetDatabaseTypes(common.DatabaseTypeSQLite, common.DatabaseTypeSQLite)
	require.NoError(t, os.Setenv("SQL_DSN", "local"))
	require.NoError(t, model.InitDB())
	db := model.DB
	common.MemoryCacheEnabled = false
	t.Cleanup(func() {
		if sqlDB, err := db.DB(); err == nil {
			_ = sqlDB.Close()
		}
		model.DB = previousDB
		model.LOG_DB = previousLogDB
		common.MemoryCacheEnabled = previousMemoryCache
		common.SQLitePath = previousSQLitePath
		common.SetDatabaseTypes(previousMainDatabaseType, previousLogDatabaseType)
		if hadDSN {
			require.NoError(t, os.Setenv("SQL_DSN", previousDSN))
		} else {
			require.NoError(t, os.Unsetenv("SQL_DSN"))
		}
	})
	require.NoError(t, db.AutoMigrate(&model.Channel{}, &model.Ability{}, &model.ModelProbe{}))

	channel := &model.Channel{
		Type:   1,
		Key:    "test-key",
		Status: common.ChannelStatusEnabled,
		Name:   "local-route",
		Models: "route-test-model",
		Group:  "default",
	}
	require.NoError(t, db.Create(channel).Error)
	require.NoError(t, db.Create(&model.Ability{
		Group:     "default",
		Model:     "route-test-model",
		ChannelId: channel.Id,
		Enabled:   true,
	}).Error)

	gin.SetMode(gin.TestMode)
	router := gin.New()
	router.POST("/probe", func(c *gin.Context) {
		c.Set("using_group", "default")
		ProbeRouteLayer(c)
	})

	recorder := httptest.NewRecorder()
	request := httptest.NewRequest(http.MethodPost, "/probe", strings.NewReader(`{"model":"route-test-model"}`))
	request.Header.Set("Content-Type", "application/json")
	router.ServeHTTP(recorder, request)

	require.Equal(t, http.StatusOK, recorder.Code)
	var response struct {
		Success bool `json:"success"`
		Data    struct {
			RouteOnly    bool   `json:"route_only"`
			UpstreamOK   bool   `json:"upstream_ok"`
			ChargedQuota int    `json:"charged_quota"`
			ProbeType    string `json:"probe_type"`
			ChannelName  string `json:"channel_name"`
		} `json:"data"`
	}
	require.NoError(t, common.Unmarshal(recorder.Body.Bytes(), &response))
	assert.True(t, response.Success)
	assert.True(t, response.Data.RouteOnly)
	assert.False(t, response.Data.UpstreamOK)
	assert.Zero(t, response.Data.ChargedQuota)
	assert.Equal(t, "route", response.Data.ProbeType)
	assert.Equal(t, "local-route", response.Data.ChannelName)

	var recorded model.ModelProbe
	require.NoError(t, db.First(&recorded).Error)
	assert.True(t, recorded.Success)
	assert.Equal(t, "route", recorded.ProbeType)

	missingRecorder := httptest.NewRecorder()
	missingRequest := httptest.NewRequest(http.MethodPost, "/probe", strings.NewReader(`{"model":"missing-route-model"}`))
	missingRequest.Header.Set("Content-Type", "application/json")
	router.ServeHTTP(missingRecorder, missingRequest)

	require.Equal(t, http.StatusOK, missingRecorder.Code)
	var missingResponse struct {
		Success bool `json:"success"`
		Data    struct {
			RouteOnly    bool   `json:"route_only"`
			UpstreamOK   bool   `json:"upstream_ok"`
			ChargedQuota int    `json:"charged_quota"`
			ErrorMsg     string `json:"error_msg"`
		} `json:"data"`
	}
	require.NoError(t, common.Unmarshal(missingRecorder.Body.Bytes(), &missingResponse))
	assert.False(t, missingResponse.Success)
	assert.True(t, missingResponse.Data.RouteOnly)
	assert.False(t, missingResponse.Data.UpstreamOK)
	assert.Zero(t, missingResponse.Data.ChargedQuota)
	assert.NotEmpty(t, missingResponse.Data.ErrorMsg)

	var probeCount int64
	require.NoError(t, db.Model(&model.ModelProbe{}).Where("probe_type = ?", "route").Count(&probeCount).Error)
	assert.Equal(t, int64(2), probeCount, "route probes record routing observations only; they must not create consume entries")
}

func TestProbeRouteLayerRejectsMissingModel(t *testing.T) {
	gin.SetMode(gin.TestMode)
	router := gin.New()
	router.POST("/probe", ProbeRouteLayer)
	recorder := httptest.NewRecorder()
	request := httptest.NewRequest(http.MethodPost, "/probe", strings.NewReader(`{}`))
	request.Header.Set("Content-Type", "application/json")
	router.ServeHTTP(recorder, request)

	assert.Equal(t, http.StatusBadRequest, recorder.Code)
}
