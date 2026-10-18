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
import { imageModelFamily } from './image-model-capabilities'

/**
 * How many playground images are sent to the server at the same moment.
 * Visitors may line up MAX_ACTIVE_IMAGE_TASKS images; the rest wait in this
 * browser and start on their own as earlier ones finish.
 */

/** Images one visitor can have generating or waiting at once. */
export const MAX_ACTIVE_IMAGE_TASKS = 16

/**
 * Over plain HTTP/1.1 a browser opens at most six connections to a site.
 * Four image requests leave two for the rest of the site, so other pages do
 * not hang while images generate. HTTP/2 and HTTP/3 have no such limit.
 */
export const HTTP1_IMAGE_REQUEST_LIMIT = 4

/**
 * NovelAI accounts draw one image at a time and queue one more (BestNAI is
 * measured at busy=1 / queued=1). Sending more only makes every other
 * visitor of the same account wait, and risks proxy timeouts.
 */
export const NOVELAI_IMAGE_REQUEST_LIMIT = 2

export type QueueTask = {
  id: string
  model: string
  status: 'queued' | 'generating' | 'error'
  queuedAt: number
}

export type RequestLimits = { total: number; novelai: number }

/** Request limit for the protocol the page was loaded over ('' when unknown). */
export function imageRequestLimit(protocol: string): number {
  return /^h[23]/i.test(protocol)
    ? MAX_ACTIVE_IMAGE_TASKS
    : HTTP1_IMAGE_REQUEST_LIMIT
}

/** Protocol of the current page, e.g. 'h2' or 'http/1.1'; '' when unknown. */
export function pageProtocol(): string {
  try {
    const [entry] = performance.getEntriesByType(
      'navigation'
    ) as PerformanceNavigationTiming[]
    return entry?.nextHopProtocol ?? ''
  } catch {
    return ''
  }
}

function isNovelAI(task: QueueTask) {
  return imageModelFamily(task.model) === 'novelai'
}

/**
 * Queued tasks that may start now, oldest first. A NovelAI task that has to
 * wait does not hold back other models queued behind it.
 */
export function tasksToStart(
  tasks: readonly QueueTask[],
  limits: RequestLimits
): string[] {
  const generating = tasks.filter((task) => task.status === 'generating')
  let running = generating.length
  let novelai = generating.filter(isNovelAI).length
  const waiting = tasks
    .filter((task) => task.status === 'queued')
    .sort((a, b) => a.queuedAt - b.queuedAt)
  const start: string[] = []
  for (const task of waiting) {
    if (running >= limits.total) break
    const nai = isNovelAI(task)
    if (nai && novelai >= limits.novelai) continue
    start.push(task.id)
    running += 1
    if (nai) novelai += 1
  }
  return start
}

const DISPLAY_RANK: Record<QueueTask['status'], number> = {
  generating: 0,
  queued: 1,
  error: 2,
}

/**
 * Display order for the task list: images in progress first, then the queue
 * in the order it will be sent, then failures (newest first).
 */
export function orderTasksForDisplay<T extends QueueTask>(
  tasks: readonly T[]
): T[] {
  return [...tasks].sort((a, b) => {
    const rank = DISPLAY_RANK[a.status] - DISPLAY_RANK[b.status]
    if (rank !== 0) return rank
    return a.status === 'error'
      ? b.queuedAt - a.queuedAt
      : a.queuedAt - b.queuedAt
  })
}
