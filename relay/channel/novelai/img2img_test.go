package novelai

import (
	"bytes"
	"encoding/base64"
	"encoding/binary"
	"encoding/json"
	"errors"
	"hash/crc32"
	"image"
	"image/color"
	"image/jpeg"
	"image/png"
	"net/http"
	"testing"

	relaycommon "github.com/QuantumNous/new-api/relay/common"
	"github.com/QuantumNous/new-api/relaykit/dto"
	"github.com/QuantumNous/new-api/relaykit/types"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func pngOf(t *testing.T, width, height int) []byte {
	t.Helper()
	img := image.NewRGBA(image.Rect(0, 0, width, height))
	for y := 0; y < height; y++ {
		for x := 0; x < width; x++ {
			img.Set(x, y, color.RGBA{uint8(x), uint8(y), 120, 255})
		}
	}
	var out bytes.Buffer
	require.NoError(t, png.Encode(&out, img))
	return out.Bytes()
}

func dataURL(mime string, data []byte) string {
	return "data:" + mime + ";base64," + base64.StdEncoding.EncodeToString(data)
}

func rawJSON(t *testing.T, value any) json.RawMessage {
	t.Helper()
	encoded, err := json.Marshal(value)
	require.NoError(t, err)
	return encoded
}

func convertNAI(t *testing.T, request dto.ImageRequest) (*NovelAIImageRequest, error) {
	t.Helper()
	info := &relaycommon.RelayInfo{ChannelMeta: &relaycommon.ChannelMeta{UpstreamModelName: request.Model}}
	converted, err := (&Adaptor{}).ConvertImageRequest(nil, info, request)
	if err != nil {
		return nil, err
	}
	return converted.(*NovelAIImageRequest), nil
}

func requireBadRequest(t *testing.T, err error, contains string) {
	t.Helper()
	require.Error(t, err)
	var apiErr *types.NewAPIError
	require.True(t, errors.As(err, &apiErr), "want a classified error, got %T", err)
	assert.Equal(t, http.StatusBadRequest, apiErr.StatusCode)
	assert.Contains(t, err.Error(), contains)
}

func TestWithoutReferenceStaysTextToImage(t *testing.T) {
	req, err := convertNAI(t, dto.ImageRequest{Model: "nai-diffusion-4-5-full", Prompt: "1girl", Size: "832x1216"})
	require.NoError(t, err)
	assert.Equal(t, "generate", req.Action)
	assert.Empty(t, req.Parameters.Image)
	encoded, err := json.Marshal(req)
	require.NoError(t, err)
	for _, key := range []string{`"image"`, `"strength"`, `"noise"`} {
		assert.NotContains(t, string(encoded), key)
	}
}

func TestReferenceOfTheRightSizeIsSentUnchanged(t *testing.T) {
	ref := pngOf(t, 832, 1216)
	req, err := convertNAI(t, dto.ImageRequest{
		Model: "nai-diffusion-4-5-full", Prompt: "watercolor style", Size: "832x1216",
		Images: rawJSON(t, []map[string]string{{"url": dataURL("image/png", ref)}}),
	})
	require.NoError(t, err)
	assert.Equal(t, "img2img", req.Action)
	assert.Equal(t, base64.StdEncoding.EncodeToString(ref), req.Parameters.Image, "bare base64, no data: prefix")
	assert.InDelta(t, 0.7, req.Parameters.Strength, 1e-9)
	require.NotNil(t, req.Parameters.Noise)
	assert.InDelta(t, 0.1, *req.Parameters.Noise, 1e-9)
	assert.Equal(t, 832, req.Parameters.Width)
	assert.Equal(t, 1216, req.Parameters.Height)

	// the measured V4 fields are still there (NovelAI answers 500 without them)
	require.NotNil(t, req.Parameters.V4Prompt)
	assert.Equal(t, "watercolor style", req.Parameters.V4Prompt.Caption.BaseCaption)
	require.NotNil(t, req.Parameters.V4NegativePrompt)
	encoded, err := json.Marshal(req)
	require.NoError(t, err)
	for _, key := range []string{`"action":"img2img"`, `"image":"`, `"strength":0.7`, `"noise":0.1`, `"v4_prompt"`, `"v4_negative_prompt"`} {
		assert.Contains(t, string(encoded), key)
	}
}

func TestReferenceIsFittedToTheRequestedSize(t *testing.T) {
	var jpg bytes.Buffer
	require.NoError(t, jpeg.Encode(&jpg, image.NewRGBA(image.Rect(0, 0, 400, 300)), nil))
	for name, ref := range map[string]string{
		"png wider than target": dataURL("image/png", pngOf(t, 300, 120)),
		"jpeg":                  dataURL("image/jpeg", jpg.Bytes()),
	} {
		req, err := convertNAI(t, dto.ImageRequest{
			Model: "nai-diffusion-4-5-full", Prompt: "x", Size: "832x1216",
			Image: rawJSON(t, ref),
		})
		require.NoError(t, err, name)
		data, err := base64.StdEncoding.DecodeString(req.Parameters.Image)
		require.NoError(t, err, name)
		config, format, err := image.DecodeConfig(bytes.NewReader(data))
		require.NoError(t, err, name)
		assert.Equal(t, "png", format, name)
		assert.Equal(t, 832, config.Width, name)
		assert.Equal(t, 1216, config.Height, name)
	}
}

func TestCoverCropKeepsTheCentre(t *testing.T) {
	cases := []struct {
		source        image.Rectangle
		width, height int
		want          image.Rectangle
	}{
		{image.Rect(0, 0, 1000, 1000), 832, 1216, image.Rect(158, 0, 842, 1000)},
		{image.Rect(0, 0, 1216, 832), 1024, 1024, image.Rect(192, 0, 1024, 832)},
		{image.Rect(0, 0, 600, 1200), 1024, 1024, image.Rect(0, 300, 600, 900)},
		{image.Rect(0, 0, 832, 1216), 832, 1216, image.Rect(0, 0, 832, 1216)},
		{image.Rect(10, 20, 110, 220), 64, 64, image.Rect(10, 70, 110, 170)},
	}
	for _, tc := range cases {
		assert.Equal(t, tc.want, coverCrop(tc.source, tc.width, tc.height), "%v → %dx%d", tc.source, tc.width, tc.height)
	}
}

func TestReferenceShapesAndParameters(t *testing.T) {
	ref := dataURL("image/png", pngOf(t, 64, 64))
	req, err := convertNAI(t, dto.ImageRequest{
		Model: "nai-diffusion-3", Prompt: "x", Size: "64x64",
		Image: rawJSON(t, map[string]any{"image_url": map[string]string{"url": ref}}),
		Extra: map[string]json.RawMessage{"strength": json.RawMessage(`0.35`), "noise": json.RawMessage(`0`)},
	})
	require.NoError(t, err)
	assert.Equal(t, "img2img", req.Action)
	assert.InDelta(t, 0.35, req.Parameters.Strength, 1e-9)
	require.NotNil(t, req.Parameters.Noise)
	assert.Zero(t, *req.Parameters.Noise)
	assert.Nil(t, req.Parameters.V4Prompt, "V3 models keep the V3 body")
}

// A PNG header claiming a huge canvas: refused before any pixel is decoded.
func hugePNGHeader() []byte {
	var out bytes.Buffer
	out.WriteString("\x89PNG\r\n\x1a\n")
	ihdr := make([]byte, 13)
	binary.BigEndian.PutUint32(ihdr[0:], 20000)
	binary.BigEndian.PutUint32(ihdr[4:], 20000)
	ihdr[8], ihdr[9] = 8, 2
	chunk := append([]byte("IHDR"), ihdr...)
	_ = binary.Write(&out, binary.BigEndian, uint32(len(ihdr)))
	out.Write(chunk)
	_ = binary.Write(&out, binary.BigEndian, crc32.ChecksumIEEE(chunk))
	return out.Bytes()
}

func TestInvalidReferencesAreRejected(t *testing.T) {
	ref := dataURL("image/png", pngOf(t, 64, 64))
	cases := map[string]struct {
		request dto.ImageRequest
		want    string
	}{
		"two references": {dto.ImageRequest{Images: rawJSON(t, []string{ref, ref})}, "one reference image"},
		"remote url":     {dto.ImageRequest{Image: rawJSON(t, "https://example.com/a.png")}, "data URLs"},
		"bad base64":     {dto.ImageRequest{Image: rawJSON(t, "data:image/png;base64,%%%")}, "base64"},
		"not an image":   {dto.ImageRequest{Image: rawJSON(t, dataURL("image/png", []byte("hello world")))}, "unsupported reference image format"},
		"huge canvas":    {dto.ImageRequest{Image: rawJSON(t, dataURL("image/png", hugePNGHeader()))}, "too large"},
		"strength 1.5":   {dto.ImageRequest{Image: rawJSON(t, ref), Extra: map[string]json.RawMessage{"strength": json.RawMessage(`1.5`)}}, "strength must be"},
		"noise text":     {dto.ImageRequest{Image: rawJSON(t, ref), Extra: map[string]json.RawMessage{"noise": json.RawMessage(`"a"`)}}, "noise must be"},
		"bad shape":      {dto.ImageRequest{Images: rawJSON(t, []int{1})}, "invalid reference image"},
	}
	for name, tc := range cases {
		request := tc.request
		request.Model, request.Prompt, request.Size = "nai-diffusion-4-5-full", "x", "64x64"
		_, err := convertNAI(t, request)
		t.Run(name, func(t *testing.T) { requireBadRequest(t, err, tc.want) })
	}
}
