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
import { create } from 'zustand'

import { api } from '@/lib/api'

import {
  clearImageRecords,
  deleteImageRecord,
  freshImageRecords,
  isImageRecordExpired,
  readImageRecords,
  toStoredImages,
  writeImageRecord,
  type StoredImage,
} from '../lib/image-history-db'
import type { ImageOutputFormat } from '../lib/image-model-capabilities'
import {
  imagesFromResponse,
  type PreparedImageRequest,
} from '../lib/image-request'
import {
  MAX_ACTIVE_IMAGE_TASKS,
  NOVELAI_IMAGE_REQUEST_LIMIT,
  imageRequestLimit,
  pageProtocol,
  tasksToStart,
} from '../lib/image-task-queue'

/** One generated result. The chat tab and the image tab share this history. */
export type ImageGenRecord = {
  id: string
  model: string
  prompt: string
  size: string
  quality: string
  n: number
  images: { url: string; mimeType?: string }[]
  responseFormat?: 'url' | 'b64_json'
  outputFormat?: ImageOutputFormat
  frameCount?: number
  frameDurationMs?: number
  timestamp: number
  elapsedMs: number
  source: 'chat' | 'panel'
}

/** A record as saved in IndexedDB: base64 images are kept as Blobs. */
type StoredImageRecord = Omit<ImageGenRecord, 'images'> & {
  images: StoredImage[]
}

export type ImageTask = {
  id: string
  model: string
  prompt: string
  size: string
  quality: string
  n: number
  responseFormat: 'url' | 'b64_json'
  outputFormat?: ImageOutputFormat
  frameCount?: number
  frameDurationMs?: number
  /** queued: waiting in this browser; generating: sent to the server. */
  status: 'queued' | 'generating' | 'error'
  errorMsg: string
  queuedAt: number
  /** When the request was sent (queuedAt while still queued). */
  startMs: number
}

export type StartImageTaskInput = Omit<
  ImageTask,
  'id' | 'status' | 'errorMsg' | 'startMs' | 'queuedAt'
> & {
  /** The request for the endpoint the model family uses (see image-request). */
  request: PreparedImageRequest
}

/** Images one visitor can have generating or queued at once. */
export const MAX_CONCURRENT_IMAGE_TASKS = MAX_ACTIVE_IMAGE_TASKS

/** Interrupted-task message, shown after the page reloaded mid-generation. */
export const INTERRUPTED_TASK_MESSAGE =
  'Generation was interrupted because the page reloaded. Check the usage logs to see whether it was charged.'

/** A queued task that was never sent because the page reloaded. */
export const NOT_SENT_TASK_MESSAGE =
  'Not sent because the page reloaded while it was waiting in the queue. Nothing was charged.'

/** Shown when the upstream answered without any image. */
export const NO_IMAGES_MESSAGE = 'The image service returned no images'

const LEGACY_HISTORY_KEY = 'playground_image_history'
// Per browser tab, so a reload reports only this tab's tasks.
const TASKS_KEY = 'playground_image_tasks'
const PURGE_INTERVAL_MS = 5 * 60 * 1000

function newId() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error)
}

/** Requests of queued tasks; kept out of state and storage (reference images can be large). */
const pendingRequests = new Map<string, PreparedImageRequest>()

/** Object URLs created for each record, revoked when the record goes away. */
const objectUrls = new Map<string, string[]>()

function createObjectUrl(blob: Blob): string | null {
  if (typeof URL.createObjectURL !== 'function') return null
  return URL.createObjectURL(blob)
}

function releaseRecord(id: string) {
  const urls = objectUrls.get(id)
  objectUrls.delete(id)
  if (!urls || typeof URL.revokeObjectURL !== 'function') return
  for (const url of urls) URL.revokeObjectURL(url)
}

/** Display form of a stored record; registers its object URLs. */
function toDisplayRecord(stored: StoredImageRecord): ImageGenRecord {
  const urls: string[] = []
  const images = stored.images.flatMap((image) => {
    if ('blob' in image) {
      const url = createObjectUrl(image.blob)
      if (!url) return []
      urls.push(url)
      const mimeType = image.blob.type
      return [
        mimeType && mimeType !== 'image/png' ? { url, mimeType } : { url },
      ]
    }
    return [{ url: image.url }]
  })
  releaseRecord(stored.id)
  if (urls.length > 0) objectUrls.set(stored.id, urls)
  return { ...stored, images }
}

/**
 * Saves a record and returns how it is displayed: base64 images move into
 * Blobs, so the page keeps only short object URLs in memory.
 */
function persistRecord(
  record: ImageGenRecord | StoredImageRecord
): ImageGenRecord {
  const stored: StoredImageRecord = {
    ...record,
    images: toStoredImages(record.images),
  }
  void writeImageRecord(stored)
  const display = toDisplayRecord(stored)
  // Without object URL support keep the original images on screen.
  if (display.images.length === record.images.length) return display
  return { ...record, images: displayImages(record.images) }
}

/** Images that can be shown without object URLs (links and data URLs). */
function displayImages(images: readonly StoredImage[]) {
  return images.flatMap((image) => ('url' in image ? [{ url: image.url }] : []))
}

function storage(): Storage | null {
  try {
    return typeof sessionStorage === 'undefined' ? null : sessionStorage
  } catch {
    return null
  }
}

/** Unfinished tasks are remembered so a reload can say what happened to them. */
function saveTasks(tasks: ImageTask[]) {
  try {
    const store = storage()
    if (!store) return
    const unfinished = tasks.filter((task) => task.status !== 'error')
    if (unfinished.length === 0) store.removeItem(TASKS_KEY)
    else store.setItem(TASKS_KEY, JSON.stringify(unfinished))
  } catch {
    // Storage full or unavailable: the tasks still live in memory.
  }
}

function loadInterruptedTasks(): ImageTask[] {
  try {
    const store = storage()
    if (!store) return []
    const raw = store.getItem(TASKS_KEY)
    store.removeItem(TASKS_KEY)
    const tasks = raw ? (JSON.parse(raw) as ImageTask[]) : []
    if (!Array.isArray(tasks)) return []
    return tasks.map((task) => ({
      ...task,
      status: 'error',
      errorMsg:
        task.status === 'queued'
          ? NOT_SENT_TASK_MESSAGE
          : INTERRUPTED_TASK_MESSAGE,
    }))
  } catch {
    return []
  }
}

/** Records saved by the old localStorage history (URL images only). */
function takeLegacyRecords(): ImageGenRecord[] {
  try {
    const raw = localStorage.getItem(LEGACY_HISTORY_KEY)
    localStorage.removeItem(LEGACY_HISTORY_KEY)
    const records = raw ? (JSON.parse(raw) as ImageGenRecord[]) : []
    return Array.isArray(records) ? records : []
  } catch {
    return []
  }
}

/** Keeps fresh records within the cap; the rest are deleted for good. */
function keepFresh(records: ImageGenRecord[], now: number) {
  const kept = freshImageRecords(records, now)
  const keptIds = new Set(kept.map((record) => record.id))
  for (const record of records) {
    if (keptIds.has(record.id)) continue
    releaseRecord(record.id)
    void deleteImageRecord(record.id)
  }
  return kept
}

type ImageGenerationState = {
  records: ImageGenRecord[]
  tasks: ImageTask[]
  hydrated: boolean
  hydrate: () => Promise<void>
  addRecord: (
    record: Omit<ImageGenRecord, 'id' | 'timestamp'>
  ) => ImageGenRecord
  removeRecord: (id: string) => void
  clearAll: () => void
  startImageTask: (input: StartImageTaskInput) => boolean
  removeTask: (id: string) => void
  purgeExpired: () => void
}

let hydrating: Promise<void> | null = null
let purgeTimer: ReturnType<typeof setInterval> | null = null
// Strictly increasing, so tasks queued in the same millisecond keep their order.
let lastQueuedAt = 0

function nextQueuedAt() {
  lastQueuedAt = Math.max(Date.now(), lastQueuedAt + 1)
  return lastQueuedAt
}

/**
 * Image generation lives outside the panel component: a request keeps running
 * and its result is saved even when the visitor switches tabs or pages.
 * Visitors can line up several images; they are sent as fast as the site's
 * connection and the upstream allow (see lib/image-task-queue.ts).
 */
export const useImageGenerationStore = create<ImageGenerationState>()((
  set,
  get
) => {
  const updateTasks = (update: (tasks: ImageTask[]) => ImageTask[]) => {
    set((state) => ({ tasks: update(state.tasks) }))
    saveTasks(get().tasks)
  }

  const finish = (id: string, patch: Partial<ImageTask> | null) => {
    updateTasks((tasks) =>
      patch === null
        ? tasks.filter((task) => task.id !== id)
        : tasks.map((task) => (task.id === id ? { ...task, ...patch } : task))
    )
  }

  const send = (task: ImageTask) => {
    const request = pendingRequests.get(task.id)
    pendingRequests.delete(task.id)
    if (!request) {
      finish(task.id, null)
      return
    }
    const startMs = Date.now()
    finish(task.id, { status: 'generating', startMs })
    void api
      .post<unknown>(request.path, request.body)
      .then((response) => {
        const images = imagesFromResponse(
          request.route,
          response.data,
          task.responseFormat,
          task.outputFormat
        )
        if (images.length === 0) {
          finish(task.id, { status: 'error', errorMsg: NO_IMAGES_MESSAGE })
          return
        }
        const upstreamFormat = (
          response.data as { output_format?: unknown } | null
        )?.output_format
        const resolvedOutputFormat =
          typeof upstreamFormat === 'string' &&
          ['png', 'gif', 'webp', 'jpeg'].includes(upstreamFormat.toLowerCase())
            ? (upstreamFormat.toLowerCase() as ImageOutputFormat)
            : task.outputFormat
        get().addRecord({
          model: task.model,
          prompt: task.prompt,
          size: task.size,
          quality: task.quality,
          n: task.n,
          responseFormat: task.responseFormat,
          outputFormat: resolvedOutputFormat,
          frameCount: task.frameCount,
          frameDurationMs: task.frameDurationMs,
          images,
          elapsedMs: Date.now() - startMs,
          source: 'panel',
        })
        finish(task.id, null)
      })
      .catch((error: unknown) => {
        finish(task.id, { status: 'error', errorMsg: errorMessage(error) })
      })
      .finally(() => pump())
  }

  /** Sends every queued task the request limits allow right now. */
  const pump = () => {
    const tasks = get().tasks
    const ids = tasksToStart(tasks, {
      total: imageRequestLimit(pageProtocol()),
      novelai: NOVELAI_IMAGE_REQUEST_LIMIT,
    })
    for (const id of ids) {
      const task = tasks.find((item) => item.id === id)
      if (task) send(task)
    }
  }

  return {
    records: [],
    tasks: [],
    hydrated: false,

    hydrate: () => {
      if (hydrating) return hydrating
      hydrating = (async () => {
        const now = Date.now()
        // Read before anything else can overwrite this tab's saved tasks.
        const interrupted = loadInterruptedTasks()
        for (const record of takeLegacyRecords()) persistRecord(record)
        const stored = await readImageRecords<StoredImageRecord>()
        const fresh = freshImageRecords(stored, now)
        const freshIds = new Set(fresh.map((record) => record.id))
        await Promise.all(
          stored
            .filter((record) => !freshIds.has(record.id))
            .map((record) => deleteImageRecord(record.id))
        )
        const loaded = fresh.map((record) =>
          // Records saved with base64 text are converted to Blobs once.
          record.images.some(
            (image) => 'url' in image && image.url.startsWith('data:')
          )
            ? persistRecord(record)
            : toDisplayRecord(record)
        )
        set((state) => ({
          // Keep anything added while the database was loading.
          records: keepFresh(
            [
              ...state.records,
              ...loaded.filter(
                (record) => !state.records.some((item) => item.id === record.id)
              ),
            ],
            now
          ),
          tasks: [...state.tasks, ...interrupted],
          hydrated: true,
        }))
        if (!purgeTimer && typeof window !== 'undefined') {
          purgeTimer = setInterval(
            () => get().purgeExpired(),
            PURGE_INTERVAL_MS
          )
        }
      })()
      return hydrating
    },

    addRecord: (record) => {
      const full = persistRecord({
        ...record,
        id: newId(),
        timestamp: Date.now(),
      })
      set((state) => ({
        records: keepFresh([full, ...state.records], Date.now()),
      }))
      return full
    },

    removeRecord: (id) => {
      set((state) => ({
        records: state.records.filter((record) => record.id !== id),
      }))
      releaseRecord(id)
      void deleteImageRecord(id)
    },

    clearAll: () => {
      for (const record of get().records) releaseRecord(record.id)
      set({ records: [] })
      void clearImageRecords()
    },

    startImageTask: (input) => {
      const active = get().tasks.filter((task) => task.status !== 'error')
      if (active.length >= MAX_CONCURRENT_IMAGE_TASKS) return false
      const now = nextQueuedAt()
      const task: ImageTask = {
        id: newId(),
        model: input.model,
        prompt: input.prompt,
        size: input.size,
        quality: input.quality,
        n: input.n,
        responseFormat: input.responseFormat,
        outputFormat: input.outputFormat,
        frameCount: input.frameCount,
        frameDurationMs: input.frameDurationMs,
        status: 'queued',
        errorMsg: '',
        queuedAt: now,
        startMs: now,
      }
      pendingRequests.set(task.id, input.request)
      updateTasks((tasks) => [task, ...tasks])
      pump()
      return true
    },

    removeTask: (id) => {
      // A queued task is cancelled before it was sent: nothing is charged.
      pendingRequests.delete(id)
      updateTasks((tasks) => tasks.filter((task) => task.id !== id))
    },

    purgeExpired: () => {
      const now = Date.now()
      const expired = get().records.filter((record) =>
        isImageRecordExpired(record.timestamp, now)
      )
      if (expired.length === 0) return
      set((state) => ({ records: keepFresh(state.records, now) }))
    },
  }
})
