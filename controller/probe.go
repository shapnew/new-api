package controller

import (
	"net/http"
	"time"

	"github.com/QuantumNous/new-api/model"

	"github.com/gin-gonic/gin"
)

// ProbeRouteRequest requests a route-only probe. It deliberately never calls
// an upstream provider and never participates in quota accounting.
type ProbeRouteRequest struct {
	Model string `json:"model"`
}

// ProbeRouteLayer checks local model/channel routing only. A successful result
// means that a channel is configured locally; it is not an upstream health
// check and must not be presented as one.
func ProbeRouteLayer(c *gin.Context) {
	var req ProbeRouteRequest
	if err := c.ShouldBindJSON(&req); err != nil || req.Model == "" {
		c.JSON(http.StatusBadRequest, gin.H{"success": false, "message": "model is required"})
		return
	}

	group := c.GetString("using_group")
	if group == "" {
		group = "default"
	}

	startedAt := time.Now()
	probe := &model.ModelProbe{
		ModelName: req.Model,
		GroupName: group,
		ProbeType: "route",
		CreatedAt: startedAt,
	}
	channel, err := model.GetRandomSatisfiedChannel(group, req.Model, 0, nil)
	if err != nil {
		probe.ErrorMsg = "route lookup failed: " + err.Error()
		probe.StatusCode = http.StatusServiceUnavailable
	} else if channel == nil {
		probe.ErrorMsg = "no enabled channel for model"
		probe.StatusCode = http.StatusNotFound
	} else {
		probe.Success = true
		probe.StatusCode = http.StatusOK
		probe.ChannelID = channel.Id
		probe.ChannelName = channel.Name
	}
	probe.LatencyMs = int(time.Since(startedAt).Milliseconds())
	_ = model.RecordProbe(probe)

	c.JSON(http.StatusOK, gin.H{
		"success": probe.Success,
		"data": gin.H{
			"model":         probe.ModelName,
			"group":         probe.GroupName,
			"probe_type":    probe.ProbeType,
			"route_only":    true,
			"upstream_ok":   false,
			"charged_quota": 0,
			"success":       probe.Success,
			"latency_ms":    probe.LatencyMs,
			"channel_id":    probe.ChannelID,
			"channel_name":  probe.ChannelName,
			"error_msg":     probe.ErrorMsg,
			"status_code":   probe.StatusCode,
		},
	})
}

// ProbeDeepRequest 深度探测请求体。
type ProbeDeepRequest struct {
	Model string `json:"model"`
}

// ProbeDeep 深度探测：发真实最小请求，本地零扣费，上游耗 1-2 token。
func ProbeDeep(c *gin.Context) {
	var req ProbeDeepRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"success": false, "message": "invalid request"})
		return
	}
	if req.Model == "" {
		c.JSON(http.StatusBadRequest, gin.H{"success": false, "message": "model is required"})
		return
	}

	group := c.GetString("using_group")
	if group == "" {
		group = "default"
	}

	start := time.Now()
	userId := c.GetInt("id")

	probe := &model.ModelProbe{
		ModelName: req.Model,
		GroupName: group,
		ProbeType: "deep",
		CreatedAt: start,
	}

	// 找可用渠道
	ch, err := model.GetRandomSatisfiedChannel(group, req.Model, 0, nil)
	if err != nil {
		probe.Success = false
		probe.ErrorMsg = "no available channel: " + err.Error()
		probe.LatencyMs = int(time.Since(start).Milliseconds())
		_ = model.RecordProbe(probe)
		c.JSON(http.StatusOK, gin.H{"success": false, "data": probe})
		return
	}

	probe.ChannelID = ch.Id
	probe.ChannelName = ch.Name

	// 发最小请求并记录结果
	testStart := time.Now()
	probe = performDeepProbe(c, userId, ch, req.Model, probe)
	probe.LatencyMs = int(time.Since(testStart).Milliseconds())
	_ = model.RecordProbe(probe)

	c.JSON(http.StatusOK, gin.H{
		"success": probe.Success,
		"data":    probe,
	})
}

// ProbeStats 获取所有模型的探测统计。
func ProbeStats(c *gin.Context) {
	group := c.GetString("using_group")
	if group == "" {
		group = "default"
	}

	type Stat struct {
		Model       string `json:"model"`
		SuccessRate int    `json:"success_rate"`
		AvgLatency  int    `json:"avg_latency"`
		TotalProbes int    `json:"total_probes"`
	}

	models := model.GetGroupEnabledModels(group)
	stats := make([]Stat, 0, len(models))
	for _, m := range models {
		sc, tc, al := model.GetModelProbeStats(m, 100)
		rate := 0
		if tc > 0 {
			rate = sc * 100 / tc
		}
		stats = append(stats, Stat{Model: m, SuccessRate: rate, AvgLatency: al, TotalProbes: tc})
	}
	c.JSON(http.StatusOK, gin.H{
		"success": true,
		"data":    stats,
	})
}

func performDeepProbe(c *gin.Context, userId int, ch *model.Channel, modelName string, probe *model.ModelProbe) *model.ModelProbe {
	// This legacy handler is intentionally unreachable: no route registers it.
	// Never report success without sending a real, cost-accounted upstream call.
	probe.Success = false
	probe.StatusCode = http.StatusNotImplemented
	probe.ErrorMsg = "deep probe is not available; use the administrator channel test"
	return probe
}
