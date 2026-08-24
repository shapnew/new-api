package dto

import (
	"testing"

	kitutil "github.com/QuantumNous/new-api/relaykit/relayconvert/kitutil"
	"github.com/stretchr/testify/require"
)

func TestImageResponseOmitsUnselectedFormats(t *testing.T) {
	tests := []struct {
		name      string
		data      ImageData
		want      string
		notWanted string
	}{
		{
			name:      "url response",
			data:      ImageData{Url: "https://example.com/image.png"},
			want:      `"url":"https://example.com/image.png"`,
			notWanted: `"b64_json"`,
		},
		{
			name:      "base64 response",
			data:      ImageData{B64Json: "aW1hZ2U="},
			want:      `"b64_json":"aW1hZ2U="`,
			notWanted: `"url"`,
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			body, err := kitutil.Marshal(ImageResponse{Data: []ImageData{tt.data}})
			require.NoError(t, err)
			require.Contains(t, string(body), tt.want)
			require.NotContains(t, string(body), tt.notWanted)
		})
	}
}
