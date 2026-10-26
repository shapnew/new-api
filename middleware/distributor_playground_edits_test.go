package middleware

import (
	"bytes"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/relaykit/dto"

	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// A playground reference-image request is multipart: the distributor must read
// the model and the chosen group from its form fields, and the body must stay
// readable for the relay afterwards.
func TestPlaygroundEditsMultipartModelAndGroup(t *testing.T) {
	gin.SetMode(gin.TestMode)
	var body bytes.Buffer
	writer := multipart.NewWriter(&body)
	require.NoError(t, writer.WriteField("model", "gpt-image-2.5"))
	require.NoError(t, writer.WriteField("prompt", "add a tiny star"))
	require.NoError(t, writer.WriteField("group", "vip"))
	part, err := writer.CreateFormFile("image", "ref.png")
	require.NoError(t, err)
	_, err = part.Write([]byte("\x89PNG\r\n\x1a\nfake"))
	require.NoError(t, err)
	require.NoError(t, writer.Close())

	recorder := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(recorder)
	c.Request = httptest.NewRequest(http.MethodPost, "/pg/images/edits", bytes.NewReader(body.Bytes()))
	c.Request.Header.Set("Content-Type", writer.FormDataContentType())

	modelRequest, _, err := getModelRequest(c)
	require.NoError(t, err)
	assert.Equal(t, "gpt-image-2.5", modelRequest.Model)

	playgroundRequest := &dto.PlayGroundRequest{}
	require.NoError(t, common.UnmarshalBodyReusable(c, playgroundRequest))
	assert.Equal(t, "vip", playgroundRequest.Group)

	form, err := common.ParseMultipartFormReusable(c)
	require.NoError(t, err)
	assert.Equal(t, "add a tiny star", form.Value["prompt"][0])
	assert.Len(t, form.File["image"], 1)
}
