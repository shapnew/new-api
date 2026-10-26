package novelai

import (
	"bytes"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"image"
	_ "image/gif" // reference images may be GIF
	_ "image/jpeg"
	"image/png"
	"math"
	"net/http"
	"strings"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/relaykit/dto"
	"github.com/QuantumNous/new-api/relaykit/types"

	"golang.org/x/image/draw"
	_ "golang.org/x/image/webp" // reference images may be WebP
)

// NovelAI image-to-image, from the OpenAI image format: one reference image
// ("images" / "image", a base64 data URL) turns the request into
// action "img2img". Measured on the gateway (2026-10-23): V4/V4.5 models
// need v4_prompt / v4_negative_prompt (applyV4Parameters adds them), the
// image goes as bare base64 in parameters.image, and its size should match
// width×height. The gateway therefore fits the reference to the requested
// size itself (scale to cover, centre crop), so any client gets a valid body.

const (
	defaultImg2ImgStrength = 0.7
	defaultImg2ImgNoise    = 0.1
	// Reference images larger than this are refused before decoding.
	maxReferenceImageBytes  = 20 << 20
	maxReferenceImagePixels = 50_000_000
)

func invalidReference(format string, args ...any) error {
	return types.NewErrorWithStatusCode(fmt.Errorf(format, args...), types.ErrorCodeInvalidRequest, http.StatusBadRequest, types.ErrOptionWithSkipRetry())
}

// applyImg2Img switches req to image-to-image when the OpenAI request carries
// a reference image. Without one it leaves req untouched.
func applyImg2Img(req *NovelAIImageRequest, request dto.ImageRequest) error {
	var urls []string
	for _, raw := range []json.RawMessage{request.Images, request.Image} {
		collected, err := referenceURLs(raw)
		if err != nil {
			return invalidReference("invalid reference image: %v", err)
		}
		urls = append(urls, collected...)
	}
	if len(urls) == 0 {
		return nil
	}
	if len(urls) > 1 {
		return invalidReference("NovelAI image-to-image takes one reference image, got %d", len(urls))
	}

	data, err := decodeReferenceDataURL(urls[0])
	if err != nil {
		return invalidReference("%v", err)
	}
	fitted, err := fitReferenceImage(data, req.Parameters.Width, req.Parameters.Height)
	if err != nil {
		return invalidReference("%v", err)
	}

	strength, err := unitParameter(request.Extra, "strength", defaultImg2ImgStrength, 0.01, 0.99)
	if err != nil {
		return invalidReference("%v", err)
	}
	noise, err := unitParameter(request.Extra, "noise", defaultImg2ImgNoise, 0, 0.99)
	if err != nil {
		return invalidReference("%v", err)
	}

	req.Action = "img2img"
	req.Parameters.Image = base64.StdEncoding.EncodeToString(fitted)
	req.Parameters.Strength = strength
	req.Parameters.Noise = &noise
	return nil
}

// referenceURLs accepts a string, an {"url": ...} / {"image_url": ...}
// object (image_url itself a string or {"url": ...}), or an array of them.
func referenceURLs(raw json.RawMessage) ([]string, error) {
	trimmed := strings.TrimSpace(string(raw))
	if trimmed == "" || trimmed == "null" {
		return nil, nil
	}
	var single string
	if err := common.Unmarshal(raw, &single); err == nil {
		if strings.TrimSpace(single) == "" {
			return nil, nil
		}
		return []string{single}, nil
	}
	if strings.HasPrefix(trimmed, "{") {
		var object struct {
			URL      string          `json:"url"`
			ImageURL json.RawMessage `json:"image_url"`
		}
		if err := common.Unmarshal(raw, &object); err != nil {
			return nil, errors.New("unreadable reference image")
		}
		if object.URL != "" {
			return []string{object.URL}, nil
		}
		nested, err := referenceURLs(object.ImageURL)
		if err != nil || len(nested) == 0 {
			return nil, errors.New("reference image has no url")
		}
		return nested, nil
	}
	var list []json.RawMessage
	if err := common.Unmarshal(raw, &list); err != nil {
		return nil, errors.New("unreadable reference images")
	}
	var urls []string
	for _, item := range list {
		collected, err := referenceURLs(item)
		if err != nil {
			return nil, err
		}
		urls = append(urls, collected...)
	}
	return urls, nil
}

// decodeReferenceDataURL returns the bytes of a base64 data URL. Remote URLs
// are refused: the gateway never fetches a client-supplied address.
func decodeReferenceDataURL(url string) ([]byte, error) {
	header, payload, ok := strings.Cut(strings.TrimSpace(url), ",")
	if !ok || !strings.HasPrefix(header, "data:image/") || !strings.HasSuffix(header, ";base64") {
		return nil, errors.New("reference images must be base64 data URLs (data:image/...;base64,...)")
	}
	payload = strings.TrimSpace(payload)
	if base64.StdEncoding.DecodedLen(len(payload)) > maxReferenceImageBytes {
		return nil, fmt.Errorf("reference image is larger than %d MB", maxReferenceImageBytes>>20)
	}
	data, err := base64.StdEncoding.DecodeString(payload)
	if err != nil {
		data, err = base64.RawStdEncoding.DecodeString(strings.TrimRight(payload, "="))
	}
	if err != nil || len(data) == 0 {
		return nil, errors.New("reference image is not valid base64")
	}
	return data, nil
}

// fitReferenceImage returns the image at exactly width×height: unchanged when
// it already has that size, otherwise scaled to cover and centre-cropped,
// encoded as PNG.
func fitReferenceImage(data []byte, width, height int) ([]byte, error) {
	config, _, err := image.DecodeConfig(bytes.NewReader(data))
	if err != nil {
		return nil, errors.New("unsupported reference image format; use PNG, JPEG, WebP or GIF")
	}
	if config.Width <= 0 || config.Height <= 0 || config.Width*config.Height > maxReferenceImagePixels {
		return nil, fmt.Errorf("reference image %dx%d is too large", config.Width, config.Height)
	}
	if config.Width == width && config.Height == height {
		return data, nil
	}
	source, _, err := image.Decode(bytes.NewReader(data))
	if err != nil {
		return nil, errors.New("reference image could not be decoded")
	}
	crop := coverCrop(source.Bounds(), width, height)
	target := image.NewRGBA(image.Rect(0, 0, width, height))
	draw.CatmullRom.Scale(target, target.Bounds(), source, crop, draw.Src, nil)
	var out bytes.Buffer
	if err := png.Encode(&out, target); err != nil {
		return nil, fmt.Errorf("reference image could not be encoded: %v", err)
	}
	return out.Bytes(), nil
}

// coverCrop is the centred part of bounds with the target's aspect ratio, so
// that scaling it to width×height fills the target without distortion.
func coverCrop(bounds image.Rectangle, width, height int) image.Rectangle {
	sourceWidth, sourceHeight := bounds.Dx(), bounds.Dy()
	targetRatio := float64(width) / float64(height)
	cropWidth, cropHeight := sourceWidth, sourceHeight
	if float64(sourceWidth)/float64(sourceHeight) > targetRatio {
		cropWidth = max(1, int(math.Round(float64(sourceHeight)*targetRatio)))
	} else {
		cropHeight = max(1, int(math.Round(float64(sourceWidth)/targetRatio)))
	}
	left := bounds.Min.X + (sourceWidth-cropWidth)/2
	top := bounds.Min.Y + (sourceHeight-cropHeight)/2
	return image.Rect(left, top, left+cropWidth, top+cropHeight)
}

// unitParameter reads an optional number from the request's extra fields.
func unitParameter(extra map[string]json.RawMessage, key string, fallback, low, high float64) (float64, error) {
	raw, ok := extra[key]
	if !ok || strings.TrimSpace(string(raw)) == "null" {
		return fallback, nil
	}
	var value float64
	if err := common.Unmarshal(raw, &value); err != nil || math.IsNaN(value) || value < low || value > high {
		return 0, fmt.Errorf("%s must be a number between %g and %g", key, low, high)
	}
	return value, nil
}
