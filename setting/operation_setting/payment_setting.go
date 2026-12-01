package operation_setting

import (
	"crypto/rsa"
	"crypto/x509"
	"encoding/base64"
	"encoding/pem"
	"fmt"
	"net/url"
	"strings"

	"github.com/Calcium-Ion/go-epay/epay"
	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/setting/config"
)

type PaymentSetting struct {
	AmountOptions  []int           `json:"amount_options"`
	AmountDiscount map[int]float64 `json:"amount_discount"` // 充值金额对应的折扣，例如 100 元 0.9 表示 100 元充值享受 9 折优惠

	ComplianceConfirmed    bool   `json:"compliance_confirmed"`
	ComplianceTermsVersion string `json:"compliance_terms_version"`
	ComplianceConfirmedAt  int64  `json:"compliance_confirmed_at"`
	ComplianceConfirmedBy  int    `json:"compliance_confirmed_by"`
	ComplianceConfirmedIP  string `json:"compliance_confirmed_ip"`

	// 易支付签名方式：MD5 使用 EpayKey；RSA 使用商户私钥签名请求、平台公钥验证回调。
	EpaySignType           string `json:"epay_sign_type"`
	EpayMerchantPrivateKey string `json:"epay_merchant_private_key"`
	EpayPlatformPublicKey  string `json:"epay_platform_public_key"`

	// 皓臻支付（HaozPay）：网关地址、商户号、商户 RSA 私钥（请求签名）、平台 RSA 公钥（回调验签）。
	HaozPayGatewayURL         string `json:"haozpay_gateway_url"`
	HaozPayMerchantNo         string `json:"haozpay_merchant_no"`
	HaozPayMerchantPrivateKey string `json:"haozpay_merchant_private_key"`
	HaozPayPlatformPublicKey  string `json:"haozpay_platform_public_key"`
}

const CurrentComplianceTermsVersion = "v1"

const (
	EpaySignTypeMD5 = "MD5"
	EpaySignTypeRSA = "RSA"

	EpaySignTypeOptionKey           = "payment_setting.epay_sign_type"
	EpayMerchantPrivateKeyOptionKey = "payment_setting.epay_merchant_private_key"
	EpayPlatformPublicKeyOptionKey  = "payment_setting.epay_platform_public_key"

	DefaultHaozPayGatewayURL           = "https://gate.haozpay.com"
	HaozPayGatewayURLOptionKey         = "payment_setting.haozpay_gateway_url"
	HaozPayMerchantNoOptionKey         = "payment_setting.haozpay_merchant_no"
	HaozPayMerchantPrivateKeyOptionKey = "payment_setting.haozpay_merchant_private_key"
	HaozPayPlatformPublicKeyOptionKey  = "payment_setting.haozpay_platform_public_key"
)

// 默认配置
var paymentSetting = PaymentSetting{
	AmountOptions:  []int{10, 20, 50, 100, 200, 500},
	AmountDiscount: map[int]float64{},
	// 没有保存过签名方式的站点按 MD5 运行，升级后行为不变。
	EpaySignType:      EpaySignTypeMD5,
	HaozPayGatewayURL: DefaultHaozPayGatewayURL,
}

func init() {
	// 注册到全局配置管理器
	config.GlobalConfig.Register("payment_setting", &paymentSetting)
}

func GetPaymentSetting() *PaymentSetting {
	return &paymentSetting
}

func IsPaymentComplianceConfirmed() bool {
	return paymentSetting.ComplianceConfirmed &&
		paymentSetting.ComplianceTermsVersion == CurrentComplianceTermsVersion
}

// ValidateEpaySignOption checks a change to the Epay signing settings against
// the saved ones. While RSA is active, both keys must parse; under MD5 only a
// newly entered key is checked.
func ValidateEpaySignOption(key, value string) error {
	if key != EpaySignTypeOptionKey && key != EpayMerchantPrivateKeyOptionKey && key != EpayPlatformPublicKeyOptionKey {
		return nil
	}
	// Saved values are written under OptionMapRWMutex by the option update path.
	common.OptionMapRWMutex.RLock()
	signType := paymentSetting.EpaySignType
	privateKey := paymentSetting.EpayMerchantPrivateKey
	publicKey := paymentSetting.EpayPlatformPublicKey
	common.OptionMapRWMutex.RUnlock()
	switch key {
	case EpaySignTypeOptionKey:
		if value != EpaySignTypeMD5 && value != EpaySignTypeRSA {
			return common.NewMessage("Epay signature type must be MD5 or RSA")
		}
		signType = value
	case EpayMerchantPrivateKeyOptionKey:
		privateKey = value
	case EpayPlatformPublicKeyOptionKey:
		publicKey = value
	}
	rsaActive := signType == EpaySignTypeRSA
	if rsaActive || (key == EpayMerchantPrivateKeyOptionKey && strings.TrimSpace(value) != "") {
		if _, err := epay.ParseRSAPrivateKey(privateKey); err != nil {
			return common.NewMessage("The Epay merchant private key is missing or invalid")
		}
	}
	if rsaActive || (key == EpayPlatformPublicKeyOptionKey && strings.TrimSpace(value) != "") {
		if _, err := epay.ParseRSAPublicKey(publicKey); err != nil {
			return common.NewMessage("The Epay platform public key is missing or invalid")
		}
	}
	return nil
}

func decodePEMOrBase64Key(raw string) ([]byte, error) {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return nil, fmt.Errorf("empty key")
	}
	if block, _ := pem.Decode([]byte(trimmed)); block != nil {
		return block.Bytes, nil
	}
	var cleaned strings.Builder
	for _, r := range trimmed {
		if r != ' ' && r != '\n' && r != '\r' && r != '\t' {
			cleaned.WriteRune(r)
		}
	}
	return base64.StdEncoding.DecodeString(cleaned.String())
}

func ParseHaozPayRSAPrivateKey(raw string) (*rsa.PrivateKey, error) {
	der, err := decodePEMOrBase64Key(raw)
	if err != nil {
		return nil, err
	}
	if parsed, err := x509.ParsePKCS8PrivateKey(der); err == nil {
		rsaKey, ok := parsed.(*rsa.PrivateKey)
		if !ok {
			return nil, fmt.Errorf("private key is not RSA")
		}
		return rsaKey, nil
	}
	return x509.ParsePKCS1PrivateKey(der)
}

func ParseHaozPayRSAPublicKey(raw string) (*rsa.PublicKey, error) {
	der, err := decodePEMOrBase64Key(raw)
	if err != nil {
		return nil, err
	}
	if parsed, err := x509.ParsePKIXPublicKey(der); err == nil {
		rsaKey, ok := parsed.(*rsa.PublicKey)
		if !ok {
			return nil, fmt.Errorf("public key is not RSA")
		}
		return rsaKey, nil
	}
	return x509.ParsePKCS1PublicKey(der)
}

func ValidateHaozPayOption(key, value string) error {
	trimmed := strings.TrimSpace(value)
	switch key {
	case HaozPayGatewayURLOptionKey:
		if trimmed == "" {
			return nil
		}
		parsed, err := url.Parse(trimmed)
		if err != nil || (parsed.Scheme != "http" && parsed.Scheme != "https") || parsed.Host == "" {
			return common.NewMessage("HaozPay gateway URL must start with http:// or https://")
		}
	case HaozPayMerchantPrivateKeyOptionKey:
		if trimmed != "" {
			if _, err := ParseHaozPayRSAPrivateKey(trimmed); err != nil {
				return common.NewMessage("The HaozPay merchant private key is invalid")
			}
		}
	case HaozPayPlatformPublicKeyOptionKey:
		if trimmed != "" {
			if _, err := ParseHaozPayRSAPublicKey(trimmed); err != nil {
				return common.NewMessage("The HaozPay platform public key is invalid")
			}
		}
	}
	return nil
}
