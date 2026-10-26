package openai

import (
	"bytes"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"testing"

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
