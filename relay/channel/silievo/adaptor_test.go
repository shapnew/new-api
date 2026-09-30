package silievo

import (
	"io"
	"net/http/httptest"
	"testing"

	"github.com/QuantumNous/new-api/common"
	relaycommon "github.com/QuantumNous/new-api/relay/common"
	relayconstant "github.com/QuantumNous/new-api/relay/constant"
	"github.com/QuantumNous/new-api/relaykit/dto"

	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

func TestConvertAudioRequestTTSUsesNestedInput(t *testing.T) {
	gin.SetMode(gin.TestMode)
	c, _ := gin.CreateTestContext(httptest.NewRecorder())
	request := dto.AudioRequest{Model: "cosyvoice-v3-flash", Input: "你好", Voice: "longanhuan", ResponseFormat: "wav"}
	info := &relaycommon.RelayInfo{RelayMode: relayconstant.RelayModeAudioSpeech}
	body, err := (&Adaptor{}).ConvertAudioRequest(c, info, request)
	require.NoError(t, err)
	data, err := io.ReadAll(body)
	require.NoError(t, err)
	var converted ttsRequest
	require.NoError(t, common.Unmarshal(data, &converted))
	require.Equal(t, request.Model, converted.Model)
	require.Equal(t, request.Input, converted.Input.Text)
	require.Equal(t, request.Voice, converted.Input.Voice)
	require.Equal(t, request.ResponseFormat, converted.Input.Format)
}

func TestAudioContentTypeAndUnits(t *testing.T) {
	require.Equal(t, "audio/mpeg", audioContentType("mp3"))
	require.Equal(t, "audio/wav", audioContentType("wav"))
	require.Equal(t, "audio/pcm", audioContentType("pcm"))
	require.Equal(t, 1000, audioUnits(60))
	require.Equal(t, 1017, audioUnits(60.99))
}
