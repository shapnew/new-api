package gemini

import (
	"bytes"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/QuantumNous/new-api/common"
	relaycommon "github.com/QuantumNous/new-api/relay/common"
	relayconstant "github.com/QuantumNous/new-api/relay/constant"
	"github.com/QuantumNous/new-api/relaykit/dto"
	"github.com/QuantumNous/new-api/relaykit/types"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func nativeImageInfo(model string) *relaycommon.RelayInfo {
	return &relaycommon.RelayInfo{
		RelayMode:       relayconstant.RelayModeImagesGenerations,
		RelayFormat:     types.RelayFormatOpenAIImage,
		OriginModelName: model,
		ChannelMeta:     &relaycommon.ChannelMeta{UpstreamModelName: model},
	}
}

func TestIsNativeImageModel(t *testing.T) {
	for _, model := range []string{"gemini-2.5-flash-image", "gemini-2.5-flash-image-preview", "gemini-3-pro-image-preview", "gemini-3.1-flash-image-preview", "nano-banana-pro-preview"} {
		assert.True(t, IsNativeImageModel(model), model)
	}
	for _, model := range []string{"imagen-4.0-generate-001", "gemini-2.5-flash", "gemini-embedding-001", "gpt-image-1"} {
		assert.False(t, IsNativeImageModel(model), model)
	}
}

func TestGeminiNativeImageAspectRatio(t *testing.T) {
	cases := map[string]string{
		"":          "",
		"auto":      "",
		"1024x1024": "1:1",
		"1024x1536": "2:3",
		"1536x1024": "3:2",
		"1024x1792": "9:16",
		"1792x1024": "16:9",
		"16:9":      "16:9",
		"832x1216":  "2:3",
		"garbage":   "",
	}
	for size, want := range cases {
		assert.Equal(t, want, geminiNativeImageAspectRatio(size), size)
	}
}

func TestConvertImageRequestBuildsGenerateContentForNativeImageModels(t *testing.T) {
	n := uint(1)
	converted, err := (&Adaptor{}).ConvertImageRequest(nil, nativeImageInfo("gemini-3-pro-image-preview"), dto.ImageRequest{
		Model:   "gemini-3-pro-image-preview",
		Prompt:  "a red fox in snow",
		N:       &n,
		Size:    "1792x1024",
		Quality: "hd",
	})
	require.NoError(t, err)
	request, ok := converted.(*dto.GeminiChatRequest)
	require.True(t, ok, "got %T", converted)
	require.Len(t, request.Contents, 1)
	assert.Equal(t, "user", request.Contents[0].Role)
	assert.Equal(t, "a red fox in snow", request.Contents[0].Parts[0].Text)
	assert.Equal(t, []string{"TEXT", "IMAGE"}, request.GenerationConfig.ResponseModalities)
	assert.JSONEq(t, `{"aspectRatio":"16:9","imageSize":"2K"}`, string(request.GenerationConfig.ImageConfig))

	// gemini-2.5-flash-image rejects imageSize, so only the ratio is sent.
	converted, err = (&Adaptor{}).ConvertImageRequest(nil, nativeImageInfo("gemini-2.5-flash-image"), dto.ImageRequest{
		Model: "gemini-2.5-flash-image", Prompt: "fox", Size: "1024x1024", Quality: "hd",
	})
	require.NoError(t, err)
	assert.JSONEq(t, `{"aspectRatio":"1:1"}`, string(converted.(*dto.GeminiChatRequest).GenerationConfig.ImageConfig))
}

func TestConvertImageRequestRejectsUnsupportedNativeImageCalls(t *testing.T) {
	two := uint(2)
	_, err := (&Adaptor{}).ConvertImageRequest(nil, nativeImageInfo("gemini-2.5-flash-image"), dto.ImageRequest{
		Model: "gemini-2.5-flash-image", Prompt: "fox", N: &two,
	})
	require.Error(t, err)
	var apiErr *types.NewAPIError
	require.ErrorAs(t, err, &apiErr)
	assert.Equal(t, http.StatusBadRequest, apiErr.StatusCode)
	assert.True(t, types.IsSkipRetryError(apiErr))

	edits := nativeImageInfo("gemini-2.5-flash-image")
	edits.RelayMode = relayconstant.RelayModeImagesEdits
	_, err = (&Adaptor{}).ConvertImageRequest(nil, edits, dto.ImageRequest{Model: "gemini-2.5-flash-image", Prompt: "fox"})
	require.Error(t, err)

	// Non-image Gemini models keep the original rejection.
	_, err = (&Adaptor{}).ConvertImageRequest(nil, nativeImageInfo("gemini-2.5-flash"), dto.ImageRequest{Model: "gemini-2.5-flash", Prompt: "fox"})
	require.Error(t, err)
}

func runNativeImageHandler(t *testing.T, payload dto.GeminiChatResponse) (*httptest.ResponseRecorder, *dto.Usage, *types.NewAPIError) {
	t.Helper()
	gin.SetMode(gin.TestMode)
	recorder := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(recorder)
	c.Request = httptest.NewRequest(http.MethodPost, "/v1/images/generations", nil)
	body, err := common.Marshal(payload)
	require.NoError(t, err)
	usage, apiErr := GeminiNativeImageHandler(c, nativeImageInfo("gemini-2.5-flash-image"), &http.Response{
		StatusCode: http.StatusOK,
		Body:       io.NopCloser(bytes.NewReader(body)),
	})
	return recorder, usage, apiErr
}

func TestGeminiNativeImageHandlerReturnsOpenAIImages(t *testing.T) {
	recorder, usage, apiErr := runNativeImageHandler(t, dto.GeminiChatResponse{
		Candidates: []dto.GeminiChatCandidate{{
			Content: dto.GeminiChatContent{Role: "model", Parts: []dto.GeminiPart{
				{Thought: true, InlineData: &dto.GeminiInlineData{MimeType: "image/png", Data: "draft"}},
				{Text: "Here is your fox."},
				{InlineData: &dto.GeminiInlineData{MimeType: "image/png", Data: "aW1hZ2U="}},
			}},
		}},
		UsageMetadata: dto.GeminiUsageMetadata{PromptTokenCount: 7, CandidatesTokenCount: 1290, TotalTokenCount: 1297},
	})
	require.Nil(t, apiErr)

	var response dto.ImageResponse
	require.NoError(t, common.Unmarshal(recorder.Body.Bytes(), &response))
	require.Len(t, response.Data, 1, "thought images must not be returned")
	assert.Equal(t, "aW1hZ2U=", response.Data[0].B64Json)
	assert.Equal(t, "Here is your fox.", response.Data[0].RevisedPrompt)

	require.NotNil(t, usage)
	assert.Equal(t, 7, usage.PromptTokens)
	assert.Equal(t, 1290, usage.CompletionTokens)
}

func TestGeminiNativeImageHandlerFailsWithoutImage(t *testing.T) {
	finish := "IMAGE_SAFETY"
	recorder, usage, apiErr := runNativeImageHandler(t, dto.GeminiChatResponse{
		Candidates: []dto.GeminiChatCandidate{{
			Content:      dto.GeminiChatContent{Role: "model", Parts: []dto.GeminiPart{{Text: "I can't draw that."}}},
			FinishReason: &finish,
		}},
	})
	assert.Nil(t, usage)
	require.NotNil(t, apiErr)
	assert.Equal(t, http.StatusBadRequest, apiErr.StatusCode)
	assert.True(t, types.IsSkipRetryError(apiErr))
	assert.Contains(t, apiErr.Error(), "IMAGE_SAFETY")
	assert.Empty(t, recorder.Body.String(), "nothing is written so the relay can answer with the error")
}

func TestConvertImageRequestForwardsReferenceImages(t *testing.T) {
	converted, err := (&Adaptor{}).ConvertImageRequest(nil, nativeImageInfo("gemini-2.5-flash-image"), dto.ImageRequest{
		Model:  "gemini-2.5-flash-image",
		Prompt: "make @1 wear a scarf",
		Images: json.RawMessage(`[{"url":"data:image/png;base64,AAAA"},"data:image/jpeg;base64,BBBB"]`),
	})
	require.NoError(t, err)
	parts := converted.(*dto.GeminiChatRequest).Contents[0].Parts
	require.Len(t, parts, 3)
	assert.Equal(t, &dto.GeminiInlineData{MimeType: "image/png", Data: "AAAA"}, parts[0].InlineData)
	assert.Equal(t, &dto.GeminiInlineData{MimeType: "image/jpeg", Data: "BBBB"}, parts[1].InlineData)
	assert.Equal(t, "make @1 wear a scarf", parts[2].Text)

	// Remote URLs are never fetched by the gateway.
	_, err = (&Adaptor{}).ConvertImageRequest(nil, nativeImageInfo("gemini-2.5-flash-image"), dto.ImageRequest{
		Model: "gemini-2.5-flash-image", Prompt: "fox", Images: json.RawMessage(`[{"url":"http://169.254.169.254/latest"}]`),
	})
	require.Error(t, err)
}
