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
import type { SoundThemeId } from './sound-engine'

/**
 * The turntable's "tracks" are model families. A family only appears when the
 * site actually serves at least one of its models (from /api/pricing), so the
 * landing page never advertises models the operator does not sell.
 */
export type FamilyId =
  | 'claude'
  | 'gpt'
  | 'gemini'
  | 'grok'
  | 'deepseek'
  | 'qwen'
  | 'kimi'
  | 'glm'
  | 'minimax'
  | 'doubao'
  | 'video'

export interface FamilyDefinition {
  id: FamilyId
  /** Brand name shown on the sleeve; product names are not translated. */
  name: string
  /** i18n key for families whose name is a translated word (e.g. Video). */
  nameKey?: string
  theme: SoundThemeId
  /** i18n key: the soundtrack's mood, e.g. "Warm piano". */
  moodKey: string
  /** i18n key: one-line introduction typed out under the tracklist. */
  lyricKey: string
  /** Word the light motes spell in the hero. */
  heroWord: string
  heroWordKey?: string
  matches: (modelName: string, vendorName: string) => boolean
  /** Representative model preference, most preferred first. */
  prefer: RegExp[]
}

const VIDEO_PATTERN =
  /video|veo|sora|kling|vidu|hailuo|seedance|happyhorse|silievo|runway|pika|jimeng|wan2|wanx/i
/** Image models whose names share a video keyword, e.g. wan2.7-image-pro. */
const IMAGE_PATTERN = /image|t2i/i

/** Brand tracks the turntable shows at most (the phone row fits eight). */
export const MAX_TRACKS = 8

export const FAMILIES: readonly FamilyDefinition[] = [
  {
    id: 'claude',
    name: 'Claude',
    theme: 'claude',
    moodKey: 'Warm piano',
    lyricKey:
      'Hi, I am Claude. Hand me your idea and we will write it well together.',
    heroWord: 'Claude',
    matches: (model, vendor) => /claude|anthropic/i.test(`${model} ${vendor}`),
    prefer: [/sonnet/i, /opus/i, /haiku/i],
  },
  {
    id: 'gpt',
    name: 'GPT',
    theme: 'gpt',
    moodKey: 'Crisp electronic',
    lyricKey: 'I am GPT. Code, images, research — ready whenever you call.',
    heroWord: 'GPT',
    matches: (model, vendor) =>
      /(^|[/\s-])(gpt|chatgpt|o[1345])([-.\s]|$)/i.test(model) ||
      /openai/i.test(vendor),
    prefer: [/^gpt-5(?![-.]?(mini|nano))/i, /^gpt-4\.1(?!-)/i, /^gpt-4o(?!-)/i],
  },
  {
    id: 'gemini',
    name: 'Gemini',
    theme: 'gemini',
    moodKey: 'Airy bells',
    lyricKey:
      'I am Gemini. With a context of a million tokens, I can read a whole book in one go.',
    heroWord: 'Gemini',
    matches: (model, vendor) =>
      /gemini|gemma/i.test(model) || /google/i.test(vendor),
    prefer: [/pro/i, /flash/i],
  },
  {
    id: 'grok',
    name: 'Grok',
    theme: 'gpt',
    moodKey: 'Crisp electronic',
    lyricKey: 'I am Grok. Quick-witted and straight-talking — ask me anything.',
    heroWord: 'Grok',
    matches: (model, vendor) => /grok/i.test(model) || /xai|x-ai/i.test(vendor),
    prefer: [/grok-4(?![-.]?(mini|fast))/i, /grok-3(?!-mini)/i],
  },
  {
    id: 'deepseek',
    name: 'DeepSeek',
    theme: 'deepseek',
    moodKey: 'Deep-sea sonar',
    lyricKey:
      'I am DeepSeek. Strong at reasoning and code, and gentle on your wallet.',
    heroWord: 'DeepSeek',
    matches: (model, vendor) => /deepseek/i.test(`${model} ${vendor}`),
    prefer: [/v3/i, /chat/i, /r1|reasoner/i],
  },
  {
    id: 'qwen',
    name: 'Qwen',
    theme: 'qwen',
    moodKey: 'Plucked guzheng',
    lyricKey: 'I am Qwen. In Chinese, I understand you best.',
    heroWord: 'Qwen',
    heroWordKey: 'Qwen',
    matches: (model, vendor) =>
      /qwen|qwq|tongyi/i.test(model) ||
      /qwen|alibaba|aliyun|通义|阿里/i.test(vendor),
    prefer: [/max/i, /plus/i],
  },
  {
    id: 'kimi',
    name: 'Kimi',
    theme: 'gemini',
    moodKey: 'Airy bells',
    lyricKey:
      'I am Kimi. Hand me a long document and I will get straight to the point.',
    heroWord: 'Kimi',
    matches: (model, vendor) =>
      /kimi|moonshot/i.test(model) || /moonshot|月之暗面/i.test(vendor),
    prefer: [/k2/i],
  },
  {
    id: 'glm',
    name: 'GLM',
    theme: 'deepseek',
    moodKey: 'Deep-sea sonar',
    lyricKey:
      'I am GLM. Good at code and agents, fluent in Chinese and English.',
    heroWord: 'GLM',
    matches: (model, vendor) =>
      /(^|[/._-])(chat)?glm([-._]|$)|zhipu/i.test(model) ||
      /zhipu|智谱/i.test(vendor),
    prefer: [/4\.6/, /4\.5/],
  },
  {
    id: 'minimax',
    name: 'MiniMax',
    theme: 'claude',
    moodKey: 'Warm piano',
    lyricKey:
      'I am MiniMax. Long context and quick replies, ready for your agents.',
    heroWord: 'MiniMax',
    matches: (model, vendor) =>
      /minimax|abab/i.test(model) || /minimax/i.test(vendor),
    prefer: [/m2/i],
  },
  {
    id: 'doubao',
    name: 'Doubao',
    theme: 'qwen',
    moodKey: 'Plucked guzheng',
    lyricKey:
      'I am Doubao. Everyday questions, writing and ideas — quick and easy.',
    heroWord: 'Doubao',
    matches: (model, vendor) =>
      /doubao/i.test(model) || /bytedance|volcengine|字节|豆包/i.test(vendor),
    prefer: [/pro/i],
  },
  {
    id: 'video',
    name: 'Video',
    nameKey: 'Video generation',
    theme: 'video',
    moodKey: 'Cinematic drums',
    lyricKey:
      'Describe a scene in one sentence and I will film it. I will let you know when it is ready.',
    heroWord: 'Video',
    heroWordKey: 'Video',
    matches: (model) => VIDEO_PATTERN.test(model),
    prefer: [],
  },
]

export interface CatalogModel {
  model_name: string
  vendor_name?: string
  output_modalities?: string[]
}

export interface FamilyMatch<T extends CatalogModel> {
  family: FamilyDefinition
  /** Models of this family that the site serves, sorted by name. */
  models: T[]
  /** The model shown on the sleeve. */
  featured: T
}

function isVideoModel(model: CatalogModel) {
  if (model.output_modalities?.includes('video')) return true
  return (
    VIDEO_PATTERN.test(model.model_name) &&
    !IMAGE_PATTERN.test(model.model_name)
  )
}

/** Which family a model belongs to. Video wins first so Veo or Sora do not land
 * under Gemini or GPT. */
export function familyOf(model: CatalogModel): FamilyId | null {
  if (isVideoModel(model)) return 'video'
  const vendor = model.vendor_name ?? ''
  const family = FAMILIES.find(
    (item) => item.id !== 'video' && item.matches(model.model_name, vendor)
  )
  return family ? family.id : null
}

function pickFeatured<T extends CatalogModel>(
  family: FamilyDefinition,
  models: T[]
) {
  for (const pattern of family.prefer) {
    const preferred = models.find((model) => pattern.test(model.model_name))
    if (preferred) return preferred
  }
  return models[0]
}

/**
 * The turntable's tracks: one per brand the site serves, in brand order
 * (Claude, GPT, Gemini, …), at most MAX_TRACKS. Video generation is a model
 * type rather than a brand, so it stays in the price list only.
 */
export function brandTracks<T extends CatalogModel>(
  catalog: readonly T[]
): FamilyMatch<T>[] {
  return matchFamilies(catalog)
    .filter((match) => match.family.id !== 'video')
    .slice(0, MAX_TRACKS)
}

/** Group the site's catalog into turntable tracks, keeping the family order. */
export function matchFamilies<T extends CatalogModel>(
  catalog: readonly T[]
): FamilyMatch<T>[] {
  const grouped = new Map<FamilyId, T[]>()
  // Sort by name first: the pricing API returns models in no stable order.
  const sorted = [...catalog].sort((a, b) =>
    a.model_name.localeCompare(b.model_name)
  )
  for (const model of sorted) {
    const id = familyOf(model)
    if (!id) continue
    const list = grouped.get(id) ?? []
    list.push(model)
    grouped.set(id, list)
  }
  return FAMILIES.flatMap((family) => {
    const models = grouped.get(family.id)
    if (!models || models.length === 0) return []
    return [{ family, models, featured: pickFeatured(family, models) }]
  })
}

/** Side labels in vinyl order: A1, A2, A3, B1, B2, B3 … */
export function sideLabel(index: number, total: number) {
  const perSide = Math.max(1, Math.ceil(total / 2))
  const side = index < perSide ? 'A' : 'B'
  const position = index < perSide ? index + 1 : index - perSide + 1
  return `${side}${position}`
}
