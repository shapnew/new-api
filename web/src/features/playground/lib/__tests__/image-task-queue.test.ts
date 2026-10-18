import { describe, expect, it } from 'vitest'

import {
  HTTP1_IMAGE_REQUEST_LIMIT,
  MAX_ACTIVE_IMAGE_TASKS,
  imageRequestLimit,
  orderTasksForDisplay,
  tasksToStart,
  type QueueTask,
} from '../image-task-queue'

const task = (
  id: string,
  status: QueueTask['status'],
  model = 'gpt-image-1',
  queuedAt = Number(id.replaceAll(/\D/g, '')) || 0
): QueueTask => ({ id, model, status, queuedAt })

describe('image request limit', () => {
  it('sends all lined-up images over HTTP/2 and HTTP/3', () => {
    expect(imageRequestLimit('h2')).toBe(MAX_ACTIVE_IMAGE_TASKS)
    expect(imageRequestLimit('h3')).toBe(MAX_ACTIVE_IMAGE_TASKS)
  })

  it('leaves connections free over HTTP/1.1 or an unknown protocol', () => {
    expect(imageRequestLimit('http/1.1')).toBe(HTTP1_IMAGE_REQUEST_LIMIT)
    expect(imageRequestLimit('')).toBe(HTTP1_IMAGE_REQUEST_LIMIT)
  })
})

describe('tasks to start', () => {
  const limits = { total: 3, novelai: 1 }

  it('starts the oldest queued tasks up to the free slots', () => {
    const tasks = [
      task('t4', 'queued'),
      task('t3', 'queued'),
      task('t2', 'queued'),
      task('t1', 'generating'),
    ]
    expect(tasksToStart(tasks, limits)).toEqual(['t2', 't3'])
  })

  it('skips NovelAI tasks over their own limit but starts others', () => {
    const nai = 'nai-diffusion-4-5-full'
    const tasks = [
      task('t3', 'queued'),
      task('t2', 'queued', nai),
      task('t1', 'generating', nai),
    ]
    expect(tasksToStart(tasks, limits)).toEqual(['t3'])
  })

  it('ignores failed tasks', () => {
    const tasks = [task('t2', 'queued'), task('t1', 'error')]
    expect(tasksToStart(tasks, { total: 1, novelai: 1 })).toEqual(['t2'])
  })
})

describe('task display order', () => {
  it('lists images in progress, then the queue in send order, then failures', () => {
    const tasks = [
      task('t6', 'error'),
      task('t5', 'queued'),
      task('t4', 'queued'),
      task('t3', 'generating'),
      task('t2', 'error'),
      task('t1', 'generating'),
    ]
    expect(orderTasksForDisplay(tasks).map((item) => item.id)).toEqual([
      't1',
      't3',
      't4',
      't5',
      't6',
      't2',
    ])
  })
})
