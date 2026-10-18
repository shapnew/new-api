package dto

import (
	"encoding/json"
	"errors"
	"fmt"
	"strings"

	kitutil "github.com/QuantumNous/new-api/relaykit/relayconvert/kitutil"
)

// NovelAI native protocol bounds.
//
// steps, width, height and n_samples are client-controlled values that become
// billing multipliers, so each must be bounded before it can reach quota
// calculation. They are rejected rather than clamped so the client learns its
// request was invalid instead of silently receiving a different image; the
// forwarded body always carries the validated values (see OutboundBody).
const (
	// MaxNovelAISteps caps the sampling step count. Verified against the live
	// API: 1–50 produce images, 51 and above answer HTTP 500. Rejecting above it
	// keeps the billing multiplier bounded without ever refusing a value the
	// upstream would have accepted.
	MaxNovelAISteps = 50
	// MaxNovelAINSampleCount caps the images per request. NovelAI rejects a
	// larger count itself, but its per-resolution ceilings are lower still
	// (4 at 832×1216, 16 at 512×512). Those combination limits stay upstream's
	// to enforce: they return a 400 the relay turns into a refunded failure,
	// while this bound only has to keep the billing multiplier finite.
	MaxNovelAINSampleCount = 18
	// MaxNovelAIDimension caps one edge of the generated image.
	MaxNovelAIDimension = 4096
	// MaxNovelAIPixels caps total resolution, matching NovelAI's stated limit
	// ("Maximum allowed resolution is 1536x2048"). It is a pixel budget, not an
	// edge limit: 2048×1024 is accepted, 1448×1448 is not.
	MaxNovelAIPixels = 1536 * 2048
	// MinNovelAIDimension is NovelAI's smallest accepted edge.
	MinNovelAIDimension = 64
	// NovelAIDimensionAlignment is the multiple both edges must be. NovelAI
	// answers a bare 500 for a non-multiple, so the validator rejects it first.
	NovelAIDimensionAlignment = 64

	// DefaultNovelAIWidth / DefaultNovelAIHeight are the dimensions NovelAI
	// itself applies when a request omits them. Billing assumes the same values
	// so an omitted size is not priced as an unspecified quantity.
	DefaultNovelAIWidth  = 832
	DefaultNovelAIHeight = 1216
	// DefaultNovelAISteps is NovelAI's own default sampling step count.
	DefaultNovelAISteps = 28
)

// Synthesized subscription values. They mirror what a live Opus account
// reports (NovelAI's own highest tier), because the gateway fronts the
// operator's subscription and clients use these numbers to decide which models
// to offer.
const (
	NovelAISubscriptionTierOpus            = 3
	NovelAISubscriptionMaxPriorityActions  = 1000
	NovelAISubscriptionStartPriority       = 10
	NovelAISubscriptionContextTokens       = 8192
	NovelAISubscriptionModuleTrainingSteps = 10000
	// NovelAISubscriptionUsagePercent reports the image-credit allowance in
	// NovelAI's own units, where consumption counts upward and 100 means fully
	// drained. The live account used for verification sits at 100 because its
	// monthly allowance is spent; the synthesized payload reports 0 (untouched)
	// so clients treat the account as having a full allowance.
	NovelAISubscriptionUsagePercent = 0
	// NovelAISubscriptionExpiryDays is how long the synthesized subscription
	// claims to stay active; clients only check that the timestamp is in the
	// future.
	NovelAISubscriptionExpiryDays = 30
	// NovelAISubscriptionFixedTrainingSteps is the outstanding training-step
	// balance reported to clients.
	NovelAISubscriptionFixedTrainingSteps = 10000
)

// NovelAIImageParameters holds the parameters object of a NovelAI native image
// request. Only the fields billing depends on are decoded into typed values;
// the rest of the object is preserved for the upstream forward.
type NovelAIImageParameters struct {
	Width    int `json:"width"`
	Height   int `json:"height"`
	Steps    int `json:"steps"`
	NSamples int `json:"n_samples"`
}

// NovelAIImagePayload is a NovelAI native POST /ai/generate-image body.
//
// It is deliberately not a dto.Request. The OpenAI-format entry already has a
// request type the whole billing chain understands, so the validator converts a
// payload into that type and keeps the payload only for the upstream forward
// (see OutboundBody). That way pre-consume, settlement and refund are shared with the
// OpenAI-format entry instead of being reimplemented here.
type NovelAIImagePayload struct {
	Input  string `json:"input"`
	Model  string `json:"model"`
	Action string `json:"action"`
	// Parameters stays raw so it can be forwarded and re-read by billing
	// expressions through param("parameters.steps") without a lossy round trip.
	Parameters json.RawMessage `json:"parameters"`

	// RawBody is the client's original JSON body.
	RawBody []byte `json:"-"`

	params NovelAIImageParameters
}

// ParseNovelAIImagePayload decodes and validates a NovelAI native image request.
func ParseNovelAIImagePayload(body []byte) (*NovelAIImagePayload, error) {
	payload := &NovelAIImagePayload{}
	if err := kitutil.Unmarshal(body, payload); err != nil {
		return nil, fmt.Errorf("invalid NovelAI request body: %w", err)
	}
	payload.RawBody = body

	if len(payload.Parameters) > 0 {
		if err := kitutil.Unmarshal(payload.Parameters, &payload.params); err != nil {
			return nil, fmt.Errorf("invalid NovelAI parameters: %w", err)
		}
	}
	if err := payload.normalizeAndValidate(); err != nil {
		return nil, err
	}
	return payload, nil
}

func (p *NovelAIImagePayload) normalizeAndValidate() error {
	p.Model = strings.TrimSpace(p.Model)
	if p.Model == "" {
		return errors.New("model is required")
	}
	if strings.TrimSpace(p.Input) == "" {
		return errors.New("input is required")
	}
	if p.Action == "" {
		p.Action = "generate"
	}

	params := &p.params
	if params.Width == 0 {
		params.Width = DefaultNovelAIWidth
	}
	if params.Height == 0 {
		params.Height = DefaultNovelAIHeight
	}
	if params.Steps == 0 {
		params.Steps = DefaultNovelAISteps
	}
	if params.NSamples == 0 {
		params.NSamples = 1
	}

	if params.Width < MinNovelAIDimension || params.Width > MaxNovelAIDimension {
		return fmt.Errorf("width must be between %d and %d", MinNovelAIDimension, MaxNovelAIDimension)
	}
	if params.Height < MinNovelAIDimension || params.Height > MaxNovelAIDimension {
		return fmt.Errorf("height must be between %d and %d", MinNovelAIDimension, MaxNovelAIDimension)
	}
	// NovelAI requires both edges to be multiples of 64. A non-multiple is
	// answered with a bare HTTP 500 "Internal Server Error", which tells the
	// client nothing, so the check runs here to return a usable 400 instead.
	if params.Width%NovelAIDimensionAlignment != 0 || params.Height%NovelAIDimensionAlignment != 0 {
		return fmt.Errorf("width and height must be multiples of %d", NovelAIDimensionAlignment)
	}
	if params.Width*params.Height > MaxNovelAIPixels {
		return fmt.Errorf("resolution too high, maximum is %d pixels", MaxNovelAIPixels)
	}
	if params.Steps < 1 || params.Steps > MaxNovelAISteps {
		return fmt.Errorf("steps must be between 1 and %d", MaxNovelAISteps)
	}
	if params.NSamples < 1 || params.NSamples > MaxNovelAINSampleCount {
		return fmt.Errorf("n_samples must be between 1 and %d", MaxNovelAINSampleCount)
	}

	return nil
}

// Parameters reports the normalized parameter values.
func (p *NovelAIImagePayload) ParameterValues() NovelAIImageParameters {
	return p.params
}

// ImageCount is the validated billable image quantity.
func (p *NovelAIImagePayload) ImageCount() int {
	if p.params.NSamples < 1 {
		return 1
	}
	return p.params.NSamples
}

// ToImageRequest projects the payload onto the OpenAI-format image request the
// shared billing chain operates on.
func (p *NovelAIImagePayload) ToImageRequest() *ImageRequest {
	nSamples := uint(p.ImageCount())
	request := &ImageRequest{
		Model:  p.Model,
		Prompt: p.Input,
		N:      &nSamples,
		Size:   fmt.Sprintf("%dx%d", p.params.Width, p.params.Height),
		Extra:  map[string]json.RawMessage{},
		BillingParameters: &ImageBillingParameters{
			N:      &nSamples,
			Steps:  &p.params.Steps,
			Width:  &p.params.Width,
			Height: &p.params.Height,
		},
	}
	if len(p.Parameters) > 0 {
		request.Extra["parameters"] = p.Parameters
	}
	return request
}

// OutboundBody returns the body to forward upstream.
//
// The client's JSON is kept, except that every field billing depends on
// (model, input, action and parameters.width/height/steps/n_samples) is
// rewritten to the validated value, and any other spelling of those keys
// (different case, "_"/"-" variants, duplicates) is dropped. Go's JSON decoder
// matches keys case-insensitively and keeps the last duplicate; the upstream
// parser need not agree, so forwarding the raw bytes could let a body such as
// {"n_samples":4,"N_SAMPLES":1} be priced as one image while NovelAI renders
// four. After this rewrite the upstream sees exactly what was priced.
func (p *NovelAIImagePayload) OutboundBody(upstreamModel string) ([]byte, error) {
	upstreamModel = strings.TrimSpace(upstreamModel)
	if upstreamModel == "" {
		upstreamModel = p.Model
	}

	var fields map[string]json.RawMessage
	if err := kitutil.Unmarshal(p.RawBody, &fields); err != nil {
		return nil, fmt.Errorf("invalid NovelAI request body: %w", err)
	}
	if fields == nil {
		return nil, errors.New("invalid NovelAI request body: expected a JSON object")
	}

	var parameters map[string]json.RawMessage
	if len(p.Parameters) > 0 {
		if err := kitutil.Unmarshal(p.Parameters, &parameters); err != nil {
			return nil, fmt.Errorf("invalid NovelAI parameters: %w", err)
		}
	}
	if parameters == nil {
		parameters = map[string]json.RawMessage{}
	}

	billedParameters := map[string]any{
		"width":     p.params.Width,
		"height":    p.params.Height,
		"steps":     p.params.Steps,
		"n_samples": p.params.NSamples,
	}
	if err := setCanonicalFields(parameters, billedParameters); err != nil {
		return nil, err
	}
	encodedParameters, err := kitutil.Marshal(parameters)
	if err != nil {
		return nil, err
	}

	billedFields := map[string]any{
		"model":      upstreamModel,
		"input":      p.Input,
		"action":     p.Action,
		"parameters": json.RawMessage(encodedParameters),
	}
	if err := setCanonicalFields(fields, billedFields); err != nil {
		return nil, err
	}
	return kitutil.Marshal(fields)
}

// novelAIKeyFold reduces a JSON key to the form used to detect alternative
// spellings of a billed field: lower case with "_" and "-" removed.
func novelAIKeyFold(key string) string {
	return strings.NewReplacer("_", "", "-", "").Replace(strings.ToLower(key))
}

// setCanonicalFields removes every spelling of the given keys from fields and
// writes each canonical key with its validated value.
func setCanonicalFields(fields map[string]json.RawMessage, values map[string]any) error {
	folded := make(map[string]bool, len(values))
	for key := range values {
		folded[novelAIKeyFold(key)] = true
	}
	for key := range fields {
		if folded[novelAIKeyFold(key)] {
			delete(fields, key)
		}
	}
	for key, value := range values {
		encoded, err := kitutil.Marshal(value)
		if err != nil {
			return err
		}
		fields[key] = encoded
	}
	return nil
}

// NovelAISubscription is the synthesized GET /ai/user/subscription response.
// Third-party NovelAI clients query it at startup to learn the account tier, so
// the shape matches what the real endpoint returns field-for-field.
type NovelAISubscription struct {
	Tier                 int                      `json:"tier"`
	Active               bool                     `json:"active"`
	PaymentProcessor     string                   `json:"paymentProcessor"`
	ExpiresAt            int64                    `json:"expiresAt"`
	Perks                NovelAISubscriptionPerks `json:"perks"`
	PaymentProcessorData any                      `json:"paymentProcessorData"`
	TrainingStepsLeft    NovelAITrainingStepsLeft `json:"trainingStepsLeft"`
	AccountType          int                      `json:"accountType"`
	IsGracePeriod        bool                     `json:"isGracePeriod"`
	IsPaypal             bool                     `json:"isPaypal"`
	Usage                NovelAISubscriptionUsage `json:"usage"`
}

type NovelAISubscriptionPerks struct {
	MaxPriorityActions   int  `json:"maxPriorityActions"`
	StartPriority        int  `json:"startPriority"`
	ContextTokens        int  `json:"contextTokens"`
	UnlimitedMaxPriority bool `json:"unlimitedMaxPriority"`
	ModuleTrainingSteps  int  `json:"moduleTrainingSteps"`
}

type NovelAITrainingStepsLeft struct {
	FixedTrainingStepsLeft int `json:"fixedTrainingStepsLeft"`
	PurchasedTrainingSteps int `json:"purchasedTrainingSteps"`
}

// NovelAISubscriptionUsage reports image-credit consumption. In the response a
// live Opus account returns, a fully drained allowance reads percent=100 and
// timeUntilNextPercent counts down the seconds until the next 1% returns, so
// the synthesized payload reports a full allowance as 0.
type NovelAISubscriptionUsage struct {
	Percent              int  `json:"percent"`
	IsNegative           bool `json:"isNegative"`
	TimeUntilNextPercent int  `json:"timeUntilNextPercent"`
}

// NewNovelAISubscription builds the synthesized subscription payload. The
// gateway fronts the operator's own subscription, so the response reports the
// top paid tier as active and unlimited-priority.
func NewNovelAISubscription(expiresAtUnix int64) NovelAISubscription {
	return NovelAISubscription{
		Tier:             NovelAISubscriptionTierOpus,
		Active:           true,
		PaymentProcessor: "chargebee",
		ExpiresAt:        expiresAtUnix,
		Perks: NovelAISubscriptionPerks{
			MaxPriorityActions:   NovelAISubscriptionMaxPriorityActions,
			StartPriority:        NovelAISubscriptionStartPriority,
			ContextTokens:        NovelAISubscriptionContextTokens,
			UnlimitedMaxPriority: true,
			ModuleTrainingSteps:  NovelAISubscriptionModuleTrainingSteps,
		},
		TrainingStepsLeft: NovelAITrainingStepsLeft{
			FixedTrainingStepsLeft: NovelAISubscriptionFixedTrainingSteps,
		},
		Usage: NovelAISubscriptionUsage{
			Percent: NovelAISubscriptionUsagePercent,
		},
	}
}
