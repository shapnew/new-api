package dto

import (
	"encoding/json"
	"fmt"
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// novelAIBody builds a native request body with the given parameters block.
func novelAIBody(parameters string) []byte {
	if parameters == "" {
		return []byte(`{"input":"1girl","model":"nai-diffusion-4-5-full","action":"generate"}`)
	}
	return []byte(`{"input":"1girl","model":"nai-diffusion-4-5-full","action":"generate","parameters":` + parameters + `}`)
}

func TestParseNovelAIImagePayloadAppliesUpstreamDefaults(t *testing.T) {
	payload, err := ParseNovelAIImagePayload(novelAIBody(""))
	require.NoError(t, err)

	params := payload.ParameterValues()
	assert.Equal(t, DefaultNovelAIWidth, params.Width)
	assert.Equal(t, DefaultNovelAIHeight, params.Height)
	assert.Equal(t, DefaultNovelAISteps, params.Steps)
	assert.Equal(t, 1, params.NSamples)
	assert.Equal(t, 1, payload.ImageCount())
}

func TestParseNovelAIImagePayloadRejectsOutOfRangeMultipliers(t *testing.T) {
	tests := []struct {
		name    string
		body    []byte
		wantErr string
	}{
		{
			name:    "steps above the cap",
			body:    novelAIBody(`{"steps":51}`),
			wantErr: "steps must be between 1 and 50",
		},
		{
			name:    "zero steps falls back to the NovelAI default rather than failing",
			body:    novelAIBody(`{"steps":0}`),
			wantErr: "",
		},
		{
			name:    "n_samples above the upstream cap",
			body:    novelAIBody(`{"n_samples":19}`),
			wantErr: "n_samples must be between 1 and 18",
		},
		{
			name:    "width above the dimension cap",
			body:    novelAIBody(`{"width":4097,"height":64}`),
			wantErr: "width must be between 64 and 4096",
		},
		{
			name:    "width below the dimension floor",
			body:    novelAIBody(`{"width":63,"height":64}`),
			wantErr: "width must be between 64 and 4096",
		},
		{
			name:    "edge not a multiple of 64",
			body:    novelAIBody(`{"width":848,"height":1216}`),
			wantErr: "width and height must be multiples of 64",
		},
		{
			name:    "resolution above the pixel cap",
			body:    novelAIBody(`{"width":4096,"height":4096}`),
			wantErr: "resolution too high",
		},
		{
			name:    "missing input",
			body:    []byte(`{"model":"nai-diffusion-4-5-full"}`),
			wantErr: "input is required",
		},
		{
			name:    "missing model",
			body:    []byte(`{"input":"1girl"}`),
			wantErr: "model is required",
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			_, err := ParseNovelAIImagePayload(tt.body)
			if tt.wantErr == "" {
				require.NoError(t, err)
				return
			}
			require.Error(t, err)
			assert.Contains(t, err.Error(), tt.wantErr)
		})
	}
}

func TestNovelAIImagePayloadToImageRequestCarriesBillingQuantities(t *testing.T) {
	payload, err := ParseNovelAIImagePayload(novelAIBody(`{"steps":40,"width":1216,"height":832,"n_samples":3}`))
	require.NoError(t, err)

	request := payload.ToImageRequest()
	require.NotNil(t, request.N)
	assert.Equal(t, uint(3), *request.N)
	assert.Equal(t, "1216x832", request.Size)
	assert.Equal(t, "nai-diffusion-4-5-full", request.Model)

	// The shared billing chain reads the quantity from GetTokenCountMeta.
	meta := request.GetTokenCountMeta()
	assert.Equal(t, float64(3), meta.BillingRatios["n"])

	// steps/width/height are published for billing expressions.
	require.NotNil(t, request.BillingParameters)
	require.NotNil(t, request.BillingParameters.Steps)
	assert.Equal(t, 40, *request.BillingParameters.Steps)
	require.NotNil(t, request.BillingParameters.Width)
	assert.Equal(t, 1216, *request.BillingParameters.Width)
	require.NotNil(t, request.BillingParameters.Height)
	assert.Equal(t, 832, *request.BillingParameters.Height)
}

// decodeOutbound parses a forwarded body the way a strict, case-sensitive
// upstream would see it.
func decodeOutbound(t *testing.T, outbound []byte) (map[string]json.RawMessage, map[string]json.RawMessage) {
	t.Helper()
	var fields map[string]json.RawMessage
	require.NoError(t, json.Unmarshal(outbound, &fields))
	var parameters map[string]json.RawMessage
	require.NoError(t, json.Unmarshal(fields["parameters"], &parameters))
	return fields, parameters
}

func TestNovelAIImagePayloadOutboundBodyKeepsUnbilledFields(t *testing.T) {
	body := novelAIBody(`{"seed":123,"sampler":"k_euler_ancestral","steps":28,"v4_prompt":{"caption":{"base_caption":"1girl"}}}`)
	payload, err := ParseNovelAIImagePayload(body)
	require.NoError(t, err)

	outbound, err := payload.OutboundBody("")
	require.NoError(t, err)
	fields, parameters := decodeOutbound(t, outbound)
	assert.JSONEq(t, `"nai-diffusion-4-5-full"`, string(fields["model"]))
	assert.JSONEq(t, `"1girl"`, string(fields["input"]))
	assert.JSONEq(t, `"generate"`, string(fields["action"]))
	assert.JSONEq(t, `123`, string(parameters["seed"]))
	assert.JSONEq(t, `"k_euler_ancestral"`, string(parameters["sampler"]))
	assert.JSONEq(t, `{"caption":{"base_caption":"1girl"}}`, string(parameters["v4_prompt"]))

	// The billed values are written explicitly, defaults included, so the
	// upstream renders exactly what was priced.
	assert.JSONEq(t, `28`, string(parameters["steps"]))
	assert.JSONEq(t, `1`, string(parameters["n_samples"]))
	assert.JSONEq(t, `832`, string(parameters["width"]))
	assert.JSONEq(t, `1216`, string(parameters["height"]))
}

func TestNovelAIImagePayloadOutboundBodyAppliesModelMapping(t *testing.T) {
	payload, err := ParseNovelAIImagePayload(novelAIBody(`{"seed":123}`))
	require.NoError(t, err)

	outbound, err := payload.OutboundBody("nai-diffusion-5-full")
	require.NoError(t, err)
	fields, parameters := decodeOutbound(t, outbound)
	assert.JSONEq(t, `"nai-diffusion-5-full"`, string(fields["model"]))
	assert.JSONEq(t, `123`, string(parameters["seed"]))
	assert.False(t, strings.Contains(string(outbound), "nai-diffusion-4-5-full"))
}

// Regression: Go matches JSON keys case-insensitively and keeps the last
// duplicate, so the raw body could carry a different n_samples (or size,
// steps, model) to a case-sensitive upstream than the one that was priced.
func TestNovelAIImagePayloadOutboundBodyPinsBilledValues(t *testing.T) {
	body := []byte(`{"input":"1girl","model":"nai-diffusion-4-5-full","Model":"nai-diffusion-4-5-full",` +
		`"parameters":{"n_samples":4,"N_SAMPLES":1,"nSamples":4,"n-samples":4,"width":832,"WIDTH":64,"height":1216,"steps":28,"Steps":1,"steps":2}}`)
	payload, err := ParseNovelAIImagePayload(body)
	require.NoError(t, err)
	require.Equal(t, 1, payload.ImageCount())

	outbound, err := payload.OutboundBody("")
	require.NoError(t, err)
	fields, parameters := decodeOutbound(t, outbound)

	assert.NotContains(t, fields, "Model")
	for _, variant := range []string{"N_SAMPLES", "nSamples", "n-samples", "WIDTH", "Steps"} {
		assert.NotContains(t, parameters, variant)
	}
	values := payload.ParameterValues()
	assert.JSONEq(t, `1`, string(parameters["n_samples"]))
	assert.Equal(t, fmt.Sprint(values.Width), string(parameters["width"]))
	assert.Equal(t, fmt.Sprint(values.Steps), string(parameters["steps"]))
	assert.Equal(t, 1, strings.Count(string(outbound), `"n_samples"`))
}

func TestNovelAIImagePayloadOutboundBodyUsesParsedParametersObject(t *testing.T) {
	// "Parameters" (capital P) is what Go decoded last, so that object is the
	// one that was validated and priced; the other spelling must not survive.
	body := []byte(`{"input":"1girl","model":"nai-diffusion-4-5-full","parameters":{"n_samples":4},"Parameters":{"n_samples":1}}`)
	payload, err := ParseNovelAIImagePayload(body)
	require.NoError(t, err)
	require.Equal(t, 1, payload.ImageCount())

	outbound, err := payload.OutboundBody("")
	require.NoError(t, err)
	fields, parameters := decodeOutbound(t, outbound)
	assert.NotContains(t, fields, "Parameters")
	assert.JSONEq(t, `1`, string(parameters["n_samples"]))
}
