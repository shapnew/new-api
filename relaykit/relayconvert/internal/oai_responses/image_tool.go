package oairesponses

import (
	"strings"

	kitutil "github.com/QuantumNous/new-api/relaykit/relayconvert/kitutil"
)

// HasImageGenerationTool reports whether the request asks for the native
// Responses image-generation tool. Gemini exposes this capability through
// response modalities rather than a function declaration.
func HasImageGenerationTool(raw []byte) bool {
	if len(raw) == 0 || kitutil.GetJsonType(raw) != "array" {
		return false
	}
	var tools []map[string]any
	if err := kitutil.Unmarshal(raw, &tools); err != nil {
		return false
	}
	for _, tool := range tools {
		if strings.TrimSpace(kitutil.Interface2String(tool["type"])) == "image_generation" {
			return true
		}
	}
	return false
}
