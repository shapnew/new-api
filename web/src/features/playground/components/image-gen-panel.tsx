import { Upload } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { cn } from '@/lib/utils'

import {
  IMAGE_TEMPLATES,
  assembleTemplatePrompt,
  type ImageGenRecord,
  type StructuredTemplate,
} from '../hooks/use-image-history'
import {
  DEFAULT_GIF_FRAME_COUNT,
  DEFAULT_GIF_FRAME_DURATION_MS,
  MAX_GIF_FRAME_COUNT,
  MAX_GIF_FRAME_DURATION_MS,
  MIN_GIF_FRAME_COUNT,
  MIN_GIF_FRAME_DURATION_MS,
  NOVELAI_IMAGE_SIZES,
  imageModelFamily,
  imageSizeTiers,
  maxImagesPerRequest,
  resolveGifFrameCount,
  resolveGifFrameDurationMs,
  resolveImageSize,
  supportsImageGifAnimation,
  type ImageOutputFormat,
  type ImageSizeOption,
} from '../lib/image-model-capabilities'
import { imageExtensionFor } from '../lib/image-output'
import {
  DEFAULT_NOVELAI_STRENGTH,
  NOVELAI_STRENGTHS,
  buildImageRequest,
} from '../lib/image-request'
import { downloadMedia } from '../lib/media-download'
import { orderTasksForDisplay } from '../lib/image-task-queue'
import { pickModel } from '../lib/model-mode'
import {
  INTERRUPTED_TASK_MESSAGE,
  MAX_CONCURRENT_IMAGE_TASKS,
  NOT_SENT_TASK_MESSAGE,
  NO_IMAGES_MESSAGE,
  useImageGenerationStore,
  type ImageTask,
} from '../stores/image-generation-store'
import type { GroupOption, ModelOption } from '../types'
import { PanelGroupSelect } from './panel-group-select'

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.addEventListener('load', () => resolve(reader.result as string))
    reader.addEventListener('error', reject)
    reader.readAsDataURL(file)
  })
}

// ─── 校准进度条参数（借鉴 foxapi） ───
const EXPECTED_SEC = 67
const PROGRESS_TICK_MS = 350

function calibratedProgress(elapsedMs: number): number {
  const s = elapsedMs / 1000
  return Math.min(92, 6 + (s / EXPECTED_SEC) * 86)
}

function progressPercentage(status: string, elapsedMs: number): number {
  if (status === 'done') return 100
  if (status === 'error') return 0
  return calibratedProgress(elapsedMs)
}

function progressBarClass(status: string): string {
  if (status === 'error') return 'bg-red-500'
  if (status === 'done') return 'bg-green-500'
  return 'bg-primary'
}

function stageLabel(elapsedMs: number, t: (k: string) => string): string {
  const s = elapsedMs / 1000
  if (s < 8) return t('Composing scene...')
  if (s < 40) return t('AI drawing...')
  return t('Optimizing details...')
}

// ─── 尺寸选项（借鉴 foxapi SIZE_MAP，按分辨率分三档） ───
const IMAGE_SIZES: ImageSizeOption[] = [
  // 1K tier
  { value: '1024x1024', label: '1024×1024 (1:1)', tier: '1K' },
  { value: '1536x1024', label: '1536×1024 (3:2)', tier: '1K' },
  { value: '1024x1536', label: '1024×1536 (2:3)', tier: '1K' },
  { value: '1360x1024', label: '1360×1024 (4:3)', tier: '1K' },
  { value: '1024x1360', label: '1024×1360 (3:4)', tier: '1K' },
  { value: '1792x768', label: '1792×768 (21:9)', tier: '1K' },
  { value: '768x1792', label: '768×1792 (9:21)', tier: '1K' },
  { value: '1280x1024', label: '1280×1024 (5:4)', tier: '1K' },
  { value: '1024x1280', label: '1024×1280 (4:5)', tier: '1K' },
  // 2K tier
  { value: '2048x2048', label: '2048×2048 (1:1)', tier: '2K' },
  { value: '2560x1440', label: '2560×1440 (16:9)', tier: '2K' },
  { value: '1440x2560', label: '1440×2560 (9:16)', tier: '2K' },
  { value: '2304x1536', label: '2304×1536 (3:2)', tier: '2K' },
  { value: '1536x2304', label: '1536×2304 (2:3)', tier: '2K' },
  { value: '2048x1536', label: '2048×1536 (4:3)', tier: '2K' },
  { value: '1536x2048', label: '1536×2048 (3:4)', tier: '2K' },
  { value: '2560x1280', label: '2560×1280 (2:1)', tier: '2K' },
  { value: '1280x2560', label: '1280×2560 (1:2)', tier: '2K' },
  // 4K tier — 用 4K 真实分辨率避免与 2K 重复
  { value: '3840x2160', label: '3840×2160 (16:9)', tier: '4K' },
  { value: '2160x3840', label: '2160×3840 (9:16)', tier: '4K' },
  { value: '3072x2304', label: '3072×2304 (4:3)', tier: '4K' },
  { value: '2304x3072', label: '2304×3072 (3:4)', tier: '4K' },
  { value: '3840x1648', label: '3840×1648 (21:9)', tier: '4K' },
  { value: '1648x3840', label: '1648×3840 (9:21)', tier: '4K' },
]

type Props = {
  models: ModelOption[]
  priceBadge: string
  discountBadge?: string
  records: ImageGenRecord[]
  onRemoveRecord?: (id: string) => void
  onModelSelect?: (model: string) => void
  /** Selected first when the list offers it (e.g. "Try it" in the model square). */
  preferredModel?: string
  /** Playground group (shared with the chat tab); sent with every request. */
  group?: string
  groups?: GroupOption[]
  onGroupChange?: (group: string) => void
}

function MetaStrip(props: {
  size: string
  quality: string
  responseFormat?: 'url' | 'b64_json'
  outputFormat?: ImageOutputFormat
  frameCount?: number
  frameDurationMs?: number
  elapsedMs: number
}) {
  const { t } = useTranslation()
  return (
    <div className='text-muted-foreground flex flex-wrap gap-x-3 gap-y-1 text-xs'>
      {props.size && <span>{props.size}</span>}
      {props.quality && <span>{props.quality}</span>}
      {props.outputFormat && props.outputFormat !== 'png' && (
        <span>{props.outputFormat.toUpperCase()}</span>
      )}
      {props.outputFormat === 'gif' && props.frameCount !== undefined && (
        <span>{t('{{count}} frames', { count: props.frameCount })}</span>
      )}
      {props.outputFormat === 'gif' && props.frameDurationMs !== undefined && (
        <span>{`${props.frameDurationMs}ms`}</span>
      )}
      {props.responseFormat && <span>{props.responseFormat}</span>}
      <span>{(props.elapsedMs / 1000).toFixed(1)}s</span>
    </div>
  )
}

function CalibratedBar({
  elapsedMs,
  status,
}: {
  elapsedMs: number
  status: string
}) {
  const { t } = useTranslation()
  const pct = progressPercentage(status, elapsedMs)
  return (
    <div className='space-y-1'>
      <div className='bg-muted h-1.5 w-full overflow-hidden rounded-full'>
        <div
          className={cn(
            'h-full rounded-full transition-all',
            progressBarClass(status)
          )}
          style={{ width: `${pct}%` }}
        />
      </div>
      {status === 'generating' && (
        <div className='text-muted-foreground text-xs'>
          {stageLabel(elapsedMs, t)} · {Math.floor(elapsedMs / 1000)}s
        </div>
      )}
    </div>
  )
}

const STORE_MESSAGES = new Set([
  INTERRUPTED_TASK_MESSAGE,
  NOT_SENT_TASK_MESSAGE,
  NO_IMAGES_MESSAGE,
])

/** Fixed messages from the store translate; upstream errors show as-is. */
function taskErrorText(message: string, t: (key: string) => string) {
  return STORE_MESSAGES.has(message) ? t(message) : message
}

function TaskCard({
  task,
  onRemove,
}: {
  task: ImageTask
  onRemove?: () => void
}) {
  const { t } = useTranslation()
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    if (task.status !== 'generating') return
    const timer = setInterval(() => setNow(Date.now()), PROGRESS_TICK_MS)
    return () => clearInterval(timer)
  }, [task.status])
  if (task.status === 'error') {
    return (
      <div className='border-destructive/30 rounded-lg border p-3'>
        <p className='text-muted-foreground line-clamp-2 text-xs break-all'>
          {task.prompt}
        </p>
        <div className='text-destructive mt-1 text-sm'>
          {taskErrorText(task.errorMsg, t)}
        </div>
        <MetaStrip
          size={task.size}
          quality={task.quality}
          responseFormat={task.responseFormat}
          outputFormat={task.outputFormat}
          frameCount={task.frameCount}
          frameDurationMs={task.frameDurationMs}
          elapsedMs={now - task.startMs}
        />
        {onRemove && (
          <button
            type='button'
            className='text-muted-foreground hover:text-foreground mt-1 text-xs'
            onClick={onRemove}
          >
            {t('Dismiss')}
          </button>
        )}
      </div>
    )
  }
  if (task.status === 'queued') {
    return (
      <div className='flex items-center gap-2 rounded-lg border border-dashed px-3 py-1.5'>
        <p className='min-w-0 flex-1 truncate text-sm'>{task.prompt}</p>
        <span className='text-muted-foreground shrink-0 text-xs'>
          {t('Queued')}
        </span>
        {onRemove && (
          <Button
            variant='ghost'
            size='sm'
            className='h-7 shrink-0 px-2 text-xs'
            onClick={onRemove}
          >
            {t('Cancel')}
          </Button>
        )}
      </div>
    )
  }
  // The clock may lag one tick behind a task that has just been sent.
  const elapsedMs = Math.max(0, now - task.startMs)
  return (
    <div className='rounded-lg border p-3'>
      <p className='line-clamp-2 text-sm break-all'>{task.prompt}</p>
      <div className='mt-2'>
        <CalibratedBar elapsedMs={elapsedMs} status={task.status} />
      </div>
      <MetaStrip
        size={task.size}
        quality={task.quality}
        responseFormat={task.responseFormat}
        outputFormat={task.outputFormat}
        frameCount={task.frameCount}
        frameDurationMs={task.frameDurationMs}
        elapsedMs={elapsedMs}
      />
    </div>
  )
}

function ResultCard({
  record,
  onReuse,
  onRemove,
}: {
  record: ImageGenRecord
  onReuse?: (rec: ImageGenRecord) => void
  onRemove?: (id: string) => void
}) {
  const { t } = useTranslation()
  const primaryImage = record.images[0]
  const isAnimatedGif =
    primaryImage !== undefined &&
    imageExtensionFor(primaryImage, record.outputFormat) === 'gif'
  return (
    <div className='group overflow-hidden rounded-lg border'>
      {primaryImage && (
        <div className='relative aspect-square overflow-hidden'>
          <img
            src={primaryImage.url}
            alt={record.prompt}
            className='h-full w-full object-cover'
            loading='lazy'
          />
          {isAnimatedGif && (
            <Badge
              variant='secondary'
              className='bg-background/85 absolute top-2 left-2 backdrop-blur-xs'
            >
              GIF
            </Badge>
          )}
        </div>
      )}
      <div className='space-y-1.5 p-2'>
        <p className='text-muted-foreground line-clamp-2 text-xs'>
          {record.prompt}
        </p>
        <MetaStrip
          size={record.size}
          quality={record.quality}
          responseFormat={record.responseFormat}
          outputFormat={record.outputFormat}
          frameCount={record.frameCount}
          frameDurationMs={record.frameDurationMs}
          elapsedMs={record.elapsedMs}
        />
        <div className='flex gap-2'>
          <Button
            variant='ghost'
            size='sm'
            className='h-7 px-2 text-xs'
            onClick={() =>
              record.images.forEach((img, i) => {
                const ext = imageExtensionFor(img, record.outputFormat)
                void downloadMedia(
                  img.url,
                  `${record.model}_${record.prompt.slice(0, 30).replaceAll(/[^a-zA-Z0-9]/g, '_')}_${i + 1}.${ext}`
                )
              })
            }
          >
            {t('Download')}
          </Button>
          <Button
            variant='ghost'
            size='sm'
            className='h-7 px-2 text-xs'
            onClick={() => onReuse?.(record)}
          >
            {t('Reuse')}
          </Button>
          <Button
            variant='ghost'
            size='sm'
            className='h-7 px-2 text-xs'
            onClick={() => navigator.clipboard?.writeText(record.prompt)}
          >
            {t('Copy')}
          </Button>
          {onRemove && (
            <Button
              variant='ghost'
              size='sm'
              className='h-7 px-2 text-xs'
              onClick={() => onRemove(record.id)}
            >
              ×
            </Button>
          )}
        </div>
      </div>
    </div>
  )
}

function TemplateSelector({
  active,
  onSelect,
}: {
  active: StructuredTemplate | null
  onSelect: (t: StructuredTemplate | null) => void
}) {
  return (
    <div className='flex flex-wrap gap-1.5'>
      {IMAGE_TEMPLATES.map((tpl) => (
        <button
          key={tpl.name}
          type='button'
          className={cn(
            'rounded-md border px-2.5 py-1 text-xs font-medium transition-colors',
            active?.name === tpl.name
              ? 'bg-primary text-primary-foreground border-primary'
              : 'bg-muted text-muted-foreground hover:text-foreground border-transparent'
          )}
          onClick={() => onSelect(active?.name === tpl.name ? null : tpl)}
        >
          {tpl.nameZh}
        </button>
      ))}
    </div>
  )
}

export function ImageGenPanel({
  models,
  priceBadge,
  discountBadge,
  records,
  onRemoveRecord,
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
  // 通知父组件当前选中的模型（用于 priceBadge 计算）
  useEffect(() => {
    onModelSelect?.(selectedModel)
  }, [selectedModel, onModelSelect])
  useEffect(() => {
    if (!models.some((model) => model.value === selectedModel)) {
      setSelectedModel(pickModel(models, preferredModel))
    }
  }, [models, selectedModel, preferredModel])
  const [prompt, setPrompt] = useState('')
  const [chosenSize, setSize] = useState('1024x1024')
  const [chosenN, setN] = useState(1)
  const [quality, setQuality] = useState('low')
  const [strength, setStrength] = useState<number>(DEFAULT_NOVELAI_STRENGTH)
  // NovelAI and Gemini native image models have their own size/count limits;
  // the panel keeps the user's choice and derives what it can actually send.
  const modelFamily = imageModelFamily(selectedModel)
  const sizeOptions =
    modelFamily === 'novelai' ? NOVELAI_IMAGE_SIZES : IMAGE_SIZES
  const size = resolveImageSize(chosenSize, sizeOptions)
  const maxN = maxImagesPerRequest(modelFamily)
  // Gemini / Banana draw through chat: the model picks the size and quality.
  const drawsInChat = modelFamily === 'gemini-native'
  const supportsGif = supportsImageGifAnimation(selectedModel)
  const n = Math.min(chosenN, maxN)
  const [responseFormat, setResponseFormat] = useState<'url' | 'b64_json'>(
    'url'
  )
  const [outputFormat, setOutputFormat] = useState<ImageOutputFormat>('png')
  const [frameCountInput, setFrameCountInput] = useState(
    String(DEFAULT_GIF_FRAME_COUNT)
  )
  const [frameDurationInput, setFrameDurationInput] = useState(
    String(DEFAULT_GIF_FRAME_DURATION_MS)
  )
  const [template, setTemplate] = useState<StructuredTemplate | null>(null)
  const [templateValues, setTemplateValues] = useState<Record<string, string>>(
    {}
  )
  const [userEditedPreview, setUserEditedPreview] = useState(false)
  const tasks = useImageGenerationStore((state) => state.tasks)
  const startImageTask = useImageGenerationStore(
    (state) => state.startImageTask
  )
  const removeTask = useImageGenerationStore((state) => state.removeTask)
  const generatingCount = tasks.filter(
    (task) => task.status === 'generating'
  ).length
  const queuedCount = tasks.filter((task) => task.status === 'queued').length
  const orderedTasks = useMemo(() => orderTasksForDisplay(tasks), [tasks])
  const atLimit = generatingCount + queuedCount >= MAX_CONCURRENT_IMAGE_TASKS

  // 参考图（用于 @N 引用）
  const [refImages, setRefImages] = useState<
    { name: string; base64: string }[]
  >([])
  const refInputRef = useRef<HTMLInputElement>(null)

  // NovelAI image-to-image: one reference, fitted to the size by the server.
  const novelaiReference = modelFamily === 'novelai' && refImages.length > 0

  const handleRefUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = [...(e.target.files ?? [])]
    if (files.length === 0) return
    const newImages: { name: string; base64: string }[] = []
    for (const file of files) {
      if (file.size > 5 * 1024 * 1024) continue
      const base64 = await fileToBase64(file)
      newImages.push({ name: file.name, base64 })
    }
    setRefImages((prev) => [...prev, ...newImages].slice(0, 10))
    e.target.value = ''
  }

  const insertRefTag = (index: number) => {
    setPrompt((prev) => (prev ? `${prev} @${index + 1}` : `@${index + 1}`))
  }

  // 构建引用上下文前缀
  const refContext = useMemo(() => {
    if (refImages.length === 0) return ''
    const refs = refImages
      .map((img, i) => `Image ${i + 1} (@${i + 1}): "${img.name}"`)
      .join(', ')
    return `[Reference images: ${refs}]\n`
  }, [refImages])

  const assembledPreview = useMemo(
    () =>
      template ? assembleTemplatePrompt(template, templateValues) : prompt,
    [template, templateValues, prompt]
  )
  const effectivePrompt =
    template && !userEditedPreview ? assembledPreview : prompt

  const handleTemplateFieldChange = useCallback(
    (key: string, value: string) => {
      setTemplateValues((prev) => ({ ...prev, [key]: value }))
      setUserEditedPreview(false)
    },
    []
  )
  const handlePreviewEdit = useCallback((value: string) => {
    setPrompt(value)
    setUserEditedPreview(true)
  }, [])

  const handleGenerate = useCallback(() => {
    if (!selectedModel || !effectivePrompt.trim()) return
    // NovelAI prompts are tags: the reference list would end up in the image.
    const taskPrompt =
      (modelFamily === 'novelai' ? '' : refContext) + effectivePrompt.trim()
    const activeOutputFormat =
      supportsGif && outputFormat !== 'png' ? outputFormat : undefined
    const resolvedFrames =
      activeOutputFormat === 'gif'
        ? resolveGifFrameCount(frameCountInput)
        : undefined
    const resolvedFrameDuration =
      activeOutputFormat === 'gif'
        ? resolveGifFrameDurationMs(frameDurationInput)
        : undefined
    if (resolvedFrames !== undefined) {
      setFrameCountInput(String(resolvedFrames))
    }
    if (resolvedFrameDuration !== undefined) {
      setFrameDurationInput(String(resolvedFrameDuration))
    }
    // The endpoint and format follow the model family (lib/image-request).
    // Without a group the server uses the account's own group.
    const request = buildImageRequest({
      model: selectedModel,
      prompt: taskPrompt,
      n,
      size,
      quality,
      responseFormat,
      references: refImages.map((img) => ({
        name: img.name,
        dataUrl: img.base64,
      })),
      group,
      strength,
      outputFormat: activeOutputFormat,
      frameCount: resolvedFrames,
      frameDurationMs: resolvedFrameDuration,
    })
    // The request runs in the shared store: it keeps going (and its result is
    // saved) when the visitor switches tabs, and the button stays usable for
    // the next image.
    startImageTask({
      model: selectedModel,
      prompt: taskPrompt,
      size: drawsInChat ? '' : size,
      quality: drawsInChat ? '' : quality,
      n,
      responseFormat,
      outputFormat: activeOutputFormat,
      frameCount: resolvedFrames,
      frameDurationMs: resolvedFrameDuration,
      request,
    })
  }, [
    selectedModel,
    effectivePrompt,
    n,
    size,
    quality,
    responseFormat,
    supportsGif,
    outputFormat,
    frameCountInput,
    frameDurationInput,
    refImages,
    refContext,
    startImageTask,
    group,
    drawsInChat,
    modelFamily,
    strength,
  ])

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

      {/* 模板 */}
      <div className='space-y-2'>
        <div className='text-foreground/80 text-xs font-medium'>
          {t('Templates')}
        </div>
        <TemplateSelector active={template} onSelect={setTemplate} />
      </div>

      {/* 模板字段 */}
      {template && (
        <div className='bg-muted/50 space-y-2 rounded-lg border p-3'>
          <div className='grid grid-cols-2 gap-2'>
            {template.fields.map((f) => (
              <div key={f.key} className='space-y-0.5'>
                <label className='text-muted-foreground text-xs'>
                  {f.labelZh}
                </label>
                <input
                  className='border-input bg-background h-8 w-full rounded border px-2 text-sm'
                  placeholder={f.placeholder}
                  value={templateValues[f.key] ?? ''}
                  onChange={(e) =>
                    handleTemplateFieldChange(f.key, e.target.value)
                  }
                />
              </div>
            ))}
          </div>
          <div className='space-y-0.5'>
            <div className='text-muted-foreground text-xs'>
              {t('Assembled prompt')}:
            </div>
            <textarea
              className='border-input bg-background min-h-[60px] w-full rounded border p-2 font-mono text-xs'
              value={assembledPreview}
              onChange={(e) => handlePreviewEdit(e.target.value)}
            />
          </div>
        </div>
      )}

      {/* 参考图 + @N 标签 */}
      <div className='space-y-2'>
        <div className='flex items-center gap-2'>
          <button
            type='button'
            onClick={() => refInputRef.current?.click()}
            className='bg-muted text-muted-foreground hover:text-foreground flex items-center gap-1 rounded-md border px-2 py-1 text-xs'
          >
            <Upload size={12} /> {t('Add reference image')}
          </button>
          <input
            ref={refInputRef}
            type='file'
            accept='image/*'
            multiple
            className='hidden'
            onChange={handleRefUpload}
          />
          {refImages.length > 0 && (
            <span className='text-muted-foreground text-xs'>
              @{refImages.length} {t('images')}
            </span>
          )}
        </div>
        {refImages.length > 0 && (
          <div className='flex flex-wrap gap-2'>
            {refImages.map((img, i) => (
              <div key={img.base64} className='group relative'>
                <button
                  type='button'
                  onClick={() => insertRefTag(i)}
                  className='block'
                  title={t('Click to insert @') + (i + 1)}
                >
                  <img
                    src={img.base64}
                    alt={img.name}
                    className='ring-primary/50 h-16 w-16 rounded-md object-cover ring-2'
                  />
                </button>
                <span className='bg-primary text-primary-foreground absolute -top-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full text-[10px] font-bold'>
                  {i + 1}
                </span>
                <button
                  type='button'
                  className='absolute -right-1 -bottom-1 flex h-4 w-4 items-center justify-center rounded-full bg-red-500 text-[10px] text-white opacity-0 group-hover:opacity-100'
                  onClick={() =>
                    setRefImages((prev) => prev.filter((_, j) => j !== i))
                  }
                >
                  ×
                </button>
                <div className='text-muted-foreground w-16 truncate text-center text-[10px]'>
                  {img.name}
                </div>
              </div>
            ))}
          </div>
        )}
        {novelaiReference && (
          <p className='text-muted-foreground text-xs'>
            {t(
              'NovelAI uses only the first reference image and crops it to the selected size; a higher change strength moves further from it'
            )}
          </p>
        )}
      </div>

      {!template && (
        <textarea
          className='border-input bg-background min-h-[80px] w-full rounded-md border p-3 text-sm'
          placeholder={t('Describe the image you want to generate...')}
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
        />
      )}

      {/* 参数 */}
      <div className='flex flex-wrap gap-3'>
        {drawsInChat ? (
          <p className='text-muted-foreground max-w-[420px] self-end text-xs'>
            {t(
              'Gemini image models choose the size themselves; write the aspect ratio in the prompt if you need one, e.g. 16:9'
            )}
          </p>
        ) : (
          <div className='space-y-0.5'>
            <div className='text-muted-foreground text-xs'>{t('Size')}</div>
            <Select
              value={size}
              onValueChange={(v) => v !== null && setSize(v)}
            >
              <SelectTrigger className='h-8 w-[200px] text-xs'>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {imageSizeTiers(sizeOptions).map((tier) => (
                  <SelectGroup key={tier}>
                    <SelectLabel>{`${tier} ${t('tier')}`}</SelectLabel>
                    {sizeOptions
                      .filter((s) => s.tier === tier)
                      .map((s) => (
                        <SelectItem key={s.value} value={s.value}>
                          {s.label}
                        </SelectItem>
                      ))}
                  </SelectGroup>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
        {modelFamily === 'generic' && (
          <div className='space-y-0.5'>
            <div className='text-muted-foreground text-xs'>{t('Quality')}</div>
            <Select
              value={quality}
              onValueChange={(v) => v !== null && setQuality(v)}
            >
              <SelectTrigger className='h-8 w-[100px] text-xs'>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value='low'>{t('Fast')}</SelectItem>
                <SelectItem value='medium'>{t('Standard')}</SelectItem>
                <SelectItem value='high'>{t('HD')}</SelectItem>
              </SelectContent>
            </Select>
          </div>
        )}
        {novelaiReference && (
          <div className='space-y-0.5'>
            <div className='text-muted-foreground text-xs'>
              {t('Change strength')}
            </div>
            <Select
              value={String(strength)}
              onValueChange={(v) => v !== null && setStrength(Number(v))}
            >
              <SelectTrigger className='h-8 w-[90px] text-xs'>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {NOVELAI_STRENGTHS.map((value) => (
                  <SelectItem key={value} value={String(value)}>
                    {value}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
        {supportsGif && (
          <div className='space-y-0.5'>
            <div className='text-muted-foreground text-xs'>
              {t('Output format')}
            </div>
            <Select
              value={outputFormat}
              onValueChange={(v) =>
                v !== null && setOutputFormat(v as ImageOutputFormat)
              }
            >
              <SelectTrigger
                aria-label={t('Output format')}
                className='h-8 w-[140px] text-xs'
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value='png'>PNG</SelectItem>
                <SelectItem value='gif'>{t('GIF (Animated)')}</SelectItem>
                <SelectItem value='webp'>WebP</SelectItem>
                <SelectItem value='jpeg'>JPEG</SelectItem>
              </SelectContent>
            </Select>
          </div>
        )}
        {supportsGif && outputFormat === 'gif' && (
          <>
            <div className='space-y-0.5'>
              <label
                htmlFor='playground-gif-frame-count'
                className='text-muted-foreground block text-xs'
              >
                {t('Frames')}
              </label>
              <Input
                id='playground-gif-frame-count'
                type='number'
                min={MIN_GIF_FRAME_COUNT}
                max={MAX_GIF_FRAME_COUNT}
                step={1}
                value={frameCountInput}
                onChange={(e) => setFrameCountInput(e.target.value)}
                onBlur={() =>
                  setFrameCountInput(
                    String(resolveGifFrameCount(frameCountInput))
                  )
                }
                className='h-8 w-[84px] text-xs'
              />
            </div>
            <div className='space-y-0.5'>
              <label
                htmlFor='playground-gif-frame-duration'
                className='text-muted-foreground block text-xs'
              >
                {t('Frame duration (ms)')}
              </label>
              <Input
                id='playground-gif-frame-duration'
                type='number'
                min={MIN_GIF_FRAME_DURATION_MS}
                max={MAX_GIF_FRAME_DURATION_MS}
                step={10}
                value={frameDurationInput}
                onChange={(e) => setFrameDurationInput(e.target.value)}
                onBlur={() =>
                  setFrameDurationInput(
                    String(resolveGifFrameDurationMs(frameDurationInput))
                  )
                }
                className='h-8 w-[124px] text-xs'
              />
            </div>
          </>
        )}
        <div className='space-y-0.5'>
          <div className='text-muted-foreground text-xs'>{t('Format')}</div>
          <Select
            value={responseFormat}
            onValueChange={(v) =>
              v !== null && setResponseFormat(v as 'url' | 'b64_json')
            }
          >
            <SelectTrigger className='h-8 w-[110px] text-xs'>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value='url'>{t('URL')}</SelectItem>
              <SelectItem value='b64_json'>b64_json</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className='space-y-0.5'>
          <div className='text-muted-foreground text-xs'>{t('Count')}</div>
          <Select
            value={String(n)}
            onValueChange={(v) => v !== null && setN(Number(v))}
          >
            <SelectTrigger className='h-8 w-[80px] text-xs'>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {Array.from({ length: maxN }, (_, i) => i + 1).map((v) => (
                <SelectItem key={v} value={String(v)}>
                  {v}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className='space-y-1.5'>
        <Button
          onClick={handleGenerate}
          disabled={atLimit || !selectedModel || !effectivePrompt.trim()}
          className='w-full'
        >
          {t('Generate')}
        </Button>
        {generatingCount + queuedCount > 0 && (
          <p className='text-muted-foreground text-center text-xs'>
            {t('Generating: {{count}}', { count: generatingCount })}
            {queuedCount > 0 &&
              ` · ${t('In queue: {{count}}', { count: queuedCount })}`}
          </p>
        )}
        {atLimit && (
          <p className='text-muted-foreground text-center text-xs'>
            {t('Up to {{count}} images can be generating or queued at once.', {
              count: MAX_CONCURRENT_IMAGE_TASKS,
            })}
          </p>
        )}
      </div>

      {/* 任务队列（queued + generating + error） */}
      {tasks.length > 0 && (
        <div className='space-y-2'>
          <div className='text-foreground/80 text-sm font-medium'>
            {t('Tasks')}
          </div>
          {orderedTasks.map((task) => (
            <TaskCard
              key={task.id}
              task={task}
              onRemove={() => removeTask(task.id)}
            />
          ))}
        </div>
      )}

      {/* 历史结果网格（含刚完成的） */}
      {records.length > 0 && (
        <div className='space-y-2'>
          <div className='flex flex-wrap items-baseline justify-between gap-2'>
            <div className='text-foreground/80 text-sm font-semibold'>
              {t('History')}
            </div>
            <div className='text-muted-foreground text-xs'>
              {t(
                'Kept in this browser for 24 hours, then deleted automatically.'
              )}
            </div>
          </div>
          <div className='grid grid-cols-2 gap-2 sm:grid-cols-3'>
            {records.map((rec) => (
              <ResultCard
                key={rec.id}
                record={rec}
                onReuse={(saved) => {
                  setPrompt(saved.prompt)
                  setTemplate(null)
                  setUserEditedPreview(true)
                  if (saved.outputFormat) {
                    setOutputFormat(saved.outputFormat)
                  }
                  if (saved.frameCount !== undefined) {
                    setFrameCountInput(String(saved.frameCount))
                  }
                  if (saved.frameDurationMs !== undefined) {
                    setFrameDurationInput(String(saved.frameDurationMs))
                  }
                }}
                onRemove={onRemoveRecord}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
