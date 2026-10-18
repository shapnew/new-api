package novelai

import (
	"archive/zip"
	"bytes"
	"encoding/base64"
	"errors"
	"fmt"
	"io"
	"strings"
	"unicode/utf8"

	"github.com/QuantumNous/new-api/common"
)

// NovelAI answers a generation with a ZIP of image_N.png files. Some
// NovelAI-compatible resellers answer the same request with JSON instead
// (observed: {"images": [...]}) — typically when the request says it accepts
// JSON. DecodeImages accepts both so a delivered generation is never thrown
// away as an "unexpected response format".

// maxNovelAIImages bounds how many images one response may carry.
const maxNovelAIImages = 32

var zipLocalHeader = []byte{'P', 'K', 0x03, 0x04}

// IsZipArchive reports whether body starts like a non-empty ZIP archive.
func IsZipArchive(body []byte) bool {
	return bytes.HasPrefix(body, zipLocalHeader)
}

// DecodeImages returns the image files carried by a NovelAI response body:
// the image_*.png entries of a ZIP, or the base64 images of a JSON body.
func DecodeImages(body []byte) ([][]byte, error) {
	if IsZipArchive(body) {
		return imagesFromZip(body)
	}
	trimmed := bytes.TrimSpace(body)
	if len(trimmed) > 0 && trimmed[0] == '{' {
		return imagesFromJSON(trimmed)
	}
	return nil, fmt.Errorf("unexpected response format: %s", responsePreview(body))
}

func imagesFromZip(body []byte) ([][]byte, error) {
	reader, err := zip.NewReader(bytes.NewReader(body), int64(len(body)))
	if err != nil {
		return nil, fmt.Errorf("invalid image archive: %w", err)
	}
	var images [][]byte
	for _, file := range reader.File {
		// BestNAI adds metadata.json next to the images; only images count.
		if !strings.HasPrefix(file.Name, "image_") || !strings.HasSuffix(file.Name, ".png") {
			continue
		}
		rc, err := file.Open()
		if err != nil {
			continue
		}
		data, err := io.ReadAll(rc)
		rc.Close()
		if err == nil && len(data) > 0 {
			images = append(images, data)
		}
		if len(images) >= maxNovelAIImages {
			break
		}
	}
	if len(images) == 0 {
		return nil, errors.New("no images found in response")
	}
	return images, nil
}

func imagesFromJSON(body []byte) ([][]byte, error) {
	var envelope map[string]any
	if err := common.Unmarshal(body, &envelope); err != nil {
		return nil, fmt.Errorf("unexpected response format: %s", responsePreview(body))
	}
	var list []any
	for _, key := range []string{"images", "data", "output"} {
		if items, ok := envelope[key].([]any); ok {
			list = items
			break
		}
	}
	if list == nil {
		return nil, fmt.Errorf("unexpected response format: %s", responsePreview(body))
	}
	var images [][]byte
	for _, item := range list {
		if len(images) >= maxNovelAIImages {
			break
		}
		if data := imageFromJSONItem(item); data != nil {
			images = append(images, data)
		}
	}
	if len(images) == 0 {
		return nil, fmt.Errorf("no images found in response: %s", responsePreview(body))
	}
	return images, nil
}

// imageFromJSONItem decodes one entry: a base64 string (optionally a data
// URL) or an object carrying one under a common key. Remote URLs are never
// fetched.
func imageFromJSONItem(item any) []byte {
	switch value := item.(type) {
	case string:
		return decodeBase64Image(value)
	case map[string]any:
		for _, key := range []string{"b64_json", "base64", "image", "data", "url"} {
			if text, ok := value[key].(string); ok {
				if data := decodeBase64Image(text); data != nil {
					return data
				}
			}
		}
	}
	return nil
}

func decodeBase64Image(text string) []byte {
	text = strings.TrimSpace(text)
	if strings.HasPrefix(text, "data:") {
		_, payload, ok := strings.Cut(text, ",")
		if !ok {
			return nil
		}
		text = payload
	}
	if text == "" || strings.HasPrefix(text, "http://") || strings.HasPrefix(text, "https://") {
		return nil
	}
	for _, encoding := range []*base64.Encoding{base64.StdEncoding, base64.RawStdEncoding, base64.URLEncoding, base64.RawURLEncoding} {
		if data, err := encoding.DecodeString(text); err == nil && isImageData(data) {
			return data
		}
	}
	return nil
}

func isImageData(data []byte) bool {
	switch {
	case bytes.HasPrefix(data, []byte("\x89PNG\r\n\x1a\n")):
		return true
	case bytes.HasPrefix(data, []byte{0xFF, 0xD8, 0xFF}):
		return true
	case len(data) >= 12 && bytes.Equal(data[0:4], []byte("RIFF")) && bytes.Equal(data[8:12], []byte("WEBP")):
		return true
	}
	return false
}

// EncodeImagesZip packs images the way NovelAI does (image_0.png, …), for
// native clients that expect a ZIP even when the upstream answered JSON.
func EncodeImagesZip(images [][]byte) ([]byte, error) {
	var buffer bytes.Buffer
	writer := zip.NewWriter(&buffer)
	for index, data := range images {
		file, err := writer.Create(fmt.Sprintf("image_%d.png", index))
		if err != nil {
			return nil, err
		}
		if _, err := file.Write(data); err != nil {
			return nil, err
		}
	}
	if err := writer.Close(); err != nil {
		return nil, err
	}
	return buffer.Bytes(), nil
}

// responsePreview keeps error messages short: a JSON body full of base64
// images must not be echoed back to the client or the logs in full.
func responsePreview(body []byte) string {
	const limit = 200
	if len(body) <= limit {
		return string(body)
	}
	cut := limit
	for cut > 0 && !utf8.RuneStart(body[cut]) {
		cut--
	}
	return string(body[:cut]) + fmt.Sprintf("…(%d bytes)", len(body))
}
