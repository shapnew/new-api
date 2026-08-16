import { useState, useCallback, useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '@/lib/api'
import { Button } from '@/components/ui/button'
import { DetailsPanel } from './details-panel'
import type { PricingModel } from '@/features/pricing/types'
import type { ModelOption } from '../types'

type TaskStatus = 'pending' | 'running' | 'succeeded' | 'failed' | 'unknown'
type VideoTask = {
  taskId: string
  model: string
  prompt: string
  status: TaskStatus
  progress?: number
  videoUrl?: string
  error?: string
  elapsed: number
  requestBody: string
  responseBody: string
  priceBadge: string
}

type VideoGenPanelProps = {
  models: ModelOption[]
  model: string
  onModelChange: (model: string) => void
  group: string
  priceBadge: string
  pricing?: PricingModel
}

export function VideoGenPanel({ models, model, onModelChange, group, priceBadge, pricing }: VideoGenPanelProps) {
  const { t } = useTranslation()
  const [prompt, setPrompt] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [tasks, setTasks] = useState<VideoTask[]>([])

  const handleGenerate = async () => {
    if (!model || !prompt.trim()) return
    setLoading(true)
    setError('')
    const start = Date.now()
    try {
      const body = { model, prompt: prompt.trim() }
      const res = await api.post<{ task_id?: string }>('/pg/videos', body)
      const taskId = res.data?.task_id ?? (res.data as Record<string, string>)?.task_id ?? ''
      const newTask: VideoTask = {
        taskId,
        model,
        prompt: prompt.trim(),
        status: 'pending',
        elapsed: 0,
        requestBody: JSON.stringify(body, null, 2),
        responseBody: JSON.stringify(res.data, null, 2),
        priceBadge,
      }
      setTasks((prev) => [newTask, ...prev])
      setPrompt('')
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setLoading(false)
    }
  }

  const pollTask = useCallback(async (task: VideoTask) => {
    try {
      const res = await api.get(`/pg/videos/${task.taskId}`)
      const data = res.data as Record<string, unknown>
      const status = (data.status ?? 'pending') as TaskStatus
      const videoUrl = (data.video_url ?? data.url ?? '') as string
      return { status, videoUrl, responseBody: JSON.stringify(data, null, 2) }
    } catch {
      return { status: 'unknown' as TaskStatus, videoUrl: '', responseBody: '' }
    }
  }, [])

  useEffect(() => {
    const pending = tasks.filter((t) => t.status === 'pending' || t.status === 'running')
    if (pending.length === 0) return
    const interval = setInterval(() => {
      for (const task of pending) {
        pollTask(task).then((result) => {
          setTasks((prev) =>
            prev.map((t) =>
              t.taskId === task.taskId
                ? { ...t, status: result.status, videoUrl: result.videoUrl, responseBody: result.responseBody || t.responseBody }
                : t
            )
          )
        })
      }
    }, 5000)
    return () => clearInterval(interval)
  }, [tasks, pollTask])

  const handleCancel = (taskId: string) => {
    setTasks((prev) => prev.filter((t) => t.taskId !== taskId))
  }

  return (
    <div className='space-y-4'>
      <div className='flex gap-2'>
        <select className='border-input bg-background h-9 flex-1 rounded-md border px-3 text-sm' value={model} onChange={(e) => onModelChange(e.target.value)}>
          <option value=''>{t('Select model')}</option>
          {models.map((m) => <option key={m.value} value={m.value}>{m.value}</option>)}
        </select>
        {priceBadge && <span className='bg-muted text-muted-foreground flex items-center rounded px-2 py-1 text-xs'>{priceBadge}</span>}
      </div>

      <textarea
        className='border-input bg-background min-h-[80px] w-full rounded-md border p-3 text-sm'
        placeholder={t('Describe the video you want to generate...')}
        value={prompt}
        onChange={(e) => setPrompt(e.target.value)}
      />

      <Button onClick={handleGenerate} disabled={loading || !model || !prompt.trim()} className='w-full'>
        {loading ? t('Submitting...') : t('Generate video')}
      </Button>
      {error && <p className='text-destructive text-sm'>{error}</p>}

      {tasks.length > 0 && (
        <div className='space-y-3'>
          <h3 className='text-sm font-semibold'>{t('Tasks')}</h3>
          {tasks.map((task) => (
            <div key={task.taskId} className='border rounded-lg p-3'>
              <div className='flex items-center justify-between'>
                <div className='text-muted-foreground flex items-center gap-2 text-sm'>
                  <StatusBadge status={task.status} />
                  <span className='font-mono text-xs'>{task.taskId.slice(0, 12)}...</span>
                  <span className='text-xs'>· {task.model}</span>
                </div>
                <Button variant='ghost' size='sm' onClick={() => handleCancel(task.taskId)}>
                  {t('Dismiss')}
                </Button>
              </div>
              <p className='mt-1 text-sm'>{task.prompt}</p>

              {task.status === 'succeeded' && task.videoUrl && (
                <div className='mt-2'>
                  <video controls className='max-h-80 w-full rounded' src={task.videoUrl} />
                </div>
              )}
              {task.status === 'failed' && task.error && (
                <p className='text-destructive mt-1 text-xs'>{task.error}</p>
              )}

              <DetailsPanel
                items={[
                  { label: t('Model'), value: task.model },
                  { label: t('Price'), value: task.priceBadge },
                  { label: t('Status'), value: task.status },
                ]}
                requestBody={task.requestBody}
                responseBody={task.responseBody}
              />
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function StatusBadge({ status }: { status: TaskStatus }) {
  const colors: Record<TaskStatus, string> = {
    pending: 'bg-yellow-500/20 text-yellow-600',
    running: 'bg-blue-500/20 text-blue-600',
    succeeded: 'bg-green-500/20 text-green-600',
    failed: 'bg-red-500/20 text-red-600',
    unknown: 'bg-gray-500/20 text-gray-600',
  }
  return <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${colors[status]}`}>{status}</span>
}
