package operation_setting

import (
	"fmt"
	"strings"
	"sync/atomic"

	"github.com/QuantumNous/new-api/common"
)

// EndpointRule 单条「模型 → 上游端点/格式」映射规则。
// 只能选择代码里已注册的转换器；endpoint 非空时以表为准，
// 留空时委托给内容感知型转换器决定出站端点。
type EndpointRule struct {
	Name              string `json:"name"`
	Match             string `json:"match"` // 精确 "text-embedding-v4" / "prefix:qwen3-vl" / "contains:vl"
	RelayFormat       string `json:"relay_format"`
	Endpoint          string `json:"endpoint"` // 必须以 / 开头；留空 = 委托给内容感知型 request_converter
	RequestConverter  string `json:"request_converter"`
	ResponseConverter string `json:"response_converter"`
	ChannelType       int    `json:"channel_type"` // 0 = 不限渠道
}

type ModelEndpointConfig struct {
	Enabled bool           `json:"enabled"`
	Rules   []EndpointRule `json:"rules"`
}

// allowedEndpointRuleFormats 第一版只放行非流式、JSON 进 JSON 出的格式。
// chat/responses/claude/gemini（流式主战场）以及 audio（二进制响应）、
// images/edits（multipart 请求）明确排除；images/generations 为 JSON 可纳入。
var allowedEndpointRuleFormats = map[string]bool{
	"embedding":    true,
	"rerank":       true,
	"openai_image": true,
}

var modelEndpointValue atomic.Value // stores *ModelEndpointConfig; safe for concurrent read/write

func init() {
	modelEndpointValue.Store(&ModelEndpointConfig{Enabled: false, Rules: []EndpointRule{}})
}

// GetModelEndpointRules 返回当前配置快照，调用方只读。
func GetModelEndpointRules() *ModelEndpointConfig {
	return modelEndpointValue.Load().(*ModelEndpointConfig)
}

// SetModelEndpointConfig 原子替换整体配置。
func SetModelEndpointConfig(cfg *ModelEndpointConfig) {
	if cfg == nil {
		cfg = &ModelEndpointConfig{Enabled: false, Rules: []EndpointRule{}}
	}
	modelEndpointValue.Store(cfg)
}

// ParseModelEndpointConfig 解析并做结构校验（converter 名是否已注册由 endpointmap 校验）。
func ParseModelEndpointConfig(jsonString string) (*ModelEndpointConfig, error) {
	var cfg ModelEndpointConfig
	if err := common.Unmarshal([]byte(jsonString), &cfg); err != nil {
		return nil, fmt.Errorf("invalid ModelEndpointRules JSON: %w", err)
	}
	if cfg.Rules == nil {
		cfg.Rules = []EndpointRule{}
	}
	for i, rule := range cfg.Rules {
		if strings.TrimSpace(rule.Match) == "" {
			return nil, fmt.Errorf("rule #%d (%s): match must not be empty", i, rule.Name)
		}
		if !allowedEndpointRuleFormats[rule.RelayFormat] {
			return nil, fmt.Errorf("rule #%d (%s): relay_format %q is not supported (allowed: embedding, rerank)", i, rule.Name, rule.RelayFormat)
		}
		if rule.Endpoint == "" && rule.RequestConverter == "" {
			return nil, fmt.Errorf("rule #%d (%s): endpoint is empty, so request_converter must be set (content-aware)", i, rule.Name)
		}
		if rule.Endpoint != "" && !strings.HasPrefix(rule.Endpoint, "/") {
			return nil, fmt.Errorf("rule #%d (%s): endpoint must start with '/'", i, rule.Name)
		}
	}
	return &cfg, nil
}

// UpdateModelEndpointRulesByJsonString 解析 + 校验 + 原子写入。
func UpdateModelEndpointRulesByJsonString(jsonString string) error {
	cfg, err := ParseModelEndpointConfig(jsonString)
	if err != nil {
		return err
	}
	SetModelEndpointConfig(cfg)
	return nil
}

// ModelEndpointRules2JsonString 用于 OptionMap 初始化与回显。
func ModelEndpointRules2JsonString() string {
	jsonBytes, err := common.Marshal(GetModelEndpointRules())
	if err != nil {
		return `{"enabled":false,"rules":[]}`
	}
	return string(jsonBytes)
}
