package controller

import (
	"net/http"
	"time"

	"github.com/QuantumNous/new-api/relaykit/dto"
	"github.com/QuantumNous/new-api/relaykit/types"

	"github.com/gin-gonic/gin"
)

// NovelAIImage relays a NovelAI native POST /ai/generate-image request.
func NovelAIImage(c *gin.Context) {
	Relay(c, types.RelayFormatNovelAIImage)
}

// NovelAISubscription answers GET /ai/user/subscription in NovelAI's own
// format.
//
// Third-party NovelAI clients query this at startup to pick a tier and decide
// which models to offer. Without it they abort before ever sending a generation
// request, so the endpoint has to answer even though the gateway has no
// upstream subscription to proxy. The payload reports the operator's own top
// tier and stays active for a rolling window.
func NovelAISubscription(c *gin.Context) {
	subscription := dto.NewNovelAISubscription(
		time.Now().Add(dto.NovelAISubscriptionExpiryDays * 24 * time.Hour).Unix(),
	)
	c.JSON(http.StatusOK, subscription)
}
