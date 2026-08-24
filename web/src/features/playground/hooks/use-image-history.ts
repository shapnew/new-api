import { useCallback, useEffect, useState } from 'react'

/** 单次生图记录。聊天 tab 和图片 tab 共享同一份历史。 */
export type ImageGenRecord = {
  id: string
  model: string
  prompt: string
  size: string
  quality: string
  n: number
  images: { url: string }[]
  responseFormat?: 'url' | 'b64_json'
  timestamp: number
  elapsedMs: number
  source: 'chat' | 'panel'
}

const STORAGE_KEY = 'playground_image_history'
const MAX_RECORDS = 50
/** data: URL 占用空间巨大且无法跨会话使用，直接跳过不存。 */
function sanitizeImages(images: { url: string }[]): { url: string }[] {
  return images.filter((img) => !img.url.startsWith('data:'))
}

function sanitizeRecordsForStorage(records: ImageGenRecord[]): ImageGenRecord[] {
  return records.map((record) => ({
    ...record,
    images: sanitizeImages(record.images),
  }))
}

function load(): ImageGenRecord[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return []
    const arr = JSON.parse(raw) as ImageGenRecord[]
    return Array.isArray(arr) ? arr : []
  } catch {
    return []
  }
}

/** 共享生图历史：聊天 tab 生成与图片 tab 生成写入同一份记录，两边实时同步。 */
export function useImageHistory() {
  const [records, setRecords] = useState<ImageGenRecord[]>(load)

  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify(sanitizeRecordsForStorage(records.slice(0, MAX_RECORDS)))
      )
    } catch (e) {
      // localStorage 写入失败时回滚到最后一次成功写入的状态
      console.warn('Failed to save image history to localStorage:', e)
    }
  }, [records])

  const addRecord = useCallback((record: Omit<ImageGenRecord, 'id' | 'timestamp'>) => {
    const full: ImageGenRecord = {
      ...record,
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      timestamp: Date.now(),
    }
    setRecords((prev) => [full, ...prev].slice(0, MAX_RECORDS))
    return full
  }, [])

  const removeRecord = useCallback((id: string) => {
    setRecords((prev) => prev.filter((r) => r.id !== id))
  }, [])

  const clearAll = useCallback(() => setRecords([]), [])

  return { records, addRecord, removeRecord, clearAll }
}

/** 结构化模板字段（借鉴 foxapi：字段式组装 + 实时预览）。 */
export type StructuredTemplate = {
  name: string
  nameZh: string
  suffix: string
  fields: { key: string; label: string; labelZh: string; placeholder: string }[]
}

export const IMAGE_TEMPLATES: StructuredTemplate[] = [
  {
    name: 'Portrait', nameZh: '人像', suffix: 'professional photography, 85mm lens, shallow depth of field, high detail',
    fields: [
      { key: 'subject', label: 'Subject', labelZh: '主体', placeholder: 'a young woman with curly hair' },
      { key: 'lighting', label: 'Lighting', labelZh: '光线', placeholder: 'soft studio lighting' },
      { key: 'mood', label: 'Mood', labelZh: '氛围', placeholder: 'confident and warm' },
      { key: 'background', label: 'Background', labelZh: '背景', placeholder: 'blurred neutral background' },
    ],
  },
  {
    name: 'Landscape', nameZh: '风景', suffix: 'breathtaking landscape photography, wide angle, high dynamic range',
    fields: [
      { key: 'subject', label: 'Scene', labelZh: '场景', placeholder: 'misty mountain valley at sunrise' },
      { key: 'lighting', label: 'Lighting', labelZh: '光线', placeholder: 'golden hour glow' },
      { key: 'weather', label: 'Weather', labelZh: '天气', placeholder: 'dramatic clouds' },
      { key: 'style', label: 'Style', labelZh: '风格', placeholder: 'cinematic, epic scale' },
    ],
  },
  {
    name: 'Product', nameZh: '产品', suffix: 'commercial product photography, clean composition, studio quality',
    fields: [
      { key: 'subject', label: 'Product', labelZh: '产品', placeholder: 'a glass bottle of perfume' },
      { key: 'background', label: 'Background', labelZh: '背景', placeholder: 'pure white seamless' },
      { key: 'lighting', label: 'Lighting', labelZh: '光线', placeholder: 'soft diffused light with gentle shadows' },
      { key: 'angle', label: 'Angle', labelZh: '角度', placeholder: 'three-quarter view' },
    ],
  },
  {
    name: 'Illustration', nameZh: '插画', suffix: 'digital illustration, vibrant colors, concept art, trending on artstation',
    fields: [
      { key: 'subject', label: 'Subject', labelZh: '主体', placeholder: 'a cyberpunk city street' },
      { key: 'style', label: 'Art style', labelZh: '画风', placeholder: 'neon-lit, futuristic' },
      { key: 'palette', label: 'Palette', labelZh: '色调', placeholder: 'purple and cyan neon' },
      { key: 'detail', label: 'Detail', labelZh: '细节', placeholder: 'rain-soaked reflections, holographic signs' },
    ],
  },
  {
    name: 'Logo', nameZh: '标志', suffix: 'flat vector logo design, minimalist, scalable',
    fields: [
      { key: 'subject', label: 'Brand', labelZh: '品牌', placeholder: 'a tech startup called Nova' },
      { key: 'concept', label: 'Concept', labelZh: '概念', placeholder: 'abstract geometric star burst' },
      { key: 'style', label: 'Style', labelZh: '风格', placeholder: 'modern, clean lines' },
      { key: 'color', label: 'Colors', labelZh: '颜色', placeholder: 'gradient from blue to violet' },
    ],
  },
  {
    name: 'Architecture', nameZh: '建筑', suffix: 'architectural photography, clean lines, natural light',
    fields: [
      { key: 'subject', label: 'Building', labelZh: '建筑', placeholder: 'a minimalist concrete museum' },
      { key: 'setting', label: 'Setting', labelZh: '环境', placeholder: 'surrounded by birch trees' },
      { key: 'lighting', label: 'Lighting', labelZh: '光线', placeholder: 'soft overcast daylight' },
      { key: 'composition', label: 'Composition', labelZh: '构图', placeholder: 'low angle, symmetrical' },
    ],
  },
]

/** 组装结构化字段为完整 prompt（非空字段逗号连接 + 模板风格后缀）。 */
export function assembleTemplatePrompt(tpl: StructuredTemplate, values: Record<string, string>): string {
  const parts = tpl.fields
    .map((f) => (values[f.key] ?? '').trim())
    .filter(Boolean)
  if (parts.length === 0) return ''
  return `${parts.join(', ')}, ${tpl.suffix}`
}
