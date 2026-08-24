import { beforeEach, describe, expect, it } from 'vitest'

import { STORAGE_KEYS } from '../../constants'
import type { PlaygroundVideoTask } from '../../types'
import { loadVideoTasks, saveVideoTasks } from '../storage/storage'

const task: PlaygroundVideoTask = {
  taskId: 'task_video_1',
  model: 'aliyun/wan2.7-i2v',
  prompt: 'A test video',
  status: 'succeeded',
  videoUrl: 'https://signed.example/video.mp4?token=secret',
  startMs: 100,
  elapsedMs: 500,
  params: { duration: '5', ratio: '16:9', resolution: '720P' },
}

describe('video task storage', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('does not persist result URLs and rechecks completed tasks after reload', () => {
    saveVideoTasks([task])

    const raw = localStorage.getItem(STORAGE_KEYS.VIDEO_TASKS)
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

    expect(localStorage.getItem(STORAGE_KEYS.VIDEO_TASKS)).toBeNull()
    expect(loadVideoTasks()).toEqual([])
  })
})
