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

/**
 * Images inside chat replies. Image models that draw through chat (Gemini
 * "Nano Banana") answer with markdown such as
 * `![image](data:image/png;base64,...)`, often 1–2 MB of base64. The helpers
 * below let the playground show those pictures as images, keep them out of
 * localStorage (they live in IndexedDB for 24 hours, like the image tab) and
 * never send them back to the model as text.
 */

/** Stored replies point at their images with this URL scheme. */
export const CHAT_IMAGE_REF_PREFIX = 'fox-chat-image:'

const IMAGE_MARKDOWN =
  /!\[([^\]\n]*)\]\(\s*(data:image\/[a-z0-9.+-]+;base64,[a-z0-9+/=]+|fox-chat-image:[a-z0-9-]+)\s*\)/gi

/** An image whose base64 has not finished streaming yet. */
const PENDING_IMAGE_MARKDOWN = /!\[[^\]\n]*\]\(\s*data:image\/[^)]*$/i

export type ChatContentSegment =
  | { kind: 'text'; text: string }
  | { kind: 'image'; alt: string; src: string }
  | { kind: 'pending-image' }

/** Cheap test before running the patterns on every render. */
export function hasChatImages(content: string): boolean {
  return (
    content.includes('](data:image/') ||
    content.includes(`](${CHAT_IMAGE_REF_PREFIX}`) ||
    PENDING_IMAGE_MARKDOWN.test(content.slice(-200_000))
  )
}

/** Splits a reply into text and image parts, in order. */
export function splitChatImages(content: string): ChatContentSegment[] {
  const segments: ChatContentSegment[] = []
  let last = 0
  for (const match of content.matchAll(IMAGE_MARKDOWN)) {
    const start = match.index ?? 0
    if (start > last) {
      segments.push({ kind: 'text', text: content.slice(last, start) })
    }
    segments.push({ kind: 'image', alt: match[1] ?? '', src: match[2] ?? '' })
    last = start + match[0].length
  }
  const rest = content.slice(last)
  const pending = PENDING_IMAGE_MARKDOWN.exec(rest)
  if (pending) {
    if (pending.index > 0) {
      segments.push({ kind: 'text', text: rest.slice(0, pending.index) })
    }
    segments.push({ kind: 'pending-image' })
  } else if (rest) {
    segments.push({ kind: 'text', text: rest })
  }
  return segments.filter(
    (segment) => segment.kind !== 'text' || segment.text.trim() !== ''
  )
}

/**
 * A stable id for an image: FNV-1a over its length and a sample of its
 * characters, so a 2 MB string is not hashed in full on every save.
 */
export function chatImageId(dataUrl: string): string {
  let hash = 0x811c9dc5
  const step = Math.max(1, Math.floor(dataUrl.length / 512))
  const mix = (code: number) => {
    hash ^= code
    hash = Math.imul(hash, 0x01000193) >>> 0
  }
  for (let index = 0; index < dataUrl.length; index += step) {
    mix(dataUrl.charCodeAt(index))
  }
  for (
    let index = Math.max(0, dataUrl.length - 256);
    index < dataUrl.length;
    index++
  ) {
    mix(dataUrl.charCodeAt(index))
  }
  return `${dataUrl.length.toString(36)}-${hash.toString(36)}`
}

/** Replaces inline base64 images with references; returns the images to store. */
export function extractChatImages(content: string): {
  content: string
  images: { id: string; dataUrl: string }[]
} {
  const images: { id: string; dataUrl: string }[] = []
  const replaced = content.replaceAll(
    IMAGE_MARKDOWN,
    (whole, alt: string, src: string) => {
      if (!src.startsWith('data:')) return whole
      const id = chatImageId(src)
      if (!images.some((image) => image.id === id)) {
        images.push({ id, dataUrl: src })
      }
      return `![${alt}](${CHAT_IMAGE_REF_PREFIX}${id})`
    }
  )
  return { content: replaced, images }
}

/** What the model sees of earlier images: a short marker, not megabytes of base64. */
export function stripChatImagesForModel(content: string): string {
  if (!hasChatImages(content)) return content
  return content
    .replaceAll(IMAGE_MARKDOWN, '[image]')
    .replace(PENDING_IMAGE_MARKDOWN, '[image]')
}

/** The raw-response view: base64 shortened to its type and size. */
export function shortenChatImagesForSource(content: string): string {
  if (!hasChatImages(content)) return content
  return content.replaceAll(
    IMAGE_MARKDOWN,
    (whole, alt: string, src: string) => {
      if (!src.startsWith('data:')) return whole
      const kilobytes = Math.round((src.length * 3) / 4 / 1024)
      return `![${alt}](${src.slice(0, src.indexOf(',') + 1)}… ${kilobytes} KB)`
    }
  )
}
