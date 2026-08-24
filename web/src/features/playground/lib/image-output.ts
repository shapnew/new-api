export type ImageOutputItem = {
  url?: string
  b64_json?: string
  mime_type?: string
}

export type DisplayImage = {
  url: string
}

/** Convert either OpenAI image response variant into a browser-displayable URL. */
export function normalizeImageOutput(
  item: ImageOutputItem,
  preferredFormat?: 'url' | 'b64_json'
): DisplayImage | null {
  const url = item.url?.trim()
  const base64 = item.b64_json?.trim()

  const toDataUrl = () => {
    if (!base64) return null
    if (base64.startsWith('data:')) return { url: base64 }
    const mimeType = item.mime_type?.startsWith('image/')
      ? item.mime_type
      : 'image/png'
    return { url: `data:${mimeType};base64,${base64}` }
  }

  if (preferredFormat === 'b64_json') {
    return toDataUrl() ?? (url ? { url } : null)
  }
  if (preferredFormat === 'url') {
    return url ? { url } : toDataUrl()
  }
  return url ? { url } : toDataUrl()
}

export function normalizeImageOutputs(
  items: ImageOutputItem[],
  preferredFormat?: 'url' | 'b64_json'
): DisplayImage[] {
  return items.flatMap((item) => {
    const image = normalizeImageOutput(item, preferredFormat)
    return image ? [image] : []
  })
}
