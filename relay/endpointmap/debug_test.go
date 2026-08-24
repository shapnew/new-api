package endpointmap

import (
	"context"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/QuantumNous/new-api/setting/operation_setting"
)

func TestDebugResolveDisabled(t *testing.T) {
	setConfig(t, false, rule("m", "embedding", "/v1/x"))
	result := DebugResolve(context.Background(), "embedding", 1, "m", nil)
	require.NotNil(t, result)
	assert.False(t, result.Enabled)
	assert.Equal(t, -1, result.MatchedRuleIndex)
	assert.Nil(t, result.Match)
	assert.Contains(t, result.SelectionNote, "未启用")
}

func TestDebugResolveTraceAndMatch(t *testing.T) {
	setConfig(t, true,
		rule("wrong-format", "rerank", "/v1/r"),
		operation_setting.EndpointRule{Name: "text rule", Match: "m", RelayFormat: "embedding", Endpoint: "/v1/x", RequestConverter: "passthrough"},
	)
	result := DebugResolve(context.Background(), "embedding", 1, "m", nil)

	require.Len(t, result.Traces, 2)
	// 未命中规则有原因说明
	assert.False(t, result.Traces[0].Eligible)
	assert.Contains(t, result.Traces[0].Notes, "relay_format")
	// 命中规则
	assert.True(t, result.Traces[1].Eligible)
	assert.Equal(t, "exact", result.Traces[1].PriorityBucket)

	require.NotNil(t, result.Match)
	assert.Equal(t, 1, result.MatchedRuleIndex)
	assert.Equal(t, "/v1/x", result.Match.FinalEndpoint)
	assert.Equal(t, "table", result.Match.EndpointSource)
	assert.True(t, result.Match.RequestConverterFound)
	assert.Contains(t, result.SelectionNote, "exact 优先级桶")
}

func TestDebugResolveShapePreview(t *testing.T) {
	RegisterContentAwareRequest("tmp_shape", func(body []byte, _ string) ([]byte, string, error) {
		return append([]byte(`{"shaped":`), append(body, '}')...), "/v1/shaped-endpoint", nil
	})
	t.Cleanup(func() {
		mu.Lock()
		delete(requestConverters, "tmp_shape")
		delete(contentAware, "tmp_shape")
		mu.Unlock()
	})
	setConfig(t, true, operation_setting.EndpointRule{
		Name: "text", Match: "m", RelayFormat: "embedding",
		Endpoint: "", RequestConverter: "tmp_shape",
	})
	sample := []byte(`{"model":"m","input":"hello"}`)
	result := DebugResolve(context.Background(), "embedding", 1, "m", sample)

	require.NotNil(t, result.Match)
	assert.Empty(t, result.Match.ConvertError)
	assert.Contains(t, result.Match.ConvertedBody, `"shaped":{"model":"m"`)
	assert.Equal(t, "/v1/shaped-endpoint", result.Match.FinalEndpoint)
	assert.Equal(t, "converter", result.Match.EndpointSource)
}

func TestDebugResolveUnknownConverterWarning(t *testing.T) {
	setConfig(t, true, operation_setting.EndpointRule{
		Name: "bad", Match: "m", RelayFormat: "embedding",
		Endpoint: "/v1/x", RequestConverter: "nope", ResponseConverter: "alsonope",
	})
	result := DebugResolve(context.Background(), "embedding", 1, "m", nil)
	require.NotNil(t, result.Match)
	assert.Contains(t, result.Match.ConvertError, "nope")
	assert.Contains(t, result.Match.ConvertError, "alsonope")
}
