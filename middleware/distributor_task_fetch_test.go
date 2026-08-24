package middleware

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/QuantumNous/new-api/model"
	relayconstant "github.com/QuantumNous/new-api/relay/constant"
	"github.com/gin-gonic/gin"
	"github.com/glebarez/sqlite"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

func TestGetModelRequestRestoresPlaygroundVideoModel(t *testing.T) {
	previousDB := model.DB
	db, err := gorm.Open(sqlite.Open(":memory:"), &gorm.Config{})
	require.NoError(t, err)
	model.DB = db
	t.Cleanup(func() { model.DB = previousDB })
	require.NoError(t, db.AutoMigrate(&model.Task{}))
	require.NoError(t, db.Create(&model.Task{
		TaskID: "task_test_video",
		UserId: 7,
		Properties: model.Properties{
			OriginModelName: "aliyun/wan2.7-i2v",
		},
	}).Error)

	gin.SetMode(gin.TestMode)
	c, _ := gin.CreateTestContext(httptest.NewRecorder())
	c.Request = httptest.NewRequest(http.MethodGet, "/pg/videos/task_test_video", nil)
	c.Params = gin.Params{{Key: "task_id", Value: "task_test_video"}}
	c.Set("id", 7)

	request, shouldSelectChannel, err := getModelRequest(c)
	require.NoError(t, err)
	require.NotNil(t, request)
	assert.Equal(t, "aliyun/wan2.7-i2v", request.Model)
	assert.False(t, shouldSelectChannel)
	assert.Equal(t, relayconstant.RelayModeVideoFetchByID, c.GetInt("relay_mode"))
}
