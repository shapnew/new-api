import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '@/lib/api'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import type { PricingModel } from '@/features/pricing/types'
import type { ModelOption } from '../types'

// ─── 追加式快捷词（点击追加到 prompt 尾部，不替换已有内容） ───
const CAMERA_CHIPS = ['推近镜头', '拉远镜头', '环绕镜头', '跟随镜头', '航拍视角', '手持拍摄', '固定机位']
const STYLE_CHIPS = ['电影级布光', '浅景深', '胶片质感', '赛博朋克', '吉卜力风格', '黑白纪实', '商业广告感']
const EXPECTED_SEC = 60

function calibratedProgress(elapsedMs: number): number {
  const s = elapsedMs / 1000
  return Math.min(92, 6 + (s / EXPECTED_SEC) * 86)
}

type Props = {
  models: ModelOption[]
  model: string
  onModelChange: (v: string) => void
  group: string
  priceBadge: string
  pricing?: PricingModel
}

type TaskStatus = 'pending' | 'running' | 'succeeded' | 'failed'
type VideoTask = {
  taskId: string
  model: string
  prompt: string
  status: TaskStatus
  videoUrl?: string
  errorMsg?: string
  startMs: number
  elapsedMs: number
  params: { duration: string; ratio: string; resolution: string }
}

function StatusBadge({ status }: { status: TaskStatus }) {
  const { t } = useTranslation()
  const map: Record<TaskStatus, { label: string; cls: string }> = {
    pending: { label: t('Queued'), cls: 'bg-yellow-500/20 text-yellow-700 dark:text-yellow-500' },
    running: { label: t('Generating'), cls: 'bg-blue-500/20 text-blue-700 dark:text-blue-500' },
    succeeded: { label: t('Completed'), cls: 'bg-green-500/20 text-green-700 dark:text-green-500' },
    failed: { label: t('Failed'), cls: 'bg-red-500/20 text-red-700 dark:text-red-500' },
  }
  const { label, cls } = map[status]
  return <span className={cn('rounded-full px-2 py-0.5 text-xs font-medium', cls)}>{label}</span>
}

export function VideoGenPanel({ models, model, onModelChange, group, priceBadge, pricing }: Props) {
  const { t } = useTranslation()
  const [prompt, setPrompt] = useState('')
  const [duration, setDuration] = useState('5')
  const [ratio, setRatio] = useState('16:9')
  const [resolution, setResolution] = useState('1080P')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [tasks, setTasks] = useState<VideoTask[]>([])

  const appendChip = useCallback((chip: string) => {
    setPrompt((prev) => (prev ? prev + ', ' + chip : chip))
  }, [])

  const handleGenerate = useCallback(async () => {
    if (!model || !prompt.trim()) return
    setLoading(true)
    setError('')
    const startMs = Date.now()
    const taskPrompt = prompt.trim()
    try {
      const body = { model, prompt: taskPrompt, duration: Number(duration), ratio, resolution }
      const res = await api.post('/pg/videos', body)
      const taskId = (res.data as Record<string, unknown>)?.task_id as string ?? ''
      setTasks((prev) => [{
        taskId,
        model,
        prompt: taskPrompt,
        status: 'pending',
        startMs,
        elapsedMs: 0,
        params: { duration, ratio, resolution },
      }, ...prev])
      setPrompt('')
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setLoading(false)
    }
  }, [model, prompt, duration, ratio, resolution])

  // 轮询
  useEffect(() => {
    const pending = tasks.filter((t) => t.status === 'pending' || t.status === 'running')
    if (pending.length === 0) return
    const interval = setInterval(() => {
      for (const task of pending) {
        api.get(`/pg/videos/${task.taskId}`).then((res) => {
          const data = res.data as Record<string, unknown>
          const status = (data.status ?? 'pending') as TaskStatus
          const videoUrl = (data.video_url ?? data.url ?? '') as string
          setTasks((prev) => prev.map((t) =>
            t.taskId === task.taskId
              ? { ...t, status, videoUrl, elapsedMs: Date.now() - t.startMs }
              : t
          ))
        }).catch(() => {})
      }
    }, 3000)
    return () => clearInterval(interval)
  }, [tasks])

  return (
    <div className='space-y-4'>
      {/* 模型 + 价格 */}
      <div className='flex gap-2'>
        <Select value={model} onValueChange={onModelChange}>
          <SelectTrigger className='w-[220px]'>
            <SelectValue placeholder={t('Select model')} />
          </SelectTrigger>
          <SelectContent>
            {models.map((m) => <SelectItem key={m.value} value={m.value}>{m.value}</SelectItem>)}
          </SelectContent>
        </Select>
        {priceBadge && <span className='bg-muted text-muted-foreground flex items-center rounded-md px-2.5 py-1 text-xs'>{priceBadge}</span>}
      </div>

      {/* Prompt */}
      <textarea
        className='border-input bg-background min-h-[80px] w-full rounded-md border p-3 text-sm'
        placeholder={t('Describe the video you want to generate...')}
        value={prompt}
        onChange={(e) => setPrompt(e.target.value)}
      />
      <div className='text-muted-foreground text-xs text-right'>{prompt.length} {t('chars')}</div>

      {/* 追加式快捷词 chips */}
      <div className='space-y-1.5'>
        <div className='text-foreground/80 text-xs font-medium'>{t('Camera')}</div>
        <div className='flex flex-wrap gap-1.5'>
          {CAMERA_CHIPS.map((chip) => (
            <button
              key={chip}
              type='button'
              className='bg-muted text-muted-foreground hover:text-foreground rounded-md border border-transparent px-2 py-0.5 text-xs transition-colors hover:border-current'
              onClick={() => appendChip(chip)}
            >
              {chip}
            </button>
          ))}
        </div>
        <div className='text-foreground/80 text-xs font-medium'>{t('Style')}</div>
        <div className='flex flex-wrap gap-1.5'>
          {STYLE_CHIPS.map((chip) => (
            <button
              key={chip}
              type='button'
              className='bg-muted text-muted-foreground hover:text-foreground rounded-md border border-transparent px-2 py-0.5 text-xs transition-colors hover:border-current'
              onClick={() => appendChip(chip)}
            >
              {chip}
            </button>
          ))}
        </div>
      </div>

      {/* 参数 */}
      <div className='flex flex-wrap gap-3'>
        <div className='space-y-0.5'>
          <div className='text-muted-foreground text-xs'>{t('Duration')}</div>
          <Select value={duration} onValueChange={setDuration}>
            <SelectTrigger className='h-8 w-[80px] text-xs'><SelectValue /></SelectTrigger>
            <SelectContent>
              {['3', '5', '6', '8', '10', '15'].map((s) => <SelectItem key={s} value={s}>{s}s</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className='space-y-0.5'>
          <div className='text-muted-foreground text-xs'>{t('Ratio')}</div>
          <Select value={ratio} onValueChange={setRatio}>
            <SelectTrigger className='h-8 w-[90px] text-xs'><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value='16:9'>16:9</SelectItem>
              <SelectItem value='9:16'>9:16</SelectItem>
              <SelectItem value='1:1'>1:1</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className='space-y-0.5'>
          <div className='text-muted-foreground text-xs'>{t('Resolution')}</div>
          <Select value={resolution} onValueChange={setResolution}>
            <SelectTrigger className='h-8 w-[90px] text-xs'><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value='720P'>720P</SelectItem>
              <SelectItem value='1080P'>1080P</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      <Button onClick={handleGenerate} disabled={loading || !model || !prompt.trim()} className='w-full'>
        {loading ? t('Submitting...') : t('Generate video')}
      </Button>
      {error && <p className='text-destructive text-sm'>{error}</p>}

      {/* 任务列表 */}
      {tasks.length > 0 && (
        <div className='space-y-3'>
          <div className='text-foreground/80 text-sm font-semibold'>{t('Tasks')}</div>
          {tasks.map((task) => (
            <VideoTaskCard key={task.taskId} task={task} />
          ))}
        </div>
      )}
    </div>
  )
}

function VideoTaskCard({ task }: { task: VideoTask }) {
  const { t } = useTranslation()
  const [now, setNow] = useState(Date.now())

  useEffect(() => {
    if (task.status !== 'pending' && task.status !== 'running') return
    const timer = setInterval(() => setNow(Date.now()), 500)
    return () => clearInterval(timer)
  }, [task.status])

  const elapsed = now - task.startMs
  const pct = task.status === 'succeeded' ? 100 : task.status === 'failed' ? 0 : calibratedProgress(elapsed)

  const handleReuseParams = () => {
    // 简化：只复用 prompt（完整复用需要回调到父组件，这里提示一下）
    navigator.clipboard?.writeText(task.prompt)
  }

  const handleDownload = () => {
    if (!task.videoUrl) return
    const a = document.createElement('a')
    a.href = task.videoUrl
    a.download = `${task.model}_${task.prompt.slice(0, 20)}_${Date.now()}.mp4`
    a.click()
  }

  return (
    <div className='rounded-lg border p-3 space-y-2'>
      <div className='flex items-center justify-between'>
        <div className='flex items-center gap-2'>
          <StatusBadge status={task.status} />
          <span className='text-muted-foreground font-mono text-xs'>{task.taskId.slice(0, 10)}...</span>
        </div>
      </div>
      <p className='text-sm break-all line-clamp-2'>{task.prompt}</p>

      {/* 进度条 */}
      {task.status !== 'succeeded' && task.status !== 'failed' && (
        <div className='bg-muted h-1.5 w-full overflow-hidden rounded-full'>
          <div className='bg-primary h-full rounded-full transition-all' style={{ width: `${pct}%` }} />
        </div>
      )}

      {/* 元数据条 */}
      <div className='text-muted-foreground flex flex-wrap gap-x-3 gap-y-1 text-xs'>
        <span>{task.model}</span>
        <span>{task.params.ratio}</span>
        <span>{task.params.duration}s</span>
        <span>{task.params.resolution}</span>
      </div>

      {/* 结果 */}
      {task.status === 'succeeded' && task.videoUrl && (
        <div className='space-y-2'>
          <video controls className='max-h-72 w-full rounded-md' src={task.videoUrl} />
          <div className='flex gap-2'>
            <Button variant='ghost' size='sm' className='h-7 px-2 text-xs' onClick={handleDownload}>{t('Download')}</Button>
            <Button variant='ghost' size='sm' className='h-7 px-2 text-xs' onClick={handleReuseParams}>{t('Copy prompt')}</Button>
          </div>
        </div>
      )}

      {task.status === 'failed' && task.errorMsg && (
        <p className='text-destructive text-xs'>{task.errorMsg}</p>
      )}
    </div>
  )
}
