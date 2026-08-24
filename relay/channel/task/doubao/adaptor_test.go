package doubao

import (
	"bytes"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/QuantumNous/new-api/common"
	relaycommon "github.com/QuantumNous/new-api/relay/common"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

func TestDoubaoVideoSubmitAndPollUseMappedPlaygroundFields(t *testing.T) {
	gin.SetMode(gin.TestMode)
	var submitBody []byte
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		require.Equal(t, "Bearer test-key", r.Header.Get("Authorization"))
		if r.Method == http.MethodPost {
			require.Equal(t, "/api/v3/contents/generations/tasks", r.URL.Path)
			submitBody, _ = io.ReadAll(r.Body)
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`{"id":"upstream-task-1"}`))
			return
		}
		require.Equal(t, http.MethodGet, r.Method)
		require.Equal(t, "/api/v3/contents/generations/tasks/upstream-task-1", r.URL.Path)
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"id":"upstream-task-1","status":"succeeded","content":{"video_url":"https://example.com/video.mp4"}}`))
	}))
	defer server.Close()

	adaptor := &TaskAdaptor{}
	info := &relaycommon.RelayInfo{
		ChannelMeta:   &relaycommon.ChannelMeta{ChannelBaseUrl: server.URL, ApiKey: "test-key"},
		TaskRelayInfo: &relaycommon.TaskRelayInfo{PublicTaskID: "task_public_1"},
	}
	adaptor.Init(info)
	context, _ := gin.CreateTestContext(httptest.NewRecorder())
	context.Request = httptest.NewRequest(http.MethodPost, "/v1/video/generations", strings.NewReader(""))
	context.Request.Header.Set("Content-Type", "application/json")
	context.Set("task_request", relaycommon.TaskSubmitReq{
		Model:    "seedance-1-0-pro",
		Prompt:   "animate the reference",
		Image:    "https://example.com/first.png",
		Duration: 5,
		Metadata: map[string]interface{}{"resolution": "1080P", "ratio": "9:16"},
	})

	body, err := adaptor.BuildRequestBody(context, info)
	require.NoError(t, err)
	response, err := adaptor.DoRequest(context, info, body)
	require.NoError(t, err)
	_, _, taskErr := adaptor.DoResponse(context, response, info)
	require.Nil(t, taskErr)
	require.NotEmpty(t, submitBody)
	require.Contains(t, string(submitBody), `"image_url":{"url":"https://example.com/first.png"}`)
	require.Contains(t, string(submitBody), `"duration":5`)
	require.Contains(t, string(submitBody), `"resolution":"1080P"`)
	require.NotContains(t, string(submitBody), "inputAssetId")

	pollResponse, err := adaptor.FetchTask(server.URL, "test-key", map[string]any{"task_id": "upstream-task-1"}, "")
	require.NoError(t, err)
	pollBody, err := io.ReadAll(pollResponse.Body)
	require.NoError(t, err)
	require.NoError(t, pollResponse.Body.Close())
	require.Equal(t, `{"id":"upstream-task-1","status":"succeeded","content":{"video_url":"https://example.com/video.mp4"}}`, string(bytes.TrimSpace(pollBody)))

	var parsed map[string]any
	require.NoError(t, common.Unmarshal(submitBody, &parsed))
	_, ok := parsed["media"]
	require.False(t, ok)
}
