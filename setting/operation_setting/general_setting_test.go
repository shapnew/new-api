package operation_setting

import (
	"strings"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestValidateQQSupportGroupNumber(t *testing.T) {
	tests := []struct {
		name    string
		value   string
		wantErr bool
	}{
		{name: "empty allowed", value: ""},
		{name: "normal number", value: "1104376762"},
		{name: "trimmed whitespace", value: " 987654321 "},
		{name: "newline rejected", value: "12345\n678", wantErr: true},
		{name: "too long rejected", value: strings.Repeat("1", maxQQSupportGroupNumberLen+1), wantErr: true},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			err := ValidateQQSupportGroupNumber(tc.value)
			if tc.wantErr {
				require.Error(t, err)
			} else {
				require.NoError(t, err)
			}
		})
	}
}

func TestValidateQQSupportGroupQRCode(t *testing.T) {
	validPNG := "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII="
	tests := []struct {
		name    string
		value   string
		wantErr bool
	}{
		{name: "empty allowed", value: ""},
		{name: "relative path", value: "/qq-support-group.png"},
		{name: "https url", value: "https://cdn.example.com/qq-qr.png"},
		{name: "http url", value: "http://example.com/qr.webp"},
		{name: "valid png data url", value: validPNG},
		{name: "protocol relative rejected", value: "//evil.example/qr.png", wantErr: true},
		{name: "javascript scheme rejected", value: "javascript:alert(1)", wantErr: true},
		{name: "svg data url rejected", value: "data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=", wantErr: true},
		{name: "corrupted base64 rejected", value: "data:image/png;base64,!!!not-base64!!!", wantErr: true},
		{name: "oversized payload rejected", value: "data:image/png;base64," + strings.Repeat("A", maxQQSupportGroupQRCodeLen), wantErr: true},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			err := ValidateQQSupportGroupQRCode(tc.value)
			if tc.wantErr {
				require.Error(t, err)
			} else {
				require.NoError(t, err)
			}
		})
	}
}
