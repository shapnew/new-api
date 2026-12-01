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
import { describe, expect, test } from 'vitest'

import {
  NoImageReplyError,
  buildImageRequest,
  chatReplyImages,
  dataUrlToFile,
  imageRequestRoute,
  imagesFromResponse,
  type ImageRequestInput,
} from '../image-request'

const png = 'data:image/png;base64,iVBORw0KGgo='

const input = (
  model: string,
  references: ImageRequestInput['references'] = [],
  group = 'vip'
): ImageRequestInput => ({
  model,
  prompt: 'a red apple',
  n: 2,
  size: '1024x1536',
  quality: 'high',
  responseFormat: 'b64_json',
  references,
  group,
})

describe('image request routing table', () => {
  test('Gemini and Banana models always draw through chat', () => {
    for (const model of [
      'gemini-2.5-flash-image',
      'gemini-3.1-flash-image-preview',
      'gemini-3.1-flash-lite-image',
      'gemini-3-pro-image-preview',
      'gemini-nano-banana-2.1',
      'nano-banana-pro',
    ]) {
      expect(imageRequestRoute(model, false)).toBe('chat')
      expect(imageRequestRoute(model, true)).toBe('chat')
    }
  })

  test('gpt-image uses edits only with reference images', () => {
    for (const model of [
      'gpt-image-2',
      'gpt-image-2.5',
      'gpt-image-2.5-flare',
    ]) {
      expect(imageRequestRoute(model, false)).toBe('generations')
      expect(imageRequestRoute(model, true)).toBe('edits')
    }
  })

  test('NovelAI and other models keep the image endpoint', () => {
    for (const model of [
      'nai-diffusion-4-5-full',
      'aliyun/wan2.7-image-pro',
      'flux-1',
      'dall-e-3',
    ]) {
      expect(imageRequestRoute(model, false)).toBe('generations')
      expect(imageRequestRoute(model, true)).toBe('generations')
    }
  })
})

describe('building requests', () => {
  test('chat: text only, one turn, not streamed, with the group', () => {
    const request = buildImageRequest(input('gemini-nano-banana-2.1'))
    expect(request.path).toBe('/pg/chat/completions')
    expect(request.body).toEqual({
      model: 'gemini-nano-banana-2.1',
      stream: false,
      group: 'vip',
      messages: [{ role: 'user', content: 'a red apple' }],
    })
  })

  test('chat: reference images become image_url parts after the text', () => {
    const request = buildImageRequest(
      input('gemini-2.5-flash-image', [
        { name: 'a.png', dataUrl: png },
        { name: 'b.png', dataUrl: png },
      ])
    )
    const body = request.body as { messages: { content: unknown }[] }
    expect(body.messages[0].content).toEqual([
      { type: 'text', text: 'a red apple' },
      { type: 'image_url', image_url: { url: png } },
      { type: 'image_url', image_url: { url: png } },
    ])
  })

  test('edits: multipart with the reference files in "image"', async () => {
    const request = buildImageRequest(
      input('gpt-image-2.5', [{ name: 'ref.png', dataUrl: png }])
    )
    expect(request.path).toBe('/pg/images/edits')
    const form = request.body as FormData
    expect(form).toBeInstanceOf(FormData)
    expect(form.get('model')).toBe('gpt-image-2.5')
    expect(form.get('prompt')).toBe('a red apple')
    expect(form.get('size')).toBe('1024x1536')
    expect(form.get('n')).toBe('2')
    expect(form.get('quality')).toBe('high')
    expect(form.get('group')).toBe('vip')
    expect(form.get('images')).toBeNull()
    const files = form.getAll('image') as File[]
    expect(files).toHaveLength(1)
    expect(files[0].name).toBe('ref.png')
    expect(files[0].type).toBe('image/png')
    expect(new Uint8Array(await files[0].arrayBuffer()).slice(0, 4)).toEqual(
      new Uint8Array([0x89, 0x50, 0x4e, 0x47])
    )
  })

  test('NovelAI: one reference plus strength (image-to-image)', () => {
    const request = buildImageRequest({
      ...input('nai-diffusion-4-5-full', [
        { name: 'a.png', dataUrl: png },
        { name: 'b.png', dataUrl: 'data:image/png;base64,QUJD' },
      ]),
      strength: 0.5,
    })
    expect(request.path).toBe('/pg/images/generations')
    const body = request.body as Record<string, unknown>
    expect(body.images).toEqual([{ url: png }])
    expect(body.strength).toBe(0.5)
    expect(body.size).toBe('1024x1536')
  })

  test('NovelAI without a reference sends no strength', () => {
    const body = buildImageRequest({
      ...input('nai-diffusion-4-5-full'),
      strength: 0.5,
    }).body as Record<string, unknown>
    expect(body.images).toBeUndefined()
    expect(body.strength).toBeUndefined()
  })

  test('generations: unchanged JSON, references in "images"', () => {
    expect(buildImageRequest(input('gpt-image-2.5', [], '')).body).toEqual({
      model: 'gpt-image-2.5',
      prompt: 'a red apple',
      n: 2,
      size: '1024x1536',
      quality: 'high',
      response_format: 'b64_json',
    })
    const flux = buildImageRequest(
      input('flux-1', [
        { name: 'r.png', dataUrl: png },
        { name: 's.png', dataUrl: png },
      ])
    )
    expect(flux.path).toBe('/pg/images/generations')
    expect((flux.body as Record<string, unknown>).images).toEqual([
      { url: png },
      { url: png },
    ])
    expect((flux.body as Record<string, unknown>).group).toBe('vip')
    expect((flux.body as Record<string, unknown>).strength).toBeUndefined()
  })

  test('data URLs become files; anything else is skipped', () => {
    expect(dataUrlToFile(png, 'x.png')?.type).toBe('image/png')
    expect(dataUrlToFile('https://example.com/a.png', 'a.png')).toBeNull()
    expect(dataUrlToFile('data:image/png;base64,%%%', 'bad.png')).toBeNull()
  })

  test('gpt-image-2.6 includes animated GIF parameters on generations and edits', () => {
    const gen = buildImageRequest({
      ...input('gpt-image-2.6', [], ''),
      outputFormat: 'gif',
      frameCount: 9,
      frameDurationMs: 200,
    })
    expect(gen.path).toBe('/pg/images/generations')
    expect(gen.body).toEqual({
      model: 'gpt-image-2.6',
      prompt: 'a red apple',
      n: 2,
      size: '1024x1536',
      quality: 'high',
      response_format: 'b64_json',
      output_format: 'gif',
      frame_count: 9,
      frame_duration_ms: 200,
    })

    const edit = buildImageRequest({
      ...input('gpt-image-2.6', [{ name: 'ref.png', dataUrl: png }]),
      outputFormat: 'gif',
    })
    expect(edit.path).toBe('/pg/images/edits')
    const form = edit.body as FormData
    expect(form.get('output_format')).toBe('gif')
    expect(form.get('frame_count')).toBe('9')
    expect(form.get('frame_duration_ms')).toBe('200')

    const nonGifModel = buildImageRequest({
      ...input('gpt-image-2.5', [], ''),
      outputFormat: 'gif',
      frameCount: 9,
      frameDurationMs: 200,
    })
    expect(
      (nonGifModel.body as Record<string, unknown>).output_format
    ).toBeUndefined()
  })
})

describe('reading responses', () => {
  test('chat reply with a markdown data URL (the gateway format)', () => {
    const data = {
      choices: [{ message: { content: `![image](${png})` } }],
    }
    expect(imagesFromResponse('chat', data, 'b64_json')).toEqual([{ url: png }])
  })

  test('chat reply variants: content parts, message.images, https links', () => {
    const { images, text } = chatReplyImages({
      choices: [
        {
          message: {
            content: [
              {
                type: 'text',
                text: 'Here ![a](https://cdn.example.com/a.png)',
              },
              { type: 'image_url', image_url: { url: png } },
            ],
            images: [{ image_url: { url: png } }],
          },
        },
      ],
    })
    expect(images).toEqual([
      { url: png },
      { url: 'https://cdn.example.com/a.png' },
    ])
    expect(text).toBe('Here')
  })

  test('a text-only chat reply is an error carrying the reply', () => {
    expect(() =>
      imagesFromResponse(
        'chat',
        { choices: [{ message: { content: 'I cannot draw that.' } }] },
        'b64_json'
      )
    ).toThrow(NoImageReplyError)
    expect(
      imagesFromResponse(
        'chat',
        { choices: [{ message: { content: '' } }] },
        'url'
      )
    ).toEqual([])
  })

  test('image endpoints keep the data[] format', () => {
    expect(
      imagesFromResponse('edits', { data: [{ b64_json: 'aW1n' }] }, 'b64_json')
    ).toEqual([{ url: 'data:image/png;base64,aW1n' }])
    expect(
      imagesFromResponse(
        'generations',
        { output_format: 'gif', data: [{ b64_json: 'aW1n' }] },
        'b64_json'
      )
    ).toEqual([{ url: 'data:image/gif;base64,aW1n' }])
  })
})
