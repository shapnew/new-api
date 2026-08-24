import { Upload } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { api } from '@/lib/api'
import { cn } from '@/lib/utils'

import {
  IMAGE_TEMPLATES,
  assembleTemplatePrompt,
  type ImageGenRecord,
  type StructuredTemplate,
} from '../hooks/use-image-history'
import {
  normalizeImageOutputs,
  type ImageOutputItem,
} from '../lib/image-output'
import type { ModelOption } from '../types'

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
type SizeOption = { value: string; label: string; tier: string }
const IMAGE_SIZES: SizeOption[] = [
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
  onRecord?: (
    record: Omit<ImageGenRecord, 'id' | 'timestamp'>
  ) => ImageGenRecord
  records: ImageGenRecord[]
  onRemoveRecord?: (id: string) => void
  onModelSelect?: (model: string) => void
}

type ImageTask = {
  id: string
  model: string
  prompt: string
  size: string
  quality: string
  n: number
  responseFormat: 'url' | 'b64_json'
  status: 'generating' | 'done' | 'error'
  images: { url: string }[]
  errorMsg: string
  startMs: number
  elapsedMs: number
}

function MetaStrip({
  size,
  quality,
  responseFormat,
  elapsedMs,
}: {
  size: string
  quality: string
  responseFormat?: 'url' | 'b64_json'
  elapsedMs: number
}) {
  return (
    <div className='text-muted-foreground flex flex-wrap gap-x-3 gap-y-1 text-xs'>
      <span>{size}</span>
      <span>{quality}</span>
      {responseFormat && <span>{responseFormat}</span>}
      <span>{(elapsedMs / 1000).toFixed(1)}s</span>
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
        <div className='text-destructive text-sm'>{task.errorMsg}</div>
        <MetaStrip
          size={task.size}
          quality={task.quality}
          responseFormat={task.responseFormat}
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
  return (
    <div className='rounded-lg border p-3'>
      <p className='line-clamp-2 text-sm break-all'>{task.prompt}</p>
      <div className='mt-2'>
        <CalibratedBar elapsedMs={now - task.startMs} status={task.status} />
      </div>
      <MetaStrip
        size={task.size}
        quality={task.quality}
        responseFormat={task.responseFormat}
        elapsedMs={now - task.startMs}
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
  onReuse?: (p: string) => void
  onRemove?: (id: string) => void
}) {
  const { t } = useTranslation()
  return (
    <div className='group overflow-hidden rounded-lg border'>
      {record.images[0] && (
        <div className='aspect-square overflow-hidden'>
          <img
            src={record.images[0].url}
            alt={record.prompt}
            className='h-full w-full object-cover'
            loading='lazy'
          />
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
          elapsedMs={record.elapsedMs}
        />
        <div className='flex gap-2'>
          <Button
            variant='ghost'
            size='sm'
            className='h-7 px-2 text-xs'
            onClick={() =>
              record.images.forEach((img, i) => {
                const a = document.createElement('a')
                a.href = img.url
                a.download = `${record.model}_${record.prompt.slice(0, 30).replaceAll(/[^a-zA-Z0-9]/g, '_')}_${i + 1}.png`
                a.click()
              })
            }
          >
            {t('Download')}
          </Button>
          <Button
            variant='ghost'
            size='sm'
            className='h-7 px-2 text-xs'
            onClick={() => onReuse?.(record.prompt)}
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
  onRecord,
  records,
  onRemoveRecord,
  onModelSelect,
}: Props) {
  const { t } = useTranslation()
  const [selectedModel, setSelectedModel] = useState(models[0]?.value ?? '')
  // 通知父组件当前选中的模型（用于 priceBadge 计算）
  useEffect(() => {
    onModelSelect?.(selectedModel)
  }, [selectedModel, onModelSelect])
  useEffect(() => {
    if (!models.some((model) => model.value === selectedModel)) {
      setSelectedModel(models[0]?.value ?? '')
    }
  }, [models, selectedModel])
  const [prompt, setPrompt] = useState('')
  const [size, setSize] = useState('1024x1024')
  const [n, setN] = useState(1)
  const [quality, setQuality] = useState('low')
  const [responseFormat, setResponseFormat] = useState<'url' | 'b64_json'>('url')
  const [template, setTemplate] = useState<StructuredTemplate | null>(null)
  const [templateValues, setTemplateValues] = useState<Record<string, string>>(
    {}
  )
  const [userEditedPreview, setUserEditedPreview] = useState(false)
  const [tasks, setTasks] = useState<ImageTask[]>([])
  const [loading, setLoading] = useState(false)

  // 参考图（用于 @N 引用）
  const [refImages, setRefImages] = useState<
    { name: string; base64: string }[]
  >([])
  const refInputRef = useRef<HTMLInputElement>(null)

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

  const handleGenerate = useCallback(async () => {
    if (!selectedModel || !effectivePrompt.trim()) return
    setLoading(true)
    const startMs = Date.now()
    const taskPrompt = refContext + effectivePrompt.trim()
    const taskId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
    const task: ImageTask = {
      id: taskId,
      model: selectedModel,
      prompt: taskPrompt,
      size,
      quality,
      n,
      responseFormat,
      status: 'generating',
      images: [],
      errorMsg: '',
      startMs,
      elapsedMs: 0,
    }
    setTasks((prev) => [task, ...prev])

    try {
      const body: Record<string, unknown> = {
        model: selectedModel,
        prompt: taskPrompt,
        n,
        size,
        quality,
        response_format: responseFormat,
      }
      if (refImages.length > 0) {
        body.images = refImages.map((img) => ({ url: img.base64 }))
      }
      const res = await api.post<{ data?: ImageOutputItem[] }>(
        '/pg/images/generations',
        body
      )
      const images = normalizeImageOutputs(res.data?.data ?? [], responseFormat)
      if (images.length === 0) {
        throw new Error(t('The image service returned no images'))
      }
      setTasks((prev) =>
        prev.map((t) =>
          t.id === taskId
            ? {
                ...t,
                status: 'done' as const,
                images,
                elapsedMs: Date.now() - startMs,
              }
            : t
        )
      )
      onRecord?.({
        model: selectedModel,
        prompt: taskPrompt,
        size,
        quality,
        n,
        responseFormat,
        images,
        elapsedMs: Date.now() - startMs,
        source: 'panel',
      })
    } catch (e) {
      setTasks((prev) =>
        prev.map((t) =>
          t.id === taskId
            ? {
                ...t,
                status: 'error' as const,
                errorMsg: e instanceof Error ? e.message : String(e),
                elapsedMs: Date.now() - startMs,
              }
            : t
        )
      )
    } finally {
      setLoading(false)
    }
  }, [
    selectedModel,
    effectivePrompt,
    n,
    size,
    quality,
    responseFormat,
    onRecord,
    refImages,
    refContext,
    t,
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
        {priceBadge && <span className='bg-muted text-muted-foreground rounded-md px-2.5 py-1 text-xs'>{priceBadge}</span>}
        {discountBadge && <span className='bg-green-500/10 text-green-700 dark:text-green-400 rounded-md px-2.5 py-1 text-xs'>{discountBadge}</span>}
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
        <div className='space-y-0.5'>
          <div className='text-muted-foreground text-xs'>{t('Size')}</div>
          <Select value={size} onValueChange={(v) => v !== null && setSize(v)}>
            <SelectTrigger className='h-8 w-[200px] text-xs'>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {(['1K', '2K', '4K'] as const).map((tier) => (
                <SelectGroup key={tier}>
                  <SelectLabel>{`${tier} ${t('tier')}`}</SelectLabel>
                  {IMAGE_SIZES.filter((s) => s.tier === tier).map((s) => (
                    <SelectItem key={s.value} value={s.value}>
                      {s.label}
                    </SelectItem>
                  ))}
                </SelectGroup>
              ))}
            </SelectContent>
          </Select>
        </div>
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
              {[1, 2, 3, 4].map((v) => (
                <SelectItem key={v} value={String(v)}>
                  {v}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <Button
        onClick={handleGenerate}
        disabled={loading || !selectedModel || !effectivePrompt.trim()}
        className='w-full'
      >
        {loading ? t('Generating...') : t('Generate')}
      </Button>

      {/* 任务队列（generating + error） */}
      {tasks.some((t) => t.status !== 'done') && (
        <div className='space-y-2'>
          <div className='text-foreground/80 text-sm font-medium'>
            {t('Tasks')}
          </div>
          {tasks
            .filter((t) => t.status !== 'done')
            .map((task) => (
              <TaskCard
                key={task.id}
                task={task}
                onRemove={() =>
                  setTasks((p) => p.filter((t) => t.id !== task.id))
                }
              />
            ))}
        </div>
      )}

      {/* 历史结果网格（含刚完成的） */}
      {records.length > 0 && (
        <div className='space-y-2'>
          <div className='text-foreground/80 text-sm font-semibold'>
            {t('History')}
          </div>
          <div className='grid grid-cols-2 gap-2 sm:grid-cols-3'>
            {records.map((rec) => (
              <ResultCard
                key={rec.id}
                record={rec}
                onReuse={(p) => {
                  setPrompt(p)
                  setTemplate(null)
                  setUserEditedPreview(true)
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
