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

import { dataUrlToBlob, isImageRecordExpired } from './image-history-db'

/**
 * IndexedDB store for images inside chat replies (see message/chat-images).
 * Kept 24 hours, like the image tab's history; a reply older than that shows
 * an "expired" note instead of its picture.
 */

const DB_NAME = 'fox-playground-chat'
const DB_VERSION = 1
const STORE = 'chat-images'

type ChatImageRecord = { id: string; blob: Blob; timestamp: number }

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

/** Ids already written in this tab, so a debounced save does not rewrite them. */
const written = new Set<string>()

/** Stores an image once; later saves of the same reply are no-ops. */
export async function saveChatImage(id: string, dataUrl: string) {
  if (written.has(id)) return
  const blob = dataUrlToBlob(dataUrl)
  if (!blob) return
  written.add(id)
  const record: ChatImageRecord = { id, blob, timestamp: Date.now() }
  await run('readwrite', (store) => store.put(record))
}

/** The stored image, or null when it is missing or older than 24 hours. */
export async function loadChatImage(
  id: string,
  now: number = Date.now()
): Promise<Blob | null> {
  const record = (await run('readonly', (store) => store.get(id))) as
    | ChatImageRecord
    | undefined
    | null
  if (!record) return null
  if (isImageRecordExpired(record.timestamp, now)) {
    await run('readwrite', (store) => store.delete(id))
    return null
  }
  return record.blob
}

/** Deletes every image older than 24 hours. */
export async function pruneChatImages(now: number = Date.now()) {
  const records = ((await run('readonly', (store) => store.getAll())) ??
    []) as ChatImageRecord[]
  for (const record of records) {
    if (isImageRecordExpired(record.timestamp, now)) {
      await run('readwrite', (store) => store.delete(record.id))
    }
  }
}
