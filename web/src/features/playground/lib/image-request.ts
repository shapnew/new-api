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

import {
  imageModelFamily,
  resolveGifFrameCount,
  resolveGifFrameDurationMs,
  supportsImageGifAnimation,
  type ImageOutputFormat,
} from './image-model-capabilities'
import {
  normalizeImageOutputs,
  type DisplayImage,
  type ImageOutputItem,
} from './image-output'

/**
 * Which gateway endpoint the image tab calls, chosen by model family (a fixed
 * table, never trial and error). The formats follow the gateway's verified
 * request examples:
 *
 * | family                         | no reference images     | with reference images                 |
 * |--------------------------------|-------------------------|---------------------------------------|
 * | Gemini / Banana (chat-native)  | /pg/chat/completions    | /pg/chat/completions, image_url parts |
 * | gpt-image                      | /pg/images/generations  | /pg/images/edits, multipart `image`   |
 * | NovelAI                        | /pg/images/generations  | /pg/images/generations, first image   |
 * |                                |                         | in `images` + `strength` (img2img)    |
 * | others                         | /pg/images/generations  | /pg/images/generations, `images`      |
 *
 * NovelAI image-to-image takes one reference; the server fits it to the
 * requested size (scale to cover, centre crop).
 */
export type ImageRequestRoute = 'generations' | 'edits' | 'chat'

export const IMAGE_REQUEST_PATHS: Record<ImageRequestRoute, string> = {
  generations: '/pg/images/generations',
  edits: '/pg/images/edits',
  chat: '/pg/chat/completions',
}

export function isGptImageModel(model: string): boolean {
  return model.toLowerCase().includes('gpt-image')
}

export function imageRequestRoute(
  model: string,
  hasReferences: boolean
): ImageRequestRoute {
  if (imageModelFamily(model) === 'gemini-native') return 'chat'
  if (hasReferences && isGptImageModel(model)) return 'edits'
  return 'generations'
}

export type ImageReference = { name: string; dataUrl: string }

export type ImageRequestInput = {
  model: string
  prompt: string
  n: number
  size: string
  quality: string
  responseFormat: 'url' | 'b64_json'
  references: readonly ImageReference[]
  group?: string
  /** NovelAI image-to-image: how far to move away from the reference (0.01–0.99). */
  strength?: number
  /** `gpt-image-2.6+` output format (`png`, `gif`, `webp`, `jpeg`). */
  outputFormat?: ImageOutputFormat
  /** `gpt-image-2.6+` animated GIF frame count (default 9). */
  frameCount?: number
  /** `gpt-image-2.6+` animated GIF frame duration in milliseconds (default 200). */
  frameDurationMs?: number
}

export type PreparedImageRequest = {
  route: ImageRequestRoute
  path: string
  body: Record<string, unknown> | FormData
}

/** A data URL as a File for multipart upload, or null when it is not one. */
export function dataUrlToFile(dataUrl: string, name: string): File | null {
  const match = /^data:([^;,]+)(?:;[^,]*)?;base64,(.*)$/s.exec(dataUrl)
  if (!match) return null
  try {
    const binary = atob(match[2])
    const bytes = new Uint8Array(binary.length)
    for (let index = 0; index < binary.length; index++) {
      bytes[index] = binary.charCodeAt(index)
    }
    return new File([bytes], name || 'reference.png', { type: match[1] })
  } catch {
    return null
  }
}

export function buildImageRequest(
  input: ImageRequestInput
): PreparedImageRequest {
  const route = imageRequestRoute(input.model, input.references.length > 0)
  const path = IMAGE_REQUEST_PATHS[route]

  if (route === 'chat') {
    // One picture per request; the size is up to the model.
    const content =
      input.references.length > 0
        ? [
            { type: 'text', text: input.prompt },
            ...input.references.map((reference) => ({
              type: 'image_url',
              image_url: { url: reference.dataUrl },
            })),
          ]
        : input.prompt
    const body: Record<string, unknown> = {
      model: input.model,
      stream: false,
      messages: [{ role: 'user', content }],
    }
    if (input.group) body.group = input.group
    return { route, path, body }
  }

  const supportsGif = supportsImageGifAnimation(input.model)

  if (route === 'edits') {
    const form = new FormData()
    form.append('model', input.model)
    form.append('prompt', input.prompt)
    form.append('size', input.size)
    form.append('n', String(input.n))
    if (input.quality) form.append('quality', input.quality)
    if (supportsGif && input.outputFormat && input.outputFormat !== 'png') {
      form.append('output_format', input.outputFormat)
      if (input.outputFormat === 'gif') {
        form.append('frame_count', String(resolveGifFrameCount(input.frameCount)))
        form.append(
          'frame_duration_ms',
          String(resolveGifFrameDurationMs(input.frameDurationMs))
        )
      }
    }
    if (input.group) form.append('group', input.group)
    input.references.forEach((reference, index) => {
      const file = dataUrlToFile(
        reference.dataUrl,
        reference.name || `reference-${index + 1}.png`
      )
      if (file) form.append('image', file)
    })
    return { route, path, body: form }
  }

  const body: Record<string, unknown> = {
    model: input.model,
    prompt: input.prompt,
    n: input.n,
    size: input.size,
    quality: input.quality,
    response_format: input.responseFormat,
  }
  if (supportsGif && input.outputFormat && input.outputFormat !== 'png') {
    body.output_format = input.outputFormat
    if (input.outputFormat === 'gif') {
      body.frame_count = resolveGifFrameCount(input.frameCount)
      body.frame_duration_ms = resolveGifFrameDurationMs(input.frameDurationMs)
    }
  }
  if (
    input.references.length > 0 &&
    imageModelFamily(input.model) === 'novelai'
  ) {
    body.images = [{ url: input.references[0].dataUrl }]
    if (input.strength !== undefined) body.strength = input.strength
  } else if (input.references.length > 0) {
    body.images = input.references.map((reference) => ({
      url: reference.dataUrl,
    }))
  }
  if (input.group) body.group = input.group
  return { route, path, body }
}

const REPLY_IMAGE_MARKDOWN =
  /!\[[^\]\n]*\]\(\s*((?:data:image\/[a-z0-9.+-]+;base64,[a-z0-9+/=]+)|(?:https?:\/\/[^)\s]+))\s*\)/gi

type ChatReplyMessage = {
  content?: unknown
  images?: { image_url?: { url?: string } | string }[]
}

function partUrl(value: unknown): string {
  if (typeof value === 'string') return value
  if (value && typeof value === 'object' && 'url' in value) {
    const url = (value as { url?: unknown }).url
    return typeof url === 'string' ? url : ''
  }
  return ''
}

/** Images and text of a chat reply (markdown, content parts or message.images). */
export function chatReplyImages(data: unknown): {
  images: DisplayImage[]
  text: string
} {
  const choices = (data as { choices?: { message?: ChatReplyMessage }[] })
    ?.choices
  const urls: string[] = []
  let text = ''
  for (const choice of choices ?? []) {
    const message = choice?.message
    if (!message) continue
    for (const image of message.images ?? []) {
      const url = partUrl(image?.image_url)
      if (url) urls.push(url)
    }
    if (typeof message.content === 'string') {
      text += message.content
    } else if (Array.isArray(message.content)) {
      for (const part of message.content as {
        text?: unknown
        image_url?: unknown
      }[]) {
        if (typeof part?.text === 'string') text += part.text
        const url = partUrl(part?.image_url)
        if (url) urls.push(url)
      }
    }
  }
  for (const match of text.matchAll(REPLY_IMAGE_MARKDOWN)) {
    if (match[1]) urls.push(match[1])
  }
  const unique = [...new Set(urls.map((url) => url.trim()))].filter(
    (url) => url.startsWith('data:image/') || /^https?:\/\//.test(url)
  )
  const rest = text.replaceAll(REPLY_IMAGE_MARKDOWN, '').trim()
  return { images: unique.map((url) => ({ url })), text: rest }
}

/** Shown when a chat-native model answered with text instead of a picture. */
export class NoImageReplyError extends Error {}

/** The images of a response, for the route that produced it. */
export function imagesFromResponse(
  route: ImageRequestRoute,
  data: unknown,
  responseFormat: 'url' | 'b64_json',
  fallbackOutputFormat?: string
): DisplayImage[] {
  if (route !== 'chat') {
    const payload = data as {
      data?: ImageOutputItem[]
      output_format?: unknown
    } | null
    const items = payload?.data ?? []
    const outputFormat =
      typeof payload?.output_format === 'string'
        ? payload.output_format
        : fallbackOutputFormat
    return normalizeImageOutputs(items, responseFormat, outputFormat)
  }
  const { images, text } = chatReplyImages(data)
  if (images.length === 0 && text) {
    throw new NoImageReplyError(
      text.length > 200 ? `${text.slice(0, 200)}…` : text
    )
  }
  return images
}

/** Strength choices the panel offers for NovelAI image-to-image. */
export const NOVELAI_STRENGTHS = [0.3, 0.5, 0.7, 0.9] as const
export const DEFAULT_NOVELAI_STRENGTH = 0.7
