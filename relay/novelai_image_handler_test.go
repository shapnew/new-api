package relay

import (
	"archive/zip"
	"bytes"
	"encoding/base64"
	"io"
	"net/http"
	"strings"
	"testing"

	"github.com/QuantumNous/new-api/relaykit/types"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestNovelAIImageArchivePassesZipThroughUnchanged(t *testing.T) {
	var archive bytes.Buffer
	writer := zip.NewWriter(&archive)
	file, err := writer.Create("image_0.png")
	require.NoError(t, err)
	_, err = file.Write([]byte("png-bytes"))
	require.NoError(t, err)
	require.NoError(t, writer.Close())

	reader, apiErr := novelAIImageArchive(bytes.NewReader(archive.Bytes()))
	require.Nil(t, apiErr)
	assert.False(t, reader.repacked)
	forwarded, err := io.ReadAll(reader.body)
	require.NoError(t, err)
	assert.Equal(t, archive.Bytes(), forwarded)
}

// A 200 that is not an image archive (wrong base URL serving HTML, empty
// body) must fail the request so the reservation is refunded, not billed.
func TestNovelAIImageArchiveRejectsNonArchiveBodies(t *testing.T) {
	for name, body := range map[string]string{
		"html":  "<!doctype html><html></html>",
		"json":  `{"statusCode":200,"message":"ok"}`,
		"empty": "",
		"short": "PK",
	} {
		t.Run(name, func(t *testing.T) {
			reader, apiErr := novelAIImageArchive(strings.NewReader(body))
			assert.Nil(t, reader)
			require.NotNil(t, apiErr)
			assert.Equal(t, http.StatusBadGateway, apiErr.StatusCode)
			assert.True(t, types.IsSkipRetryError(apiErr))
		})
	}
}

// Some NovelAI-compatible resellers answer JSON {"images": [base64...]}.
// Native clients still get the ZIP they expect.
func TestNovelAIImageArchiveRepacksJSONImages(t *testing.T) {
	png := []byte("\x89PNG\r\n\x1a\nfake-image")
	body := `{"images":["` + base64.StdEncoding.EncodeToString(png) + `"],"metadata":{"cost_gems":0}}`
	archive, apiErr := novelAIImageArchive(strings.NewReader(body))
	require.Nil(t, apiErr)
	require.True(t, archive.repacked)
	packed, err := io.ReadAll(archive.body)
	require.NoError(t, err)
	assert.Equal(t, archive.size, len(packed))
	reader, err := zip.NewReader(bytes.NewReader(packed), int64(len(packed)))
	require.NoError(t, err)
	require.Len(t, reader.File, 1)
	assert.Equal(t, "image_0.png", reader.File[0].Name)
}
