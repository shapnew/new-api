import { afterEach, describe, expect, it } from 'vitest'

import type { PricingModel } from '@/features/pricing/types'

import {
  clearModeHint,
  isChatNativeImageModel,
  pickModel,
  playgroundModeFor,
  preferredPanelModel,
  readModeHint,
  saveModeHint,
} from '../model-mode'

const pricing = (endpoints: string[]): PricingModel =>
  ({ supported_endpoint_types: endpoints }) as PricingModel

describe('playground mode for a model', () => {
  afterEach(() => sessionStorage.clear())

  it('runs chat models in the chat tab whatever their billing', () => {
    expect(playgroundModeFor('gemini-3.8-flash', pricing(['openai']))).toBe(
      'chat'
    )
    expect(playgroundModeFor('claude-sonnet-4-5', undefined)).toBe('chat')
  })

  it('sends image and video models to their own tabs', () => {
    expect(
      playgroundModeFor('gpt-image-1', pricing(['image-generation']))
    ).toBe('image')
    expect(
      playgroundModeFor('gemini-2.5-flash-image', pricing(['gemini']))
    ).toBe('image')
    expect(playgroundModeFor('nai-diffusion-4-5-full', undefined)).toBe('image')
    expect(playgroundModeFor('wan2.6-t2v', undefined)).toBe('video')
    expect(playgroundModeFor('sora-2', pricing(['openai-video']))).toBe('video')
  })

  it('has no tab for embedding, rerank and speech models', () => {
    expect(playgroundModeFor('text-embedding-3', pricing(['embeddings']))).toBe(
      null
    )
    expect(playgroundModeFor('bge-reranker', pricing(['jina-rerank']))).toBe(
      null
    )
    expect(
      playgroundModeFor('voice-x', {
        supported_endpoint_types: ['openai'],
        output_modalities: ['audio'],
      } as PricingModel)
    ).toBe(null)
    // Generic endpoint lists that include chat still chat.
    expect(
      playgroundModeFor(
        'glm-4.6',
        pricing(['openai', 'embeddings', 'jina-rerank'])
      )
    ).toBe('chat')
    expect(
      playgroundModeFor('aliyun_asr/qwen3-asr-flash', pricing(['openai']))
    ).toBe(null)
    expect(
      playgroundModeFor('aliyun/cosyvoice-v3-flash', pricing(['openai']))
    ).toBe(null)
    expect(playgroundModeFor('whisper-1', undefined)).toBe(null)
    expect(playgroundModeFor('gpt-4o-mini-tts', undefined)).toBe(null)
  })

  it('prefers the requested model when the list offers it', () => {
    const models = [{ value: 'a' }, { value: 'b' }]
    expect(pickModel(models, 'b')).toBe('b')
    expect(pickModel(models, 'missing')).toBe('a')
    expect(pickModel(models)).toBe('a')
    expect(pickModel([], 'b')).toBe('')
  })

  it('keeps the visitor\'s panel choice over the model "Try it" opened', () => {
    const tried = { mode: 'image' as const, model: 'nai-diffusion-3' }
    expect(preferredPanelModel('', tried, 'image')).toBe('nai-diffusion-3')
    expect(preferredPanelModel('gemini-2.5-flash-image', tried, 'image')).toBe(
      'gemini-2.5-flash-image'
    )
    expect(preferredPanelModel('', tried, 'video')).toBeUndefined()
    expect(
      preferredPanelModel(
        '',
        { mode: null, model: 'claude-sonnet-4-5' },
        'image'
      )
    ).toBeUndefined()
  })

  it('remembers the tab for the next playground visit until cleared', () => {
    expect(readModeHint()).toBeNull()
    saveModeHint('image')
    expect(readModeHint()).toBe('image')
    clearModeHint()
    expect(readModeHint()).toBeNull()
    sessionStorage.setItem('playground_mode_hint', 'nonsense')
    expect(readModeHint()).toBeNull()
  })
})

describe('isChatNativeImageModel', () => {
  it('matches the Banana family, also behind a vendor prefix', () => {
    for (const name of [
      'gemini-2.5-flash-image',
      'gemini-3-pro-image-preview',
      'nano-banana-pro',
      'google/gemini-3.1-flash-image',
      'Nano-Banana',
      'gemini-nano-banana-2.1',
    ]) {
      expect(isChatNativeImageModel(name)).toBe(true)
    }
  })

  it('leaves other image and chat models alone', () => {
    for (const name of [
      'gpt-image-1',
      'imagen-4.0-generate-001',
      'gemini-2.5-pro',
      'nai-diffusion-4-5-full',
      'qwen-image',
      'banana',
    ]) {
      expect(isChatNativeImageModel(name)).toBe(false)
    }
  })

  it('Banana still opens the image tab from "Try it"', () => {
    expect(playgroundModeFor('gemini-3-pro-image-preview')).toBe('image')
  })
})
