package controller

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"time"

	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/service"
)

const lightweightTestTimeout = 10 * time.Second

// lightweightStatusError carries the upstream HTTP status of a failed probe so
// the health check can apply the same status-code rules as a real test
// (e.g. 401 → auto-disable by default).
type lightweightStatusError struct {
	StatusCode int
	Body       string
}

func (e *lightweightStatusError) Error() string {
	return fmt.Sprintf("status %d: %s", e.StatusCode, e.Body)
}

// lightweightTestChannelTypes lists channel types whose upstream answers an
// OpenAI-style "GET /v1/models" with "Authorization: Bearer <key>". Other
// providers (Gemini, Claude, NovelAI, Azure, ...) use different auth or have
// no such endpoint, so a lightweight probe would report false failures.
var lightweightTestChannelTypes = map[int]bool{
	constant.ChannelTypeOpenAI:      true,
	constant.ChannelTypeOpenAIMax:   true,
	constant.ChannelTypeOhMyGPT:     true,
	constant.ChannelTypeAILS:        true,
	constant.ChannelTypeAIProxy:     true,
	constant.ChannelTypeAPI2GPT:     true,
	constant.ChannelTypeAIGC2D:      true,
	constant.ChannelTypeOpenRouter:  true,
	constant.ChannelTypeMoonshot:    true,
	constant.ChannelTypeLingYiWanWu: true,
	constant.ChannelTypeSiliconFlow: true,
	constant.ChannelTypeMistral:     true,
	constant.ChannelTypeDeepSeek:    true,
	constant.ChannelTypeXinference:  true,
	constant.ChannelTypeXai:         true,
	constant.ChannelTypeOllama:      true,
	constant.ChannelTypeSub2API:     true,
	constant.ChannelTypeNewAPI:      true,
	constant.ChannelTypeVLLM:        true,
	constant.ChannelTypeSGLang:      true,
}

// lightweightTestSupported reports whether TestChannelLightweight can probe this
// channel. Multi-key, Claude, and Gemini channels are supported for health recording
// only (see lightweightHealthOnly).
func lightweightTestSupported(channel *model.Channel) bool {
	_, ok := buildLightweightProbe(channel)
	return ok
}

// TestChannelLightweight 使用 /v1/models 端点进行零消耗健康检查
// 返回：响应时间（毫秒）、错误
func TestChannelLightweight(ctx context.Context, channel *model.Channel) (int64, error) {
	tik := time.Now()

	probe, ok := buildLightweightProbe(channel)
	if !ok {
		return 0, fmt.Errorf("lightweight test not supported for this channel")
	}

	ctx, cancel := context.WithTimeout(ctx, lightweightTestTimeout)
	defer cancel()

	// 创建 HTTP 请求
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, probe.url, nil)
	if err != nil {
		return 0, fmt.Errorf("create request failed: %w", err)
	}

	// 设置请求头
	for k, v := range probe.headers {
		req.Header.Set(k, v)
	}

	// 使用渠道自己的代理设置（与真实请求走同一条网络路径）
	setting := channel.GetSetting()
	client, err := service.GetHttpClientWithProxySettings(setting.Proxy, setting)
	if err != nil {
		return 0, fmt.Errorf("create http client failed: %w", err)
	}

	// 发送请求
	resp, err := client.Do(req)
	if err != nil {
		return 0, fmt.Errorf("request failed: %w", err)
	}
	defer resp.Body.Close()

	// 计算响应时间
	tok := time.Now()
	responseTime := tok.Sub(tik).Milliseconds()

	// 检查状态码
	if resp.StatusCode != http.StatusOK {
		body, _ := io.ReadAll(io.LimitReader(resp.Body, 1024))
		return responseTime, &lightweightStatusError{StatusCode: resp.StatusCode, Body: string(body)}
	}

	// 验证响应格式
	var result map[string]interface{}
	decoder := json.NewDecoder(resp.Body)
	if err := decoder.Decode(&result); err != nil {
		return responseTime, fmt.Errorf("invalid JSON response: %w", err)
	}

	// 检查响应中是否包含模型数据
	// 兼容两种常见格式：{"data": [...]} 或 {"models": [...]}
	hasData := false
	if data, ok := result["data"].([]interface{}); ok && len(data) > 0 {
		hasData = true
	} else if models, ok := result["models"].([]interface{}); ok && len(models) > 0 {
		hasData = true
	} else if object, ok := result["object"].(string); ok && object == "list" {
		// OpenAI 标准格式：{"object": "list", "data": [...]}
		hasData = true
	}

	if !hasData {
		return responseTime, fmt.Errorf("empty models list or invalid format")
	}

	return responseTime, nil
}

// PerformLightweightChannelTest 对单个渠道执行轻量级测试并更新数据库
func PerformLightweightChannelTest(ctx context.Context, channelID int) error {
	channel, err := model.GetChannelById(channelID, true)
	if err != nil {
		return fmt.Errorf("get channel failed: %w", err)
	}

	responseTime, err := TestChannelLightweight(ctx, channel)

	if err != nil {
		// 测试失败，设置 response_time 为 0
		ch, _ := model.GetChannelById(channelID, false)
		if ch != nil {
			ch.UpdateResponseTime(0)
		}
		return err
	}

	// 测试成功，更新响应时间
	ch, _ := model.GetChannelById(channelID, false)
	if ch != nil {
		ch.UpdateResponseTime(responseTime)
	}

	return nil
}

// BatchLightweightChannelTest 批量执行轻量级测试
func BatchLightweightChannelTest(ctx context.Context, channels []*model.Channel) map[int]error {
	results := make(map[int]error)

	for _, channel := range channels {
		err := PerformLightweightChannelTest(ctx, channel.Id)
		if err != nil {
			results[channel.Id] = err
		}
	}

	return results
}
