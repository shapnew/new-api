export type ImageOutputItem = {
  url?: string
  b64_json?: string
  mime_type?: string
}

export type DisplayImage = {
  url: string
  mimeType?: string
}

function inferBase64ImageMime(base64: string): string | null {
  if (base64.startsWith('R0lGODdh') || base64.startsWith('R0lGODlh')) {
    return 'image/gif'
  }
  if (base64.startsWith('/9j/')) return 'image/jpeg'
  if (base64.startsWith('UklGR')) return 'image/webp'
  if (base64.startsWith('iVBORw0KGgo')) return 'image/png'
  return null
}

function mimeFromOutputFormat(outputFormat?: string): string | null {
  switch (outputFormat?.trim().toLowerCase()) {
    case 'gif':
      return 'image/gif'
    case 'webp':
      return 'image/webp'
    case 'jpeg':
    case 'jpg':
      return 'image/jpeg'
    case 'png':
      return 'image/png'
    default:
      return null
  }
}

function extensionFromMimeOrFormat(
  value?: string
): 'gif' | 'webp' | 'jpg' | 'png' | null {
  const normalized = value?.trim().toLowerCase()
  if (!normalized) return null
  if (normalized === 'image/gif' || normalized === 'gif') return 'gif'
  if (normalized === 'image/webp' || normalized === 'webp') return 'webp'
  if (
    normalized === 'image/jpeg' ||
    normalized === 'image/jpg' ||
    normalized === 'jpeg' ||
    normalized === 'jpg'
  ) {
    return 'jpg'
  }
  if (normalized === 'image/png' || normalized === 'png') return 'png'
  return null
}

/** File extension for saving a generated image (`gif`, `webp`, `jpg`, or `png`). */
export function imageExtensionFor(
  image: { url: string; mimeType?: string },
  outputFormat?: string
): 'gif' | 'webp' | 'jpg' | 'png' {
  const fromMime = extensionFromMimeOrFormat(image.mimeType)
  if (fromMime) return fromMime

  const dataMatch = /^data:(image\/[a-z0-9.+-]+)[;,]/i.exec(image.url)
  if (dataMatch) {
    const fromDataUrl = extensionFromMimeOrFormat(dataMatch[1])
    if (fromDataUrl) return fromDataUrl
  }

  const cleanPath = image.url.split(/[?#]/, 1)[0]?.toLowerCase() ?? ''
  if (cleanPath.endsWith('.gif')) return 'gif'
  if (cleanPath.endsWith('.webp')) return 'webp'
  if (cleanPath.endsWith('.jpg') || cleanPath.endsWith('.jpeg')) return 'jpg'
  if (cleanPath.endsWith('.png')) return 'png'

  return extensionFromMimeOrFormat(outputFormat) ?? 'png'
}

/** Convert either OpenAI image response variant into a browser-displayable URL. */
export function normalizeImageOutput(
  item: ImageOutputItem,
  preferredFormat?: 'url' | 'b64_json',
  fallbackOutputFormat?: string
): DisplayImage | null {
  const url = item.url?.trim()
  const base64 = item.b64_json?.trim()

  const toDataUrl = () => {
    if (!base64) return null
    if (base64.startsWith('data:')) return { url: base64 }
    const mimeType =
      (item.mime_type?.startsWith('image/') ? item.mime_type : null) ??
      inferBase64ImageMime(base64) ??
      mimeFromOutputFormat(fallbackOutputFormat) ??
      'image/png'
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
  preferredFormat?: 'url' | 'b64_json',
  fallbackOutputFormat?: string
): DisplayImage[] {
  return items.flatMap((item) => {
    const image = normalizeImageOutput(
      item,
      preferredFormat,
      fallbackOutputFormat
    )
    return image ? [image] : []
  })
}
