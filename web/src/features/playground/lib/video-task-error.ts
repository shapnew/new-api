import { isAxiosError } from 'axios'

export function isMissingVideoTaskError(error: unknown): boolean {
  if (!isAxiosError(error)) return false

  const data = error.response?.data
  if (data === null || typeof data !== 'object') return false

  return (data as Record<string, unknown>).code === 'task_not_exist'
}
