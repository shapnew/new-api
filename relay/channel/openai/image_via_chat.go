package openai

import (
	"bufio"
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"regexp"
	"strings"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/relay/endpointmap"
	"github.com/QuantumNous/new-api/relaykit/dto"
)

// Some OpenAI-compatible upstreams serve image models such as Gemini's
// "Nano Banana" (gemini-*-image*, nano-banana*) only through
// /v1/chat/completions: the picture comes back inside the assistant message.
// Their /v1/images/generations does not know these models. The two named
// converters below let an admin route such a model, through the model
// endpoint table, from the OpenAI image entry to the upstream chat endpoint:
//
//	{"name":"banana-via-chat","match":"prefix:gemini-3-pro-image","relay_format":"openai_image",
//	 "endpoint":"/v1/chat/completions","channel_type":1,
//	 "request_converter":"openai_image_to_chat","response_converter":"chat_to_openai_image"}
//
// Both sides stay image modality (prompt in, image out); the table decides
// which models take this path, nothing is tried and retried.

const (
	ImageToChatRequestConverter  = "openai_image_to_chat"
	ChatToImageResponseConverter = "chat_to_openai_image"
)

// maxImageViaChatReferences bounds the reference images forwarded with one
// request (the playground panel allows up to 10).
const maxImageViaChatReferences = 10

func init() {
	endpointmap.RegisterRequest(ImageToChatRequestConverter, convertImageRequestToChat)
	endpointmap.RegisterResponse(ChatToImageResponseConverter, convertChatResponseToImage)
}

type imageViaChatPart struct {
	Type     string               `json:"type"`
	Text     string               `json:"text,omitempty"`
	ImageURL *imageViaChatPartURL `json:"image_url,omitempty"`
}

type imageViaChatPartURL struct {
	URL string `json:"url"`
}

type imageViaChatMessage struct {
	Role    string `json:"role"`
	Content any    `json:"content"`
}

type imageViaChatRequest struct {
	Model    string                `json:"model"`
	Messages []imageViaChatMessage `json:"messages"`
	Stream   bool                  `json:"stream"`
}

// convertImageRequestToChat turns an OpenAI image generation body into a
// one-turn, non-streaming chat completion body. Reference images ("images" /
// "image") become image_url parts placed before the prompt text.
func convertImageRequestToChat(body []byte, model string) ([]byte, string, error) {
	var request dto.ImageRequest
	if err := common.Unmarshal(body, &request); err != nil {
		return nil, "", fmt.Errorf("invalid image request: %w", err)
	}
	if strings.TrimSpace(request.Prompt) == "" {
		return nil, "", errors.New("prompt is required")
	}
	if request.N != nil && *request.N > 1 {
		return nil, "", fmt.Errorf("model %s returns one image per request; send n=1 and repeat the request for more images", model)
	}
	references, err := imageViaChatReferences(request)
	if err != nil {
		return nil, "", err
	}
	if request.Model != "" {
		model = request.Model
	}

	var content any = request.Prompt
	if len(references) > 0 {
		parts := make([]imageViaChatPart, 0, len(references)+1)
		for _, url := range references {
			parts = append(parts, imageViaChatPart{Type: "image_url", ImageURL: &imageViaChatPartURL{URL: url}})
		}
		parts = append(parts, imageViaChatPart{Type: "text", Text: request.Prompt})
		content = parts
	}

	out, err := common.Marshal(imageViaChatRequest{
		Model:    model,
		Messages: []imageViaChatMessage{{Role: "user", Content: content}},
		Stream:   false,
	})
	if err != nil {
		return nil, "", err
	}
	return out, "", nil
}

// imageViaChatReferences collects reference images. Data URLs and https URLs
// are forwarded as they are: the gateway never downloads anything here, the
// upstream does.
func imageViaChatReferences(request dto.ImageRequest) ([]string, error) {
	var urls []string
	for _, raw := range []json.RawMessage{request.Images, request.Image} {
		collected, err := imageViaChatCollectURLs(raw)
		if err != nil {
			return nil, err
		}
		urls = append(urls, collected...)
	}
	if len(urls) > maxImageViaChatReferences {
		return nil, fmt.Errorf("at most %d reference images are supported", maxImageViaChatReferences)
	}
	for _, url := range urls {
		if !strings.HasPrefix(url, "data:image/") && !strings.HasPrefix(url, "https://") {
			return nil, errors.New("reference images must be data URLs (data:image/...;base64,...) or https URLs")
		}
	}
	return urls, nil
}

// imageViaChatCollectURLs accepts a string, an {"url": ...} /
// {"image_url": ...} object, or an array of either.
func imageViaChatCollectURLs(raw json.RawMessage) ([]string, error) {
	trimmed := strings.TrimSpace(string(raw))
	if trimmed == "" || trimmed == "null" {
		return nil, nil
	}
	var single string
	if err := common.Unmarshal(raw, &single); err == nil {
		if single == "" {
			return nil, nil
		}
		return []string{single}, nil
	}
	var object struct {
		URL      string `json:"url"`
		ImageURL any    `json:"image_url"`
	}
	if strings.HasPrefix(trimmed, "{") {
		if err := common.Unmarshal(raw, &object); err != nil {
			return nil, errors.New("invalid reference image")
		}
		if object.URL != "" {
			return []string{object.URL}, nil
		}
		switch value := object.ImageURL.(type) {
		case string:
			return []string{value}, nil
		case map[string]any:
			if url, ok := value["url"].(string); ok && url != "" {
				return []string{url}, nil
			}
		}
		return nil, errors.New("invalid reference image")
	}
	var list []json.RawMessage
	if err := common.Unmarshal(raw, &list); err != nil {
		return nil, errors.New("invalid reference images")
	}
	var urls []string
	for _, item := range list {
		collected, err := imageViaChatCollectURLs(item)
		if err != nil {
			return nil, err
		}
		urls = append(urls, collected...)
	}
	return urls, nil
}

// imageViaChatMarkdownImage finds ![alt](url) in assistant text.
var imageViaChatMarkdownImage = regexp.MustCompile(`!\[[^\]]*\]\(\s*((?:data:image/[^)\s]+)|(?:https?://[^)\s]+))\s*\)`)

type imageViaChatResponse struct {
	Created int64 `json:"created,omitempty"`
	Choices []struct {
		Message *imageViaChatResponseMessage `json:"message,omitempty"`
		Delta   *imageViaChatResponseMessage `json:"delta,omitempty"`
	} `json:"choices"`
	Usage *dto.Usage      `json:"usage,omitempty"`
	Error json.RawMessage `json:"error,omitempty"`
}

type imageViaChatResponseMessage struct {
	Content json.RawMessage `json:"content,omitempty"`
	Images  []struct {
		ImageURL struct {
			URL string `json:"url"`
		} `json:"image_url"`
	} `json:"images,omitempty"`
}

type imageViaChatOutput struct {
	Created int64                  `json:"created"`
	Data    []imageViaChatDataItem `json:"data"`
	Usage   *dto.Usage             `json:"usage,omitempty"`
}

type imageViaChatDataItem struct {
	B64JSON string `json:"b64_json,omitempty"`
	URL     string `json:"url,omitempty"`
}

// convertChatResponseToImage reads the images out of a chat completion (a
// JSON body, or an SSE body from an upstream that streams anyway) and writes
// an OpenAI image response. The upstream usage is kept for billing.
func convertChatResponseToImage(body []byte, _ string) ([]byte, error) {
	responses, err := imageViaChatParse(body)
	if err != nil {
		return nil, err
	}

	var urls []string
	var text strings.Builder
	var usage *dto.Usage
	created := int64(0)
	for _, response := range responses {
		if len(response.Error) > 0 && string(response.Error) != "null" {
			return nil, fmt.Errorf("upstream error: %s", imageViaChatExcerpt(string(response.Error)))
		}
		if response.Usage != nil && response.Usage.TotalTokens > 0 {
			usage = response.Usage
		}
		if response.Created > 0 && created == 0 {
			created = response.Created
		}
		for _, choice := range response.Choices {
			for _, message := range []*imageViaChatResponseMessage{choice.Message, choice.Delta} {
				if message == nil {
					continue
				}
				for _, image := range message.Images {
					if image.ImageURL.URL != "" {
						urls = append(urls, image.ImageURL.URL)
					}
				}
				partURLs, partText := imageViaChatContent(message.Content)
				urls = append(urls, partURLs...)
				text.WriteString(partText)
			}
		}
	}
	// Markdown images can be split across stream chunks, so look at the
	// joined text once.
	for _, match := range imageViaChatMarkdownImage.FindAllStringSubmatch(text.String(), -1) {
		urls = append(urls, match[1])
	}

	output := imageViaChatOutput{Created: created, Usage: usage}
	if output.Created == 0 {
		output.Created = time.Now().Unix()
	}
	seen := map[string]bool{}
	for _, url := range urls {
		if seen[url] {
			continue
		}
		seen[url] = true
		if item, ok := imageViaChatDataItemFromURL(url); ok {
			output.Data = append(output.Data, item)
		}
	}
	if len(output.Data) == 0 {
		reply := strings.TrimSpace(text.String())
		if reply == "" {
			return nil, errors.New("upstream returned no image")
		}
		return nil, fmt.Errorf("upstream returned no image: %s", imageViaChatExcerpt(reply))
	}
	return common.Marshal(output)
}

func imageViaChatParse(body []byte) ([]imageViaChatResponse, error) {
	trimmed := bytes.TrimSpace(body)
	if !bytes.HasPrefix(trimmed, []byte("data:")) {
		var response imageViaChatResponse
		if err := common.Unmarshal(trimmed, &response); err != nil {
			return nil, fmt.Errorf("invalid chat response from upstream: %w", err)
		}
		return []imageViaChatResponse{response}, nil
	}
	var responses []imageViaChatResponse
	scanner := bufio.NewScanner(bytes.NewReader(trimmed))
	scanner.Buffer(make([]byte, 0, 64*1024), 64*1024*1024)
	for scanner.Scan() {
		line := strings.TrimSpace(scanner.Text())
		payload, ok := strings.CutPrefix(line, "data:")
		if !ok {
			continue
		}
		payload = strings.TrimSpace(payload)
		if payload == "" || payload == "[DONE]" {
			continue
		}
		var response imageViaChatResponse
		if err := common.Unmarshal([]byte(payload), &response); err != nil {
			return nil, fmt.Errorf("invalid chat stream chunk from upstream: %w", err)
		}
		responses = append(responses, response)
	}
	if err := scanner.Err(); err != nil {
		return nil, fmt.Errorf("invalid chat stream from upstream: %w", err)
	}
	return responses, nil
}

// imageViaChatContent returns the image URLs of content-array parts and the
// text of the message (string content or text parts).
func imageViaChatContent(raw json.RawMessage) ([]string, string) {
	trimmed := strings.TrimSpace(string(raw))
	if trimmed == "" || trimmed == "null" {
		return nil, ""
	}
	var text string
	if err := common.Unmarshal(raw, &text); err == nil {
		return nil, text
	}
	var parts []struct {
		Type     string `json:"type"`
		Text     string `json:"text"`
		ImageURL any    `json:"image_url"`
	}
	if err := common.Unmarshal(raw, &parts); err != nil {
		return nil, ""
	}
	var urls []string
	var builder strings.Builder
	for _, part := range parts {
		builder.WriteString(part.Text)
		switch value := part.ImageURL.(type) {
		case string:
			urls = append(urls, value)
		case map[string]any:
			if url, ok := value["url"].(string); ok {
				urls = append(urls, url)
			}
		}
	}
	return urls, builder.String()
}

func imageViaChatDataItemFromURL(url string) (imageViaChatDataItem, bool) {
	url = strings.TrimSpace(url)
	if header, data, ok := strings.Cut(url, ","); ok && strings.HasPrefix(header, "data:image/") {
		if !strings.HasSuffix(header, ";base64") || data == "" {
			return imageViaChatDataItem{}, false
		}
		return imageViaChatDataItem{B64JSON: data}, true
	}
	if strings.HasPrefix(url, "https://") || strings.HasPrefix(url, "http://") {
		return imageViaChatDataItem{URL: url}, true
	}
	return imageViaChatDataItem{}, false
}

func imageViaChatExcerpt(text string) string {
	runes := []rune(strings.TrimSpace(text))
	if len(runes) > 200 {
		return string(runes[:200]) + "…"
	}
	return string(runes)
}
