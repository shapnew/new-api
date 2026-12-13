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

func TestValidateRechargeStoreTitle(t *testing.T) {
	tests := []struct {
		name    string
		value   string
		wantErr bool
	}{
		{name: "empty allowed", value: ""},
		{name: "normal title", value: "Membership Recharge"},
		{name: "trimmed whitespace", value: "  Membership Recharge  "},
		{name: "multi-byte runes under limit", value: strings.Repeat("充", maxRechargeStoreTitleRunes)},
		{name: "newline rejected", value: "Membership\nRecharge", wantErr: true},
		{name: "tab rejected", value: "Membership\tRecharge", wantErr: true},
		{name: "carriage return rejected", value: "Membership\rRecharge", wantErr: true},
		{name: "too long rejected", value: strings.Repeat("a", maxRechargeStoreTitleRunes+1), wantErr: true},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			err := ValidateRechargeStoreTitle(tc.value)
			if tc.wantErr {
				require.Error(t, err)
			} else {
				require.NoError(t, err)
			}
		})
	}
}

func TestValidateRechargeStoreURL(t *testing.T) {
	tests := []struct {
		name    string
		value   string
		wantErr bool
	}{
		{name: "empty allowed", value: ""},
		{name: "default url", value: DefaultRechargeStoreURL},
		{name: "https url with query", value: "https://aicharge.vip?from=31291"},
		{name: "http url", value: "http://example.com/recharge"},
		{name: "trimmed whitespace", value: "  https://example.com/recharge  "},
		{name: "internal whitespace rejected", value: "https://example.com/re charge", wantErr: true},
		{name: "newline rejected", value: "https://example.com/recharge\n", wantErr: true},
		{name: "tab rejected", value: "https://example.com/recharge\t", wantErr: true},
		{name: "javascript scheme rejected", value: "javascript:alert(1)", wantErr: true},
		{name: "ftp scheme rejected", value: "ftp://example.com/recharge", wantErr: true},
		{name: "missing host rejected", value: "https://", wantErr: true},
		{name: "port without hostname rejected", value: "https://:8080/recharge", wantErr: true},
		{name: "unicode whitespace rejected", value: "https://example.com/re\u00a0charge", wantErr: true},
		{name: "user info rejected", value: "https://alice@example.com/recharge", wantErr: true},
		{name: "not a url rejected", value: "not-a-url", wantErr: true},
		{name: "too long rejected", value: "https://example.com/" + strings.Repeat("a", maxRechargeStoreURLLen), wantErr: true},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			err := ValidateRechargeStoreURL(tc.value)
			if tc.wantErr {
				require.Error(t, err)
			} else {
				require.NoError(t, err)
			}
		})
	}
}

func TestValidateRechargeStoreDisplayMode(t *testing.T) {
	tests := []struct {
		name    string
		value   string
		wantErr bool
	}{
		{name: "empty allowed", value: ""},
		{name: "embed allowed", value: RechargeStoreDisplayModeEmbed},
		{name: "external allowed", value: RechargeStoreDisplayModeExternal},
		{name: "trimmed embed", value: "  " + RechargeStoreDisplayModeEmbed + "  "},
		{name: "unknown rejected", value: "popup", wantErr: true},
		{name: "uppercase rejected", value: "EMBED", wantErr: true},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			err := ValidateRechargeStoreDisplayMode(tc.value)
			if tc.wantErr {
				require.Error(t, err)
			} else {
				require.NoError(t, err)
			}
		})
	}
}
