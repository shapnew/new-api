package controller

import (
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/dto"
	"github.com/QuantumNous/new-api/i18n"
	"github.com/QuantumNous/new-api/middleware"
	"github.com/QuantumNous/new-api/model"
	relaycommon "github.com/QuantumNous/new-api/relay/common"
	"github.com/QuantumNous/new-api/relaykit/types"
	"github.com/QuantumNous/new-api/service"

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
	if newAPIError := setupPlaygroundUserContext(c, types.RelayFormatTask); newAPIError != nil {
		c.JSON(newAPIError.StatusCode, &dto.TaskError{Code: string(newAPIError.GetErrorCode()), Message: newAPIError.Error(), StatusCode: newAPIError.StatusCode})
		return
	}
	RelayTask(c)
}

// PlaygroundVideoFetch 查询视频任务状态：/pg/videos/:task_id
func PlaygroundVideoFetch(c *gin.Context) {
	if newAPIError := setupPlaygroundUserContext(c, types.RelayFormatTask); newAPIError != nil {
		c.JSON(newAPIError.StatusCode, &dto.TaskError{Code: string(newAPIError.GetErrorCode()), Message: newAPIError.Error(), StatusCode: newAPIError.StatusCode})
		return
	}
	RelayTaskFetch(c)
}

// PlaygroundMediaDownload 把游乐场生成结果的图片/视频以附件形式回传：
// /pg/media/download?url=...
// 浏览器对跨域地址会忽略 <a download>，走这里同源下载。地址经 SSRF 防护的
// 客户端（或配置的 Worker）获取，只放行 image/* 和 video/*。
func PlaygroundMediaDownload(c *gin.Context) {
	rawUrl := strings.TrimSpace(c.Query("url"))
	parsed, err := url.Parse(rawUrl)
	if err != nil || parsed.Host == "" || (parsed.Scheme != "http" && parsed.Scheme != "https") {
		c.JSON(http.StatusBadRequest, gin.H{"error": "a valid http(s) url is required"})
		return
	}

	resp, err := service.DoDownloadRequest(rawUrl, "playground media download")
	if err != nil {
		c.JSON(http.StatusBadGateway, gin.H{"error": err.Error()})
		return
	}
	defer resp.Body.Close()
	if resp.StatusCode < http.StatusOK || resp.StatusCode >= http.StatusMultipleChoices {
		c.JSON(http.StatusBadGateway, gin.H{"error": fmt.Sprintf("upstream returned status %d", resp.StatusCode)})
		return
	}

	contentType := strings.ToLower(strings.TrimSpace(strings.Split(resp.Header.Get("Content-Type"), ";")[0]))
	isVideo := strings.HasPrefix(contentType, "video/")
	if !isVideo && !strings.HasPrefix(contentType, "image/") {
		c.JSON(http.StatusUnsupportedMediaType, gin.H{"error": "the url is not an image or video"})
		return
	}

	// 视频通常比图片大得多，给视频一个不低于 512 MB 的上限。
	limitMB := constant.MaxFileDownloadMB
	if isVideo && limitMB < 512 {
		limitMB = 512
	}
	if limitMB <= 0 {
		limitMB = 64
	}
	limit := int64(limitMB) << 20
	if resp.ContentLength > limit {
		c.JSON(http.StatusRequestEntityTooLarge, gin.H{"error": fmt.Sprintf("the file is larger than %d MB", limitMB)})
		return
	}

	extension := "bin"
	switch {
	case strings.HasSuffix(contentType, "/png"):
		extension = "png"
	case strings.HasSuffix(contentType, "/jpeg"), strings.HasSuffix(contentType, "/jpg"):
		extension = "jpg"
	case strings.HasSuffix(contentType, "/webp"):
		extension = "webp"
	case strings.HasSuffix(contentType, "/gif"):
		extension = "gif"
	case strings.HasSuffix(contentType, "/svg+xml"):
		extension = "svg"
	case strings.HasSuffix(contentType, "/mp4"):
		extension = "mp4"
	case strings.HasSuffix(contentType, "/webm"):
		extension = "webm"
	}
	c.Header("Content-Disposition", fmt.Sprintf("attachment; filename=\"download.%s\"", extension))
	c.Header("X-Content-Type-Options", "nosniff")
	c.Header("Content-Security-Policy", "sandbox")
	c.DataFromReader(http.StatusOK, resp.ContentLength, contentType, io.LimitReader(resp.Body, limit), nil)
}

// playgroundRelay 铸临时令牌后走标准 Relay 分发。
func playgroundRelay(c *gin.Context, relayFormat types.RelayFormat) {
	if newAPIError := setupPlaygroundUserContext(c, relayFormat); newAPIError != nil {
		c.JSON(newAPIError.StatusCode, gin.H{
			"error": newAPIError.ToOpenAIError(common.UpstreamAddresses(c)...),
		})
		return
	}
	Relay(c, relayFormat)
}

func setupPlaygroundUserContext(c *gin.Context, relayFormat types.RelayFormat) *types.NewAPIError {
	useAccessToken := c.GetBool("use_access_token")
	if useAccessToken {
		return types.NewError(errors.New(i18n.T(c, i18n.MsgRelayAccessTokenUnsupported)), types.ErrorCodeAccessDenied, types.ErrOptionWithSkipRetry())
	}

	// GenRelayInfo 的返回值不直接使用——需要它的副作用：
	// 设置 info.RelayFormat/info.UsingGroup，并为 /pg 路径自动置
	// info.IsPlayground=true（relay_info.go:505-506），跳过 Token 级额度扣费。
	// 用户钱包仍正常扣费（quota.go:435），不会被白嫖。
	_, err := relaycommon.GenRelayInfo(c, relayFormat, nil, nil)
	if err != nil {
		return types.NewError(err, types.ErrorCodeInvalidRequest, types.ErrOptionWithSkipRetry())
	}

	userId := c.GetInt("id")
	userCache, err := model.GetUserCache(userId)
	if err != nil {
		return types.NewError(err, types.ErrorCodeQueryDataError, types.ErrOptionWithSkipRetry())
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
	if err := middleware.SetupContextForToken(c, tempToken); err != nil {
		return types.NewError(err, types.ErrorCodeInvalidRequest, types.ErrOptionWithSkipRetry())
	}
	return nil
}
