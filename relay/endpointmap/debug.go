package endpointmap

import (
	"context"
	"fmt"

	"github.com/QuantumNous/new-api/setting/operation_setting"
)

// DebugRuleTrace 记录单条规则对一次查询的完整评估过程。
type DebugRuleTrace struct {
	Index             int    `json:"index"`
	Name              string `json:"name"`
	Match             string `json:"match"`
	MatchKind         string `json:"match_kind"` // exact / prefix / contains
	RelayFormat       string `json:"relay_format"`
	EndpointOnly      bool   `json:"endpoint_only"` // 只允许端点重写，不允许 converter
	FormatMatch       bool   `json:"format_match"`
	ChannelConfigured int    `json:"channel_configured"` // 0 = 不限
	ChannelMatch      bool   `json:"channel_match"`
	ModelMatch        bool   `json:"model_match"`
	Eligible          bool   `json:"eligible"`        // 三个条件全过，参与优先级排序
	PriorityBucket    string `json:"priority_bucket"` // exact / prefix / contains / ""
	Notes             string `json:"notes,omitempty"` // 未命中的原因说明
}

// DebugConvertResult 转换器解析与塑形预览。
type DebugConvertResult struct {
	RequestConverterName   string `json:"request_converter_name"`
	RequestConverterFound  bool   `json:"request_converter_found"`
	ContentAware           bool   `json:"content_aware"`
	ResponseConverterName  string `json:"response_converter_name"`
	ResponseConverterFound bool   `json:"response_converter_found"`
	EndpointOnly           bool   `json:"endpoint_only"` // 只允许端点重写，无 converter
	EndpointInTable        string `json:"endpoint_in_table"`
	EndpointFromConverter  string `json:"endpoint_from_converter"`
	FinalEndpoint          string `json:"final_endpoint"`
	EndpointSource         string `json:"endpoint_source"` // table / converter / default
	SampleBody             string `json:"sample_body,omitempty"`
	ConvertedBody          string `json:"converted_body,omitempty"`
	ConvertError           string `json:"convert_error,omitempty"`
}

// DebugResult 一次调试查询的完整结果。
type DebugResult struct {
	Enabled          bool                `json:"enabled"`
	TotalRules       int                 `json:"total_rules"`
	Traces           []DebugRuleTrace    `json:"traces"`
	MatchedRuleIndex int                 `json:"matched_rule_index"` // -1 = 未命中
	Match            *DebugConvertResult `json:"match,omitempty"`
	// 优先级选择过程说明（比如"精确桶 1 条，取第 0 条"）
	SelectionNote string `json:"selection_note"`
}

// DebugResolve 按 relayFormat + channelType + model 完整评估映射表，
// 返回逐条规则的匹配 trace、命中结果和（可选）请求塑形预览。
// sampleBody 为空时不做塑形预览。
func DebugResolve(ctx context.Context, relayFormat string, channelType int, model string, sampleBody []byte) *DebugResult {
	result := &DebugResult{MatchedRuleIndex: -1}
	cfg := operation_setting.GetModelEndpointRules()
	result.Enabled = cfg.Enabled
	result.TotalRules = len(cfg.Rules)
	result.Traces = make([]DebugRuleTrace, 0, len(cfg.Rules))

	if !cfg.Enabled {
		result.SelectionNote = "映射表未启用（enabled=false），所有请求走默认链路"
		return result
	}
	if len(cfg.Rules) == 0 {
		result.SelectionNote = "映射表已启用但规则为空，所有请求走默认链路"
		return result
	}

	// 按优先级分桶（桶内保持数组顺序），同时记录每条规则的评估 trace
	buckets := map[string][]int{"exact": {}, "prefix": {}, "contains": {}}
	for i, rule := range cfg.Rules {
		kind, pattern := parseMatch(rule.Match)
		trace := DebugRuleTrace{
			Index:             i,
			Name:              rule.Name,
			Match:             rule.Match,
			MatchKind:         kind,
			RelayFormat:       rule.RelayFormat,
			EndpointOnly:      operation_setting.IsEndpointOnlyFormat(rule.RelayFormat),
			FormatMatch:       rule.RelayFormat == relayFormat,
			ChannelConfigured: rule.ChannelType,
			ChannelMatch:      rule.ChannelType == 0 || rule.ChannelType == channelType,
		}
		trace.ModelMatch = matchRule(kind, pattern, model)
		trace.Eligible = trace.FormatMatch && trace.ChannelMatch && trace.ModelMatch

		switch {
		case !trace.FormatMatch:
			trace.Notes = fmt.Sprintf("relay_format %q != 请求格式 %q", rule.RelayFormat, relayFormat)
		case !trace.ChannelMatch:
			trace.Notes = fmt.Sprintf("规则限定 channel_type=%d，请求 channel_type=%d", rule.ChannelType, channelType)
		case !trace.ModelMatch:
			trace.Notes = fmt.Sprintf("模型名 %q 不匹配 %s", model, rule.Match)
		case trace.EndpointOnly && (rule.RequestConverter != "" || rule.ResponseConverter != ""):
			// endpoint-only 格式配了 converter → 配置违规，fail-safe 不命中
			trace.Notes = fmt.Sprintf("endpoint-only 格式 %q 不允许 converter（request=%q, response=%q）", rule.RelayFormat, rule.RequestConverter, rule.ResponseConverter)
		default:
			trace.PriorityBucket = kind
			buckets[kind] = append(buckets[kind], i)
		}
		result.Traces = append(result.Traces, trace)
	}

	// 优先级：精确 > prefix > contains
	var candidates []int
	var bucketName string
	for _, name := range []string{"exact", "prefix", "contains"} {
		if len(buckets[name]) > 0 {
			candidates = buckets[name]
			bucketName = name
			break
		}
	}
	if len(candidates) == 0 {
		result.SelectionNote = fmt.Sprintf("模型 %q（format=%s, channel_type=%d）未命中任何规则，走默认链路", model, relayFormat, channelType)
		return result
	}

	chosen := candidates[0]
	result.MatchedRuleIndex = chosen
	result.SelectionNote = fmt.Sprintf("命中 %s 优先级桶 %d 条候选，按数组顺序取规则 #%d", bucketName, len(candidates), chosen)

	rule := cfg.Rules[chosen]
	match := &DebugConvertResult{
		RequestConverterName:  rule.RequestConverter,
		ResponseConverterName: rule.ResponseConverter,
		EndpointInTable:       rule.Endpoint,
		EndpointOnly:          operation_setting.IsEndpointOnlyFormat(rule.RelayFormat),
	}

	mu.RLock()
	reqFn, reqFound := requestConverters[rule.RequestConverter]
	respFound := false
	if rule.ResponseConverter != "" {
		_, respFound = responseConverters[rule.ResponseConverter]
	}
	aware := contentAware[rule.RequestConverter]
	mu.RUnlock()
	match.RequestConverterFound = reqFound
	match.ResponseConverterFound = respFound
	match.ContentAware = aware

	// 端点决策：表非空以表为准；留空委托内容感知型转换器（端点由请求内容决定，
	// 有 sampleBody 时下方预览会给出具体值）；都空走默认
	switch {
	case rule.Endpoint != "":
		match.FinalEndpoint = rule.Endpoint
		match.EndpointSource = "table"
	case match.RequestConverterFound:
		match.EndpointSource = "converter"
	default:
		match.EndpointSource = "default"
	}

	// 塑形预览（sampleBody 非空 + 转换器可用）
	if len(sampleBody) > 0 && match.RequestConverterFound && reqFn != nil {
		match.SampleBody = string(sampleBody)
		converted, override, err := reqFn(sampleBody, model)
		if err != nil {
			match.ConvertError = err.Error()
		} else {
			match.ConvertedBody = string(converted)
			match.EndpointFromConverter = override
			// 转换后重算端点决策（转换器可能返回 override）
			if rule.Endpoint != "" {
				match.FinalEndpoint = rule.Endpoint
				match.EndpointSource = "table"
			} else if override != "" {
				match.FinalEndpoint = override
				match.EndpointSource = "converter"
			}
		}
	} else if !match.RequestConverterFound && rule.RequestConverter != "" {
		match.ConvertError = fmt.Sprintf("请求转换器 %q 未注册（运行时会 fail-safe 走默认链路）", rule.RequestConverter)
	}
	if !match.ResponseConverterFound && rule.ResponseConverter != "" {
		if match.ConvertError != "" {
			match.ConvertError += "; "
		}
		match.ConvertError += fmt.Sprintf("响应转换器 %q 未注册（运行时会 fail-safe 走默认链路）", rule.ResponseConverter)
	}

	result.Match = match
	return result
}
