import {
  Delete02Icon,
  Download02Icon,
  InformationCircleIcon,
} from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import { Loader2, Upload } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { ConfirmDialog } from '@/components/confirm-dialog'
import { Button } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { api } from '@/lib/api'
import { cn } from '@/lib/utils'

import { freshVideoTasks, loadVideoTasks, saveVideoTasks } from '../lib'
import { downloadMedia } from '../lib/media-download'
import { pickModel } from '../lib/model-mode'
import { isMissingVideoTaskError } from '../lib/video-task-error'
import type {
  GroupOption,
  ModelOption,
  PlaygroundVideoTask,
  VideoTaskStatus,
} from '../types'
import { PanelGroupSelect } from './panel-group-select'

const CAMERA_CHIPS = [
  'Push close',
  'Pull away',
  'Orbit',
  'Follow',
  'Aerial',
  'Handheld',
  'Static',
]
const STYLE_CHIPS = [
  'Cinematic lighting',
  'Shallow DOF',
  'Film grain',
  'Cyberpunk',
  'Ghibli style',
  'B&W documentary',
  'Commercial polish',
]

type Props = {
  models: ModelOption[]
  priceBadge: string
  discountBadge?: string
  onModelSelect?: (model: string) => void
  /** Selected first when the list offers it (e.g. "Try it" in the model square). */
  preferredModel?: string
  /** Playground group (shared with the chat tab); sent with every request. */
  group?: string
  groups?: GroupOption[]
  onGroupChange?: (group: string) => void
}

function getTaskStatus(rawStatus: string): VideoTaskStatus {
  if (rawStatus === 'SUCCESS' || rawStatus === 'COMPLETED') {
    return 'succeeded'
  }
  if (rawStatus === 'FAILURE' || rawStatus === 'FAILED') {
    return 'failed'
  }
  if (rawStatus === 'IN_PROGRESS' || rawStatus === 'RUNNING') {
    return 'running'
  }
  return 'pending'
}

function extractTaskId(payload: unknown): string {
  if (payload === null || typeof payload !== 'object') return ''
  const envelope = payload as Record<string, unknown>
  const nested =
    envelope.data !== null && typeof envelope.data === 'object'
      ? (envelope.data as Record<string, unknown>)
      : undefined
  const candidate = [envelope.task_id, envelope.id, nested?.task_id].find(
    (value) =>
      typeof value === 'string' ||
      (typeof value === 'number' && Number.isFinite(value))
  )
  return candidate === undefined ? '' : String(candidate).trim()
}

function StatusBadge({ status }: { status: VideoTaskStatus }) {
  const { t } = useTranslation()
  const map: Record<VideoTaskStatus, { label: string; cls: string }> = {
    pending: {
      label: t('Queued'),
      cls: 'bg-yellow-500/20 text-yellow-700 dark:text-yellow-500',
    },
    running: {
      label: t('Generating'),
      cls: 'bg-blue-500/20 text-blue-700 dark:text-blue-500',
    },
    succeeded: {
      label: t('Completed'),
      cls: 'bg-green-500/20 text-green-700 dark:text-green-500',
    },
    failed: {
      label: t('Failed'),
      cls: 'bg-red-500/20 text-red-700 dark:text-red-500',
    },
  }
  const { label, cls } = map[status]
  return (
    <span className={cn('rounded-full px-2 py-0.5 text-xs font-medium', cls)}>
      {label}
    </span>
  )
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.addEventListener('load', () => resolve(reader.result as string))
    reader.addEventListener('error', reject)
    reader.readAsDataURL(file)
  })
}

/** 检查模型是否为 i2v（图生视频）模式 */
function isI2VModel(modelName: string): boolean {
  if (/seedance/.test(modelName.toLowerCase())) return true // seedance 靠参数区分，支持图生
  return /i2v/i.test(modelName)
}

function isR2VModel(modelName: string): boolean {
  return /r2v/i.test(modelName)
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
  return '720P'
}

/** 获取模型支持的分辨率选项 */
function supportedResolutions(
  modelName: string
): { value: string; label: string }[] {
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

export function VideoGenPanel({
  models,
  priceBadge,
  discountBadge,
  onModelSelect,
  preferredModel,
  group,
  groups,
  onGroupChange,
}: Props) {
  const { t } = useTranslation()
  const [selectedModel, setSelectedModel] = useState(() =>
    pickModel(models, preferredModel)
  )
  const [prompt, setPrompt] = useState('')
  const [duration, setDuration] = useState('5')
  const [ratio, setRatio] = useState('16:9')
  const [resolution, setResolution] = useState('1080P')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [tasks, setTasks] = useState<PlaygroundVideoTask[]>(loadVideoTasks)
  const [clearDialogOpen, setClearDialogOpen] = useState(false)

  // 参考图上传
  const [firstFrame, setFirstFrame] = useState<{
    name: string
    base64: string
  } | null>(null)
  const [lastFrame, setLastFrame] = useState<{
    name: string
    base64: string
  } | null>(null)
  const [referenceImages, setReferenceImages] = useState<
    { name: string; base64: string }[]
  >([])
  const firstFrameRef = useRef<HTMLInputElement>(null)
  const lastFrameRef = useRef<HTMLInputElement>(null)
  const referenceImagesRef = useRef<HTMLInputElement>(null)

  const showI2V = isI2VModel(selectedModel)
  const showR2V = isR2VModel(selectedModel)

  useEffect(() => {
    saveVideoTasks(tasks)
  }, [tasks])

  // Records are kept for 24 hours; drop older ones while the panel is open.
  useEffect(() => {
    const timer = setInterval(() => {
      setTasks((current) => {
        const fresh = freshVideoTasks(current)
        return fresh.length === current.length ? current : fresh
      })
    }, 60_000)
    return () => clearInterval(timer)
  }, [])

  // A submission may finish after the visitor switched tabs; it is then
  // written straight to storage so the task is not lost.
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  const handleRemoveTask = useCallback((taskId: string) => {
    setTasks((current) => current.filter((task) => task.taskId !== taskId))
  }, [])

  const handleClearTasks = useCallback(() => {
    setTasks([])
    setClearDialogOpen(false)
  }, [])

  // Keep the parent pricing badge in sync with the initially selected model.
  useEffect(() => {
    onModelSelect?.(selectedModel)
  }, [selectedModel, onModelSelect])

  useEffect(() => {
    if (!models.some((model) => model.value === selectedModel)) {
      setSelectedModel(pickModel(models, preferredModel))
    }
  }, [models, selectedModel, preferredModel])

  // 模型切换时自动设置分辨率
  useEffect(() => {
    setResolution(defaultResolution(selectedModel))
    setFirstFrame(null)
    setLastFrame(null)
    setReferenceImages([])
  }, [selectedModel])

  const handleFrameUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    set: (v: { name: string; base64: string } | null) => void
  ) => {
    const file = e.target.files?.[0]
    if (!file) return
    if (file.size > 5 * 1024 * 1024) {
      alert(t('Image too large (>5MB)'))
      return
    }
    const base64 = await fileToBase64(file)
    set({ name: file.name, base64 })
    e.target.value = ''
  }

  const handleReferenceImageUpload = async (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const files = [...(event.target.files ?? [])]
    if (files.length === 0) return
    if (files.some((file) => file.size > 5 * 1024 * 1024)) {
      alert(t('Image too large (>5MB)'))
      return
    }
    if (referenceImages.length + files.length > 5) {
      alert(t('You can upload up to 5 reference images'))
      return
    }

    const uploads = await Promise.all(
      files.map(async (file) => ({
        name: file.name,
        base64: await fileToBase64(file),
      }))
    )
    setReferenceImages((current) => [...current, ...uploads])
    event.target.value = ''
  }

  const appendChip = useCallback((chip: string) => {
    setPrompt((prev) => (prev ? `${prev}, ${chip}` : chip))
  }, [])

  const handleGenerate = useCallback(async () => {
    if (!selectedModel || !prompt.trim()) return
    if (showI2V && !firstFrame && !isSeedanceModel(selectedModel)) {
      alert(t('Please upload a first frame image'))
      return
    }
    if (showR2V && referenceImages.length === 0) {
      alert(t('Please upload at least one reference image'))
      return
    }
    setLoading(true)
    setError('')
    const startMs = Date.now()
    const taskPrompt = prompt.trim()
    try {
      let images: string[] = []
      if (showI2V) {
        images = [firstFrame?.base64, lastFrame?.base64].filter(
          (value): value is string => Boolean(value)
        )
      } else if (showR2V) {
        images = referenceImages.map((image) => image.base64)
      }
      const metadata: Record<string, unknown> = { ratio, resolution }
      const body: Record<string, unknown> = {
        model: selectedModel,
        prompt: taskPrompt,
        duration: Number(duration),
        size: resolution,
        ...(images.length > 0 ? { images } : {}),
        metadata,
      }
      // Without a group the server uses the account's own group.
      if (group) body.group = group
      const res = await api.post('/pg/videos', body)
      const taskId = extractTaskId(res.data)
      if (!taskId.trim()) {
        throw new Error(t('Invalid response'))
      }
      const submitted: PlaygroundVideoTask = {
        taskId,
        model: selectedModel,
        prompt: taskPrompt,
        status: 'pending',
        startMs,
        elapsedMs: 0,
        params: { duration, ratio, resolution },
      }
      if (!mounted.current) {
        saveVideoTasks([submitted, ...loadVideoTasks()])
        return
      }
      setTasks((prev) => [submitted, ...prev])
      setPrompt('')
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setLoading(false)
    }
  }, [
    selectedModel,
    prompt,
    duration,
    ratio,
    resolution,
    showI2V,
    showR2V,
    firstFrame,
    lastFrame,
    referenceImages,
    t,
    group,
  ])

  useEffect(() => {
    const pending = tasks.filter(
      (t) => t.status === 'pending' || t.status === 'running'
    )
    if (pending.length === 0) return
    const interval = setInterval(() => {
      for (const task of pending) {
        api
          .get(`/pg/videos/${task.taskId}`, { skipErrorHandler: true })
          .then((res) => {
            const envelope = res.data as Record<string, unknown>
            const data =
              (envelope.data as Record<string, unknown> | undefined) ?? envelope
            const rawStatus = String(data.status ?? 'QUEUED').toUpperCase()
            const status = getTaskStatus(rawStatus)
            const metadata = data.metadata as
              | Record<string, unknown>
              | undefined
            const videoUrl = [
              data.result_url,
              data.video_url,
              data.url,
              metadata?.url,
            ].find((value) => typeof value === 'string') as string | undefined
            const nestedError =
              data.error !== null && typeof data.error === 'object'
                ? (data.error as Record<string, unknown>)
                : undefined
            const errorMsg = [
              nestedError?.message,
              data.fail_reason,
              data.error_msg,
              data.message,
            ].find((value) => typeof value === 'string') as string | undefined
            setTasks((prev) =>
              prev.map((t) =>
                t.taskId === task.taskId
                  ? {
                      ...t,
                      status,
                      videoUrl,
                      errorMsg,
                      elapsedMs: Date.now() - t.startMs,
                    }
                  : t
              )
            )
          })
          .catch((requestError) => {
            if (!isMissingVideoTaskError(requestError)) return

            setTasks((current) =>
              current.map((currentTask) =>
                currentTask.taskId === task.taskId
                  ? {
                      ...currentTask,
                      status: 'failed',
                      errorMsg: t('This video task is no longer available.'),
                      elapsedMs: Date.now() - currentTask.startMs,
                    }
                  : currentTask
              )
            )
          })
      }
    }, 3000)
    return () => clearInterval(interval)
  }, [tasks, t])

  return (
    <div className='space-y-4'>
      {/* 模型选择 + 价格 */}
      <div className='flex items-center gap-2'>
        <Select
          value={selectedModel}
          onValueChange={(v) => {
            if (v === null) return
            setSelectedModel(v)
            onModelSelect?.(v)
          }}
        >
          <SelectTrigger className='h-8 w-[280px] text-sm'>
            <SelectValue placeholder={t('Select model')} />
          </SelectTrigger>
          <SelectContent>
            {models.map((m) => (
              <SelectItem key={m.value} value={m.value}>
                {m.value}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {groups && onGroupChange && (
          <PanelGroupSelect
            groups={groups}
            value={group ?? ''}
            onChange={onGroupChange}
          />
        )}
        {priceBadge && (
          <span className='bg-muted text-muted-foreground rounded-md px-2.5 py-1 text-xs'>
            {priceBadge}
          </span>
        )}
        {discountBadge && (
          <span className='rounded-md bg-green-500/10 px-2.5 py-1 text-xs text-green-700 dark:text-green-400'>
            {discountBadge}
          </span>
        )}
      </div>

      {/* Prompt */}
      <textarea
        className='border-input bg-background min-h-[80px] w-full rounded-md border p-3 text-sm'
        placeholder={t('Describe the video you want to generate...')}
        value={prompt}
        onChange={(e) => setPrompt(e.target.value)}
      />
      <div className='text-muted-foreground text-right text-xs'>
        {prompt.length} {t('chars')}
      </div>

      {/* 快捷词 chips */}
      <div className='space-y-1.5'>
        <div className='text-foreground/80 text-xs font-medium'>
          {t('Camera')}
        </div>
        <div className='flex flex-wrap gap-1.5'>
          {CAMERA_CHIPS.map((chip) => (
            <button
              key={chip}
              type='button'
              className='bg-muted text-muted-foreground hover:text-foreground rounded-md border border-transparent px-2 py-0.5 text-xs transition-colors hover:border-current'
              onClick={() => appendChip(chip)}
            >
              {t(chip)}
            </button>
          ))}
        </div>
        <div className='text-foreground/80 text-xs font-medium'>
          {t('Style')}
        </div>
        <div className='flex flex-wrap gap-1.5'>
          {STYLE_CHIPS.map((chip) => (
            <button
              key={chip}
              type='button'
              className='bg-muted text-muted-foreground hover:text-foreground rounded-md border border-transparent px-2 py-0.5 text-xs transition-colors hover:border-current'
              onClick={() => appendChip(chip)}
            >
              {t(chip)}
            </button>
          ))}
        </div>
      </div>

      {/* 参考图上传（仅 i2v 模式） */}
      {showI2V && (
        <div className='space-y-3 rounded-lg border p-3'>
          <div className='text-foreground/80 text-xs font-medium'>
            {t('Reference images')}
          </div>
          <div className='grid grid-cols-2 gap-3'>
            {/* 首帧（必选） */}
            <div className='space-y-1'>
              <div className='text-muted-foreground text-xs'>
                {t('First frame')} <span className='text-red-500'>*</span>
              </div>
              {firstFrame ? (
                <div className='group relative'>
                  <img
                    src={firstFrame.base64}
                    alt={firstFrame.name}
                    className='h-24 w-full rounded-md object-cover'
                  />
                  <button
                    type='button'
                    className='absolute -top-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full bg-red-500 text-xs text-white'
                    onClick={() => setFirstFrame(null)}
                  >
                    ×
                  </button>
                  <div className='text-muted-foreground truncate text-[10px]'>
                    {firstFrame.name}
                  </div>
                </div>
              ) : (
                <button
                  type='button'
                  onClick={() => firstFrameRef.current?.click()}
                  className='hover:bg-muted text-muted-foreground flex h-24 w-full items-center justify-center rounded-md border border-dashed text-xs'
                >
                  <Upload size={16} className='mr-1' /> {t('Upload')}
                </button>
              )}
              <input
                ref={firstFrameRef}
                type='file'
                accept='image/*'
                className='hidden'
                onChange={(e) => handleFrameUpload(e, setFirstFrame)}
              />
            </div>
            {/* 尾帧（可选） */}
            <div className='space-y-1'>
              <div className='text-muted-foreground text-xs'>
                {t('Last frame')} ({t('optional')})
              </div>
              {lastFrame ? (
                <div className='group relative'>
                  <img
                    src={lastFrame.base64}
                    alt={lastFrame.name}
                    className='h-24 w-full rounded-md object-cover'
                  />
                  <button
                    type='button'
                    className='absolute -top-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full bg-red-500 text-xs text-white'
                    onClick={() => setLastFrame(null)}
                  >
                    ×
                  </button>
                  <div className='text-muted-foreground truncate text-[10px]'>
                    {lastFrame.name}
                  </div>
                </div>
              ) : (
                <button
                  type='button'
                  onClick={() => lastFrameRef.current?.click()}
                  className='hover:bg-muted text-muted-foreground flex h-24 w-full items-center justify-center rounded-md border border-dashed text-xs'
                >
                  <Upload size={16} className='mr-1' /> {t('Upload')}
                </button>
              )}
              <input
                ref={lastFrameRef}
                type='file'
                accept='image/*'
                className='hidden'
                onChange={(e) => handleFrameUpload(e, setLastFrame)}
              />
            </div>
          </div>
        </div>
      )}

      {showR2V && (
        <div className='space-y-3 rounded-lg border p-3'>
          <div className='text-foreground/80 text-xs font-medium'>
            {t('Reference images')} <span className='text-red-500'>*</span>
          </div>
          <div className='grid grid-cols-2 gap-3 sm:grid-cols-3'>
            {referenceImages.map((image, index) => (
              <div className='group relative' key={image.base64}>
                <img
                  src={image.base64}
                  alt={image.name}
                  className='h-24 w-full rounded-md object-cover'
                />
                <button
                  type='button'
                  className='absolute -top-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full bg-red-500 text-xs text-white'
                  aria-label={t('Remove reference image')}
                  onClick={() =>
                    setReferenceImages((current) =>
                      current.filter(
                        (_, currentIndex) => currentIndex !== index
                      )
                    )
                  }
                >
                  x
                </button>
                <div className='text-muted-foreground truncate text-[10px]'>
                  {t('Image {{number}}', { number: index + 1 })}: {image.name}
                </div>
              </div>
            ))}
            {referenceImages.length < 5 && (
              <button
                type='button'
                onClick={() => referenceImagesRef.current?.click()}
                className='hover:bg-muted text-muted-foreground flex h-24 w-full items-center justify-center rounded-md border border-dashed text-xs'
              >
                <Upload size={16} className='mr-1' /> {t('Upload')}
              </button>
            )}
          </div>
          <input
            ref={referenceImagesRef}
            type='file'
            accept='image/*'
            multiple
            className='hidden'
            onChange={handleReferenceImageUpload}
          />
        </div>
      )}

      {/* 参数 */}
      <div className='flex flex-wrap gap-3'>
        <div className='space-y-0.5'>
          <div className='text-muted-foreground text-xs'>
            {t('Video Duration')}
          </div>
          <Select
            value={duration}
            onValueChange={(v) => v !== null && setDuration(v)}
          >
            <SelectTrigger className='h-8 w-[80px] text-xs'>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {supportedDurations(selectedModel).map((s) => (
                <SelectItem key={s} value={s}>
                  {s}s
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className='space-y-0.5'>
          <div className='text-muted-foreground text-xs'>
            {t('Aspect Ratio')}
          </div>
          <Select
            value={ratio}
            onValueChange={(v) => v !== null && setRatio(v)}
          >
            <SelectTrigger className='h-8 w-[90px] text-xs'>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value='16:9'>16:9</SelectItem>
              <SelectItem value='9:16'>9:16</SelectItem>
              <SelectItem value='1:1'>1:1</SelectItem>
              <SelectItem value='4:3'>4:3</SelectItem>
              <SelectItem value='3:4'>3:4</SelectItem>
              {isSeedanceModel(selectedModel) && (
                <>
                  <SelectItem value='9:21'>9:21</SelectItem>
                  <SelectItem value='21:9'>21:9</SelectItem>
                </>
              )}
            </SelectContent>
          </Select>
        </div>
        <div className='space-y-0.5'>
          <div className='text-muted-foreground text-xs'>{t('Resolution')}</div>
          <Select
            value={resolution}
            onValueChange={(v) => v !== null && setResolution(v)}
          >
            <SelectTrigger className='h-8 w-[90px] text-xs'>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {supportedResolutions(selectedModel).map((r) => (
                <SelectItem key={r.value} value={r.value}>
                  {r.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <Button
        onClick={handleGenerate}
        disabled={loading || !selectedModel || !prompt.trim()}
        className='w-full'
      >
        {loading ? t('Submitting...') : t('Generate video')}
      </Button>
      {error && <p className='text-destructive text-sm'>{error}</p>}

      <div className='text-muted-foreground flex gap-2 rounded-md border border-dashed p-3 text-xs leading-5'>
        <HugeiconsIcon
          aria-hidden='true'
          className='mt-0.5 shrink-0'
          icon={InformationCircleIcon}
          strokeWidth={2}
        />
        <p>
          {t(
            'Task history is stored only in this browser. Switching browsers or clearing browser data cannot restore it, and video links may expire, so download completed videos promptly. Video generation can take several minutes; failed tasks automatically refund reserved quota.'
          )}
        </p>
      </div>

      {tasks.length > 0 && (
        <div className='space-y-3'>
          <div className='flex items-center justify-between gap-3'>
            <div className='text-foreground/80 text-sm font-semibold'>
              {t('Tasks')}
            </div>
            <TooltipProvider>
              <Tooltip>
                <TooltipTrigger
                  render={
                    <Button
                      aria-label={t('Clear all tasks')}
                      onClick={() => setClearDialogOpen(true)}
                      size='icon-sm'
                      variant='ghost'
                    >
                      <HugeiconsIcon icon={Delete02Icon} strokeWidth={2} />
                    </Button>
                  }
                />
                <TooltipContent>{t('Clear all tasks')}</TooltipContent>
              </Tooltip>
            </TooltipProvider>
          </div>
          {tasks.map((task) => (
            <VideoTaskCard
              key={task.taskId}
              onRemove={() => handleRemoveTask(task.taskId)}
              task={task}
            />
          ))}
        </div>
      )}
      <ConfirmDialog
        confirmText={t('Clear all')}
        desc={t(
          'This removes all video task records from this browser. It does not cancel tasks that are still running on the server.'
        )}
        destructive
        handleConfirm={handleClearTasks}
        onOpenChange={setClearDialogOpen}
        open={clearDialogOpen}
        title={t('Clear all video tasks?')}
      />
    </div>
  )
}

function VideoTaskCard({
  task,
  onRemove,
}: {
  task: PlaygroundVideoTask
  onRemove: () => void
}) {
  const { t } = useTranslation()
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    if (task.status !== 'pending' && task.status !== 'running') return
    const timer = setInterval(() => setNow(Date.now()), 500)
    return () => clearInterval(timer)
  }, [task.status])
  const elapsed = now - task.startMs
  const handleDownload = () => {
    if (!task.videoUrl) return
    void downloadMedia(
      task.videoUrl,
      `${task.model}_${task.prompt.slice(0, 20)}_${Date.now()}.mp4`
    )
  }

  return (
    <div className='space-y-2 rounded-lg border p-3'>
      <div className='flex items-center justify-between gap-2'>
        <div className='flex items-center gap-2'>
          <StatusBadge status={task.status} />
          <span className='text-muted-foreground font-mono text-xs'>
            {task.taskId.slice(0, 10)}...
          </span>
        </div>
        <TooltipProvider>
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  aria-label={t('Delete task record')}
                  onClick={onRemove}
                  size='icon-sm'
                  variant='ghost'
                >
                  <HugeiconsIcon icon={Delete02Icon} strokeWidth={2} />
                </Button>
              }
            />
            <TooltipContent>{t('Delete task record')}</TooltipContent>
          </Tooltip>
        </TooltipProvider>
      </div>
      <p className='line-clamp-2 text-sm break-all'>{task.prompt}</p>
      {task.status !== 'succeeded' && task.status !== 'failed' && (
        <div className='flex items-center gap-2'>
          <Loader2 size={14} className='text-primary animate-spin' />
          <span className='text-muted-foreground text-xs'>
            {task.status === 'pending' ? t('Queued') : t('Generating')} ·{' '}
            {Math.floor(elapsed / 1000)}s
          </span>
        </div>
      )}
      <div className='text-muted-foreground flex flex-wrap gap-x-3 gap-y-1 text-xs'>
        <span>{task.model}</span>
        <span>
          {t('Aspect Ratio')}: {task.params.ratio}
        </span>
        <span>
          {t('Video Duration')}: {task.params.duration}s
        </span>
        <span>
          {t('Resolution')}: {task.params.resolution}
        </span>
      </div>
      {task.status === 'succeeded' && task.videoUrl && (
        <div className='space-y-2'>
          <video
            controls
            className='max-h-72 w-full rounded-md'
            src={task.videoUrl}
          />
          <div className='flex gap-2'>
            <Button
              aria-label={t('Download')}
              variant='ghost'
              size='sm'
              className='h-7 px-2 text-xs'
              onClick={handleDownload}
            >
              <HugeiconsIcon
                data-icon='inline-start'
                icon={Download02Icon}
                strokeWidth={2}
              />
              {t('Download')}
            </Button>
            <Button
              variant='ghost'
              size='sm'
              className='h-7 px-2 text-xs'
              onClick={() => navigator.clipboard?.writeText(task.prompt)}
            >
              {t('Copy prompt')}
            </Button>
          </div>
        </div>
      )}
      {task.status === 'failed' && task.errorMsg && (
        <p className='text-destructive text-xs'>{task.errorMsg}</p>
      )}
    </div>
  )
}
