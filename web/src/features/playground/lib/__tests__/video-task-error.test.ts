import { describe, expect, it } from 'vitest'

import { isMissingVideoTaskError } from '../video-task-error'

function taskError(code: string): unknown {
  return {
    isAxiosError: true,
    response: { data: { code } },
  }
}

describe('isMissingVideoTaskError', () => {
  it('recognizes the task_not_exist response returned while polling', () => {
    expect(isMissingVideoTaskError(taskError('task_not_exist'))).toBe(true)
  })

  it('does not treat unrelated API and network failures as missing tasks', () => {
    expect(isMissingVideoTaskError(taskError('invalid_request'))).toBe(false)
    expect(isMissingVideoTaskError(new Error('network failed'))).toBe(false)
  })
})
