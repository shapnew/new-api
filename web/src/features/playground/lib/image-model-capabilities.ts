/**
 * Per-model limits for the playground image panel. Most image models accept
 * the generic OpenAI size list, but two families need their own rules:
 *
 * - NovelAI (`nai-diffusion-*`) only renders edges that are multiples of 64
 *   within a 1536×2048 pixel budget, so it gets NovelAI's own presets.
 * - Gemini native image models ("Nano Banana": `gemini-*-image*`,
 *   `*nano-banana*`) return one image per request, so the count is fixed at 1.
 */

export type ImageSizeOption = { value: string; label: string; tier: string }

export type ImageModelFamily = 'novelai' | 'gemini-native' | 'generic'

export type ImageOutputFormat = 'png' | 'gif' | 'webp' | 'jpeg'

export const IMAGE_OUTPUT_FORMATS: readonly ImageOutputFormat[] = [
  'png',
  'gif',
  'webp',
  'jpeg',
]

export const DEFAULT_GIF_FRAME_COUNT = 9
export const MIN_GIF_FRAME_COUNT = 1
export const MAX_GIF_FRAME_COUNT = 120

export const DEFAULT_GIF_FRAME_DURATION_MS = 200
export const MIN_GIF_FRAME_DURATION_MS = 0
export const MAX_GIF_FRAME_DURATION_MS = 10000

const GPT_IMAGE_VERSION_PATTERN =
  /(?:^|\/)gpt-image-(\d+)(?:\.(\d+))?(?:$|[-_])/i

/** Names the image panel treats as image models when pricing data is missing. */
export const IMAGE_MODEL_NAME_PATTERN =
  /image|flux|dall|kolors|cogview|jimeng|seedream|nai-diffusion|banana/

/** NovelAI presets; the first entry (NovelAI's own portrait default) is the fallback. */
export const NOVELAI_IMAGE_SIZES: ImageSizeOption[] = [
  { value: '832x1216', label: '832×1216 (2:3)', tier: '1K' },
  { value: '1216x832', label: '1216×832 (3:2)', tier: '1K' },
  { value: '1024x1024', label: '1024×1024 (1:1)', tier: '1K' },
  { value: '1024x1536', label: '1024×1536 (2:3)', tier: '2K' },
  { value: '1536x1024', label: '1536×1024 (3:2)', tier: '2K' },
  { value: '1472x1472', label: '1472×1472 (1:1)', tier: '2K' },
  { value: '1088x1920', label: '1088×1920 (9:16)', tier: '2K' },
  { value: '1920x1088', label: '1920×1088 (16:9)', tier: '2K' },
  { value: '1536x2048', label: '1536×2048 (3:4)', tier: '2K' },
  { value: '2048x1536', label: '2048×1536 (4:3)', tier: '2K' },
]

const DEFAULT_MAX_IMAGES = 4

export function imageModelFamily(model: string): ImageModelFamily {
  const name = model.toLowerCase()
  if (name.startsWith('nai-diffusion')) return 'novelai'
  if (name.includes('nano-banana')) return 'gemini-native'
  if (name.startsWith('gemini-') && name.includes('-image')) {
    return 'gemini-native'
  }
  return 'generic'
}

/** Largest `n` the panel offers for a model family. */
export function maxImagesPerRequest(family: ImageModelFamily): number {
  return family === 'gemini-native' ? 1 : DEFAULT_MAX_IMAGES
}

/** Keeps the chosen size when the model supports it, otherwise the first preset. */
export function resolveImageSize(
  size: string,
  options: ImageSizeOption[]
): string {
  if (options.some((option) => option.value === size)) return size
  return options[0]?.value ?? size
}

/** Distinct size tiers in display order. */
export function imageSizeTiers(options: ImageSizeOption[]): string[] {
  return [...new Set(options.map((option) => option.tier))]
}

/** Whether the model supports `gpt-image-2.6+` animated GIF output (`output_format: "gif"`, `frame_count`, `frame_duration_ms`). */
export function supportsImageGifAnimation(model: string): boolean {
  const match = GPT_IMAGE_VERSION_PATTERN.exec(model.trim())
  if (!match) return false
  const major = Number(match[1])
  const minor = match[2] === undefined ? 0 : Number(match[2])
  return major > 2 || (major === 2 && minor >= 6)
}

export function resolveGifFrameCount(raw: string | number | undefined): number {
  if (raw === undefined || raw === '') return DEFAULT_GIF_FRAME_COUNT
  const parsed = typeof raw === 'number' ? raw : Number(raw)
  if (!Number.isFinite(parsed)) return DEFAULT_GIF_FRAME_COUNT
  return Math.min(
    MAX_GIF_FRAME_COUNT,
    Math.max(MIN_GIF_FRAME_COUNT, Math.round(parsed))
  )
}

export function resolveGifFrameDurationMs(
  raw: string | number | undefined
): number {
  if (raw === undefined || raw === '') return DEFAULT_GIF_FRAME_DURATION_MS
  const parsed = typeof raw === 'number' ? raw : Number(raw)
  if (!Number.isFinite(parsed)) return DEFAULT_GIF_FRAME_DURATION_MS
  return Math.min(
    MAX_GIF_FRAME_DURATION_MS,
    Math.max(MIN_GIF_FRAME_DURATION_MS, Math.round(parsed))
  )
}
