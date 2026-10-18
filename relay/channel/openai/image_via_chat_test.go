package openai

import (
	"context"
	"strings"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/relay/endpointmap"
	"github.com/QuantumNous/new-api/setting/operation_setting"
)

const tinyPNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII="

func decodeChatBody(t *testing.T, body []byte) map[string]any {
	t.Helper()
	var decoded map[string]any
	if err := common.Unmarshal(body, &decoded); err != nil {
		t.Fatalf("output is not JSON: %v", err)
	}
	return decoded
}

func TestImageToChatPromptOnly(t *testing.T) {
	out, endpoint, err := convertImageRequestToChat([]byte(`{"model":"gemini-3-pro-image-preview","prompt":"a red fox","size":"1024x1024","n":1,"response_format":"b64_json"}`), "ignored")
	if err != nil {
		t.Fatal(err)
	}
	if endpoint != "" {
		t.Fatalf("endpoint override must stay empty, got %q", endpoint)
	}
	decoded := decodeChatBody(t, out)
	if decoded["model"] != "gemini-3-pro-image-preview" || decoded["stream"] != false {
		t.Fatalf("unexpected body: %s", out)
	}
	messages := decoded["messages"].([]any)
	if len(messages) != 1 {
		t.Fatalf("want one message, got %s", out)
	}
	message := messages[0].(map[string]any)
	if message["role"] != "user" || message["content"] != "a red fox" {
		t.Fatalf("unexpected message: %s", out)
	}
	for _, key := range []string{"prompt", "size", "n", "response_format"} {
		if _, ok := decoded[key]; ok {
			t.Fatalf("image field %q must not reach the chat body: %s", key, out)
		}
	}
}

func TestImageToChatUsesFallbackModelName(t *testing.T) {
	out, _, err := convertImageRequestToChat([]byte(`{"prompt":"x"}`), "nano-banana")
	if err != nil {
		t.Fatal(err)
	}
	if decodeChatBody(t, out)["model"] != "nano-banana" {
		t.Fatalf("model fallback missing: %s", out)
	}
}

func TestImageToChatReferences(t *testing.T) {
	dataURL := "data:image/png;base64," + tinyPNG
	body := `{"model":"m","prompt":"make it blue","images":["` + dataURL + `",{"url":"https://example.com/a.png"}],"image":{"image_url":{"url":"` + dataURL + `"}}}`
	out, _, err := convertImageRequestToChat([]byte(body), "m")
	if err != nil {
		t.Fatal(err)
	}
	content := decodeChatBody(t, out)["messages"].([]any)[0].(map[string]any)["content"].([]any)
	if len(content) != 4 {
		t.Fatalf("want 3 images and the prompt, got %s", out)
	}
	for i := 0; i < 3; i++ {
		part := content[i].(map[string]any)
		if part["type"] != "image_url" {
			t.Fatalf("part %d should be an image: %s", i, out)
		}
	}
	if content[1].(map[string]any)["image_url"].(map[string]any)["url"] != "https://example.com/a.png" {
		t.Fatalf("https reference not kept: %s", out)
	}
	last := content[3].(map[string]any)
	if last["type"] != "text" || last["text"] != "make it blue" {
		t.Fatalf("prompt must come last: %s", out)
	}
}

func TestImageToChatRejects(t *testing.T) {
	cases := map[string]string{
		"empty prompt":    `{"model":"m","prompt":"  "}`,
		"n above one":     `{"model":"m","prompt":"x","n":2}`,
		"local file":      `{"model":"m","prompt":"x","images":["file:///etc/passwd"]}`,
		"plain http":      `{"model":"m","prompt":"x","image":"http://10.0.0.1/a.png"}`,
		"bad reference":   `{"model":"m","prompt":"x","images":[123]}`,
		"not json":        `prompt=x`,
		"too many images": `{"model":"m","prompt":"x","images":[` + strings.TrimSuffix(strings.Repeat(`"data:image/png;base64,AA",`, 11), ",") + `]}`,
	}
	for name, body := range cases {
		if _, _, err := convertImageRequestToChat([]byte(body), "m"); err == nil {
			t.Errorf("%s: want an error", name)
		}
	}
}

func decodeImageOutput(t *testing.T, out []byte) imageViaChatOutput {
	t.Helper()
	var decoded imageViaChatOutput
	if err := common.Unmarshal(out, &decoded); err != nil {
		t.Fatalf("output is not JSON: %v", err)
	}
	if decoded.Created == 0 {
		t.Fatalf("created missing: %s", out)
	}
	return decoded
}

func TestChatToImageMarkdownDataURL(t *testing.T) {
	body := `{"id":"x","created":1760000000,"choices":[{"index":0,"message":{"role":"assistant","content":"Here you go\n\n![image](data:image/png;base64,` + tinyPNG + `)"},"finish_reason":"stop"}],"usage":{"prompt_tokens":12,"completion_tokens":1290,"total_tokens":1302}}`
	out, err := convertChatResponseToImage([]byte(body), "m")
	if err != nil {
		t.Fatal(err)
	}
	decoded := decodeImageOutput(t, out)
	if len(decoded.Data) != 1 || decoded.Data[0].B64JSON != tinyPNG || decoded.Data[0].URL != "" {
		t.Fatalf("unexpected data: %s", out)
	}
	if decoded.Created != 1760000000 {
		t.Fatalf("created not kept: %s", out)
	}
	if decoded.Usage == nil || decoded.Usage.PromptTokens != 12 || decoded.Usage.CompletionTokens != 1290 || decoded.Usage.TotalTokens != 1302 {
		t.Fatalf("usage not kept: %s", out)
	}
}

func TestChatToImageMessageImages(t *testing.T) {
	body := `{"choices":[{"message":{"role":"assistant","content":"","images":[{"type":"image_url","image_url":{"url":"data:image/jpeg;base64,` + tinyPNG + `"}}]}}]}`
	out, err := convertChatResponseToImage([]byte(body), "m")
	if err != nil {
		t.Fatal(err)
	}
	decoded := decodeImageOutput(t, out)
	if len(decoded.Data) != 1 || decoded.Data[0].B64JSON != tinyPNG {
		t.Fatalf("unexpected data: %s", out)
	}
	if decoded.Usage != nil {
		t.Fatalf("no upstream usage means no usage field: %s", out)
	}
}

func TestChatToImageContentPartsAndHTTPSMarkdown(t *testing.T) {
	body := `{"choices":[{"message":{"role":"assistant","content":[{"type":"text","text":"two pictures ![a](https://cdn.example.com/a.png)"},{"type":"image_url","image_url":{"url":"https://cdn.example.com/b.png"}},{"type":"image_url","image_url":"https://cdn.example.com/a.png"}]}}]}`
	out, err := convertChatResponseToImage([]byte(body), "m")
	if err != nil {
		t.Fatal(err)
	}
	decoded := decodeImageOutput(t, out)
	if len(decoded.Data) != 2 {
		t.Fatalf("want two distinct images, got %s", out)
	}
	if decoded.Data[0].URL != "https://cdn.example.com/b.png" && decoded.Data[1].URL != "https://cdn.example.com/b.png" {
		t.Fatalf("content-part image missing: %s", out)
	}
	for _, item := range decoded.Data {
		if item.B64JSON != "" || item.URL == "" {
			t.Fatalf("https images come back as url: %s", out)
		}
	}
}

func TestChatToImageStreamBody(t *testing.T) {
	half := len(tinyPNG) / 2
	body := "data: {\"created\":1760000001,\"choices\":[{\"delta\":{\"content\":\"![image](data:image/png;base64," + tinyPNG[:half] + "\"}}]}\n\n" +
		"data: {\"choices\":[{\"delta\":{\"content\":\"" + tinyPNG[half:] + ")\"}}]}\n\n" +
		"data: {\"choices\":[],\"usage\":{\"prompt_tokens\":5,\"completion_tokens\":7,\"total_tokens\":12}}\n\n" +
		"data: [DONE]\n\n"
	out, err := convertChatResponseToImage([]byte(body), "m")
	if err != nil {
		t.Fatal(err)
	}
	decoded := decodeImageOutput(t, out)
	if len(decoded.Data) != 1 || decoded.Data[0].B64JSON != tinyPNG {
		t.Fatalf("split markdown image not joined: %s", out)
	}
	if decoded.Usage == nil || decoded.Usage.TotalTokens != 12 {
		t.Fatalf("stream usage not kept: %s", out)
	}
}

func TestChatToImageErrors(t *testing.T) {
	cases := map[string]struct {
		body string
		want string
	}{
		"refusal text":   {`{"choices":[{"message":{"role":"assistant","content":"I can't draw that."}}]}`, "I can't draw that."},
		"empty reply":    {`{"choices":[{"message":{"role":"assistant","content":""}}]}`, "no image"},
		"upstream error": {`{"error":{"message":"model not found","type":"invalid_request_error"}}`, "model not found"},
		"not json":       {`<html>bad gateway</html>`, "invalid chat response"},
		"broken data":    {`{"choices":[{"message":{"content":"![x](data:image/png,notbase64)"}}]}`, "no image"},
	}
	for name, tc := range cases {
		_, err := convertChatResponseToImage([]byte(tc.body), "m")
		if err == nil || !strings.Contains(err.Error(), tc.want) {
			t.Errorf("%s: want error containing %q, got %v", name, tc.want, err)
		}
	}
}

func TestChatToImageLongRefusalIsCut(t *testing.T) {
	long := strings.Repeat("字", 500)
	_, err := convertChatResponseToImage([]byte(`{"choices":[{"message":{"content":"`+long+`"}}]}`), "m")
	if err == nil || len([]rune(err.Error())) > 260 {
		t.Fatalf("refusal text must be cut, got %d runes", len([]rune(err.Error())))
	}
}

func TestImageViaChatRuleResolves(t *testing.T) {
	previous := operation_setting.GetModelEndpointRules()
	t.Cleanup(func() { operation_setting.SetModelEndpointConfig(previous) })

	cfg, err := operation_setting.ParseModelEndpointConfig(`{"enabled":true,"rules":[{"name":"banana-via-chat","match":"prefix:gemini-3-pro-image","relay_format":"openai_image","endpoint":"/v1/chat/completions","channel_type":1,"request_converter":"openai_image_to_chat","response_converter":"chat_to_openai_image"}]}`)
	if err != nil {
		t.Fatal(err)
	}
	if err := endpointmap.ValidateConverters(cfg); err != nil {
		t.Fatalf("converters must be registered: %v", err)
	}
	operation_setting.SetModelEndpointConfig(cfg)

	resolved, ok := endpointmap.Resolve(context.Background(), "openai_image", 1, "gemini-3-pro-image-preview")
	if !ok || resolved.Endpoint != "/v1/chat/completions" || resolved.RequestConverter == nil || resolved.ResponseConverter == nil {
		t.Fatalf("rule must resolve with both converters, got %+v %v", resolved, ok)
	}
	if _, ok := endpointmap.Resolve(context.Background(), "openai_image", 1, "gpt-image-1"); ok {
		t.Fatal("other image models must keep the default path")
	}
	if _, ok := endpointmap.Resolve(context.Background(), "openai_image", 24, "gemini-3-pro-image-preview"); ok {
		t.Fatal("other channel types must keep the default path")
	}
	if _, ok := endpointmap.Resolve(context.Background(), "openai", 1, "gemini-3-pro-image-preview"); ok {
		t.Fatal("the rule only applies to the image entry")
	}
}
