import { describe, expect, it } from 'vitest'

import {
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
})
