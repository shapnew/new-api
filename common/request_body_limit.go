package common

import "github.com/QuantumNous/new-api/constant"

const defaultAnonymousRequestBodyLimitKB = 512
const defaultPlaygroundRequestBodyLimitKB = 16 * 1024

func GetAnonymousRequestBodyLimitBytes() int64 {
	limitKB := constant.AnonymousRequestBodyLimitKB
	if limitKB < 0 {
		limitKB = defaultAnonymousRequestBodyLimitKB
	}
	return int64(limitKB) << 10
}

// GetPlaygroundRequestBodyLimitBytes leaves enough room for the documented
// 5 MiB image upload after base64 expansion, while still bounding anonymous
// and authenticated playground requests before relay dispatch parses them.
func GetPlaygroundRequestBodyLimitBytes() int64 {
	return int64(defaultPlaygroundRequestBodyLimitKB) << 10
}
