/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
import type { PricingModel } from '@/features/pricing/types'

import type { PlaygroundMode } from '../components/mode-switcher'
import { modelCategory } from '../hooks/use-playground-pricing'
import { IMAGE_MODEL_NAME_PATTERN } from './image-model-capabilities'

/**
 * Which playground tab runs a model. The model square uses it to decide
 * where "Try it" lands; the playground uses the same rules for its image and
 * video model lists.
 */

/** Speech models: the playground has no audio tab. */
const SPEECH_MODEL_NAME_PATTERN =
  /(^|[-_/.])(asr|tts)([-_/.]|$)|whisper|cosyvoice|paraformer|sensevoice|speech/

export function isImageGenerationModel(
  name: string,
  pricing?: PricingModel
): boolean {
  return (
    modelCategory(pricing) === 'image' ||
    pricing?.output_modalities?.includes('image') === true ||
    IMAGE_MODEL_NAME_PATTERN.test(name.toLowerCase())
  )
}

/**
 * Image models that also answer in chat (Gemini "Nano Banana":
 * gemini-*-image*, nano-banana*); the same rule as the server's
 * IsChatNativeImageModel. A vendor prefix such as "google/" is ignored.
 */
export function isChatNativeImageModel(name: string): boolean {
  const lower = name.trim().toLowerCase()
  const base = lower.slice(lower.lastIndexOf('/') + 1)
  if (base.startsWith('nano-banana')) return true
  return base.startsWith('gemini-') && base.includes('-image')
}

export function isVideoGenerationModel(
  name: string,
  pricing?: PricingModel
): boolean {
  const lower = name.toLowerCase()
  return (
    modelCategory(pricing) === 'video' ||
    (/wan/.test(lower) && /t2v|i2v|r2v/.test(lower)) ||
    /seedance|happyhorse/.test(lower)
  )
}

const VECTOR_ENDPOINTS = new Set([
  'embeddings',
  'embedding',
  'jina-rerank',
  'rerank',
])

/** Embedding, rerank or speech-output models: no playground tab runs them. */
function hasNoPlaygroundTab(name: string, pricing?: PricingModel): boolean {
  const endpoints = pricing?.supported_endpoint_types ?? []
  if (
    endpoints.length > 0 &&
    endpoints.every((endpoint) => VECTOR_ENDPOINTS.has(endpoint))
  ) {
    return true
  }
  const outputs: readonly string[] = pricing?.output_modalities ?? []
  if (outputs.some((output) => output === 'embedding' || output === 'rerank')) {
    return true
  }
  if (outputs.length > 0 && outputs.every((output) => output === 'audio')) {
    return true
  }
  return (
    modelCategory(pricing) === 'embedding' ||
    SPEECH_MODEL_NAME_PATTERN.test(name.toLowerCase())
  )
}

/** The playground tab for a model, or null when the playground cannot run it. */
export function playgroundModeFor(
  name: string,
  pricing?: PricingModel
): PlaygroundMode | null {
  if (isImageGenerationModel(name, pricing)) return 'image'
  if (isVideoGenerationModel(name, pricing)) return 'video'
  if (hasNoPlaygroundTab(name, pricing)) return null
  return 'chat'
}

/** The preferred model when the list offers it, otherwise the first one. */
export function pickModel(
  models: readonly { value: string }[],
  preferred?: string
): string {
  if (preferred && models.some((model) => model.value === preferred)) {
    return preferred
  }
  return models[0]?.value ?? ''
}

/**
 * Model a panel should select: the visitor's own last choice in this panel;
 * otherwise, once, the model "Try it" opened this tab for. Never the chat
 * model: it used to override the visitor's choice on every tab switch.
 */
export function preferredPanelModel(
  current: string,
  tried: { mode: PlaygroundMode | null; model: string },
  mode: PlaygroundMode
): string | undefined {
  if (current) return current
  if (tried.mode === mode && tried.model) return tried.model
  return undefined
}

const MODE_HINT_KEY = 'playground_mode_hint'
const MODES: readonly PlaygroundMode[] = ['chat', 'image', 'video']

/** One-shot tab choice for the next playground visit ("Try it"). */
export function saveModeHint(mode: PlaygroundMode) {
  try {
    sessionStorage.setItem(MODE_HINT_KEY, mode)
  } catch {
    // Storage unavailable: the playground picks the tab by itself.
  }
}

export function readModeHint(): PlaygroundMode | null {
  try {
    const value = sessionStorage.getItem(MODE_HINT_KEY)
    return MODES.find((mode) => mode === value) ?? null
  } catch {
    return null
  }
}

export function clearModeHint() {
  try {
    sessionStorage.removeItem(MODE_HINT_KEY)
  } catch {
    // Nothing to clear.
  }
}
