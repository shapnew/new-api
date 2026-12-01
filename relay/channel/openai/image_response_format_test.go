package openai

import (
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	relaycommon "github.com/QuantumNous/new-api/relay/common"
	"github.com/QuantumNous/new-api/relaykit/dto"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

func TestOpenaiImageHandlerFiltersUnselectedImageRepresentation(t *testing.T) {
	for _, test := range []struct {
		name           string
		responseFormat string
		wantField      string
		dropField      string
	}{
		{name: "url", responseFormat: "url", wantField: `"url":"https://example.com/image.png"`, dropField: "b64_json"},
		{name: "base64", responseFormat: "b64_json", wantField: `"b64_json":"encoded-image"`, dropField: "https://example.com/image.png"},
	} {
		t.Run(test.name, func(t *testing.T) {
			recorder := httptest.NewRecorder()
			context, _ := gin.CreateTestContext(recorder)
			context.Request = httptest.NewRequest(http.MethodPost, "/v1/images/generations", nil)
			response := &http.Response{
				StatusCode: http.StatusOK,
				Body:       io.NopCloser(strings.NewReader(`{"created":1710000000,"data":[{"url":"https://example.com/image.png","b64_json":"encoded-image"}]}`)),
				Header:     http.Header{"Content-Type": []string{"application/json"}},
			}
			info := &relaycommon.RelayInfo{
				ChannelMeta: &relaycommon.ChannelMeta{},
				Request:     &dto.ImageRequest{ResponseFormat: test.responseFormat},
			}

			_, newAPIError := OpenaiImageHandler(context, info, response)
			require.Nil(t, newAPIError)
			require.Contains(t, recorder.Body.String(), test.wantField)
			require.NotContains(t, recorder.Body.String(), test.dropField)
		})
	}
}

func TestOpenaiImageHandlerReportsImageURLConversionFailure(t *testing.T) {
	recorder := httptest.NewRecorder()
	context, _ := gin.CreateTestContext(recorder)
	context.Request = httptest.NewRequest(http.MethodPost, "/v1/images/generations", nil)
	response := &http.Response{
		StatusCode: http.StatusOK,
		Body:       io.NopCloser(strings.NewReader(`{"created":1710000000,"data":[{"url":"https://example.com/image.png"}]}`)),
		Header:     http.Header{"Content-Type": []string{"application/json"}},
	}
	info := &relaycommon.RelayInfo{
		ChannelMeta: &relaycommon.ChannelMeta{},
		Request:     &dto.ImageRequest{ResponseFormat: "b64_json"},
	}

	_, newAPIError := OpenaiImageHandler(context, info, response)
	require.NotNil(t, newAPIError)
	require.Contains(t, newAPIError.Error(), "failed to convert image url to base64")
}

func TestOpenaiImageStreamChunkFiltersUnselectedRepresentation(t *testing.T) {
	recorder := httptest.NewRecorder()
	context, _ := gin.CreateTestContext(recorder)
	context.Request = httptest.NewRequest(http.MethodPost, "/v1/images/generations", nil)

	err := writeOpenaiImageStreamChunkWithFormat(context, []byte(`{"type":"image_generation.completed","url":"https://example.com/image.png","b64_json":"encoded-image"}`), "url")
	require.NoError(t, err)
	require.Contains(t, recorder.Body.String(), `"url":"https://example.com/image.png"`)
	require.NotContains(t, recorder.Body.String(), "b64_json")
}

func TestOpenaiImageResponseConvertsBase64ToTemporaryURL(t *testing.T) {
	body := []byte(`{"created":1710000000,"data":[{"b64_json":"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII="}]}`)
	filtered, err := filterOpenAIImageResponse(body, "url")
	require.NoError(t, err)
	require.Contains(t, string(filtered), `"url":"http://localhost:3000/api/images/generated/`)
	require.NotContains(t, string(filtered), "b64_json")

	gifBody := []byte(`{"created":1710000000,"output_format":"gif","data":[{"b64_json":"R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"}]}`)
	filteredGif, err := filterOpenAIImageResponse(gifBody, "url")
	require.NoError(t, err)
	require.Contains(t, string(filteredGif), `"output_format":"gif"`)
	require.Contains(t, string(filteredGif), `"url":"http://localhost:3000/api/images/generated/`)
	require.NotContains(t, string(filteredGif), "b64_json")
}
