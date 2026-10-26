package novelai

import (
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math"
	"math/rand/v2"
	"net/http"
	"strings"

	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/relay/channel"
	relaycommon "github.com/QuantumNous/new-api/relay/common"
	"github.com/QuantumNous/new-api/relaykit/dto"
	"github.com/QuantumNous/new-api/relaykit/types"
	"github.com/gin-gonic/gin"
)

type Adaptor struct {
}

func (a *Adaptor) Init(info *relaycommon.RelayInfo) {
}

func (a *Adaptor) GetRequestURL(info *relaycommon.RelayInfo) (string, error) {
	if info == nil {
		return "", errors.New("novelai adaptor: relay info is nil")
	}
	// Prefer the channel's configured base URL so an operator can point the
	// channel at a proxy; fall back to the built-in NovelAI image host.
	baseURL := strings.TrimSuffix(strings.TrimSpace(info.ChannelBaseUrl), "/")
	if baseURL == "" {
		baseURL = constant.GetChannelBaseURL(constant.ChannelTypeNovelAI)
	}
	return baseURL + "/ai/generate-image", nil
}

func (a *Adaptor) SetupRequestHeader(c *gin.Context, req *http.Header, info *relaycommon.RelayInfo) error {
	if info == nil {
		return errors.New("novelai adaptor: relay info is nil")
	}
	if info.ApiKey == "" {
		return errors.New("novelai adaptor: api key is required")
	}

	channel.SetupApiRequestHeader(info, c, req)
	req.Set("Authorization", "Bearer "+info.ApiKey)
	req.Set("Content-Type", "application/json")
	// Do not forward the client's Accept header (the playground sends
	// "application/json, …"): NovelAI-compatible resellers answer JSON instead
	// of the ZIP archive when JSON is accepted. Ask for any format, like the
	// official clients and curl do.
	req.Set("Accept", "*/*")
	req.Set("Origin", "https://novelai.net")
	req.Set("Referer", "https://novelai.net/")
	req.Set("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36")

	return nil
}

// novelAIMaxSeed is the exclusive upper bound of NovelAI seeds (uint32 range).
const novelAIMaxSeed = 1<<32 - 1

// applyV4Parameters fills the fields V4/V4.5/V5 models require, mirroring a
// request body measured to render on the live API.
func applyV4Parameters(params *NovelAIImageParameters, prompt, negativePrompt string) {
	off := false
	zero := 0.0
	params.ParamsVersion = 3
	params.Sampler = "k_euler_ancestral"
	params.AutoSmea = &off
	params.ControlnetStrength = 1
	params.Legacy = &off
	params.LegacyV3Extend = &off
	params.AddOriginalImage = true
	params.CfgRescale = &zero
	params.NoiseSchedule = "karras"
	params.UseCoords = &off
	params.V4Prompt = &V4Prompt{
		Caption:   V4PromptCaption{BaseCaption: prompt, CharCaptions: []string{}},
		UseCoords: false,
		UseOrder:  true,
	}
	params.V4NegativePrompt = &V4NegativePrompt{
		Caption:  V4PromptCaption{BaseCaption: negativePrompt, CharCaptions: []string{}},
		LegacyUC: &off,
	}
	params.CharacterPrompts = json.RawMessage(`[]`)
}

// NovelAI size rules: both edges multiples of 64, at least 64, and at most
// 1536×2048 pixels in total. A size outside them is answered upstream with a
// bare HTTP 500 (or a 400 for the pixel budget).
const (
	novelAISizeAlignment = 64
	novelAIMaxPixels     = 1536 * 2048
)

// fitNovelAISize maps a requested OpenAI size onto the nearest size NovelAI
// accepts without ever growing it: an over-budget size is scaled down keeping
// its aspect ratio, then both edges are floored to a multiple of 64. Generic
// OpenAI clients (and the playground) offer sizes such as 1360×1024 or
// 2048×2048 that NovelAI would otherwise reject outright.
func fitNovelAISize(width, height int) (int, int) {
	if width <= 0 || height <= 0 {
		return 1024, 1024
	}
	if pixels := float64(width) * float64(height); pixels > novelAIMaxPixels {
		scale := math.Sqrt(novelAIMaxPixels / pixels)
		width = int(float64(width) * scale)
		height = int(float64(height) * scale)
	}
	floor := func(edge int) int {
		return max(novelAISizeAlignment, edge/novelAISizeAlignment*novelAISizeAlignment)
	}
	return floor(width), floor(height)
}

func (a *Adaptor) ConvertImageRequest(c *gin.Context, info *relaycommon.RelayInfo, request dto.ImageRequest) (any, error) {
	if info == nil {
		return nil, errors.New("novelai adaptor: relay info is nil")
	}

	if strings.TrimSpace(request.Prompt) == "" {
		return nil, errors.New("novelai adaptor: prompt is required")
	}

	model := strings.TrimSpace(info.UpstreamModelName)
	if model == "" {
		model = strings.TrimSpace(request.Model)
	}
	if model == "" {
		model = "nai-diffusion-3"
	}
	info.UpstreamModelName = model

	// Parse size, then fit it to what NovelAI accepts (see fitNovelAISize).
	width := 1024
	height := 1024
	if request.Size != "" {
		fmt.Sscanf(request.Size, "%dx%d", &width, &height)
	}
	width, height = fitNovelAISize(width, height)

	steps := 28
	scale := 5.0
	sampler := "k_euler"

	// Get number of images
	nSamples := 1
	if request.N != nil && *request.N > 0 {
		nSamples = int(*request.N)
	}

	// Get negative prompt from Extra fields if available
	negativePrompt := ""
	if request.Extra != nil {
		if negPromptRaw, ok := request.Extra["negative_prompt"]; ok {
			var negPromptStr string
			if err := json.Unmarshal(negPromptRaw, &negPromptStr); err == nil {
				negativePrompt = negPromptStr
			}
		}
	}

	novelReq := &NovelAIImageRequest{
		Input:  request.Prompt,
		Model:  model,
		Action: "generate",
		Parameters: NovelAIImageParameters{
			Width:               width,
			Height:              height,
			Scale:               scale,
			Sampler:             sampler,
			Steps:               steps,
			NSamples:            nSamples,
			UCPreset:            0,
			QualityToggle:       true,
			DynamicThresholding: false,
			AddOriginalImage:    false,
			NegativePrompt:      negativePrompt,
		},
	}

	if novelReq.Parameters.Seed == 0 {
		novelReq.Parameters.Seed = rand.Int64N(novelAIMaxSeed) + 1
	}

	// V4/V4.5/V5 models need the full V4 body. Measured against the live API
	// (operator report, 2026-10-10): the body below renders; a V3-style body
	// without params_version / v4_prompt / v4_negative_prompt /
	// characterPrompts is answered with a bare HTTP 500.
	if IsV4Model(model) {
		applyV4Parameters(&novelReq.Parameters, request.Prompt, negativePrompt)
	}

	// A reference image turns the request into image-to-image (img2img).
	if err := applyImg2Img(novelReq, request); err != nil {
		return nil, err
	}

	return novelReq, nil
}

func (a *Adaptor) ConvertAudioRequest(*gin.Context, *relaycommon.RelayInfo, dto.AudioRequest) (io.Reader, error) {
	return nil, errors.New("novelai adaptor: ConvertAudioRequest is not implemented")
}

func (a *Adaptor) ConvertOpenAIRequest(*gin.Context, *relaycommon.RelayInfo, *dto.GeneralOpenAIRequest) (any, error) {
	return nil, errors.New("novelai adaptor: ConvertOpenAIRequest is not implemented")
}

func (a *Adaptor) ConvertRerankRequest(*gin.Context, int, dto.RerankRequest) (any, error) {
	return nil, errors.New("novelai adaptor: ConvertRerankRequest is not implemented")
}

func (a *Adaptor) ConvertEmbeddingRequest(*gin.Context, *relaycommon.RelayInfo, dto.EmbeddingRequest) (any, error) {
	return nil, errors.New("novelai adaptor: ConvertEmbeddingRequest is not implemented")
}

func (a *Adaptor) ConvertOpenAIResponsesRequest(*gin.Context, *relaycommon.RelayInfo, dto.OpenAIResponsesRequest) (any, error) {
	return nil, errors.New("novelai adaptor: ConvertOpenAIResponsesRequest is not implemented")
}

func (a *Adaptor) ConvertClaudeRequest(*gin.Context, *relaycommon.RelayInfo, *dto.ClaudeRequest) (any, error) {
	return nil, errors.New("novelai adaptor: ConvertClaudeRequest is not implemented")
}

func (a *Adaptor) ConvertGeminiRequest(*gin.Context, *relaycommon.RelayInfo, *dto.GeminiChatRequest) (any, error) {
	return nil, errors.New("novelai adaptor: ConvertGeminiRequest is not implemented")
}

func (a *Adaptor) DoRequest(c *gin.Context, info *relaycommon.RelayInfo, requestBody io.Reader) (any, error) {
	return channel.DoApiRequest(a, c, info, requestBody)
}

func (a *Adaptor) DoResponse(c *gin.Context, resp *http.Response, info *relaycommon.RelayInfo) (any, *types.NewAPIError) {
	if resp == nil {
		return nil, types.NewError(errors.New("novelai adaptor: empty response"), types.ErrorCodeBadResponse)
	}

	defer resp.Body.Close()

	// Handle error responses
	if resp.StatusCode != http.StatusOK && resp.StatusCode != http.StatusCreated {
		return nil, a.handleErrorResp(resp)
	}

	// Read response body
	body, readErr := io.ReadAll(resp.Body)
	if readErr != nil {
		return nil, types.NewError(
			fmt.Errorf("failed to read response body: %w", readErr),
			types.ErrorCodeReadResponseBodyFailed,
		)
	}

	// A ZIP of PNGs, or the JSON {"images": [...]} some resellers send.
	images, decodeErr := DecodeImages(body)
	if decodeErr != nil {
		return nil, types.NewError(decodeErr, types.ErrorCodeBadResponseBody)
	}

	// Convert to OpenAI format
	openAIResp := a.convertToOpenAIResponse(images)

	// Calculate usage
	usage := &dto.Usage{
		PromptTokens:     0,
		CompletionTokens: len(images),
		TotalTokens:      len(images),
	}

	// Return response - write directly to client
	jsonResp, _ := json.Marshal(openAIResp)

	// 写回客户端（关键！）
	c.Writer.Header().Set("Content-Type", "application/json")
	c.Writer.WriteHeader(http.StatusOK)
	_, _ = c.Writer.Write(jsonResp)

	return usage, nil
}

func (a *Adaptor) convertToOpenAIResponse(images [][]byte) *dto.ImageResponse {
	resp := &dto.ImageResponse{
		Created: 0,
		Data:    make([]dto.ImageData, 0, len(images)),
	}

	for _, imgData := range images {
		// Encode as base64
		b64 := base64.StdEncoding.EncodeToString(imgData)
		resp.Data = append(resp.Data, dto.ImageData{
			B64Json: b64,
		})
	}

	return resp
}

func (a *Adaptor) handleErrorResp(resp *http.Response) *types.NewAPIError {
	body, err := io.ReadAll(resp.Body)
	errMsg := string(body)
	if err != nil {
		errMsg = fmt.Sprintf("failed to read error response: %v", err)
	}

	return types.NewError(
		fmt.Errorf("novelai error (status %d): %s", resp.StatusCode, responsePreview([]byte(errMsg))),
		types.ErrorCodeBadResponse,
	)
}

func (a *Adaptor) GetModelList() []string {
	return ModelList
}

func (a *Adaptor) GetChannelName() string {
	return "novelai"
}
