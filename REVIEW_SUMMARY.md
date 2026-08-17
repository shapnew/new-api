# Code Review Summary

## Commits (16 total, since baseline a918797)

```
d94ccf0 fix(playground): remove model selectors from image/video tabs, add image sizes
ea39194 fix(playground): always enable Image/Video tabs regardless of pricing data
4e7f78a chore: final i18n keys for all playground features
f13f8cd feat(playground): file attachments (image + text) + multimodal messages
1528851 feat(playground): rewrite image/video panels + shared history + UI polish
88f529a chore: add i18n keys for playground features (image/video/probe)
4bf3a87 feat(playground): probe button in playground model selector
e40f4d1 feat(playground): video generation panel with task polling
df67f25 feat(probe): model probe API + model_probes table
cae9675 feat(playground): mode switcher, image generation panel, pricing integration
1faced0 feat(playground): add image/video generation routes
3f2d794 feat(endpointmap M3-M5): responses/claude/gemini/audio handler endpoint rewrite
160fbc4 feat(endpointmap M2): chat handler (TextHelper) endpoint-only rewrite
06dfe4b feat(endpointmap M1): expand whitelist to all formats with endpoint-only safety
6089e2f feat: configurable model-endpoint mapping table (endpointmap)
81ade2a feat: commission system backend WIP + ratio override
```

## Feature 1: Configurable Model-Endpoint Mapping (endpointmap)

### What
Admin-configurable table that routes matching models to custom upstream endpoints and/or request/response formats by model name, without changing the inbound handler chain.

### Key files
- `setting/operation_setting/model_endpoint_setting.go` — Config struct, validation, atomic.Value
- `relay/endpointmap/endpointmap.go` — Rule registry, exact > prefix > contains matching
- `relay/endpointmap/debug.go` — DebugResolve for rule test tool
- `relay/embedding_handler.go`, `rerank_handler.go`, `image_handler.go`, `compatible_handler.go`, `responses_handler.go`, `claude_handler.go`, `gemini_handler.go`, `audio_handler.go` — Handler integration
- `controller/endpointmap.go` — Debug API
- `router/api-router.go` — Route registration
- `web/default/.../model-endpoint-rules-card.tsx` — Admin UI with rule test tool

### Safety
- Default `enabled=false`, admin must explicitly enable
- Endpoint-only formats (chat/responses/claude/gemini/audio/realtime): converter forbidden, endpoint required
- Unknown converter → fail-safe: falls back to original path
- Config validation at save time (reject bad configs)
- `enabled=false` or no matching rule → exact original behavior (zero regression)

## Feature 2: Playground Enhancements

### What
Image generation, video generation, file attachments, model probe button — all in the existing chat playground.

### Key files
- `controller/playground.go` — Refactored with `setupPlaygroundUserContext` + `/pg/images/generations` + `/pg/videos` routes
- `router/relay-router.go` — New routes
- `web/default/.../playground/` — All new/modified frontend components

### Frontend features
- **Mode switcher**: Chat / Image / Video tabs (lucide icons, always enabled)
- **Image panel**: 6 structured templates with field-based prompt assembly, 26 size options (1K/2K/4K × 13 ratios), calibrated progress bar (6%→92%→100% + stage labels), history grid with download/reuse/copy
- **Video panel**: Append-style quick chips (camera 7 + style 7), calibrated progress, task polling, video player
- **Probe button**: Sends real minimal request, shows latency/channel/status
- **File attachments**: Image upload (≤5MB, ≤4, base64 multimodal), text file upload (≤1MB, truncated 50k chars)
- **Shared history**: `useImageHistory` localStorage, shared between Chat and Image tabs
- **Pricing**: `usePlaygroundPricing` reads `/api/pricing`, derives billing badge

## Feature 3: Model Probe System

### What
Zero-cost route-layer probe + real upstream deep probe with local zero billing.

### Key files
- `model/model_probe.go` — Probe storage + stats
- `controller/probe.go` — ProbeRouteLayer, ProbeDeep, ProbeStats
- `router/relay-router.go` — `/pg/models/probe` routes

## What was NOT changed
- No existing chat/completions relay logic modified
- No billing/quota deduction logic modified (deep probe bypasses billing via existing IsChannelTest)
- No existing `/v1/*` routes modified
- No database schema changes to existing tables (only new `model_probes` table added)
