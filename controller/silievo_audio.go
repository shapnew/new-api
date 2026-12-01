package controller

import (
	"fmt"
	"math"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/pkg/billingexpr"
	"github.com/QuantumNous/new-api/relay/channel/silievo"
	"github.com/QuantumNous/new-api/service"

	"github.com/gin-gonic/gin"
)

type silievoTaskResponse struct {
	ID       string  `json:"id"`
	Object   string  `json:"object"`
	Created  int64   `json:"created"`
	Model    string  `json:"model"`
	Status   string  `json:"status"`
	Duration float64 `json:"duration,omitempty"`
	Text     string  `json:"text,omitempty"`
	Error    any     `json:"error,omitempty"`
}

// GetSiliEvoTranscriptionTask queries an async SiliEvo task owned by the
// authenticated token, then settles its reservation exactly once on a terminal
// upstream status.
func GetSiliEvoTranscriptionTask(c *gin.Context) {
	taskID := strings.TrimSpace(c.Param("task_id"))
	task, exists, err := model.GetByTaskId(c.GetInt("id"), taskID)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": gin.H{"message": "failed to load transcription task"}})
		return
	}
	if !exists || task.Platform != constant.TaskPlatform(fmt.Sprintf("%d", constant.ChannelTypeSiliEvo)) || task.Action != "audio_transcription" {
		c.JSON(http.StatusNotFound, gin.H{"error": gin.H{"message": "transcription task not found"}})
		return
	}

	if task.Status == model.TaskStatusSuccess || task.Status == model.TaskStatusFailure {
		if len(task.Data) > 0 {
			c.Data(http.StatusOK, "application/json; charset=utf-8", task.Data)
			return
		}
		c.JSON(http.StatusOK, silievoTaskResponse{ID: task.TaskID, Object: "audio.transcription", Model: taskModelName(task), Status: mapTaskStatus(task.Status), Created: task.SubmitTime})
		return
	}

	channel, err := model.GetChannelById(task.ChannelId, true)
	if err != nil || channel == nil || channel.Type != constant.ChannelTypeSiliEvo {
		c.JSON(http.StatusBadGateway, gin.H{"error": gin.H{"message": "SiliEvo channel is unavailable"}})
		return
	}
	baseURL := "https://api.numspirit.com"
	if channel.BaseURL != nil && strings.TrimSpace(*channel.BaseURL) != "" {
		baseURL = strings.TrimRight(strings.TrimSpace(*channel.BaseURL), "/")
	}
	endpoint := baseURL + silievo.TranscriptionsEndpoint + "/" + url.PathEscape(task.GetUpstreamTaskID())
	request, err := http.NewRequestWithContext(c.Request.Context(), http.MethodGet, endpoint, nil)
	if err != nil {
		c.JSON(http.StatusBadGateway, gin.H{"error": gin.H{"message": "failed to create upstream request"}})
		return
	}
	request.Header.Set("Authorization", "Bearer "+channel.Key)
	request.Header.Set("Accept", "application/json")
	response, err := service.GetSSRFProtectedHTTPClient().Do(request)
	if err != nil {
		c.JSON(http.StatusBadGateway, gin.H{"error": gin.H{"message": err.Error()}})
		return
	}
	defer service.CloseResponseBodyGracefully(response)
	if response.StatusCode < 200 || response.StatusCode >= 300 {
		c.JSON(http.StatusBadGateway, gin.H{"error": gin.H{"message": fmt.Sprintf("SiliEvo task query returned status %d", response.StatusCode)}})
		return
	}
	var result silievoTaskResponse
	if err := common.DecodeJson(response.Body, &result); err != nil {
		c.JSON(http.StatusBadGateway, gin.H{"error": gin.H{"message": "invalid SiliEvo task response"}})
		return
	}
	if result.ID == "" {
		result.ID = task.TaskID
	}
	if result.Object == "" {
		result.Object = "audio.transcription"
	}
	if result.Created == 0 {
		result.Created = task.SubmitTime
	}
	if result.Model == "" {
		result.Model = taskModelName(task)
	}

	oldStatus := task.Status
	task.Status = silievoTaskStatus(result.Status)
	task.Data, _ = common.Marshal(result)
	if task.Status == model.TaskStatusSuccess || task.Status == model.TaskStatusFailure {
		task.Progress = "100%"
		task.FinishTime = time.Now().Unix()
		if task.Status == model.TaskStatusFailure {
			task.FailReason = fmt.Sprintf("SiliEvo transcription %s", strings.ToUpper(result.Status))
		}
	}
	won, err := task.UpdateWithStatus(oldStatus)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": gin.H{"message": "failed to persist transcription task"}})
		return
	}
	if won && task.Status == model.TaskStatusSuccess {
		settleSiliEvoAudioTask(c, task, result.Duration)
	} else if won && task.Status == model.TaskStatusFailure {
		service.RefundTaskQuota(c.Request.Context(), task, task.FailReason)
	}
	c.JSON(http.StatusOK, result)
}

func settleSiliEvoAudioTask(c *gin.Context, task *model.Task, duration float64) {
	if math.IsNaN(duration) || math.IsInf(duration, 0) || duration <= 0 {
		if task.PrivateData.BillingContext == nil || task.PrivateData.BillingContext.AudioUnits <= 0 {
			return
		}
		duration = float64(task.PrivateData.BillingContext.AudioUnits) * 60 / 1000
	}
	if duration > 12*60*60 {
		duration = 12 * 60 * 60
	}
	units := common.QuotaRound(math.Ceil(duration) / 60 * 1000)
	if bc := task.PrivateData.BillingContext; bc != nil {
		bc.AudioDurationSeconds = duration
		bc.AudioUnits = units
		if bc.TieredSnapshot != nil {
			params := billingexpr.TokenParams{AI: float64(units), Len: float64(units)}
			requestInput := billingexpr.RequestInput{}
			if bc.BillingRequestInput != nil {
				requestInput = *bc.BillingRequestInput
			}
			if result, err := billingexpr.ComputeTieredQuotaWithRequest(bc.TieredSnapshot, params, requestInput); err == nil {
				service.RecalculateTaskQuota(c.Request.Context(), task, result.ActualQuotaAfterGroup, common.NewMessage("SiliEvo ASR settled by actual duration"), result.Clamp)
				return
			}
		}
	}
	service.RecalculateTaskQuotaByTokens(c.Request.Context(), task, units)
}

func silievoTaskStatus(status string) model.TaskStatus {
	switch strings.ToUpper(strings.TrimSpace(status)) {
	case "SUCCEEDED":
		return model.TaskStatusSuccess
	case "FAILED", "TIMEOUT":
		return model.TaskStatusFailure
	case "PROCESSING":
		return model.TaskStatusInProgress
	default:
		return model.TaskStatusQueued
	}
}

func mapTaskStatus(status model.TaskStatus) string {
	switch status {
	case model.TaskStatusSuccess:
		return "SUCCEEDED"
	case model.TaskStatusFailure:
		return "FAILED"
	case model.TaskStatusInProgress:
		return "PROCESSING"
	default:
		return "PENDING"
	}
}

func taskModelName(task *model.Task) string {
	if task.PrivateData.BillingContext != nil && task.PrivateData.BillingContext.OriginModelName != "" {
		return task.PrivateData.BillingContext.OriginModelName
	}
	return task.Properties.OriginModelName
}
