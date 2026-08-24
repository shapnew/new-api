package controller

import (
	"net/http"

	"github.com/QuantumNous/new-api/relay/endpointmap"

	"github.com/gin-gonic/gin"
)

const maxEndpointMapSampleBodySize = 32 * 1024 // 32 KiB

type EndpointMapDebugRequest struct {
	Model       string `json:"model"`
	RelayFormat string `json:"relay_format"`
	ChannelType int    `json:"channel_type"`
	SampleBody  string `json:"sample_body"`
}

// DebugModelEndpointRules 按模型名模拟一次映射表查询，返回逐条规则的
// 匹配 trace、命中结果和请求塑形预览，用于后台排错，不发出任何上游请求。
func DebugModelEndpointRules(c *gin.Context) {
	var req EndpointMapDebugRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{
			"success": false,
			"message": "invalid request body",
		})
		return
	}
	if req.Model == "" {
		c.JSON(http.StatusBadRequest, gin.H{
			"success": false,
			"message": "model is required",
		})
		return
	}
	if req.RelayFormat == "" {
		req.RelayFormat = "embedding"
	}
	if len(req.SampleBody) > maxEndpointMapSampleBodySize {
		c.JSON(http.StatusBadRequest, gin.H{
			"success": false,
			"message": "sample_body exceeds 32 KiB limit",
		})
		return
	}

	var sample []byte
	if req.SampleBody != "" {
		sample = []byte(req.SampleBody)
	}

	result := endpointmap.DebugResolve(c.Request.Context(), req.RelayFormat, req.ChannelType, req.Model, sample)
	c.JSON(http.StatusOK, gin.H{
		"success": true,
		"data":    result,
	})
}
