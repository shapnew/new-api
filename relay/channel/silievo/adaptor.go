package silievo

import (
	"bytes"
	"errors"
	"fmt"
	"io"
	"math"
	"mime"
	"mime/multipart"
	"net/http"
	"net/textproto"
	"path/filepath"
	"strings"
	"unicode/utf8"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/relay/channel"
	relaycommon "github.com/QuantumNous/new-api/relay/common"
	relayconstant "github.com/QuantumNous/new-api/relay/constant"
	"github.com/QuantumNous/new-api/relaykit/dto"
	"github.com/QuantumNous/new-api/relaykit/types"
	"github.com/QuantumNous/new-api/service"

	"github.com/gin-gonic/gin"
)

type Adaptor struct {
	ResponseFormat string
}

type ttsRequest struct {
	Model string   `json:"model"`
	Input ttsInput `json:"input"`
}

type ttsInput struct {
	Text   string `json:"text"`
	Voice  string `json:"voice"`
	Format string `json:"format"`
}

type ttsResponse struct {
	Output struct {
		Audio struct {
			URL string `json:"url"`
		} `json:"audio"`
	} `json:"output"`
	Usage struct {
		Characters int `json:"characters"`
	} `json:"usage"`
}

type transcriptionResponse struct {
	Text     string  `json:"text"`
	ID       string  `json:"id"`
	Object   string  `json:"object"`
	Created  int64   `json:"created"`
	Model    string  `json:"model"`
	Status   string  `json:"status"`
	Duration float64 `json:"duration"`
	Error    any     `json:"error,omitempty"`
}

type AsyncSubmitData struct {
	Response transcriptionResponse
	Raw      []byte
}

func IsAsyncModel(model string) bool {
	return strings.EqualFold(strings.TrimSpace(model), "aliyun_asr/qwen3-asr-flash-filetrans")
}

func AsyncSubmitFromContext(c *gin.Context) (*AsyncSubmitData, bool) {
	value, exists := c.Get("silievo_async_submit")
	if !exists {
		return nil, false
	}
	data, ok := value.(*AsyncSubmitData)
	return data, ok && data != nil
}

func (a *Adaptor) Init(info *relaycommon.RelayInfo) {}

func (a *Adaptor) GetRequestURL(info *relaycommon.RelayInfo) (string, error) {
	endpoint := TranscriptionsEndpoint
	if info.RelayMode == relayconstant.RelayModeAudioSpeech {
		endpoint = TTSEndpoint
	}
	return relaycommon.GetFullRequestURL(info.ChannelBaseUrl, endpoint, info.ChannelType), nil
}

func (a *Adaptor) SetupRequestHeader(c *gin.Context, header *http.Header, info *relaycommon.RelayInfo) error {
	channel.SetupApiRequestHeader(info, c, header)
	header.Set("Authorization", "Bearer "+info.ApiKey)
	header.Set("Accept", "application/json")
	return nil
}

func (a *Adaptor) ConvertOpenAIRequest(*gin.Context, *relaycommon.RelayInfo, *dto.GeneralOpenAIRequest) (any, error) {
	return nil, errors.New("SiliEvo channel does not support chat completions")
}

func (a *Adaptor) ConvertRerankRequest(*gin.Context, int, dto.RerankRequest) (any, error) {
	return nil, errors.New("SiliEvo channel does not support rerank")
}

func (a *Adaptor) ConvertEmbeddingRequest(*gin.Context, *relaycommon.RelayInfo, dto.EmbeddingRequest) (any, error) {
	return nil, errors.New("SiliEvo channel does not support embeddings")
}

func (a *Adaptor) ConvertImageRequest(*gin.Context, *relaycommon.RelayInfo, dto.ImageRequest) (any, error) {
	return nil, errors.New("SiliEvo channel does not support images")
}

func (a *Adaptor) ConvertOpenAIResponsesRequest(*gin.Context, *relaycommon.RelayInfo, dto.OpenAIResponsesRequest) (any, error) {
	return nil, errors.New("SiliEvo channel does not support responses")
}

func (a *Adaptor) ConvertClaudeRequest(*gin.Context, *relaycommon.RelayInfo, *dto.ClaudeRequest) (any, error) {
	return nil, errors.New("SiliEvo channel does not support Claude requests")
}

func (a *Adaptor) ConvertGeminiRequest(*gin.Context, *relaycommon.RelayInfo, *dto.GeminiChatRequest) (any, error) {
	return nil, errors.New("SiliEvo channel does not support Gemini requests")
}

func (a *Adaptor) ConvertAudioRequest(c *gin.Context, info *relaycommon.RelayInfo, request dto.AudioRequest) (io.Reader, error) {
	if info.RelayMode == relayconstant.RelayModeAudioSpeech {
		format := request.ResponseFormat
		if format == "" {
			format = "mp3"
		}
		if format != "mp3" && format != "wav" && format != "pcm" {
			return nil, fmt.Errorf("unsupported audio format %q", format)
		}
		a.ResponseFormat = format
		body, err := common.Marshal(ttsRequest{
			Model: request.Model,
			Input: ttsInput{Text: request.Input, Voice: request.Voice, Format: format},
		})
		if err != nil {
			return nil, fmt.Errorf("marshal TTS request: %w", err)
		}
		return bytes.NewReader(body), nil
	}

	formData, err := common.ParseMultipartFormReusable(c)
	if err != nil {
		return nil, fmt.Errorf("parse audio form: %w", err)
	}
	if len(formData.File["file"]) == 0 && len(formData.Value["url"]) == 0 {
		return nil, errors.New("file or url is required")
	}
	if len(formData.File["file"]) > 0 && len(formData.Value["url"]) > 0 {
		return nil, errors.New("file and url cannot be used together")
	}
	if len(formData.File["file"]) > 1 {
		return nil, errors.New("only one audio file is supported")
	}

	var body bytes.Buffer
	writer := multipart.NewWriter(&body)
	if err := writer.WriteField("model", request.Model); err != nil {
		return nil, err
	}
	for key, values := range formData.Value {
		if key == "model" {
			continue
		}
		for _, value := range values {
			if err := writer.WriteField(key, value); err != nil {
				return nil, err
			}
		}
	}
	if headers := formData.File["file"]; len(headers) > 0 {
		fileHeader := headers[0]
		file, err := fileHeader.Open()
		if err != nil {
			return nil, fmt.Errorf("open audio file: %w", err)
		}
		defer file.Close()
		filename := filepath.Base(fileHeader.Filename)
		var part io.Writer
		if contentType := fileHeader.Header.Get("Content-Type"); contentType != "" {
			header := make(textproto.MIMEHeader)
			header.Set("Content-Disposition", mime.FormatMediaType("form-data", map[string]string{"name": "file", "filename": filename}))
			header.Set("Content-Type", contentType)
			part, err = writer.CreatePart(header)
		} else {
			part, err = writer.CreateFormFile("file", filename)
		}
		if err != nil {
			return nil, err
		}
		if _, err := io.Copy(part, file); err != nil {
			return nil, fmt.Errorf("copy audio file: %w", err)
		}
	}
	if err := writer.Close(); err != nil {
		return nil, err
	}
	c.Request.Header.Set("Content-Type", writer.FormDataContentType())
	return &body, nil
}

func (a *Adaptor) DoRequest(c *gin.Context, info *relaycommon.RelayInfo, requestBody io.Reader) (any, error) {
	if info.RelayMode == relayconstant.RelayModeAudioSpeech {
		return channel.DoApiRequest(a, c, info, requestBody)
	}
	return channel.DoFormRequest(a, c, info, requestBody)
}

func (a *Adaptor) DoResponse(c *gin.Context, resp *http.Response, info *relaycommon.RelayInfo) (any, *types.NewAPIError) {
	if info.RelayMode == relayconstant.RelayModeAudioSpeech {
		return a.handleTTSResponse(c, resp, info)
	}
	return a.handleTranscriptionResponse(c, resp, info)
}

func (a *Adaptor) handleTTSResponse(c *gin.Context, resp *http.Response, info *relaycommon.RelayInfo) (*dto.Usage, *types.NewAPIError) {
	defer service.CloseResponseBodyGracefully(resp)
	body, err := io.ReadAll(resp.Body)
	if err != nil {
		return nil, types.NewOpenAIError(err, types.ErrorCodeReadResponseBodyFailed, http.StatusBadGateway)
	}
	var upstream ttsResponse
	if err := common.Unmarshal(body, &upstream); err != nil || strings.TrimSpace(upstream.Output.Audio.URL) == "" {
		if err == nil {
			err = errors.New("upstream TTS response does not contain output.audio.url")
		}
		return nil, types.NewOpenAIError(err, types.ErrorCodeBadResponse, http.StatusBadGateway)
	}
	request, _ := info.Request.(*dto.AudioRequest)
	format := a.ResponseFormat
	if format == "" && request != nil {
		format = request.ResponseFormat
	}
	if format == "" {
		format = "mp3"
	}
	audioReq, err := http.NewRequestWithContext(c.Request.Context(), http.MethodGet, upstream.Output.Audio.URL, nil)
	if err != nil {
		return nil, types.NewOpenAIError(err, types.ErrorCodeDoRequestFailed, http.StatusBadGateway)
	}
	audioResp, err := service.GetSSRFProtectedHTTPClient().Do(audioReq)
	if err != nil {
		return nil, types.NewOpenAIError(err, types.ErrorCodeDoRequestFailed, http.StatusBadGateway)
	}
	defer service.CloseResponseBodyGracefully(audioResp)
	if audioResp.StatusCode < 200 || audioResp.StatusCode >= 300 {
		return nil, types.NewError(fmt.Errorf("TTS audio download returned status %d", audioResp.StatusCode), types.ErrorCodeBadResponse, types.ErrOptionWithStatusCode(http.StatusBadGateway))
	}
	data, err := io.ReadAll(io.LimitReader(audioResp.Body, silievoMaxAudioResponseBytes+1))
	if err != nil {
		return nil, types.NewOpenAIError(err, types.ErrorCodeReadResponseBodyFailed, http.StatusBadGateway)
	}
	if int64(len(data)) > silievoMaxAudioResponseBytes {
		return nil, types.NewError(errors.New("TTS audio response exceeds the 64 MB limit"), types.ErrorCodeBadResponse, types.ErrOptionWithStatusCode(http.StatusBadGateway))
	}
	contentType := audioContentType(format)
	c.Data(http.StatusOK, contentType, data)
	characters := upstream.Usage.Characters
	if characters <= 0 && request != nil {
		characters = utf8.RuneCountInString(request.Input)
	}
	c.Set("silievo_tts_characters", characters)
	usage := &dto.Usage{PromptTokens: characters, TotalTokens: characters}
	usage.PromptTokensDetails.TextTokens = characters
	return usage, nil
}

func (a *Adaptor) handleTranscriptionResponse(c *gin.Context, resp *http.Response, info *relaycommon.RelayInfo) (*dto.Usage, *types.NewAPIError) {
	defer service.CloseResponseBodyGracefully(resp)
	body, err := io.ReadAll(resp.Body)
	if err != nil {
		return nil, types.NewOpenAIError(err, types.ErrorCodeReadResponseBodyFailed, http.StatusBadGateway)
	}
	var result transcriptionResponse
	if err := common.Unmarshal(body, &result); err != nil {
		return nil, types.NewOpenAIError(err, types.ErrorCodeBadResponse, http.StatusBadGateway)
	}
	if result.Duration < 0 || math.IsNaN(result.Duration) || math.IsInf(result.Duration, 0) || result.Duration > maxTranscriptionDuration(info) {
		return nil, types.NewError(errors.New("upstream transcription duration is invalid or exceeds the supported limit"), types.ErrorCodeBadResponse, types.ErrOptionWithStatusCode(http.StatusBadGateway))
	}
	if IsAsyncModel(info.OriginModelName) {
		c.Set("silievo_async_submit", &AsyncSubmitData{Response: result, Raw: append([]byte(nil), body...)})
	} else {
		c.Data(http.StatusOK, "application/json; charset=utf-8", body)
	}
	usage := &dto.Usage{}
	if result.Duration > 0 {
		c.Set("silievo_audio_duration_seconds", result.Duration)
		usage.PromptTokens = audioUnits(result.Duration)
		usage.PromptTokensDetails.AudioTokens = usage.PromptTokens
		usage.TotalTokens = usage.PromptTokens
	} else {
		usage.PromptTokens = info.GetEstimatePromptTokens()
		usage.TotalTokens = usage.PromptTokens
	}
	return usage, nil
}

func maxTranscriptionDuration(info *relaycommon.RelayInfo) float64 {
	if info != nil && IsAsyncModel(info.OriginModelName) {
		return 12 * 60 * 60
	}
	return 300
}

func audioUnits(duration float64) int {
	if duration <= 0 {
		return 0
	}
	return common.QuotaRound(math.Ceil(duration) / 60 * 1000)
}

func audioContentType(format string) string {
	switch strings.ToLower(format) {
	case "wav":
		return "audio/wav"
	case "pcm":
		return "audio/pcm"
	default:
		return "audio/mpeg"
	}
}

func (a *Adaptor) GetModelList() []string { return ModelList }

func (a *Adaptor) GetChannelName() string { return ChannelName }
