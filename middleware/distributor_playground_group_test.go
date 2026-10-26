package middleware

import (
	"net/http"
	"testing"

	"github.com/stretchr/testify/assert"
)

// The playground group selector must apply to chat, image generation and
// editing, and video submission alike (it used to apply to chat only).
func TestPlaygroundRequestSelectsGroup(t *testing.T) {
	assert.True(t, playgroundRequestSelectsGroup(http.MethodPost, "/pg/chat/completions"))
	assert.True(t, playgroundRequestSelectsGroup(http.MethodPost, "/pg/images/generations"))
	assert.True(t, playgroundRequestSelectsGroup(http.MethodPost, "/pg/images/edits"))
	assert.True(t, playgroundRequestSelectsGroup(http.MethodPost, "/pg/videos"))
	assert.True(t, playgroundRequestSelectsGroup(http.MethodPost, "/pg/videos/"))

	assert.False(t, playgroundRequestSelectsGroup(http.MethodGet, "/pg/videos/task-123"), "status polling has no body")
	assert.False(t, playgroundRequestSelectsGroup(http.MethodPost, "/pg/models/probe"))
	assert.False(t, playgroundRequestSelectsGroup(http.MethodPost, "/v1/images/generations"), "API keys keep their own group")
	assert.False(t, playgroundRequestSelectsGroup(http.MethodPost, "/v1/chat/completions"))
	assert.False(t, playgroundRequestSelectsGroup(http.MethodPost, "/v1/images/edits"))
}
