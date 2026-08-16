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

// allowedEndpointRuleFormats 所有允许进入映射表的入站格式，分两类：
//  1. 可转换格式：embedding / rerank / openai_image（JSON 进 JSON 出、非流式），
//     可配置 request/response converter 做字节级塑形；
//  2. 仅端点重写格式（EndpointOnlyFormats）：openai / openai_responses / claude / gemini /
//     openai_audio / openai_realtime，只允许改出站端点，converter 必须为空。
//     body 与响应（含 SSE 流式）完全不动，天然安全。
var allowedEndpointRuleFormats = map[string]bool{
	"embedding":        true,
	"rerank":           true,
	"openai_image":     true,
	"openai":           true,
	"openai_responses": true,
	"claude":           true,
	"gemini":           true,
	"openai_audio":     true,
	"openai_realtime":  true,
}

// EndpointOnlyFormats 这些格式只允许端点重写，不允许配置 converter。
// 端点重写仅对消费 info.RequestURLPath 的渠道生效（OpenAI 兼容家族）。
var EndpointOnlyFormats = map[string]bool{
	"openai":           true,
	"openai_responses": true,
	"claude":           true,
	"gemini":           true,
	"openai_audio":     true,
	"openai_realtime":  true,
}

// IsEndpointOnlyFormat 判断格式是否仅支持端点重写（不允许 converter）。
func IsEndpointOnlyFormat(format string) bool {
	return EndpointOnlyFormats[format]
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
			return nil, fmt.Errorf("rule #%d (%s): relay_format %q is not supported (allowed: embedding, rerank, openai_image, openai, openai_responses, claude, gemini, openai_audio, openai_realtime)", i, rule.Name, rule.RelayFormat)
		}
		// 仅端点重写格式（chat/responses/claude/gemini/audio/realtime）：
		// 只允许改出站端点，不允许配置 converter——不做任何字节级转换，
		// 流式 SSE 天然安全，不触碰历史事故区。
		if EndpointOnlyFormats[rule.RelayFormat] {
			if rule.Endpoint == "" {
				return nil, fmt.Errorf("rule #%d (%s): endpoint-only format %q requires a non-empty endpoint", i, rule.Name, rule.RelayFormat)
			}
			if rule.RequestConverter != "" || rule.ResponseConverter != "" {
				return nil, fmt.Errorf("rule #%d (%s): endpoint-only format %q does not allow converters (only endpoint rewrite is supported, no byte-level transformation)", i, rule.Name, rule.RelayFormat)
			}
		} else {
			// 可转换格式：endpoint 留空时必须配 converter
			if rule.Endpoint == "" && rule.RequestConverter == "" {
				return nil, fmt.Errorf("rule #%d (%s): endpoint is empty, so request_converter must be set (content-aware)", i, rule.Name)
			}
			if rule.Endpoint != "" && !strings.HasPrefix(rule.Endpoint, "/") {
				return nil, fmt.Errorf("rule #%d (%s): endpoint must start with '/'", i, rule.Name)
			}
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
