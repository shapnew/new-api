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
 * Image history kept in this browser's IndexedDB (localStorage cannot hold
 * the base64 images NovelAI and Gemini return). Every record is deleted 24
 * hours after it was created.
 *
 * Base64 images are stored as Blobs and shown through object URLs: the
 * browser keeps blob data outside the page's memory, so hundreds of large
 * images do not slow the page down or crash it when the history loads.
 */

export const IMAGE_RECORD_TTL_MS = 24 * 60 * 60 * 1000
/** Safety cap per browser; far more than a day of normal use. */
export const MAX_IMAGE_RECORDS = 500

/** An image as saved: base64 images as a Blob, links as their URL. */
export type StoredImage = { blob: Blob } | { url: string }

const DATA_URL_PATTERN = /^data:([^;,]*)((?:;[^;,]*)*);base64,/

/** Blob for a base64 data URL; null for links and malformed data. */
export function dataUrlToBlob(url: string): Blob | null {
  const match = DATA_URL_PATTERN.exec(url)
  if (!match) return null
  try {
    const binary = atob(url.slice(match[0].length))
    const bytes = new Uint8Array(binary.length)
    for (let index = 0; index < binary.length; index++) {
      bytes[index] = binary.charCodeAt(index)
    }
    return new Blob([bytes], { type: match[1] || 'image/png' })
  } catch {
    return null
  }
}

/** Storage form of images: data URLs become Blobs, everything else is kept. */
export function toStoredImages(images: readonly StoredImage[]): StoredImage[] {
  return images.map((image) => {
    if ('blob' in image) return image
    const blob = dataUrlToBlob(image.url)
    return blob ? { blob } : { url: image.url }
  })
}

const DB_NAME = 'fox-playground'
const DB_VERSION = 1
const STORE = 'image-records'

export function isImageRecordExpired(timestamp: number, now: number): boolean {
  return now - timestamp >= IMAGE_RECORD_TTL_MS
}

/** Unexpired records, newest first, at most MAX_IMAGE_RECORDS. */
export function freshImageRecords<T extends { timestamp: number }>(
  records: readonly T[],
  now: number
): T[] {
  return records
    .filter((record) => !isImageRecordExpired(record.timestamp, now))
    .sort((a, b) => b.timestamp - a.timestamp)
    .slice(0, MAX_IMAGE_RECORDS)
}

let dbPromise: Promise<IDBDatabase | null> | null = null

function openDb(): Promise<IDBDatabase | null> {
  if (dbPromise) return dbPromise
  dbPromise = new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') {
      resolve(null)
      return
    }
    try {
      const request = indexedDB.open(DB_NAME, DB_VERSION)
      request.addEventListener('upgradeneeded', () => {
        if (!request.result.objectStoreNames.contains(STORE)) {
          request.result.createObjectStore(STORE, { keyPath: 'id' })
        }
      })
      request.addEventListener('success', () => resolve(request.result))
      request.addEventListener('error', () => resolve(null))
      request.addEventListener('blocked', () => resolve(null))
    } catch {
      resolve(null)
    }
  })
  return dbPromise
}

function run<T>(
  mode: IDBTransactionMode,
  action: (store: IDBObjectStore) => IDBRequest<T>
): Promise<T | null> {
  return openDb().then(
    (db) =>
      new Promise<T | null>((resolve) => {
        if (!db) {
          resolve(null)
          return
        }
        try {
          const request = action(db.transaction(STORE, mode).objectStore(STORE))
          request.addEventListener('success', () => resolve(request.result))
          request.addEventListener('error', () => resolve(null))
        } catch {
          resolve(null)
        }
      })
  )
}

export async function readImageRecords<T>(): Promise<T[]> {
  const records = await run('readonly', (store) => store.getAll())
  return (records ?? []) as T[]
}

export async function writeImageRecord<T extends { id: string }>(record: T) {
  await run('readwrite', (store) => store.put(record))
}

export async function deleteImageRecord(id: string) {
  await run('readwrite', (store) => store.delete(id))
}

export async function clearImageRecords() {
  await run('readwrite', (store) => store.clear())
}
