package endpointmap

import (
	"context"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/QuantumNous/new-api/setting/operation_setting"
)

func setConfig(t *testing.T, enabled bool, rules ...operation_setting.EndpointRule) {
	t.Helper()
	operation_setting.SetModelEndpointConfig(&operation_setting.ModelEndpointConfig{Enabled: enabled, Rules: rules})
	t.Cleanup(func() {
		operation_setting.SetModelEndpointConfig(&operation_setting.ModelEndpointConfig{Enabled: false, Rules: []operation_setting.EndpointRule{}})
	})
}

func rule(match, format, endpoint string) operation_setting.EndpointRule {
	return operation_setting.EndpointRule{Match: match, RelayFormat: format, Endpoint: endpoint, RequestConverter: "passthrough"}
}

func TestResolveDisabledOrEmpty(t *testing.T) {
	setConfig(t, false, rule("text-embedding-v4", "embedding", "/v1/x"))
	_, ok := Resolve(context.Background(), "embedding", 1, "text-embedding-v4")
	assert.False(t, ok, "enabled=false must never match")

	setConfig(t, true)
	_, ok = Resolve(context.Background(), "embedding", 1, "text-embedding-v4")
	assert.False(t, ok, "empty rules must never match")
}

func TestResolveMatchPriority(t *testing.T) {
	exact := rule("text-embedding-v4", "embedding", "/exact")
	prefix := rule("prefix:text-embedding", "embedding", "/prefix")
	contains := rule("contains:embedding", "embedding", "/contains")

	// 精确 > prefix > contains
	setConfig(t, true, contains, prefix, exact)
	r, ok := Resolve(context.Background(), "embedding", 0, "text-embedding-v4")
	require.True(t, ok)
	assert.Equal(t, "/exact", r.Endpoint)

	// prefix > contains（数组顺序 contains 在前也不影响优先级）
	setConfig(t, true, contains, prefix)
	r, ok = Resolve(context.Background(), "embedding", 0, "text-embedding-v4")
	require.True(t, ok)
	assert.Equal(t, "/prefix", r.Endpoint)

	// 同级按数组顺序，命中即停
	first := rule("prefix:text", "embedding", "/first")
	second := rule("prefix:text-embedding", "embedding", "/second")
	setConfig(t, true, first, second)
	r, ok = Resolve(context.Background(), "embedding", 0, "text-embedding-v4")
	require.True(t, ok)
	assert.Equal(t, "/first", r.Endpoint)
}

func TestResolveFormatAndChannelFilters(t *testing.T) {
	setConfig(t, true, rule("m", "embedding", "/v1/x"))
	_, ok := Resolve(context.Background(), "rerank", 0, "m")
	assert.False(t, ok, "relay_format mismatch must not match")

	withChannel := operation_setting.EndpointRule{Match: "m", RelayFormat: "embedding", Endpoint: "/v1/x", RequestConverter: "passthrough", ChannelType: 1}
	setConfig(t, true, withChannel)
	_, ok = Resolve(context.Background(), "embedding", 17, "m")
	assert.False(t, ok, "channel_type mismatch must not match")

	r, ok := Resolve(context.Background(), "embedding", 1, "m")
	require.True(t, ok)
	assert.Equal(t, "/v1/x", r.Endpoint)
}

func TestResolveUnknownConverterFailsSafe(t *testing.T) {
	bad := operation_setting.EndpointRule{Match: "m", RelayFormat: "embedding", Endpoint: "/v1/x", RequestConverter: "no_such_converter"}
	setConfig(t, true, bad)
	_, ok := Resolve(context.Background(), "embedding", 0, "m")
	assert.False(t, ok, "unknown converter must fall back to default path")
}

func TestMatchCaseInsensitive(t *testing.T) {
	setConfig(t, true, rule("prefix:Qwen3-VL", "embedding", "/v1/x"))
	_, ok := Resolve(context.Background(), "embedding", 0, "qwen3-vl-embedding")
	assert.True(t, ok, "matching must be case-insensitive")
}

func TestValidateConverters(t *testing.T) {
	RegisterRequest("tmp_normal", func(b []byte, _ string) ([]byte, string, error) { return b, "", nil })
	RegisterContentAwareRequest("tmp_aware", func(b []byte, _ string) ([]byte, string, error) { return b, "/tmp", nil })
	RegisterResponse("tmp_resp", func(b []byte, _ string) ([]byte, error) { return b, nil })
	t.Cleanup(func() {
		mu.Lock()
		delete(requestConverters, "tmp_normal")
		delete(requestConverters, "tmp_aware")
		delete(contentAware, "tmp_aware")
		delete(responseConverters, "tmp_resp")
		mu.Unlock()
	})

	require.NoError(t, ValidateConverters(&operation_setting.ModelEndpointConfig{Rules: []operation_setting.EndpointRule{
		{Match: "a", RelayFormat: "embedding", RequestConverter: "tmp_aware"},
		{Match: "b", RelayFormat: "embedding", Endpoint: "/v1/x", RequestConverter: "tmp_normal", ResponseConverter: "tmp_resp"},
	}}))

	unknown := &operation_setting.ModelEndpointConfig{Rules: []operation_setting.EndpointRule{{Match: "a", RelayFormat: "embedding", Endpoint: "/v1/x", RequestConverter: "nope"}}}
	require.Error(t, ValidateConverters(unknown))

	notAware := &operation_setting.ModelEndpointConfig{Rules: []operation_setting.EndpointRule{{Match: "a", RelayFormat: "embedding", RequestConverter: "tmp_normal"}}}
	require.Error(t, ValidateConverters(notAware), "empty endpoint requires a content-aware converter")

	badResp := &operation_setting.ModelEndpointConfig{Rules: []operation_setting.EndpointRule{{Match: "a", RelayFormat: "embedding", Endpoint: "/v1/x", ResponseConverter: "nope"}}}
	require.Error(t, ValidateConverters(badResp))
}

// C3-1: 表规则命中时走表路径，不走原有 handler 路径（表优先，不双重转换）
func TestResolveTableTakesPrecedenceOverHandlerPassthrough(t *testing.T) {
	setConfig(t, true, rule("m", "embedding", "/v1/table-endpoint"))

	r, ok := Resolve(context.Background(), "embedding", 1, "m")
	require.True(t, ok)
	// 表里配的 endpoint 必须被返回，handler 的 passthrough 不应覆盖
	assert.Equal(t, "/v1/table-endpoint", r.Endpoint)
}

// C3-2: endpoint-only 格式（openai/chat）不允许配置 converter，命中后只有 endpoint
func TestEndpointOnlyFormatNoConverter(t *testing.T) {
	chatRule := operation_setting.EndpointRule{
		Name: "chat remap", Match: "test-model", RelayFormat: "openai",
		Endpoint: "/v1/chat/custom",
	}
	setConfig(t, true, chatRule)
	r, ok := Resolve(context.Background(), "openai", 1, "test-model")
	require.True(t, ok)
	assert.Equal(t, "/v1/chat/custom", r.Endpoint)
	// endpoint-only 格式不应有 converter
	assert.Nil(t, r.RequestConverter)
	assert.Nil(t, r.ResponseConverter)
}
