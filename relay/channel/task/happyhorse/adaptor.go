package happyhorse

import (
	"bytes"
	"fmt"
	"io"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	taskdto "github.com/QuantumNous/new-api/dto"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/relay/channel"
	taskcommon "github.com/QuantumNous/new-api/relay/channel/task/taskcommon"
	relaycommon "github.com/QuantumNous/new-api/relay/common"
	"github.com/QuantumNous/new-api/relaykit/dto"
	"github.com/QuantumNous/new-api/service"

	"github.com/gin-gonic/gin"
	"github.com/pkg/errors"
)

// TaskAdaptor HappyHorse 视频生成适配器
type TaskAdaptor struct {
	taskcommon.BaseBilling
	ChannelType int
	apiKey      string
	baseURL     string
}

func (a *TaskAdaptor) Init(info *relaycommon.RelayInfo) {
	a.ChannelType = info.ChannelType
	a.baseURL = info.ChannelBaseUrl
	a.apiKey = info.ApiKey
}

func (a *TaskAdaptor) ValidateRequestAndSetAction(c *gin.Context, info *relaycommon.RelayInfo) *taskdto.TaskError {
	return relaycommon.ValidateBasicTaskRequest(c, info, constant.TaskActionGenerate)
}

// ValidateBillingRequest checks resolution inputs before quota reservation.
// The upstream model is used here because model mapping is already complete
// when RelayTaskSubmit invokes this hook.
func (a *TaskAdaptor) ValidateBillingRequest(c *gin.Context, info *relaycommon.RelayInfo) error {
	taskReq, err := relaycommon.GetTaskRequest(c)
	if err != nil {
		return err
	}

	modelName := taskReq.Model
	if info != nil && info.IsModelMapped && info.UpstreamModelName != "" {
		modelName = info.UpstreamModelName
	}
	baseModel, _, err := resolveResolution(taskReq, modelName)
	if err != nil {
		return err
	}
	_, err = buildVideoMedia(taskReq, baseModel)
	return err
}

func (a *TaskAdaptor) BuildRequestURL(info *relaycommon.RelayInfo) (string, error) {
	return fmt.Sprintf("%s%s", a.baseURL, TextToVideoEndpoint), nil
}

func (a *TaskAdaptor) BuildRequestHeader(c *gin.Context, req *http.Request, info *relaycommon.RelayInfo) error {
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Accept", "application/json")
	req.Header.Set("Authorization", "Bearer "+a.apiKey)
	return nil
}

func (a *TaskAdaptor) BuildRequestBody(c *gin.Context, info *relaycommon.RelayInfo) (io.Reader, error) {
	taskReq, err := relaycommon.GetTaskRequest(c)
	if err != nil {
		return nil, err
	}

	upstreamModel := taskReq.Model
	if info.IsModelMapped {
		upstreamModel = info.UpstreamModelName
	}

	baseModel, billedResolution, err := resolveResolution(taskReq, upstreamModel)
	if err != nil {
		return nil, err
	}
	media, err := buildVideoMedia(taskReq, baseModel)
	if err != nil {
		return nil, err
	}

	videoReq := VideoRequest{
		Model:  baseModel,
		Prompt: taskReq.Prompt,
	}

	// 从 metadata 中提取额外参数
	if taskReq.Metadata != nil {
		if v, ok := taskReq.Metadata["ratio"].(string); ok {
			// Only allow common ratio formats
			if v == "16:9" || v == "9:16" || v == "1:1" {
				videoReq.Ratio = v
			}
		}
	}

	videoReq.Resolution = billedResolution

	// duration
	if taskReq.Duration > 0 {
		videoReq.Duration = taskReq.Duration
	} else if sec, _ := strconv.Atoi(taskReq.Seconds); sec > 0 {
		videoReq.Duration = sec
	} else {
		videoReq.Duration = DefaultDuration
	}

	// 默认值
	if videoReq.Resolution == "" {
		videoReq.Resolution = Resolution720P
	}
	if videoReq.Ratio == "" {
		videoReq.Ratio = "16:9"
	}

	videoReq.Media = media

	data, err := common.Marshal(videoReq)
	if err != nil {
		return nil, err
	}

	return bytes.NewReader(data), nil
}

func (a *TaskAdaptor) DoRequest(c *gin.Context, info *relaycommon.RelayInfo, requestBody io.Reader) (*http.Response, error) {
	return channel.DoTaskApiRequest(a, c, info, requestBody)
}

func (a *TaskAdaptor) DoResponse(c *gin.Context, resp *http.Response, info *relaycommon.RelayInfo) (taskID string, taskData []byte, taskErr *taskdto.TaskError) {
	// P0-4: Ensure body is closed on all return paths to prevent leak
	defer func() { _ = resp.Body.Close() }()

	responseBody, err := io.ReadAll(resp.Body)
	if err != nil {
		taskErr = service.TaskErrorWrapper(err, "read_response_body_failed", http.StatusInternalServerError)
		return
	}

	var sResp VideoResponse
	if err := common.Unmarshal(responseBody, &sResp); err != nil {
		taskErr = service.TaskErrorWrapper(errors.Wrapf(err, "body: %s", responseBody), "unmarshal_response_body_failed", http.StatusInternalServerError)
		return
	}

	upstreamTaskID := sResp.ID
	if sResp.Data != nil {
		if sResp.Data.TaskID != "" {
			upstreamTaskID = sResp.Data.TaskID
		} else if sResp.Data.ID != "" {
			upstreamTaskID = sResp.Data.ID
		}
	}
	if upstreamTaskID == "" {
		taskErr = service.TaskErrorWrapper(fmt.Errorf("task_id is empty, body: %s", responseBody), "invalid_response", http.StatusInternalServerError)
		return
	}

	ov := dto.NewOpenAIVideo()
	ov.ID = info.PublicTaskID
	ov.TaskID = info.PublicTaskID
	ov.CreatedAt = time.Now().Unix()
	ov.Model = info.OriginModelName
	ov.Status = "pending"

	c.JSON(http.StatusOK, ov)
	return upstreamTaskID, responseBody, nil
}

// EstimateBilling 根据用户请求参数计算 OtherRatios（时长、分辨率）。
func (a *TaskAdaptor) EstimateBilling(c *gin.Context, info *relaycommon.RelayInfo) map[string]float64 {
	taskReq, err := relaycommon.GetTaskRequest(c)
	if err != nil {
		return nil
	}

	// P0-2: Use same duration resolution logic as BuildRequestBody
	seconds := taskReq.Duration
	if seconds <= 0 {
		if sec, _ := strconv.Atoi(taskReq.Seconds); sec > 0 {
			seconds = sec
		} else {
			seconds = DefaultDuration
		}
	}

	otherRatios := map[string]float64{
		"seconds": float64(min(seconds, relaycommon.MaxTaskDurationSeconds)),
	}

	upstreamModel := taskReq.Model
	if info != nil && info.IsModelMapped && info.UpstreamModelName != "" {
		upstreamModel = info.UpstreamModelName
	}
	if _, resolution, err := resolveResolution(taskReq, upstreamModel); err == nil {
		if ratio, ok := ResolutionRatios[resolution]; ok {
			otherRatios["resolution"] = ratio
		}
	}

	return otherRatios
}

// resolveResolution keeps the model suffix and request metadata in one billing
// contract. A suffixed model fixes its resolution tier; an unsuffixed model
// may choose a valid resolution explicitly and is billed at that tier.
func resolveResolution(taskReq relaycommon.TaskSubmitReq, modelName string) (baseModel, resolution string, err error) {
	baseModel, suffixResolution := common.SplitModelResolution(modelName)
	if suffixResolution != "" {
		suffixResolution = strings.ToUpper(suffixResolution)
		if _, ok := ResolutionRatios[suffixResolution]; !ok {
			return "", "", fmt.Errorf("unsupported resolution suffix %q", suffixResolution)
		}
	}

	metadataResolution := ""
	if taskReq.Metadata != nil {
		if raw, exists := taskReq.Metadata["resolution"]; exists {
			value, ok := raw.(string)
			if !ok {
				return "", "", fmt.Errorf("metadata.resolution must be a string")
			}
			metadataResolution = strings.ToUpper(strings.TrimSpace(value))
			if _, ok := ResolutionRatios[metadataResolution]; !ok {
				return "", "", fmt.Errorf("unsupported resolution %q", value)
			}
		}
	}

	if suffixResolution != "" && metadataResolution != "" && suffixResolution != metadataResolution {
		return "", "", fmt.Errorf("resolution %q conflicts with billing tier %q inferred from model name", metadataResolution, suffixResolution)
	}

	resolution = suffixResolution
	if resolution == "" {
		resolution = metadataResolution
	}
	if resolution == "" {
		resolution = Resolution720P
	}
	return baseModel, resolution, nil
}

func buildVideoMedia(taskReq relaycommon.TaskSubmitReq, modelName string) ([]MediaItem, error) {
	modelMode := getVideoModelMode(modelName)
	if modelMode == "t2v" {
		return nil, nil
	}

	images := make([]string, 0, len(taskReq.Images)+1)
	if image := strings.TrimSpace(taskReq.Image); image != "" {
		images = append(images, image)
	}
	for _, image := range taskReq.Images {
		if image = strings.TrimSpace(image); image != "" {
			images = append(images, image)
		}
	}

	media := make([]MediaItem, 0, len(images)+2)
	switch modelMode {
	case "i2v":
		if len(images) > 2 {
			return nil, fmt.Errorf("i2v supports at most a first frame and a last frame")
		}
		for index, image := range images {
			mediaType := "first_frame"
			if index == 1 {
				mediaType = "last_frame"
			}
			media = append(media, MediaItem{Type: mediaType, URL: image})
		}
	case "r2v":
		for _, image := range images {
			media = append(media, MediaItem{Type: "reference_image", URL: image})
		}
	}

	if taskReq.Metadata != nil {
		if rawMedia, ok := taskReq.Metadata["media"]; ok {
			data, err := common.Marshal(rawMedia)
			if err != nil {
				return nil, fmt.Errorf("metadata.media is invalid: %w", err)
			}
			var metadataMedia []MediaItem
			if err := common.Unmarshal(data, &metadataMedia); err != nil {
				return nil, fmt.Errorf("metadata.media must be an array of media items: %w", err)
			}
			for _, item := range metadataMedia {
				item.Type = strings.TrimSpace(item.Type)
				item.URL = strings.TrimSpace(item.URL)
				if item.Type == "" || item.URL == "" {
					return nil, fmt.Errorf("metadata.media items require type and url")
				}
				media = append(media, item)
			}
		}
	}

	switch modelMode {
	case "i2v":
		for _, item := range media {
			if item.Type == "first_frame" || item.Type == "first_clip" {
				return media, nil
			}
		}
		return nil, fmt.Errorf("i2v requires a first frame image or input video")
	case "r2v":
		referenceCount := 0
		for _, item := range media {
			if item.Type == "reference_image" || item.Type == "reference_video" {
				referenceCount++
			}
		}
		if referenceCount == 0 {
			return nil, fmt.Errorf("r2v requires at least one reference image or video")
		}
		if referenceCount > MaxReferenceMedia {
			return nil, fmt.Errorf("r2v supports at most %d reference media items", MaxReferenceMedia)
		}
		return media, nil
	default:
		return media, nil
	}
}

func getVideoModelMode(modelName string) string {
	modelName = strings.ToLower(modelName)
	switch {
	case strings.Contains(modelName, "-i2v"):
		return "i2v"
	case strings.Contains(modelName, "-r2v"):
		return "r2v"
	case strings.Contains(modelName, "-t2v"):
		return "t2v"
	default:
		return ""
	}
}

func (a *TaskAdaptor) FetchTask(baseUrl, key string, body map[string]any, proxy string) (*http.Response, error) {
	taskID, ok := body["task_id"].(string)
	if !ok || strings.TrimSpace(taskID) == "" {
		taskID, ok = body["id"].(string)
	}
	if !ok || strings.TrimSpace(taskID) == "" {
		return nil, fmt.Errorf("invalid task_id")
	}

	modelName, _ := body["model"].(string)
	uri := fmt.Sprintf("%s%s/%s", baseUrl, QueryTaskEndpoint, taskID)
	if modelName != "" {
		uri = fmt.Sprintf("%s?model=%s", uri, modelName)
	}

	req, err := http.NewRequest(http.MethodGet, uri, nil)
	if err != nil {
		return nil, err
	}

	req.Header.Set("Accept", "application/json")
	req.Header.Set("Authorization", "Bearer "+key)

	client, err := service.GetHttpClientWithProxy(proxy)
	if err != nil {
		return nil, fmt.Errorf("new proxy http client failed: %w", err)
	}
	return client.Do(req)
}

func (a *TaskAdaptor) GetModelList() []string {
	return ModelList
}

func (a *TaskAdaptor) GetChannelName() string {
	return ChannelName
}

func (a *TaskAdaptor) ParseTaskResult(respBody []byte) (*relaycommon.TaskInfo, error) {
	var resp QueryTaskResponse
	if err := common.Unmarshal(respBody, &resp); err != nil {
		return nil, errors.Wrap(err, "unmarshal task result failed")
	}

	taskResult := relaycommon.TaskInfo{
		Code: 0,
	}

	status := strings.ToLower(strings.TrimSpace(resp.Status))
	switch status {
	case "pending", "queued":
		taskResult.Status = model.TaskStatusQueued
		taskResult.Progress = "10%"
	case "running", "in_progress", "processing":
		taskResult.Status = model.TaskStatusInProgress
		taskResult.Progress = "50%"
	case "succeeded", "completed", "success":
		taskResult.Status = model.TaskStatusSuccess
		taskResult.Progress = "100%"
		if len(resp.Data) > 0 {
			var dataItem struct {
				URL string `json:"url"`
			}
			if err := common.Unmarshal(resp.Data[0], &dataItem); err == nil && dataItem.URL != "" {
				taskResult.Url = dataItem.URL
			}
		}
	case "failed", "failure", "error":
		taskResult.Status = model.TaskStatusFailure
		taskResult.Progress = "100%"
		if resp.Error != nil {
			taskResult.Reason = resp.Error.Message
		} else {
			taskResult.Reason = "task failed"
		}
	default:
		taskResult.Status = model.TaskStatusInProgress
		taskResult.Progress = "30%"
	}

	return &taskResult, nil
}

func (a *TaskAdaptor) ConvertToOpenAIVideo(originTask *model.Task) ([]byte, error) {
	var resp QueryTaskResponse
	if err := common.Unmarshal(originTask.Data, &resp); err != nil {
		ov := dto.NewOpenAIVideo()
		ov.ID = originTask.TaskID
		ov.TaskID = originTask.TaskID
		ov.Status = originTask.Status.ToVideoStatus()
		ov.Model = originTask.Properties.OriginModelName
		return common.Marshal(ov)
	}

	ov := dto.NewOpenAIVideo()
	ov.ID = originTask.TaskID
	ov.TaskID = originTask.TaskID
	ov.Status = originTask.Status.ToVideoStatus()
	ov.Model = originTask.Properties.OriginModelName

	status := strings.ToLower(strings.TrimSpace(resp.Status))
	if (status == "succeeded" || status == "completed" || status == "success") && len(resp.Data) > 0 {
		var dataItem struct {
			URL string `json:"url"`
		}
		if err := common.Unmarshal(resp.Data[0], &dataItem); err == nil && dataItem.URL != "" {
			ov.SetMetadata("url", dataItem.URL)
		}
	}

	if (status == "failed" || status == "failure" || status == "error") && resp.Error != nil {
		ov.Error = &dto.OpenAIVideoError{
			Message: resp.Error.Message,
			Code:    resp.Error.Code,
		}
	}

	return common.Marshal(ov)
}
