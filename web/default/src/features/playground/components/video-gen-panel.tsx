import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Loader2, Upload, X } from 'lucide-react'
import { api } from '@/lib/api'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import type { ModelOption } from '../types'

const CAMERA_CHIPS = ['Push close', 'Pull away', 'Orbit', 'Follow', 'Aerial', 'Handheld', 'Static']
const STYLE_CHIPS = ['Cinematic lighting', 'Shallow DOF', 'Film grain', 'Cyberpunk', 'Ghibli style', 'B&W documentary', 'Commercial polish']

type Props = {
  models: ModelOption[]
  priceBadge: string
  onModelSelect?: (model: string) => void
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

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = reject
    reader.readAsDataURL(file)
  })
}

/** 检查模型是否为 i2v（图生视频）模式 */
function isI2VModel(modelName: string): boolean {
  if (/seedance/.test(modelName.toLowerCase())) return true // seedance 靠参数区分，支持图生
  return /i2v/i.test(modelName)
}

/** 检查模型是否为 seedance 系列 */
function isSeedanceModel(modelName: string): boolean {
  return /seedance/.test(modelName.toLowerCase())
}

/** 根据模型名自动设置分辨率默认值 */
function defaultResolution(modelName: string): string {
  if (isSeedanceModel(modelName)) {
    if (/4k/i.test(modelName)) return '4k'
    if (/1080p/i.test(modelName)) return '1080p'
    return '720p' // seedance 用小写
  }
  if (/1080p/i.test(modelName)) return '1080P'
  if (/720p/i.test(modelName)) return '720P'
  return '1080P'
}

/** 获取模型支持的分辨率选项 */
function supportedResolutions(modelName: string): { value: string; label: string }[] {
  if (isSeedanceModel(modelName)) {
    return [
      { value: '480p', label: '480p' },
      { value: '720p', label: '720p' },
      { value: '1080p', label: '1080p' },
      { value: '4k', label: '4K' },
    ]
  }
  return [
    { value: '720P', label: '720P' },
    { value: '1080P', label: '1080P' },
  ]
}

/** 获取模型支持的时长选项 */
function supportedDurations(modelName: string): string[] {
  if (isSeedanceModel(modelName)) {
    return ['4', '5', '6', '8', '10', '15'] // seedance: 4-15 秒
  }
  return ['3', '5', '6', '8', '10', '15'] // wan/happyhorse: 3-15 秒
}

export function VideoGenPanel({ models, priceBadge, onModelSelect }: Props) {
  const { t } = useTranslation()
  const [selectedModel, setSelectedModel] = useState(models[0]?.value ?? '')
  const [prompt, setPrompt] = useState('')
  const [duration, setDuration] = useState('5')
  const [ratio, setRatio] = useState('16:9')
  const [resolution, setResolution] = useState('1080P')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [tasks, setTasks] = useState<VideoTask[]>([])

  // 参考图上传
  const [firstFrame, setFirstFrame] = useState<{ name: string; base64: string } | null>(null)
  const [lastFrame, setLastFrame] = useState<{ name: string; base64: string } | null>(null)
  const firstFrameRef = useRef<HTMLInputElement>(null)
  const lastFrameRef = useRef<HTMLInputElement>(null)

  const showI2V = isI2VModel(selectedModel)

  // 模型切换时自动设置分辨率
  useEffect(() => {
    setResolution(defaultResolution(selectedModel))
  }, [selectedModel])

  const handleFrameUpload = async (e: React.ChangeEvent<HTMLInputElement>, set: (v: { name: string; base64: string } | null) => void) => {
    const file = e.target.files?.[0]
    if (!file) return
    if (file.size > 5 * 1024 * 1024) { alert(t('Image too large (>5MB)')); return }
    const base64 = await fileToBase64(file)
    set({ name: file.name, base64 })
    e.target.value = ''
  }

  const appendChip = useCallback((chip: string) => {
    setPrompt((prev) => (prev ? prev + ', ' + chip : chip))
  }, [])

  const handleGenerate = useCallback(async () => {
    if (!selectedModel || !prompt.trim()) return
    if (showI2V && !firstFrame && !isSeedanceModel(selectedModel)) { alert(t('Please upload a first frame image')); return }
    setLoading(true)
    setError('')
    const startMs = Date.now()
    const taskPrompt = prompt.trim()
    try {
      const body: Record<string, unknown> = {
        model: selectedModel, prompt: taskPrompt,
        duration: Number(duration), ratio, resolution,
      }
      // seedance 模型用 inputAssetId/inputAssetIdEnd 传图
      if (isSeedanceModel(selectedModel)) {
        if (firstFrame) body.inputAssetId = firstFrame.base64
        if (lastFrame) body.inputAssetIdEnd = lastFrame.base64
      } else if (showI2V && (firstFrame || lastFrame)) {
        // wan/happyhorse 用 media 数组
        body.media = []
        if (firstFrame) body.media.push({ type: 'first_frame', url: firstFrame.base64 })
        if (lastFrame) body.media.push({ type: 'last_frame', url: lastFrame.base64 })
      }
      const res = await api.post('/pg/videos', body)
      const taskId = (res.data as Record<string, unknown>)?.task_id as string ?? ''
      setTasks((prev) => [{ taskId, model: selectedModel, prompt: taskPrompt, status: 'pending', startMs, elapsedMs: 0, params: { duration, ratio, resolution } }, ...prev])
      setPrompt('')
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally { setLoading(false) }
  }, [selectedModel, prompt, duration, ratio, resolution, showI2V, firstFrame, lastFrame])

  useEffect(() => {
    const pending = tasks.filter((t) => t.status === 'pending' || t.status === 'running')
    if (pending.length === 0) return
    const interval = setInterval(() => {
      for (const task of pending) {
        api.get(`/pg/videos/${task.taskId}`).then((res) => {
          const data = res.data as Record<string, unknown>
          const status = (data.status ?? 'pending') as TaskStatus
          const videoUrl = (data.video_url ?? data.url ?? '') as string
          const errorMsg = ((data.error as Record<string, unknown>)?.message ?? data.error_msg ?? data.message ?? '') as string
          setTasks((prev) => prev.map((t) => t.taskId === task.taskId ? { ...t, status, videoUrl, errorMsg, elapsedMs: Date.now() - t.startMs } : t))
        }).catch(() => {})
      }
    }, 3000)
    return () => clearInterval(interval)
  }, [tasks])

  return (
    <div className='space-y-4'>
      {/* 模型选择 + 价格 */}
      <div className='flex items-center gap-2'>
        <Select value={selectedModel} onValueChange={(v) => { setSelectedModel(v); onModelSelect?.(v) }}>
          <SelectTrigger className='h-8 w-[280px] text-sm'>
            <SelectValue placeholder={t('Select model')} />
          </SelectTrigger>
          <SelectContent>
            {models.map((m) => <SelectItem key={m.value} value={m.value}>{m.value}</SelectItem>)}
          </SelectContent>
        </Select>
        {priceBadge && <span className='bg-muted text-muted-foreground rounded-md px-2.5 py-1 text-xs'>{priceBadge}</span>}
      </div>

      {/* Prompt */}
      <textarea className='border-input bg-background min-h-[80px] w-full rounded-md border p-3 text-sm' placeholder={t('Describe the video you want to generate...')} value={prompt} onChange={(e) => setPrompt(e.target.value)} />
      <div className='text-muted-foreground text-xs text-right'>{prompt.length} {t('chars')}</div>

      {/* 快捷词 chips */}
      <div className='space-y-1.5'>
        <div className='text-foreground/80 text-xs font-medium'>{t('Camera')}</div>
        <div className='flex flex-wrap gap-1.5'>
          {CAMERA_CHIPS.map((chip) => (
            <button key={chip} type='button' className='bg-muted text-muted-foreground hover:text-foreground rounded-md border border-transparent px-2 py-0.5 text-xs transition-colors hover:border-current' onClick={() => appendChip(chip)}>{chip}</button>
          ))}
        </div>
        <div className='text-foreground/80 text-xs font-medium'>{t('Style')}</div>
        <div className='flex flex-wrap gap-1.5'>
          {STYLE_CHIPS.map((chip) => (
            <button key={chip} type='button' className='bg-muted text-muted-foreground hover:text-foreground rounded-md border border-transparent px-2 py-0.5 text-xs transition-colors hover:border-current' onClick={() => appendChip(chip)}>{chip}</button>
          ))}
        </div>
      </div>

      {/* 参考图上传（仅 i2v 模式） */}
      {showI2V && (
        <div className='space-y-3 rounded-lg border p-3'>
          <div className='text-foreground/80 text-xs font-medium'>{t('Reference images')}</div>
          <div className='grid grid-cols-2 gap-3'>
            {/* 首帧（必选） */}
            <div className='space-y-1'>
              <div className='text-muted-foreground text-xs'>{t('First frame')} <span className='text-red-500'>*</span></div>
              {firstFrame ? (
                <div className='group relative'>
                  <img src={firstFrame.base64} alt={firstFrame.name} className='h-24 w-full rounded-md object-cover' />
                  <button type='button' className='absolute -right-1 -top-1 flex h-5 w-5 items-center justify-center rounded-full bg-red-500 text-white text-xs' onClick={() => setFirstFrame(null)}>×</button>
                  <div className='text-muted-foreground truncate text-[10px]'>{firstFrame.name}</div>
                </div>
              ) : (
                <button type='button' onClick={() => firstFrameRef.current?.click()} className='border-dashed hover:bg-muted flex h-24 w-full items-center justify-center rounded-md border text-xs text-muted-foreground'>
                  <Upload size={16} className='mr-1' /> {t('Upload')}
                </button>
              )}
              <input ref={firstFrameRef} type='file' accept='image/*' className='hidden' onChange={(e) => handleFrameUpload(e, setFirstFrame)} />
            </div>
            {/* 尾帧（可选） */}
            <div className='space-y-1'>
              <div className='text-muted-foreground text-xs'>{t('Last frame')} ({t('optional')})</div>
              {lastFrame ? (
                <div className='group relative'>
                  <img src={lastFrame.base64} alt={lastFrame.name} className='h-24 w-full rounded-md object-cover' />
                  <button type='button' className='absolute -right-1 -top-1 flex h-5 w-5 items-center justify-center rounded-full bg-red-500 text-white text-xs' onClick={() => setLastFrame(null)}>×</button>
                  <div className='text-muted-foreground truncate text-[10px]'>{lastFrame.name}</div>
                </div>
              ) : (
                <button type='button' onClick={() => lastFrameRef.current?.click()} className='border-dashed hover:bg-muted flex h-24 w-full items-center justify-center rounded-md border text-xs text-muted-foreground'>
                  <Upload size={16} className='mr-1' /> {t('Upload')}
                </button>
              )}
              <input ref={lastFrameRef} type='file' accept='image/*' className='hidden' onChange={(e) => handleFrameUpload(e, setLastFrame)} />
            </div>
          </div>
        </div>
      )}

      {/* 参数 */}
      <div className='flex flex-wrap gap-3'>
        <div className='space-y-0.5'>
          <div className='text-muted-foreground text-xs'>{t('Duration')}</div>
          <Select value={duration} onValueChange={setDuration}>
            <SelectTrigger className='h-8 w-[80px] text-xs'><SelectValue /></SelectTrigger>
            <SelectContent>
              {supportedDurations(selectedModel).map((s) => <SelectItem key={s} value={s}>{s}s</SelectItem>)}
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
              <SelectItem value='4:3'>4:3</SelectItem>
              <SelectItem value='3:4'>3:4</SelectItem>
              {isSeedanceModel(selectedModel) && <><SelectItem value='9:21'>9:21</SelectItem><SelectItem value='21:9'>21:9</SelectItem></>}
            </SelectContent>
          </Select>
        </div>
        <div className='space-y-0.5'>
          <div className='text-muted-foreground text-xs'>{t('Resolution')}</div>
          <Select value={resolution} onValueChange={setResolution}>
            <SelectTrigger className='h-8 w-[90px] text-xs'><SelectValue /></SelectTrigger>
            <SelectContent>
              {supportedResolutions(selectedModel).map((r) => <SelectItem key={r.value} value={r.value}>{r.label}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
      </div>

      <Button onClick={handleGenerate} disabled={loading || !selectedModel || !prompt.trim()} className='w-full'>
        {loading ? t('Submitting...') : t('Generate video')}
      </Button>
      {error && <p className='text-destructive text-sm'>{error}</p>}

      {tasks.length > 0 && (
        <div className='space-y-3'>
          <div className='text-foreground/80 text-sm font-semibold'>{t('Tasks')}</div>
          {tasks.map((task) => <VideoTaskCard key={task.taskId} task={task} />)}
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
  const handleDownload = () => { if (!task.videoUrl) return; const a = document.createElement('a'); a.href = task.videoUrl; a.download = `${task.model}_${task.prompt.slice(0, 20)}_${Date.now()}.mp4`; a.click() }

  return (
    <div className='rounded-lg border p-3 space-y-2'>
      <div className='flex items-center gap-2'>
        <StatusBadge status={task.status} />
        <span className='text-muted-foreground font-mono text-xs'>{task.taskId.slice(0, 10)}...</span>
      </div>
      <p className='text-sm break-all line-clamp-2'>{task.prompt}</p>
      {task.status !== 'succeeded' && task.status !== 'failed' && (
        <div className='flex items-center gap-2'>
          <Loader2 size={14} className='animate-spin text-primary' />
          <span className='text-muted-foreground text-xs'>
            {task.status === 'pending' ? t('Queued') : t('Generating')} · {Math.floor(elapsed / 1000)}s
          </span>
        </div>
      )}
      <div className='text-muted-foreground flex flex-wrap gap-x-3 gap-y-1 text-xs'>
        <span>{task.model}</span>
        <span>{t('Ratio')}: {task.params.ratio}</span>
        <span>{t('Duration')}: {task.params.duration}s</span>
        <span>{t('Resolution')}: {task.params.resolution}</span>
      </div>
      {task.status === 'succeeded' && task.videoUrl && (
        <div className='space-y-2'>
          <video controls className='max-h-72 w-full rounded-md' src={task.videoUrl} />
          <div className='flex gap-2'>
            <Button variant='ghost' size='sm' className='h-7 px-2 text-xs' onClick={handleDownload}>{t('Download')}</Button>
            <Button variant='ghost' size='sm' className='h-7 px-2 text-xs' onClick={() => navigator.clipboard?.writeText(task.prompt)}>{t('Copy prompt')}</Button>
          </div>
        </div>
      )}
      {task.status === 'failed' && task.errorMsg && <p className='text-destructive text-xs'>{task.errorMsg}</p>}
    </div>
  )
}
