package openai

import (
	"bytes"
	"encoding/json"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/QuantumNous/new-api/constant"
	relaycommon "github.com/QuantumNous/new-api/relay/common"
	relayconstant "github.com/QuantumNous/new-api/relay/constant"
	"github.com/QuantumNous/new-api/relaykit/dto"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

// The playground sends its group selector as a form field of the multipart
// edits request; the distributor reads it, and it must not reach the upstream.
// Customer requests keep every field as before.
func TestImageEditFormDropsPlaygroundGroup(t *testing.T) {
	gin.SetMode(gin.TestMode)

	convert := func(t *testing.T, playground bool) *http.Request {
		var body bytes.Buffer
		writer := multipart.NewWriter(&body)
		require.NoError(t, writer.WriteField("model", "gpt-image-2.5"))
		require.NoError(t, writer.WriteField("prompt", "add a tiny star"))
		require.NoError(t, writer.WriteField("size", "1024x1024"))
		require.NoError(t, writer.WriteField("group", "vip"))
		part, err := writer.CreateFormFile("image", "ref.png")
		require.NoError(t, err)
		_, err = part.Write([]byte("fake image"))
		require.NoError(t, err)
		require.NoError(t, writer.Close())

		c, _ := gin.CreateTestContext(httptest.NewRecorder())
		c.Request = httptest.NewRequest(http.MethodPost, "/pg/images/edits", &body)
		c.Request.Header.Set("Content-Type", writer.FormDataContentType())

		info := &relaycommon.RelayInfo{RelayMode: relayconstant.RelayModeImagesEdits, IsPlayground: playground}
		converted, err := (&Adaptor{}).ConvertImageRequest(c, info, dto.ImageRequest{Model: "gpt-image-2.5", Prompt: "add a tiny star"})
		require.NoError(t, err)
		convertedBody, ok := converted.(*bytes.Buffer)
		require.True(t, ok)

		replayed := httptest.NewRequest(http.MethodPost, "/v1/images/edits", bytes.NewReader(convertedBody.Bytes()))
		replayed.Header.Set("Content-Type", c.Request.Header.Get("Content-Type"))
		require.NoError(t, replayed.ParseMultipartForm(32<<20))
		return replayed
	}

	playground := convert(t, true)
	require.Empty(t, playground.PostForm["group"], "playground group must not be forwarded")
	require.Equal(t, "add a tiny star", playground.PostForm.Get("prompt"))
	require.Equal(t, "1024x1024", playground.PostForm.Get("size"))
	require.Len(t, playground.MultipartForm.File["image"], 1)

	customer := convert(t, false)
	require.Equal(t, "vip", customer.PostForm.Get("group"), "customer form fields are forwarded unchanged")
}

func TestConvertImageRequestGPTImage26GifAndResponseFormat(t *testing.T) {
	gin.SetMode(gin.TestMode)

	t.Run("OpenAI gpt-image-2.6 generation strips response_format and preserves gif fields", func(t *testing.T) {
		c, _ := gin.CreateTestContext(httptest.NewRecorder())
		c.Request = httptest.NewRequest(http.MethodPost, "/pg/images/generations", nil)
		c.Request.Header.Set("Content-Type", "application/json")

		orig := &dto.ImageRequest{
			Model:           "gpt-image-2.6",
			Prompt:          "a bouncing pixel slime",
			ResponseFormat:  "url",
			OutputFormat:    json.RawMessage(`"gif"`),
			FrameCount:      json.RawMessage(`9`),
			FrameDurationMs: json.RawMessage(`200`),
		}
		info := &relaycommon.RelayInfo{
			ChannelMeta: &relaycommon.ChannelMeta{ChannelType: constant.ChannelTypeOpenAI},
			RelayMode:   relayconstant.RelayModeImagesGenerations,
			Request:     orig,
		}

		converted, err := (&Adaptor{}).ConvertImageRequest(c, info, *orig)
		require.NoError(t, err)
		out, ok := converted.(dto.ImageRequest)
		require.True(t, ok)
		require.Empty(t, out.ResponseFormat, "outbound gpt-image request must omit response_format")
		require.Equal(t, `"gif"`, string(out.OutputFormat))
		require.Equal(t, `9`, string(out.FrameCount))
		require.Equal(t, `200`, string(out.FrameDurationMs))
		require.Equal(t, "url", requestedImageResponseFormat(info), "info.Request keeps caller response_format for response conversion")
	})

	t.Run("OpenAI dall-e-3 retains response_format", func(t *testing.T) {
		c, _ := gin.CreateTestContext(httptest.NewRecorder())
		c.Request = httptest.NewRequest(http.MethodPost, "/v1/images/generations", nil)
		c.Request.Header.Set("Content-Type", "application/json")

		info := &relaycommon.RelayInfo{
			ChannelMeta: &relaycommon.ChannelMeta{ChannelType: constant.ChannelTypeOpenAI},
			RelayMode:   relayconstant.RelayModeImagesGenerations,
		}
		converted, err := (&Adaptor{}).ConvertImageRequest(c, info, dto.ImageRequest{
			Model:          "dall-e-3",
			Prompt:         "a lighthouse",
			ResponseFormat: "b64_json",
		})
		require.NoError(t, err)
		out, ok := converted.(dto.ImageRequest)
		require.True(t, ok)
		require.Equal(t, "b64_json", out.ResponseFormat)
	})

	t.Run("multipart gpt-image-2.6 edit forwards gif params and detects image/gif", func(t *testing.T) {
		var body bytes.Buffer
		writer := multipart.NewWriter(&body)
		require.NoError(t, writer.WriteField("model", "gpt-image-2.6"))
		require.NoError(t, writer.WriteField("prompt", "turn into looping animation"))
		require.NoError(t, writer.WriteField("output_format", "gif"))
		require.NoError(t, writer.WriteField("frame_count", "9"))
		require.NoError(t, writer.WriteField("frame_duration_ms", "200"))
		require.NoError(t, writer.WriteField("response_format", "url"))
		part, err := writer.CreateFormFile("image", "ref.gif")
		require.NoError(t, err)
		_, err = part.Write([]byte("GIF89a"))
		require.NoError(t, err)
		require.NoError(t, writer.Close())

		c, _ := gin.CreateTestContext(httptest.NewRecorder())
		c.Request = httptest.NewRequest(http.MethodPost, "/pg/images/edits", &body)
		c.Request.Header.Set("Content-Type", writer.FormDataContentType())

		info := &relaycommon.RelayInfo{
			ChannelMeta:  &relaycommon.ChannelMeta{ChannelType: constant.ChannelTypeOpenAI},
			RelayMode:    relayconstant.RelayModeImagesEdits,
			IsPlayground: true,
		}
		converted, err := (&Adaptor{}).ConvertImageRequest(c, info, dto.ImageRequest{Model: "gpt-image-2.6", Prompt: "turn into looping animation"})
		require.NoError(t, err)
		convertedBody, ok := converted.(*bytes.Buffer)
		require.True(t, ok)

		replayed := httptest.NewRequest(http.MethodPost, "/v1/images/edits", bytes.NewReader(convertedBody.Bytes()))
		replayed.Header.Set("Content-Type", c.Request.Header.Get("Content-Type"))
		require.NoError(t, replayed.ParseMultipartForm(32<<20))
		require.Equal(t, "gif", replayed.PostForm.Get("output_format"))
		require.Equal(t, "9", replayed.PostForm.Get("frame_count"))
		require.Equal(t, "200", replayed.PostForm.Get("frame_duration_ms"))
		require.Empty(t, replayed.PostForm["response_format"])
		require.Len(t, replayed.MultipartForm.File["image"], 1)
		require.Equal(t, "image/gif", replayed.MultipartForm.File["image"][0].Header.Get("Content-Type"))
	})
}
