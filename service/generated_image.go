package service

import (
	"encoding/base64"
	"fmt"
	"net/http"
	"strings"
	"sync"
	"time"

	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/setting/system_setting"
	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
)

const (
	generatedImageTTL  = 10 * time.Minute
	maxGeneratedImages = 512
)

type generatedImage struct {
	data      []byte
	mimeType  string
	expiresAt time.Time
}

var generatedImages = struct {
	sync.Mutex
	values map[string]generatedImage
}{values: make(map[string]generatedImage)}

// PublishGeneratedImage stores an image briefly and returns a public, random-token URL.
// The URL is intentionally temporary: generated images are API response artifacts,
// not durable user file storage.
func PublishGeneratedImage(base64Data, mimeType string) (string, error) {
	clean := base64Data
	if index := strings.IndexByte(clean, ','); index >= 0 {
		clean = clean[index+1:]
	}
	decoded, err := base64.StdEncoding.DecodeString(clean)
	if err != nil {
		return "", fmt.Errorf("invalid base64 image: %w", err)
	}
	maxBytes := int64(constant.MaxFileDownloadMB) * 1024 * 1024
	if maxBytes > 0 && int64(len(decoded)) > maxBytes {
		return "", fmt.Errorf("image exceeds maximum allowed size of %dMB", constant.MaxFileDownloadMB)
	}
	if !strings.HasPrefix(mimeType, "image/") {
		mimeType = http.DetectContentType(decoded)
	}
	if !strings.HasPrefix(mimeType, "image/") {
		return "", fmt.Errorf("decoded content is not an image")
	}

	now := time.Now()
	token := uuid.NewString()
	generatedImages.Lock()
	for key, item := range generatedImages.values {
		if now.After(item.expiresAt) {
			delete(generatedImages.values, key)
		}
	}
	if len(generatedImages.values) >= maxGeneratedImages {
		generatedImages.Unlock()
		return "", fmt.Errorf("temporary image store is full")
	}
	generatedImages.values[token] = generatedImage{
		data:      decoded,
		mimeType:  mimeType,
		expiresAt: now.Add(generatedImageTTL),
	}
	generatedImages.Unlock()

	baseURL := strings.TrimRight(system_setting.ServerAddress, "/")
	if baseURL == "" {
		baseURL = "http://localhost:3000"
	}
	return baseURL + "/api/images/generated/" + token, nil
}

func ServeGeneratedImage(c *gin.Context, token string) {
	now := time.Now()
	generatedImages.Lock()
	item, ok := generatedImages.values[token]
	if ok && now.After(item.expiresAt) {
		delete(generatedImages.values, token)
		ok = false
	}
	generatedImages.Unlock()
	if !ok {
		c.Status(http.StatusNotFound)
		return
	}

	c.Header("Cache-Control", "private, max-age=600")
	c.Data(http.StatusOK, item.mimeType, item.data)
}
