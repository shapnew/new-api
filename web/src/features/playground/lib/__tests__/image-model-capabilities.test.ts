import { describe, expect, it } from 'vitest'

import {
  DEFAULT_GIF_FRAME_COUNT,
  DEFAULT_GIF_FRAME_DURATION_MS,
  IMAGE_MODEL_NAME_PATTERN,
  NOVELAI_IMAGE_SIZES,
  imageModelFamily,
  imageSizeTiers,
  maxImagesPerRequest,
  resolveGifFrameCount,
  resolveGifFrameDurationMs,
  resolveImageSize,
  supportsImageGifAnimation,
} from '../image-model-capabilities'

describe('imageModelFamily', () => {
  it('recognises NovelAI and Gemini native image models', () => {
    expect(imageModelFamily('nai-diffusion-4-5-full')).toBe('novelai')
    expect(imageModelFamily('gemini-2.5-flash-image')).toBe('gemini-native')
    expect(imageModelFamily('gemini-3-pro-image-preview')).toBe('gemini-native')
    expect(imageModelFamily('gemini-nano-banana-2.1')).toBe('gemini-native')
    expect(imageModelFamily('nano-banana-pro-preview')).toBe('gemini-native')
    expect(imageModelFamily('gpt-image-1')).toBe('generic')
    expect(imageModelFamily('gemini-2.5-flash')).toBe('generic')
  })

  it('limits Gemini native image models to one image per request', () => {
    expect(maxImagesPerRequest('gemini-native')).toBe(1)
    expect(maxImagesPerRequest('novelai')).toBe(4)
    expect(maxImagesPerRequest('generic')).toBe(4)
  })
})

describe('IMAGE_MODEL_NAME_PATTERN', () => {
  it('matches NovelAI and banana model names', () => {
    expect(IMAGE_MODEL_NAME_PATTERN.test('nai-diffusion-4-5-full')).toBe(true)
    expect(IMAGE_MODEL_NAME_PATTERN.test('nano-banana-pro-preview')).toBe(true)
    expect(IMAGE_MODEL_NAME_PATTERN.test('gemini-2.5-flash-image')).toBe(true)
    expect(IMAGE_MODEL_NAME_PATTERN.test('claude-sonnet-4-5')).toBe(false)
  })
})

describe('NovelAI sizes', () => {
  it('only offers sizes NovelAI accepts', () => {
    for (const option of NOVELAI_IMAGE_SIZES) {
      const [width, height] = option.value.split('x').map(Number)
      expect(width % 64).toBe(0)
      expect(height % 64).toBe(0)
      expect(width * height).toBeLessThanOrEqual(1536 * 2048)
    }
  })

  it('falls back to the first preset for an unsupported size', () => {
    expect(resolveImageSize('2048x2048', NOVELAI_IMAGE_SIZES)).toBe('832x1216')
    expect(resolveImageSize('1024x1024', NOVELAI_IMAGE_SIZES)).toBe('1024x1024')
  })

  it('lists tiers once, in order', () => {
    expect(imageSizeTiers(NOVELAI_IMAGE_SIZES)).toEqual(['1K', '2K'])
  })
})

describe('gpt-image-2.6 GIF animation capabilities', () => {
  it('enables animated GIF output for gpt-image-2.6 and newer variants only', () => {
    for (const model of [
      'gpt-image-2.6',
      'gpt-image-2.6-flare',
      'gpt-image-2.6-sunburst',
      'openai/gpt-image-2.6',
      'gpt-image-3',
    ]) {
      expect(supportsImageGifAnimation(model)).toBe(true)
    }

    for (const model of [
      'gpt-image-1',
      'gpt-image-1.5',
      'gpt-image-2',
      'gpt-image-2-4k',
      'gpt-image-2.5',
      'gpt-image-2.5-flare',
      'dall-e-3',
      'nai-diffusion-4-5-full',
      'gemini-2.5-flash-image',
    ]) {
      expect(supportsImageGifAnimation(model)).toBe(false)
    }
  })

  it('normalizes GIF frame count and duration with defaults and bounds', () => {
    expect(resolveGifFrameCount(undefined)).toBe(DEFAULT_GIF_FRAME_COUNT)
    expect(resolveGifFrameCount('')).toBe(9)
    expect(resolveGifFrameCount('9')).toBe(9)
    expect(resolveGifFrameCount(0)).toBe(1)
    expect(resolveGifFrameCount(999)).toBe(120)

    expect(resolveGifFrameDurationMs(undefined)).toBe(
      DEFAULT_GIF_FRAME_DURATION_MS
    )
    expect(resolveGifFrameDurationMs('')).toBe(200)
    expect(resolveGifFrameDurationMs('200')).toBe(200)
    expect(resolveGifFrameDurationMs(-10)).toBe(0)
    expect(resolveGifFrameDurationMs(99999)).toBe(10000)
  })
})
