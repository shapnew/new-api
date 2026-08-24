// Package endpointmap 提供可配置的「模型 → 上游端点/格式」映射表。
//
// 三条不可逾越的边界：
//  1. 表只能选择已注册的转换器，不能凭空描述格式转换；
//  2. 只改变出站 URL 与请求/响应体的字节级塑形，不改变 handler 路由；
//  3. 流式请求一律不走映射表（handler 层负责跳过）。
//
// 未命中 / 配置关闭 / 转换器缺失时一律返回 false，请求走原有逻辑（零回归）。
package endpointmap

import (
	"context"
	"fmt"
	"strings"
	"sync"

	"github.com/QuantumNous/new-api/logger"
	"github.com/QuantumNous/new-api/setting/operation_setting"
)

// RequestConverter 塑形请求体；endpointOverride 非空表示内容感知型转换器
// 根据请求内容选择的出站端点（仅当规则 endpoint 留空时生效，表优先）。
type RequestConverter func(body []byte, model string) (converted []byte, endpointOverride string, err error)

// ResponseConverter 塑形响应体。
//
// 契约：转换后的响应必须包含 OpenAI 格式的合法 usage 字段供计费使用；
// 违反该契约的转换器会导致请求被兜底计费（见 handler 层），并产生错误日志。
type ResponseConverter func(body []byte, model string) ([]byte, error)

type Resolved struct {
	RuleName          string
	Endpoint          string // 规则里的 endpoint；可能为空（委托给转换器）
	RequestConverter  RequestConverter
	ResponseConverter ResponseConverter
}

var (
	mu                 sync.RWMutex
	requestConverters  = map[string]RequestConverter{}
	responseConverters = map[string]ResponseConverter{}
	// contentAware 标记能在 endpoint 留空的规则里使用的请求转换器
	contentAware = map[string]bool{}
)

// RegisterRequest 注册普通请求转换器（塑形，不选端点）。
func RegisterRequest(name string, fn RequestConverter) {
	mu.Lock()
	defer mu.Unlock()
	requestConverters[name] = fn
}

// RegisterContentAwareRequest 注册内容感知型请求转换器（可返回 endpointOverride）。
func RegisterContentAwareRequest(name string, fn RequestConverter) {
	mu.Lock()
	defer mu.Unlock()
	requestConverters[name] = fn
	contentAware[name] = true
}

// RegisterResponse 注册响应转换器。
func RegisterResponse(name string, fn ResponseConverter) {
	mu.Lock()
	defer mu.Unlock()
	responseConverters[name] = fn
}

func init() {
	RegisterRequest("passthrough", func(body []byte, _ string) ([]byte, string, error) {
		return body, "", nil
	})
}

// ValidateConverters 校验配置里引用的转换器名都已注册。
// endpoint 留空的规则必须引用内容感知型转换器。
func ValidateConverters(cfg *operation_setting.ModelEndpointConfig) error {
	if cfg == nil {
		return nil
	}
	mu.RLock()
	defer mu.RUnlock()
	for i, rule := range cfg.Rules {
		if rule.RequestConverter != "" {
			if _, ok := requestConverters[rule.RequestConverter]; !ok {
				return fmt.Errorf("rule #%d (%s): unknown request_converter %q", i, rule.Name, rule.RequestConverter)
			}
			if rule.Endpoint == "" && !contentAware[rule.RequestConverter] {
				return fmt.Errorf("rule #%d (%s): endpoint is empty, so request_converter %q must be content-aware", i, rule.Name, rule.RequestConverter)
			}
		}
		if rule.ResponseConverter != "" {
			if _, ok := responseConverters[rule.ResponseConverter]; !ok {
				return fmt.Errorf("rule #%d (%s): unknown response_converter %q", i, rule.Name, rule.ResponseConverter)
			}
		}
	}
	return nil
}

// matchRule 判断模型名是否命中。匹配统一小写化，避免表与转换器大小写语义不一致。
// kind: "exact" | "prefix" | "contains"
func matchRule(kind, pattern, model string) bool {
	p := strings.ToLower(pattern)
	m := strings.ToLower(model)
	switch kind {
	case "prefix":
		return strings.HasPrefix(m, p)
	case "contains":
		return strings.Contains(m, p)
	default:
		return m == p
	}
}

func parseMatch(match string) (kind, pattern string) {
	if prefix, ok := strings.CutPrefix(match, "prefix:"); ok {
		return "prefix", prefix
	}
	if c, ok := strings.CutPrefix(match, "contains:"); ok {
		return "contains", c
	}
	return "exact", match
}

// Resolve 按入站格式 + 渠道类型 + 模型名查表。
// 匹配优先级：精确 > prefix > contains；同级按数组顺序，命中即停。
// 未命中、配置关闭、转换器名查不到（fail-safe）均返回 nil, false。
func Resolve(ctx context.Context, relayFormat string, channelType int, model string) (*Resolved, bool) {
	cfg := operation_setting.GetModelEndpointRules()
	if !cfg.Enabled || len(cfg.Rules) == 0 {
		return nil, false
	}

	// 按优先级分桶，桶内保持数组顺序
	var exact, prefix, contains []operation_setting.EndpointRule
	for _, rule := range cfg.Rules {
		if rule.RelayFormat != relayFormat {
			continue
		}
		if rule.ChannelType != 0 && rule.ChannelType != channelType {
			continue
		}
		switch kind, pattern := parseMatch(rule.Match); {
		case kind == "exact":
			if matchRule("exact", pattern, model) {
				exact = append(exact, rule)
			}
		case kind == "prefix":
			if matchRule("prefix", pattern, model) {
				prefix = append(prefix, rule)
			}
		default:
			if matchRule("contains", pattern, model) {
				contains = append(contains, rule)
			}
		}
	}

	var hit *operation_setting.EndpointRule
	switch {
	case len(exact) > 0:
		hit = &exact[0]
	case len(prefix) > 0:
		hit = &prefix[0]
	case len(contains) > 0:
		hit = &contains[0]
	default:
		return nil, false
	}

	resolved := &Resolved{
		RuleName: hit.Name,
		Endpoint: hit.Endpoint,
	}

	mu.RLock()
	defer mu.RUnlock()
	// endpoint-only 格式（chat/responses/claude/gemini/audio/realtime）不允许 converter——
	// 如果配置绕过校验带了 converter，LogError 并 fail-safe 不命中（走原路）。
	if operation_setting.IsEndpointOnlyFormat(relayFormat) {
		if hit.RequestConverter != "" || hit.ResponseConverter != "" {
			logger.LogError(ctx, fmt.Sprintf("endpointmap: rule %q is for endpoint-only format %q but has converters (request=%q, response=%q); converters are not supported on this format, falling back to default path", hit.Name, relayFormat, hit.RequestConverter, hit.ResponseConverter))
			return nil, false
		}
		return resolved, true
	}
	if hit.RequestConverter != "" {
		fn, ok := requestConverters[hit.RequestConverter]
		if !ok {
			// fail-safe：查不到就走原路，不要报错中断请求
			logger.LogError(ctx, fmt.Sprintf("endpointmap: rule %q references unknown request_converter %q, falling back to default path", hit.Name, hit.RequestConverter))
			return nil, false
		}
		resolved.RequestConverter = fn
	}
	if hit.ResponseConverter != "" {
		fn, ok := responseConverters[hit.ResponseConverter]
		if !ok {
			logger.LogError(ctx, fmt.Sprintf("endpointmap: rule %q references unknown response_converter %q, falling back to default path", hit.Name, hit.ResponseConverter))
			return nil, false
		}
		resolved.ResponseConverter = fn
	}

	logger.LogInfo(ctx, fmt.Sprintf("endpointmap: rule %q matched model %s (format=%s, channel_type=%d), endpoint=%q", hit.Name, model, relayFormat, channelType, hit.Endpoint))
	return resolved, true
}
