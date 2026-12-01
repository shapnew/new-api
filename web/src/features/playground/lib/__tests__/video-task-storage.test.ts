import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { useAuthStore } from '@/stores/auth-store'

import { STORAGE_KEYS } from '../../constants'
import type { PlaygroundVideoTask } from '../../types'
import {
  freshVideoTasks,
  loadVideoTasks,
  saveVideoTasks,
  VIDEO_TASK_TTL_MS,
} from '../storage/storage'

const userVideoTasksKey = `${STORAGE_KEYS.VIDEO_TASKS}:7`

const task: PlaygroundVideoTask = {
  taskId: 'task_video_1',
  model: 'aliyun/wan2.7-i2v',
  prompt: 'A test video',
  status: 'succeeded',
  videoUrl: 'https://signed.example/video.mp4?token=secret',
  startMs: Date.now(),
  elapsedMs: 500,
  params: { duration: '5', ratio: '16:9', resolution: '720P' },
}

describe('video task storage', () => {
  beforeEach(() => {
    localStorage.clear()
    useAuthStore.getState().auth.reset()
    useAuthStore.getState().auth.setUser({ id: 7, username: 'tester', role: 1 })
  })

  afterEach(() => {
    localStorage.clear()
    useAuthStore.getState().auth.reset()
  })

  it('does not persist result URLs and rechecks completed tasks after reload', () => {
    saveVideoTasks([task])

    const raw = localStorage.getItem(userVideoTasksKey)
    expect(raw).not.toContain('signed.example')
    expect(loadVideoTasks()).toEqual([
      expect.objectContaining({
        taskId: task.taskId,
        status: 'pending',
      }),
    ])
  })

  it('restores pending task metadata for continued polling', () => {
    saveVideoTasks([{ ...task, status: 'running', videoUrl: undefined }])

    expect(loadVideoTasks()).toEqual([
      expect.objectContaining({
        taskId: task.taskId,
        model: task.model,
        status: 'running',
      }),
    ])
  })

  it('removes browser task history when all records are cleared', () => {
    saveVideoTasks([task])
    saveVideoTasks([])

    expect(localStorage.getItem(userVideoTasksKey)).toBeNull()
    expect(loadVideoTasks()).toEqual([])
  })

  it('drops tasks submitted more than 24 hours ago', () => {
    const old = {
      ...task,
      taskId: 'old',
      startMs: Date.now() - VIDEO_TASK_TTL_MS - 1000,
    }
    saveVideoTasks([task, old])

    expect(loadVideoTasks().map((item) => item.taskId)).toEqual([task.taskId])
    expect(freshVideoTasks([old, task]).map((item) => item.taskId)).toEqual([
      task.taskId,
    ])
  })
})
