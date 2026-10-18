package relay

import "testing"

func TestConvertedImageUsage(t *testing.T) {
	usage := convertedImageUsage([]byte(`{"created":1,"data":[{"b64_json":"AA"}],"usage":{"prompt_tokens":3,"completion_tokens":1290,"total_tokens":1293}}`))
	if usage.PromptTokens != 3 || usage.CompletionTokens != 1290 || usage.TotalTokens != 1293 {
		t.Fatalf("usage not read: %+v", usage)
	}
	for _, body := range []string{`{"data":[]}`, `not json`, `{"usage":null}`} {
		if got := convertedImageUsage([]byte(body)); got == nil || got.TotalTokens != 0 {
			t.Fatalf("%s: want an empty usage, got %+v", body, got)
		}
	}
}
