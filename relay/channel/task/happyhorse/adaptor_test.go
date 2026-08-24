package happyhorse

import (
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	relaycommon "github.com/QuantumNous/new-api/relay/common"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestResolveResolutionUsesBilledTierForAllInputs(t *testing.T) {
	tests := []struct {
		name       string
		model      string
		metadata   map[string]interface{}
		wantBase   string
		wantRes    string
		wantErrMsg string
	}{
		{
			name:     "unsuffixed defaults to 720P",
			model:    "happyhorse-1.1-t2v",
			wantBase: "happyhorse-1.1-t2v",
			wantRes:  Resolution720P,
		},
		{
			name:     "unsuffixed metadata selects and bills 1080P",
			model:    "happyhorse-1.1-t2v",
			metadata: map[string]interface{}{"resolution": "1080p"},
			wantBase: "happyhorse-1.1-t2v",
			wantRes:  Resolution1080P,
		},
		{
			name:     "suffix fixes tier",
			model:    "happyhorse-1.1-t2v-1080p",
			metadata: map[string]interface{}{"resolution": "1080P"},
			wantBase: "happyhorse-1.1-t2v",
			wantRes:  Resolution1080P,
		},
		{
			name:       "suffix and metadata cannot disagree",
			model:      "happyhorse-1.1-t2v-720p",
			metadata:   map[string]interface{}{"resolution": "1080P"},
			wantErrMsg: "conflicts with billing tier",
		},
		{
			name:       "invalid metadata is rejected",
			model:      "happyhorse-1.1-t2v",
			metadata:   map[string]interface{}{"resolution": "4K"},
			wantErrMsg: "unsupported resolution",
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			base, resolution, err := resolveResolution(relaycommon.TaskSubmitReq{
				Model:    tt.model,
				Metadata: tt.metadata,
			}, tt.model)
			if tt.wantErrMsg != "" {
				require.Error(t, err)
				assert.Contains(t, err.Error(), tt.wantErrMsg)
				return
			}
			require.NoError(t, err)
			assert.Equal(t, tt.wantBase, base)
			assert.Equal(t, tt.wantRes, resolution)
		})
	}
}

func TestHappyHorseResolutionRatiosCharge1080P(t *testing.T) {
	require.Equal(t, 1.0, ResolutionRatios[Resolution720P])
	assert.Greater(t, ResolutionRatios[Resolution1080P], ResolutionRatios[Resolution720P])
}

func TestValidateBillingRequestRejectsMappedResolutionBeforeCharge(t *testing.T) {
	gin.SetMode(gin.TestMode)
	c, _ := gin.CreateTestContext(httptest.NewRecorder())
	c.Set("task_request", relaycommon.TaskSubmitReq{
		Model: "happyhorse-1.1-t2v",
	})

	adaptor := &TaskAdaptor{}
	err := adaptor.ValidateBillingRequest(c, &relaycommon.RelayInfo{
		ChannelMeta: &relaycommon.ChannelMeta{
			IsModelMapped:     true,
			UpstreamModelName: "happyhorse-1.1-t2v-1440p",
		},
	})

	require.Error(t, err)
	assert.Contains(t, err.Error(), "unsupported resolution suffix")
}

func TestHappyHorseBuildRequestBodyMapsMediaByVideoMode(t *testing.T) {
	gin.SetMode(gin.TestMode)
	tests := []struct {
		name      string
		request   relaycommon.TaskSubmitReq
		wantMedia []MediaItem
	}{
		{
			name: "t2v omits stale images",
			request: relaycommon.TaskSubmitReq{
				Model:  "aliyun/wan2.7-t2v",
				Prompt: "A city at night",
				Images: []string{"https://example.com/stale.png"},
			},
		},
		{
			name: "i2v maps first and last frames",
			request: relaycommon.TaskSubmitReq{
				Model:  "aliyun/wan2.7-i2v",
				Prompt: "A cat starts running",
				Images: []string{"https://example.com/first.png", "https://example.com/last.png"},
			},
			wantMedia: []MediaItem{
				{Type: "first_frame", URL: "https://example.com/first.png"},
				{Type: "last_frame", URL: "https://example.com/last.png"},
			},
		},
		{
			name: "r2v maps every image as a reference",
			request: relaycommon.TaskSubmitReq{
				Model:  "aliyun/wan2.7-r2v",
				Prompt: "Use the references",
				Images: []string{"https://example.com/one.png", "https://example.com/two.png"},
			},
			wantMedia: []MediaItem{
				{Type: "reference_image", URL: "https://example.com/one.png"},
				{Type: "reference_image", URL: "https://example.com/two.png"},
			},
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			c, _ := gin.CreateTestContext(httptest.NewRecorder())
			c.Set("task_request", tt.request)

			body, err := (&TaskAdaptor{}).BuildRequestBody(c, &relaycommon.RelayInfo{
				ChannelMeta: &relaycommon.ChannelMeta{},
			})
			require.NoError(t, err)
			data, err := io.ReadAll(body)
			require.NoError(t, err)

			var videoRequest VideoRequest
			require.NoError(t, common.Unmarshal(data, &videoRequest))
			assert.Equal(t, tt.wantMedia, videoRequest.Media)
		})
	}
}

func TestHappyHorseValidateBillingRequestRejectsImageModesWithoutMedia(t *testing.T) {
	gin.SetMode(gin.TestMode)
	tests := []struct {
		model   string
		wantErr string
	}{
		{model: "aliyun/wan2.7-i2v", wantErr: "i2v requires"},
		{model: "aliyun/wan2.7-r2v", wantErr: "r2v requires"},
	}

	for _, tt := range tests {
		t.Run(tt.model, func(t *testing.T) {
			c, _ := gin.CreateTestContext(httptest.NewRecorder())
			c.Set("task_request", relaycommon.TaskSubmitReq{Model: tt.model, Prompt: "test"})

			err := (&TaskAdaptor{}).ValidateBillingRequest(c, &relaycommon.RelayInfo{
				ChannelMeta: &relaycommon.ChannelMeta{},
			})
			require.Error(t, err)
			assert.Contains(t, err.Error(), tt.wantErr)
		})
	}
}

func TestHappyHorseValidateBillingRequestRejectsTooManyR2VReferences(t *testing.T) {
	gin.SetMode(gin.TestMode)
	c, _ := gin.CreateTestContext(httptest.NewRecorder())
	c.Set("task_request", relaycommon.TaskSubmitReq{
		Model:  "aliyun/wan2.7-r2v",
		Prompt: "test",
		Images: []string{"1", "2", "3", "4", "5", "6"},
	})

	err := (&TaskAdaptor{}).ValidateBillingRequest(c, &relaycommon.RelayInfo{
		ChannelMeta: &relaycommon.ChannelMeta{},
	})

	require.Error(t, err)
	assert.Contains(t, err.Error(), "at most 5 reference media items")
}

func TestDoResponseAcceptsOpenAIGenerationID(t *testing.T) {
	gin.SetMode(gin.TestMode)
	recorder := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(recorder)
	response := &http.Response{
		StatusCode: http.StatusOK,
		Body:       io.NopCloser(strings.NewReader(`{"id":"upstream-generation-id","object":"video.generation","status":"PENDING"}`)),
	}

	adaptor := &TaskAdaptor{}
	taskID, taskData, taskErr := adaptor.DoResponse(c, response, &relaycommon.RelayInfo{
		TaskRelayInfo: &relaycommon.TaskRelayInfo{
			PublicTaskID: "public-task-id",
		},
		OriginModelName: "wan2.7-t2v-720p",
	})

	require.Nil(t, taskErr)
	assert.Equal(t, "upstream-generation-id", taskID)
	assert.Contains(t, string(taskData), `"id":"upstream-generation-id"`)
}

func TestFetchTaskAcceptsGenerationID(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		assert.Equal(t, "/v1/videos/generations/upstream-generation-id", r.URL.Path)
		assert.Equal(t, "Bearer test-key", r.Header.Get("Authorization"))
		w.WriteHeader(http.StatusOK)
	}))
	defer server.Close()

	adaptor := &TaskAdaptor{}
	response, err := adaptor.FetchTask(server.URL, "test-key", map[string]any{
		"id": "upstream-generation-id",
	}, "")

	require.NoError(t, err)
	assert.Equal(t, http.StatusOK, response.StatusCode)
	assert.NoError(t, response.Body.Close())
}

func TestFetchTaskPassesModelQuery(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		assert.Equal(t, "aliyun/wan2.7-i2v", r.URL.Query().Get("model"))
		w.WriteHeader(http.StatusOK)
	}))
	defer server.Close()

	adaptor := &TaskAdaptor{}
	response, err := adaptor.FetchTask(server.URL, "test-key", map[string]any{
		"task_id": "upstream-generation-id",
		"model":   "aliyun/wan2.7-i2v",
	}, "")

	require.NoError(t, err)
	assert.Equal(t, http.StatusOK, response.StatusCode)
	assert.NoError(t, response.Body.Close())
}

func TestParseTaskResultIsCaseInsensitive(t *testing.T) {
	adaptor := &TaskAdaptor{}

	succeeded, err := adaptor.ParseTaskResult([]byte(`{"status":"SUCCEEDED","data":[{"url":"https://example.com/video.mp4"}]}`))
	require.NoError(t, err)
	assert.Equal(t, model.TaskStatusSuccess, succeeded.Status)
	assert.Equal(t, "https://example.com/video.mp4", succeeded.Url)

	failed, err := adaptor.ParseTaskResult([]byte(`{"status":"FAILED","error":{"message":"upstream failed"}}`))
	require.NoError(t, err)
	assert.Equal(t, model.TaskStatusFailure, failed.Status)
	assert.Equal(t, "upstream failed", failed.Reason)
}
