import { describe, expect, it } from 'vitest'

import {
  imageExtensionFor,
  normalizeImageOutput,
  normalizeImageOutputs,
} from '../image-output'

describe('normalizeImageOutput', () => {
  it('keeps an upstream URL unchanged', () => {
    expect(normalizeImageOutput({ url: 'https://cdn.example/image.png' })).toEqual({
      url: 'https://cdn.example/image.png',
    })
  })

  it('turns raw base64 into a PNG data URL', () => {
    expect(normalizeImageOutput({ b64_json: 'iVBORw0KGgo=' })).toEqual({
      url: 'data:image/png;base64,iVBORw0KGgo=',
    })
  })

  it('honors the requested base64 format when both variants are returned', () => {
    expect(
      normalizeImageOutput(
        {
          url: 'https://cdn.example/image.png',
          b64_json: 'iVBORw0KGgo=',
        },
        'b64_json'
      )
    ).toEqual({ url: 'data:image/png;base64,iVBORw0KGgo=' })
  })

  it('preserves an upstream data URL and skips empty items', () => {
    expect(
      normalizeImageOutputs([
        { b64_json: 'data:image/webp;base64,abc' },
        {},
        { url: '  https://cdn.example/second.png  ' },
      ], 'url')
    ).toEqual([
      { url: 'data:image/webp;base64,abc' },
      { url: 'https://cdn.example/second.png' },
    ])
  })

  it('detects GIF base64 magic header and fallback output_format', () => {
    const gifBase64 = 'R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'
    expect(normalizeImageOutput({ b64_json: gifBase64 })).toEqual({
      url: `data:image/gif;base64,${gifBase64}`,
    })
    expect(
      normalizeImageOutput({ b64_json: 'Y2F0' }, 'b64_json', 'gif')
    ).toEqual({
      url: 'data:image/gif;base64,Y2F0',
    })
  })

  it('resolves file extensions for GIF, WebP, JPEG, and temporary gateway URLs', () => {
    expect(
      imageExtensionFor({ url: 'blob:http://localhost/1', mimeType: 'image/gif' })
    ).toBe('gif')
    expect(
      imageExtensionFor({ url: 'data:image/gif;base64,R0lGODlhAQAB' })
    ).toBe('gif')
    expect(
      imageExtensionFor(
        { url: 'http://localhost:3000/api/images/generated/abc123' },
        'gif'
      )
    ).toBe('gif')
    expect(
      imageExtensionFor({ url: 'https://cdn.example/anim.webp?sig=1' })
    ).toBe('webp')
    expect(
      imageExtensionFor({ url: 'https://cdn.example/photo.jpeg' })
    ).toBe('jpg')
    expect(imageExtensionFor({ url: 'blob:http://localhost/2' })).toBe('png')
  })
})
