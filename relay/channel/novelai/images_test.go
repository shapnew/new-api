package novelai

import (
	"encoding/base64"
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

var fakePNG = []byte("\x89PNG\r\n\x1a\nfake-image")

func TestDecodeImagesFromZipSkipsMetadata(t *testing.T) {
	packed, err := EncodeImagesZip([][]byte{fakePNG, fakePNG})
	require.NoError(t, err)
	images, err := DecodeImages(packed)
	require.NoError(t, err)
	assert.Len(t, images, 2)
}

func TestDecodeImagesFromJSON(t *testing.T) {
	b64 := base64.StdEncoding.EncodeToString(fakePNG)
	for name, body := range map[string]string{
		"strings":   `{"images":["` + b64 + `","` + b64 + `"]}`,
		"data url":  `{"images":["data:image/png;base64,` + b64 + `"]}`,
		"objects":   `{"images":[{"b64_json":"` + b64 + `"},{"image":"` + b64 + `"}]}`,
		"with meta": `{"images":["` + b64 + `"],"metadata":{"job_id":"x","estimated_anlas":0}}`,
	} {
		t.Run(name, func(t *testing.T) {
			images, err := DecodeImages([]byte(body))
			require.NoError(t, err)
			require.NotEmpty(t, images)
			assert.Equal(t, fakePNG, images[0])
		})
	}
}

func TestDecodeImagesRejectsNonImages(t *testing.T) {
	for name, body := range map[string]string{
		"html":       "<!doctype html><html></html>",
		"error json": `{"statusCode":500,"message":"Internal Server Error"}`,
		"not base64": `{"images":["hello"]}`,
		"remote url": `{"images":["https://example.com/a.png"]}`,
	} {
		t.Run(name, func(t *testing.T) {
			_, err := DecodeImages([]byte(body))
			assert.Error(t, err)
		})
	}
}

func TestDecodeImagesKeepsErrorsShort(t *testing.T) {
	body := `{"images":["` + strings.Repeat("A", 5000) + `"]}`
	_, err := DecodeImages([]byte(body))
	require.Error(t, err)
	assert.Less(t, len(err.Error()), 400)
}
