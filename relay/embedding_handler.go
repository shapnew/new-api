package relay

import (
	"fmt"
	"io"
	"net/http"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/logger"
	"github.com/QuantumNous/new-api/relay/channel/dashscope"
	relaycommon "github.com/QuantumNous/new-api/relay/common"
	"github.com/QuantumNous/new-api/relay/endpointmap"
	"github.com/QuantumNous/new-api/relay/helper"
	"github.com/QuantumNous/new-api/relay/requestplugin"
	"github.com/QuantumNous/new-api/relaykit/dto"
	"github.com/QuantumNous/new-api/relaykit/types"
	"github.com/QuantumNous/new-api/service"

	"github.com/gin-gonic/gin"
)

func EmbeddingHelper(c *gin.Context, info *relaycommon.RelayInfo) (newAPIError *types.NewAPIError) {
	info.InitChannelMeta(c)

	embeddingReq, ok := info.Request.(*dto.EmbeddingRequest)
	if !ok {
		return types.NewErrorWithStatusCode(fmt.Errorf("invalid request type, expected *dto.EmbeddingRequest, got %T", info.Request), types.ErrorCodeInvalidRequest, http.StatusBadRequest, types.ErrOptionWithSkipRetry())
	}

	request, err := common.DeepCopy(embeddingReq)
	if err != nil {
		return types.NewError(fmt.Errorf("failed to copy request to EmbeddingRequest: %w", err), types.ErrorCodeInvalidRequest, types.ErrOptionWithSkipRetry())
	}

	err = helper.ModelMappedHelper(c, info, request)
	if err != nil {
		return types.NewError(err, types.ErrorCodeChannelModelMappedError, types.ErrOptionWithSkipRetry())
	}

	adaptor := GetAdaptor(info.ApiType)
	if adaptor == nil {
		return types.NewError(fmt.Errorf("invalid api type: %d", info.ApiType), types.ErrorCodeInvalidApiType, types.ErrOptionWithSkipRetry())
	}
	adaptor.Init(info)

	// 可配置的「模型 → 端点/格式」映射表：命中则表优先；未命中/关闭走原有逻辑（零回归）
	var resolved *endpointmap.Resolved
	if !info.IsStream {
		resolved, _ = endpointmap.Resolve(c.Request.Context(), string(info.RelayFormat), info.ChannelType, request.Model)
	}

	// Dashscope: convert request format + change endpoint path
	isDashscope := info.EmbedFormat == "dashscope"
	var jsonData []byte

	if resolved != nil {
		reqBody, err := common.Marshal(request)
		if err != nil {
			return types.NewError(err, types.ErrorCodeConvertRequestFailed, types.ErrOptionWithSkipRetry())
		}
		convertFn := resolved.RequestConverter
		if convertFn == nil {
			convertFn = func(body []byte, _ string) ([]byte, string, error) { return body, "", nil }
		}
		converted, endpointOverride, err := convertFn(reqBody, request.Model)
		if err != nil {
			return types.NewError(err, types.ErrorCodeConvertRequestFailed, types.ErrOptionWithSkipRetry())
		}
		// 表里的 endpoint 非空则以表为准；留空才委托给内容感知型转换器
		if resolved.Endpoint != "" {
			info.RequestURLPath = resolved.Endpoint
		} else if endpointOverride != "" {
			info.RequestURLPath = endpointOverride
		}
		jsonData = converted
	} else if isDashscope {
		reqBody, err := common.Marshal(request)
		if err != nil {
			return types.NewError(err, types.ErrorCodeConvertRequestFailed, types.ErrOptionWithSkipRetry())
		}
		converted, endpoint, err := dashscope.ConvertRequest(reqBody)
		if err != nil {
			return types.NewError(err, types.ErrorCodeConvertRequestFailed, types.ErrOptionWithSkipRetry())
		}
		logger.LogDebug(c, "dashscope embedding: base_url=%s endpoint=%s", info.ChannelBaseUrl, endpoint)
		info.RequestURLPath = endpoint
		jsonData = converted
	} else {
		convertedRequest, err := adaptor.ConvertEmbeddingRequest(c, info, *request)
		if err != nil {
			return types.NewError(err, types.ErrorCodeConvertRequestFailed, types.ErrOptionWithSkipRetry())
		}
		relaycommon.AppendRequestConversionFromRequest(info, convertedRequest)
		jsonData, err = common.Marshal(convertedRequest)
		if err != nil {
			return types.NewError(err, types.ErrorCodeConvertRequestFailed, types.ErrOptionWithSkipRetry())
		}
	}

	if jsonData, newAPIError = requestplugin.Outbound(c, info, jsonData); newAPIError != nil {
		return newAPIError
	}
	if len(info.ParamOverride) > 0 {
		jsonData, err = relaycommon.ApplyParamOverrideWithRelayInfo(jsonData, info)
		if err != nil {
			return newAPIErrorFromParamOverride(err)
		}
	}
	if newAPIError = requestplugin.Egress(c, info, jsonData); newAPIError != nil {
		return newAPIError
	}

	logger.LogDebug(c, "converted embedding request body: %s", jsonData)
	body, closer, err := relaycommon.NewOutboundJSONBody(jsonData)
	if err != nil {
		return types.NewError(err, types.ErrorCodeConvertRequestFailed, types.ErrOptionWithSkipRetry())
	}
	defer closer.Close()
	jsonData = nil
	var requestBody io.Reader = body
	statusCodeMappingStr := c.GetString("status_code_mapping")
	resp, err := adaptor.DoRequest(c, info, requestBody)
	if err != nil {
		return types.NewOpenAIError(err, types.ErrorCodeDoRequestFailed, http.StatusInternalServerError)
	}

	var httpResp *http.Response
	if resp != nil {
		var ok bool
		httpResp, ok = resp.(*http.Response)
		if !ok {
			return types.NewError(fmt.Errorf("unexpected response type from adaptor: %T", resp), types.ErrorCodeInvalidRequest, types.ErrOptionWithSkipRetry())
		}
		if httpResp.StatusCode != http.StatusOK {
			newAPIError = service.RelayErrorHandler(c.Request.Context(), httpResp, false)
			service.ResetStatusCode(newAPIError, statusCodeMappingStr)
			return newAPIError
		}
	}

	// 映射表命中且配置了响应转换器：字节级转换后写回客户端。
	// 表优先于渠道 embed_format，避免请求/响应两侧使用不同转换来源。
	if resolved != nil && resolved.ResponseConverter != nil {
		return handleConvertedEmbeddingResponse(c, httpResp, info, request, resolved)
	}

	// Dashscope: convert response format, bypass adaptor.DoResponse
	if isDashscope {
		return handleDashscopeEmbeddingResponse(c, httpResp, info, request.Model)
	}

	usage, newAPIError := adaptor.DoResponse(c, httpResp, info)
	if newAPIError != nil {
		service.ResetStatusCode(newAPIError, statusCodeMappingStr)
		return newAPIError
	}
	service.PostTextConsumeQuota(c, info, usage.(*dto.Usage), nil)
	return nil
}

// handleDashscopeEmbeddingResponse reads the Dashscope response, converts it
// to OpenAI format, writes it to the client, and returns usage for billing.
func handleDashscopeEmbeddingResponse(c *gin.Context, resp *http.Response, info *relaycommon.RelayInfo, model string) *types.NewAPIError {
	defer resp.Body.Close()
	responseBody, err := io.ReadAll(resp.Body)

	converted, err := dashscope.ConvertResponse(responseBody, model)
	if err != nil {
		return types.NewError(err, types.ErrorCodeBadResponseBody)
	}

	writeConvertedEmbeddingResponse(c, converted)

	usage := parseConvertedUsage(converted)
	service.PostTextConsumeQuota(c, info, usage, nil)
	return nil
}

// handleConvertedEmbeddingResponse is the endpointmap counterpart of
// handleDashscopeEmbeddingResponse, driven by the rule's response converter.
func handleConvertedEmbeddingResponse(c *gin.Context, resp *http.Response, info *relaycommon.RelayInfo, request *dto.EmbeddingRequest, resolved *endpointmap.Resolved) *types.NewAPIError {
	defer resp.Body.Close()
	responseBody, err := io.ReadAll(resp.Body)

	converted, err := resolved.ResponseConverter(responseBody, request.Model)
	if err != nil {
		return types.NewError(err, types.ErrorCodeBadResponseBody)
	}

	writeConvertedEmbeddingResponse(c, converted)

	usage := parseConvertedUsage(converted)
	if usage.PromptTokens == 0 && usage.TotalTokens == 0 {
		// 计费兜底：转换器契约要求转换后响应必须含合法 usage，缺失时按输入估算扣费，
		// 绝不静默 0 扣费。大声记录便于管理员发现配错的表。
		logger.LogError(c.Request.Context(), fmt.Sprintf(
			"endpointmap: rule %q (model %s) response converter produced no usage, billing by estimated input tokens", resolved.RuleName, request.Model))
		usage.PromptTokens = service.CountTokenInput(request.Input, request.Model)
		usage.TotalTokens = usage.PromptTokens
	}
	service.PostTextConsumeQuota(c, info, usage, nil)
	return nil
}

func writeConvertedEmbeddingResponse(c *gin.Context, converted []byte) {
	c.Writer.Header().Set("Content-Type", "application/json")
	c.Writer.WriteHeader(http.StatusOK)
	_, _ = c.Writer.Write(converted)
}

func parseConvertedUsage(converted []byte) *dto.Usage {
	var usageResp struct {
		Usage dto.Usage `json:"usage"`
	}
	if err := common.Unmarshal(converted, &usageResp); err != nil {
		return &dto.Usage{}
	}
	return &usageResp.Usage
}
