package gemini

import (
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math"
	"net/http"
	"strconv"
	"strings"

	"github.com/QuantumNous/new-api/common"
	relaycommon "github.com/QuantumNous/new-api/relay/common"
	"github.com/QuantumNous/new-api/relaykit/dto"
	"github.com/QuantumNous/new-api/relaykit/types"
	"github.com/QuantumNous/new-api/setting/model_setting"

	"github.com/gin-gonic/gin"
	"github.com/samber/lo"
)

// Gemini's native image models ("Nano Banana": gemini-2.5-flash-image,
// gemini-3-pro-image-preview, ...) have no images/generations endpoint. They
// draw through generateContent with an IMAGE response modality and return the
// picture as inlineData. The helpers below let the OpenAI-format
// /v1/images/generations entry (and the playground image panel, which uses
// it) reach those models: the image request becomes a one-turn generateContent
// call and the inline images come back as data[].b64_json.

// geminiNativeImageAspectRatios are the aspect ratios the image models accept.
var geminiNativeImageAspectRatios = []string{"1:1", "2:3", "3:2", "3:4", "4:3", "4:5", "5:4", "9:16", "16:9", "21:9"}

// IsNativeImageModel reports whether a Gemini model generates images through
// generateContent rather than the Imagen :predict endpoint.
func IsNativeImageModel(modelName string) bool {
	if strings.HasPrefix(modelName, "imagen") {
		return false
	}
	if model_setting.IsGeminiModelSupportImagine(modelName) {
		return true
	}
	lower := strings.ToLower(modelName)
	if strings.HasPrefix(lower, "nano-banana") {
		return true
	}
	return strings.HasPrefix(lower, "gemini-") && strings.Contains(lower, "-image")
}

// geminiNativeImageSupportsImageSize reports whether the model accepts
// imageConfig.imageSize. Only the Gemini 3 image models do; sending it to
// gemini-2.5-flash-image is rejected upstream.
func geminiNativeImageSupportsImageSize(modelName string) bool {
	lower := strings.ToLower(modelName)
	return strings.HasPrefix(lower, "gemini-3") || strings.HasPrefix(lower, "nano-banana-pro")
}

// geminiNativeImageAspectRatio maps an OpenAI size ("1024x1536") or an explicit
// ratio ("16:9") onto the nearest ratio the model accepts. An empty size
// leaves the choice to the model.
func geminiNativeImageAspectRatio(size string) string {
	size = strings.TrimSpace(strings.ToLower(size))
	if size == "" || size == "auto" {
		return ""
	}
	var width, height float64
	if left, right, ok := strings.Cut(size, ":"); ok {
		width, _ = strconv.ParseFloat(strings.TrimSpace(left), 64)
		height, _ = strconv.ParseFloat(strings.TrimSpace(right), 64)
	} else if left, right, ok := strings.Cut(size, "x"); ok {
		width, _ = strconv.ParseFloat(strings.TrimSpace(left), 64)
		height, _ = strconv.ParseFloat(strings.TrimSpace(right), 64)
	}
	if width <= 0 || height <= 0 {
		return ""
	}
	target := math.Log(width / height)
	best := ""
	bestDistance := math.Inf(1)
	for _, ratio := range geminiNativeImageAspectRatios {
		left, right, _ := strings.Cut(ratio, ":")
		w, _ := strconv.ParseFloat(left, 64)
		h, _ := strconv.ParseFloat(right, 64)
		if distance := math.Abs(math.Log(w/h) - target); distance < bestDistance {
			best, bestDistance = ratio, distance
		}
	}
	return best
}

// geminiNativeImageSize maps the OpenAI quality field onto imageSize for the
// models that support it. Unknown values leave the model default.
func geminiNativeImageSize(modelName, quality string) string {
	if !geminiNativeImageSupportsImageSize(modelName) {
		return ""
	}
	switch strings.ToLower(strings.TrimSpace(quality)) {
	case "1k":
		return "1K"
	case "2k", "hd", "high":
		return "2K"
	case "4k":
		return "4K"
	}
	return ""
}

// convertNativeImageRequest builds the generateContent request for an
// OpenAI-format image generation call to a Gemini native image model.
func convertNativeImageRequest(info *relaycommon.RelayInfo, request dto.ImageRequest) (*dto.GeminiChatRequest, error) {
	if strings.TrimSpace(request.Prompt) == "" {
		return nil, types.NewErrorWithStatusCode(errors.New("prompt is required"), types.ErrorCodeInvalidRequest, http.StatusBadRequest, types.ErrOptionWithSkipRetry())
	}
	if n := lo.FromPtrOr(request.N, uint(1)); n > 1 {
		return nil, types.NewErrorWithStatusCode(
			fmt.Errorf("model %s returns one image per request; send n=1 and repeat the request for more images", info.UpstreamModelName),
			types.ErrorCodeInvalidRequest, http.StatusBadRequest, types.ErrOptionWithSkipRetry())
	}

	references, err := geminiNativeImageReferences(request)
	if err != nil {
		return nil, types.NewErrorWithStatusCode(err, types.ErrorCodeInvalidRequest, http.StatusBadRequest, types.ErrOptionWithSkipRetry())
	}
	parts := append(references, dto.GeminiPart{Text: request.Prompt})

	geminiRequest := &dto.GeminiChatRequest{
		Contents: []dto.GeminiChatContent{{
			Role:  "user",
			Parts: parts,
		}},
		GenerationConfig: dto.GeminiChatGenerationConfig{
			ResponseModalities: []string{"TEXT", "IMAGE"},
		},
	}

	imageConfig := map[string]string{}
	if ratio := geminiNativeImageAspectRatio(request.Size); ratio != "" {
		imageConfig["aspectRatio"] = ratio
	}
	if imageSize := geminiNativeImageSize(info.UpstreamModelName, request.Quality); imageSize != "" {
		imageConfig["imageSize"] = imageSize
	}
	if len(imageConfig) > 0 {
		encoded, err := common.Marshal(imageConfig)
		if err != nil {
			return nil, err
		}
		geminiRequest.GenerationConfig.ImageConfig = encoded
	}
	return geminiRequest, nil
}

// maxGeminiNativeImageReferences bounds the reference images forwarded with
// one request (the playground panel allows up to 10).
const maxGeminiNativeImageReferences = 10

// geminiNativeImageReferences turns the optional "images" / "image" fields of
// an image request into inlineData parts. Only data URLs are accepted: the
// gateway never fetches a client-supplied remote URL.
func geminiNativeImageReferences(request dto.ImageRequest) ([]dto.GeminiPart, error) {
	var urls []string
	for _, raw := range []json.RawMessage{request.Images, request.Image} {
		collected, err := collectImageReferenceURLs(raw)
		if err != nil {
			return nil, err
		}
		urls = append(urls, collected...)
	}
	if len(urls) > maxGeminiNativeImageReferences {
		return nil, fmt.Errorf("at most %d reference images are supported", maxGeminiNativeImageReferences)
	}
	parts := make([]dto.GeminiPart, 0, len(urls))
	for _, url := range urls {
		header, data, ok := strings.Cut(url, ",")
		mimeType, isBase64 := strings.CutSuffix(strings.TrimPrefix(header, "data:"), ";base64")
		if !ok || !strings.HasPrefix(header, "data:image/") || !isBase64 || data == "" {
			return nil, errors.New("reference images must be base64 data URLs (data:image/...;base64,...)")
		}
		parts = append(parts, dto.GeminiPart{InlineData: &dto.GeminiInlineData{MimeType: mimeType, Data: data}})
	}
	return parts, nil
}

// collectImageReferenceURLs accepts a string, an {"url": ...} / {"image_url": ...}
// object, or an array of either.
func collectImageReferenceURLs(raw json.RawMessage) ([]string, error) {
	trimmed := strings.TrimSpace(string(raw))
	if trimmed == "" || trimmed == "null" {
		return nil, nil
	}
	var single string
	if err := common.Unmarshal(raw, &single); err == nil {
		return []string{single}, nil
	}
	var object struct {
		URL      string `json:"url"`
		ImageURL string `json:"image_url"`
	}
	if err := common.Unmarshal(raw, &object); err == nil && (object.URL != "" || object.ImageURL != "") {
		return []string{lo.Ternary(object.URL != "", object.URL, object.ImageURL)}, nil
	}
	var list []json.RawMessage
	if err := common.Unmarshal(raw, &list); err != nil {
		return nil, errors.New("invalid reference images")
	}
	var urls []string
	for _, item := range list {
		collected, err := collectImageReferenceURLs(item)
		if err != nil {
			return nil, err
		}
		urls = append(urls, collected...)
	}
	return urls, nil
}

// GeminiNativeImageHandler converts a generateContent response from a native
// image model into an OpenAI images/generations response. A response without
// any image (a safety block, or a text-only refusal) is an error, so the
// reservation is refunded instead of billed.
func GeminiNativeImageHandler(c *gin.Context, info *relaycommon.RelayInfo, resp *http.Response) (*dto.Usage, *types.NewAPIError) {
	responseBody, readErr := io.ReadAll(resp.Body)
	if readErr != nil {
		return nil, types.NewOpenAIError(readErr, types.ErrorCodeBadResponseBody, http.StatusInternalServerError)
	}
	_ = resp.Body.Close()

	var geminiResponse dto.GeminiChatResponse
	if err := common.Unmarshal(responseBody, &geminiResponse); err != nil {
		return nil, types.NewOpenAIError(err, types.ErrorCodeBadResponseBody, http.StatusInternalServerError)
	}

	imageResponse, text := geminiNativeImageResponse(&geminiResponse)
	if len(imageResponse.Data) == 0 {
		return nil, types.NewErrorWithStatusCode(
			errors.New(geminiNativeImageFailureMessage(&geminiResponse, text)),
			types.ErrorCodeBadResponseBody, http.StatusBadRequest, types.ErrOptionWithSkipRetry())
	}

	jsonResponse, err := common.Marshal(imageResponse)
	if err != nil {
		return nil, types.NewError(err, types.ErrorCodeBadResponseBody)
	}
	c.Writer.Header().Set("Content-Type", "application/json")
	c.Writer.WriteHeader(http.StatusOK)
	if _, err := c.Writer.Write(jsonResponse); err != nil {
		return nil, types.NewError(err, types.ErrorCodeBadResponse, types.ErrOptionWithSkipRetry())
	}

	usage := buildUsageFromGeminiResponse(c, info, &geminiResponse)
	return &usage, nil
}

// geminiNativeImageResponse collects the final (non-thought) inline images
// and the accompanying text of a generateContent response.
func geminiNativeImageResponse(response *dto.GeminiChatResponse) (dto.ImageResponse, string) {
	imageResponse := dto.ImageResponse{
		Created: common.GetTimestamp(),
		Data:    []dto.ImageData{},
	}
	var text strings.Builder
	for _, candidate := range response.Candidates {
		for _, part := range candidate.Content.Parts {
			if part.Thought {
				continue
			}
			if part.Text != "" {
				text.WriteString(part.Text)
			}
			if part.InlineData != nil && strings.HasPrefix(part.InlineData.MimeType, "image/") && part.InlineData.Data != "" {
				imageResponse.Data = append(imageResponse.Data, dto.ImageData{B64Json: part.InlineData.Data})
			}
		}
	}
	revisedPrompt := strings.TrimSpace(text.String())
	if revisedPrompt != "" && len(imageResponse.Data) > 0 {
		imageResponse.Data[0].RevisedPrompt = revisedPrompt
	}
	return imageResponse, revisedPrompt
}

func geminiNativeImageFailureMessage(response *dto.GeminiChatResponse, text string) string {
	reason := ""
	if response.PromptFeedback != nil && response.PromptFeedback.BlockReason != nil {
		reason = *response.PromptFeedback.BlockReason
	}
	if reason == "" {
		for _, candidate := range response.Candidates {
			if candidate.FinishReason != nil && *candidate.FinishReason != "" && *candidate.FinishReason != "STOP" {
				reason = *candidate.FinishReason
				break
			}
		}
	}
	message := "the model returned no image"
	if reason != "" {
		message += " (" + reason + ")"
	}
	if text != "" {
		if runes := []rune(text); len(runes) > 200 {
			text = string(runes[:200]) + "…"
		}
		message += ": " + text
	}
	return message
}
