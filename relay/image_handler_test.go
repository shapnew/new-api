package relay

import (
	"net/http"
	"testing"

	"github.com/QuantumNous/new-api/relay/endpointmap"
)

func TestShouldApplyImageResponseConverterSkipsSSE(t *testing.T) {
	resolved := &endpointmap.Resolved{
		ResponseConverter: func(body []byte, model string) ([]byte, error) {
			return body, nil
		},
	}

	tests := []struct {
		name        string
		contentType string
		want        bool
	}{
		{name: "json", contentType: "application/json", want: true},
		{name: "json with charset", contentType: "application/json; charset=utf-8", want: true},
		{name: "sse", contentType: "text/event-stream", want: false},
		{name: "sse with charset", contentType: "Text/Event-Stream; charset=utf-8", want: false},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			resp := &http.Response{Header: http.Header{"Content-Type": []string{tt.contentType}}}
			if got := shouldApplyImageResponseConverter(resolved, resp); got != tt.want {
				t.Fatalf("shouldApplyImageResponseConverter(%q) = %t, want %t", tt.contentType, got, tt.want)
			}
		})
	}

	if shouldApplyImageResponseConverter(resolved, nil) {
		t.Fatal("nil response must not use a response converter")
	}
	if shouldApplyImageResponseConverter(nil, &http.Response{Header: http.Header{}}) {
		t.Fatal("nil resolved mapping must not use a response converter")
	}
}
