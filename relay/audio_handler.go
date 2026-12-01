package relay

import (
	"errors"
	"fmt"
	"net/http"
	"strconv"
	"strings"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/relay/channel/silievo"
	relaycommon "github.com/QuantumNous/new-api/relay/common"
	"github.com/QuantumNous/new-api/relay/endpointmap"
	"github.com/QuantumNous/new-api/relay/helper"
	"github.com/QuantumNous/new-api/relaykit/dto"
	"github.com/QuantumNous/new-api/relaykit/types"
	"github.com/QuantumNous/new-api/service"

	"github.com/gin-gonic/gin"
)

func AudioHelper(c *gin.Context, info *relaycommon.RelayInfo) (newAPIError *types.NewAPIError) {
	info.InitChannelMeta(c)

	audioReq, ok := info.Request.(*dto.AudioRequest)
	if !ok {
		return types.NewError(errors.New("invalid request type"), types.ErrorCodeInvalidRequest, types.ErrOptionWithSkipRetry())
	}

	request, err := common.DeepCopy(audioReq)
	if err != nil {
		return types.NewError(fmt.Errorf("failed to copy request to AudioRequest: %w", err), types.ErrorCodeInvalidRequest, types.ErrOptionWithSkipRetry())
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
	// 映射表：命中则仅改出站端点，body/响应不动（endpoint-only，流式安全）。
	resolved, _ := endpointmap.Resolve(c.Request.Context(), string(info.RelayFormat), info.ChannelType, request.Model)
	if resolved != nil {
		info.RequestURLPath = resolved.Endpoint
	}

	ioReader, err := adaptor.ConvertAudioRequest(c, info, *request)
	if err != nil {
		return types.NewError(err, types.ErrorCodeConvertRequestFailed, types.ErrOptionWithSkipRetry())
	}

	resp, err := adaptor.DoRequest(c, info, ioReader)
	if err != nil {
		return types.NewOpenAIError(err, types.ErrorCodeDoRequestFailed, http.StatusInternalServerError)
	}
	statusCodeMappingStr := c.GetString("status_code_mapping")

	var httpResp *http.Response
	if resp != nil {
		var ok bool
		httpResp, ok = resp.(*http.Response)
		if !ok {
			return types.NewError(fmt.Errorf("unexpected response type: %T", resp), types.ErrorCodeInvalidRequest, types.ErrOptionWithSkipRetry())
		}
		if httpResp.StatusCode != http.StatusOK {
			newAPIError = service.RelayErrorHandler(c.Request.Context(), httpResp, false)
			// reset status code 重置状态码
			service.ResetStatusCode(newAPIError, statusCodeMappingStr)
			return newAPIError
		}
	}

	usage, newAPIError := adaptor.DoResponse(c, httpResp, info)
	if newAPIError != nil {
		// reset status code 重置状态码
		service.ResetStatusCode(newAPIError, statusCodeMappingStr)
		return newAPIError
	}
	if info.ApiType == constant.APITypeSiliEvo && silievo.IsAsyncModel(request.Model) {
		task, err := persistSiliEvoAsyncTask(c, info)
		if err != nil {
			return types.NewError(err, types.ErrorCodeUpdateDataError, types.ErrOptionWithStatusCode(http.StatusInternalServerError))
		}
		response, err := common.Marshal(map[string]any{
			"id":      task.TaskID,
			"object":  "audio.transcription",
			"created": task.SubmitTime,
			"model":   info.OriginModelName,
			"status":  "PENDING",
		})
		if err != nil {
			return types.NewError(err, types.ErrorCodeUpdateDataError, types.ErrOptionWithStatusCode(http.StatusInternalServerError))
		}
		c.Data(http.StatusOK, "application/json; charset=utf-8", response)
		return nil
	}
	audioUsage, ok := usage.(*dto.Usage)
	if !ok || audioUsage == nil {
		return types.NewError(fmt.Errorf("unexpected audio usage type: %T", usage), types.ErrorCodeBadResponse, types.ErrOptionWithSkipRetry())
	}
	if audioUsage.CompletionTokenDetails.AudioTokens > 0 || audioUsage.PromptTokensDetails.AudioTokens > 0 {
		service.PostAudioConsumeQuota(c, info, audioUsage, nil)
	} else {
		service.PostTextConsumeQuota(c, info, audioUsage, nil)
	}

	return nil
}

func persistSiliEvoAsyncTask(c *gin.Context, info *relaycommon.RelayInfo) (*model.Task, error) {
	submit, ok := silievo.AsyncSubmitFromContext(c)
	if !ok || strings.TrimSpace(submit.Response.ID) == "" {
		return nil, errors.New("SiliEvo async response does not contain task id")
	}
	task := model.InitTask(constant.TaskPlatform(strconv.Itoa(constant.ChannelTypeSiliEvo)), info)
	task.Action = "audio_transcription"
	// Keep the generated public task ID separate from the provider task ID.
	// The latter is stored privately and is only used for upstream polling.
	task.Status = model.TaskStatusQueued
	task.PrivateData.UpstreamTaskID = submit.Response.ID
	task.PrivateData.BillingSource = info.BillingSource
	task.PrivateData.SubscriptionId = info.SubscriptionId
	task.PrivateData.TokenId = info.TokenId
	task.PrivateData.NodeName = common.NodeName
	task.PrivateData.BillingContext = &model.TaskBillingContext{
		ModelPrice:           info.PriceData.ModelPrice,
		GroupRatio:           info.PriceData.GroupRatioInfo.GroupRatio,
		OriginalGroupRatio:   info.PriceData.GroupRatioInfo.OriginalGroupRatio,
		ModelRatio:           info.PriceData.ModelRatio,
		OtherRatios:          info.PriceData.OtherRatios(),
		OriginModelName:      info.OriginModelName,
		PerCallBilling:       false,
		TieredSnapshot:       info.TieredBillingSnapshot,
		BillingRequestInput:  info.BillingRequestInput,
		AudioUnits:           info.GetEstimatePromptTokens(),
		AudioDurationSeconds: c.GetFloat64("silievo_audio_duration_seconds"),
	}
	task.Quota = info.FinalPreConsumedQuota
	if info.Billing != nil {
		task.Quota = info.Billing.GetPreConsumedQuota()
	}
	task.SetData(submit.Raw)
	if err := task.Insert(); err != nil {
		return nil, err
	}
	return task, nil
}
