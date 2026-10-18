import { describe, expect, it } from 'vitest'

import {
  dataUrlToBlob,
  freshImageRecords,
  IMAGE_RECORD_TTL_MS,
  isImageRecordExpired,
  MAX_IMAGE_RECORDS,
  toStoredImages,
} from '../image-history-db'

describe('image history expiry', () => {
  const now = 1_800_000_000_000

  it('expires records 24 hours after they were created', () => {
    expect(isImageRecordExpired(now - IMAGE_RECORD_TTL_MS + 1, now)).toBe(false)
    expect(isImageRecordExpired(now - IMAGE_RECORD_TTL_MS, now)).toBe(true)
  })

  it('keeps unexpired records newest first, up to the limit', () => {
    const records = [
      { id: 'old', timestamp: now - IMAGE_RECORD_TTL_MS - 1 },
      { id: 'a', timestamp: now - 2000 },
      { id: 'b', timestamp: now - 1000 },
    ]
    expect(freshImageRecords(records, now).map((record) => record.id)).toEqual([
      'b',
      'a',
    ])
    const many = Array.from({ length: MAX_IMAGE_RECORDS + 5 }, (_, index) => ({
      id: String(index),
      timestamp: now - index,
    }))
    expect(freshImageRecords(many, now)).toHaveLength(MAX_IMAGE_RECORDS)
  })
})

function readBytes(blob: Blob): Promise<number[]> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.addEventListener('load', () =>
      resolve([...new Uint8Array(reader.result as ArrayBuffer)])
    )
    reader.addEventListener('error', reject)
    reader.readAsArrayBuffer(blob)
  })
}

describe('image blobs', () => {
  it('turns a base64 data URL into a Blob of the same bytes', async () => {
    const blob = dataUrlToBlob('data:image/webp;base64,AAEC/w==')
    expect(blob?.type).toBe('image/webp')
    expect(await readBytes(blob ?? new Blob())).toEqual([0, 1, 2, 255])
  })

  it('leaves links and malformed data alone', () => {
    expect(dataUrlToBlob('https://example.com/a.png')).toBeNull()
    expect(dataUrlToBlob('data:image/png;base64,***')).toBeNull()
    expect(dataUrlToBlob('data:text/plain,hello')).toBeNull()
  })

  it('stores base64 images as Blobs and keeps links', () => {
    const stored = toStoredImages([
      { url: 'data:image/png;base64,aW1hZ2U=' },
      { url: 'https://example.com/a.png' },
    ])
    expect('blob' in stored[0] && stored[0].blob.size).toBe(5)
    expect(stored[1]).toEqual({ url: 'https://example.com/a.png' })
    expect(toStoredImages(stored)[0]).toBe(stored[0])
  })
})
