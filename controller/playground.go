package controller

import (
	"errors"
	"fmt"
	"net/http"

	"github.com/QuantumNous/new-api/dto"
	"github.com/QuantumNous/new-api/middleware"
	"github.com/QuantumNous/new-api/model"
	relaycommon "github.com/QuantumNous/new-api/relay/common"
	"github.com/QuantumNous/new-api/relaykit/types"

	"github.com/gin-gonic/gin"
)

func Playground(c *gin.Context) {
	playgroundRelay(c, types.RelayFormatOpenAI)
}

// PlaygroundImage 生图：/pg/images/generations
func PlaygroundImage(c *gin.Context) {
	playgroundRelay(c, types.RelayFormatOpenAIImage)
}

// PlaygroundVideo 提交视频任务：/pg/videos
func PlaygroundVideo(c *gin.Context) {
	if err := setupPlaygroundUserContext(c, types.RelayFormatTask); err != nil {
		c.JSON(http.StatusInternalServerError, &dto.TaskError{Code: "playground_setup_failed", Message: err.Error(), StatusCode: http.StatusInternalServerError})
		return
	}
	RelayTask(c)
}

// PlaygroundVideoFetch 查询视频任务状态：/pg/videos/:task_id
func PlaygroundVideoFetch(c *gin.Context) {
	if err := setupPlaygroundUserContext(c, types.RelayFormatTask); err != nil {
		c.JSON(http.StatusInternalServerError, &dto.TaskError{Code: "playground_setup_failed", Message: err.Error(), StatusCode: http.StatusInternalServerError})
		return
	}
	RelayTaskFetch(c)
}

// playgroundRelay 铸临时令牌后走标准 Relay 分发。
func playgroundRelay(c *gin.Context, relayFormat types.RelayFormat) {
	if err := setupPlaygroundUserContext(c, relayFormat); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}
	Relay(c, relayFormat)
}

func setupPlaygroundUserContext(c *gin.Context, relayFormat types.RelayFormat) error {
	useAccessToken := c.GetBool("use_access_token")
	if useAccessToken {
		return errors.New("暂不支持使用 access token")
	}

	// GenRelayInfo 的返回值不直接使用——需要它的副作用：
	// 设置 info.RelayFormat/info.UsingGroup，并为 /pg 路径自动置
	// info.IsPlayground=true（relay_info.go:505-506），跳过 Token 级额度扣费。
	// 用户钱包仍正常扣费（quota.go:435），不会被白嫖。
	_, err := relaycommon.GenRelayInfo(c, relayFormat, nil, nil)
	if err != nil {
		return err
	}

	userId := c.GetInt("id")
	userCache, err := model.GetUserCache(userId)
	if err != nil {
		return err
	}
	userCache.WriteContext(c)

	// 从 context 读取 Distribute 中间件已分配的 group
	usingGroup := c.GetString("using_group")
	if usingGroup == "" {
		usingGroup = "default"
	}

	tempToken := &model.Token{
		UserId: userId,
		Name:   fmt.Sprintf("playground-%s", usingGroup),
		Group:  usingGroup,
	}
	return middleware.SetupContextForToken(c, tempToken)
}
