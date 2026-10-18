package router

import (
	"github.com/QuantumNous/new-api/controller"
	"github.com/QuantumNous/new-api/middleware"

	"github.com/gin-gonic/gin"
)

// SetNovelAINativeRouter registers the NovelAI native protocol routes that
// third-party NovelAI clients call directly.
//
// These clients are configured with a base URL and then speak NovelAI's own
// protocol: POST {base}/ai/generate-image carrying NovelAI's request shape and
// expecting a ZIP archive back, plus GET {base}/ai/user/subscription for the
// account tier. The gateway otherwise only answers the OpenAI-format
// /v1/images/generations contract, so such clients receive the SPA fallback and
// report a protocol error.
//
// The routes below are registered on the engine itself (not NoRoute) so they
// win over the SPA fallback and keep their own middleware chain. Requests are
// authenticated with the gateway's ordinary API token and priced by the normal
// billing chain; only the wire format is NovelAI's.
func SetNovelAINativeRouter(router *gin.Engine) {
	// The image routes also accept a wildcard suffix (POST only), so a client
	// whose base URL already ends in /ai/generate-image still reaches the
	// handler. The subscription routes are exact GET paths. A bare /ai/*path
	// wildcard cannot be used: Gin rejects it as a conflict with the literal
	// /ai/generate-image sibling.
	registerNovelAIImageRoutes(router, "/ai/generate-image")
	registerNovelAIImageRoutes(router, "/v1/ai/generate-image")

	registerNovelAISubscriptionRoutes(router, "/ai/user/subscription")
	registerNovelAISubscriptionRoutes(router, "/v1/ai/user/subscription")
}

func registerNovelAIImageRoutes(router *gin.Engine, path string) {
	handlers := novelAIImageHandlers()
	router.POST(path, handlers...)
	router.POST(path+"/*rest", handlers...)
}

func registerNovelAISubscriptionRoutes(router *gin.Engine, path string) {
	router.GET(path, middleware.TokenAuth(), controller.NovelAISubscription)
}

// novelAIImageHandlers are the middleware chain for a NovelAI native image
// request. It mirrors the standard relay chain so the native entry shares
// token validation, channel selection and billing.
func novelAIImageHandlers() []gin.HandlerFunc {
	return []gin.HandlerFunc{
		middleware.RouteTag("relay"),
		middleware.SystemPerformanceCheck(),
		middleware.TokenAuth(),
		middleware.ModelRequestRateLimit(),
		middleware.Distribute(),
		controller.NovelAIImage,
	}
}
