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

export const DEFAULT_QQ_SUPPORT_GROUP_NUMBER = '1104376762'
export const DEFAULT_QQ_SUPPORT_GROUP_QR_CODE = '/qq-support-group.png'
export const MAX_QQ_SUPPORT_GROUP_NUMBER_LENGTH = 64
export const MAX_QQ_SUPPORT_GROUP_QR_CODE_LENGTH = 256 * 1024

const SAFE_RASTER_DATA_URL_PATTERN =
  /^data:image\/(?:png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/i
const UNSAFE_PATH_CHAR_PATTERN = /[\r\n\t "'<>]/
const MAX_QR_IMAGE_DIMENSION = 360

/** Whether a string is a safe, renderable QR code image src (relative path, http(s) URL, or raster data URL). */
export function isSafeQQSupportQRCodeUrl(value: string): boolean {
  const trimmed = value.trim()
  if (!trimmed || trimmed.length > MAX_QQ_SUPPORT_GROUP_QR_CODE_LENGTH) {
    return false
  }
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return !UNSAFE_PATH_CHAR_PATTERN.test(trimmed)
  }
  if (trimmed.toLowerCase().startsWith('data:')) {
    return SAFE_RASTER_DATA_URL_PATTERN.test(trimmed)
  }
  try {
    const parsed = new URL(trimmed)
    return parsed.protocol === 'http:' || parsed.protocol === 'https:'
  } catch {
    return false
  }
}

/** Form validation helper: empty string is allowed (disables QR image), non-empty must be safe. */
export function isValidQQSupportQRCodeInput(value: string | undefined): boolean {
  const trimmed = (value ?? '').trim()
  if (!trimmed) return true
  return isSafeQQSupportQRCodeUrl(trimmed)
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.addEventListener('load', () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result)
      } else {
        reject(new Error('Failed to read image file'))
      }
    })
    reader.addEventListener('error', () => {
      reject(new Error('Failed to read image file'))
    })
    reader.readAsDataURL(file)
  })
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.addEventListener('load', () => resolve(img))
    img.addEventListener('error', () =>
      reject(new Error('Failed to decode image'))
    )
    img.src = src
  })
}

/**
 * Convert an uploaded QR code image file into a compact raster data URL
 * (scaled to at most 360×360 with a white background) suitable for storing in
 * system options.
 */
export async function encodeQQSupportQRCodeFile(file: File): Promise<string> {
  const allowedTypes = new Set([
    'image/png',
    'image/jpeg',
    'image/webp',
    'image/gif',
  ])
  if (file.type && !allowedTypes.has(file.type.toLowerCase())) {
    throw new Error('Only PNG, JPEG, WebP, or GIF images are supported')
  }

  const rawDataUrl = await readFileAsDataUrl(file)

  if (typeof document === 'undefined') {
    if (!isSafeQQSupportQRCodeUrl(rawDataUrl)) {
      throw new Error('QR code image is too large or unsupported')
    }
    return rawDataUrl
  }

  try {
    const image = await loadImageElement(rawDataUrl)
    const width = image.naturalWidth || image.width
    const height = image.naturalHeight || image.height
    if (width > 0 && height > 0) {
      const scale = Math.min(
        1,
        MAX_QR_IMAGE_DIMENSION / Math.max(width, height)
      )
      const targetWidth = Math.max(1, Math.round(width * scale))
      const targetHeight = Math.max(1, Math.round(height * scale))
      const canvas = document.createElement('canvas')
      canvas.width = targetWidth
      canvas.height = targetHeight
      const ctx = canvas.getContext('2d')
      if (ctx) {
        ctx.fillStyle = '#ffffff'
        ctx.fillRect(0, 0, targetWidth, targetHeight)
        ctx.drawImage(image, 0, 0, targetWidth, targetHeight)

        const candidates = [
          canvas.toDataURL('image/webp', 0.88),
          canvas.toDataURL('image/png'),
          canvas.toDataURL('image/jpeg', 0.85),
        ].filter((candidate) => isSafeQQSupportQRCodeUrl(candidate))

        if (candidates.length > 0) {
          candidates.sort((a, b) => a.length - b.length)
          return candidates[0]
        }
      }
    }
  } catch {
    // Fall back to the original data URL when canvas decoding is unavailable.
  }

  if (!isSafeQQSupportQRCodeUrl(rawDataUrl)) {
    throw new Error(
      'QR code image data is too large; please use a URL or upload a smaller image'
    )
  }
  return rawDataUrl
}
