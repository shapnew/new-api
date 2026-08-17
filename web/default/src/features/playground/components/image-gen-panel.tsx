import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '@/lib/api'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import type { PricingModel } from '@/features/pricing/types'
import type { ModelOption } from '../types'
import type { ImageGenRecord } from '../hooks/use-image-history'
import { IMAGE_TEMPLATES, assembleTemplatePrompt, type StructuredTemplate } from '../hooks/use-image-history'

// ─── 校准进度条参数（借鉴 foxapi：无真实进度时用时间曲线） ───
const EXPECTED_SEC = 67
const PROGRESS_TICK_MS = 350

function calibratedProgress(elapsedMs: number): number {
  const s = elapsedMs / 1000
  return Math.min(92, 6 + (s / EXPECTED_SEC) * 86)
}

function stageLabel(elapsedMs: number, t: (k: string) => string): string {
  const s = elapsedMs / 1000
  if (s < 8) return t('Composing scene...')
  if (s < 40) return t('AI drawing...')
  return t('Optimizing details...')
}

type Props = {
  models: ModelOption[]
  model: string
  onModelChange: (v: string) => void
  group: string
  priceBadge: string
  pricing?: PricingModel
  /** 由父组件传入，用于在图片 tab 中添加结果到共享历史 */
  onRecord?: (record: Omit<ImageGenRecord, 'id' | 'timestamp'>) => ImageGenRecord
  /** 图片 tab 的历史记录（由 useImageHistory 提供） */
  records: ImageGenRecord[]
  onRemoveRecord?: (id: string) => void
}

type TaskStatus = 'generating' | 'done' | 'error'
type ImageTask = {
  id: string
  model: string
  prompt: string
  size: string
  quality: string
  n: number
  status: TaskStatus
  images: { url: string }[]
  errorMsg: string
  startMs: number
  elapsedMs: number
}

// ─── 参数元数据条 ───
function MetaStrip({ model, size, quality, elapsedMs }: { model: string; size: string; quality: string; elapsedMs: number }) {
  return (
    <div className='text-muted-foreground flex flex-wrap gap-x-3 gap-y-1 text-xs'>
      <span>{model}</span>
      <span>{size}</span>
      <span>{quality}</span>
      <span>{(elapsedMs / 1000).toFixed(1)}s</span>
    </div>
  )
}

// ─── 校准进度条 ───
function CalibratedBar({ elapsedMs, status }: { elapsedMs: number; status: TaskStatus }) {
  const { t } = useTranslation()
  const pct = status === 'done' ? 100 : status === 'error' ? 0 : calibratedProgress(elapsedMs)
  return (
    <div className='space-y-1'>
      <div className='bg-muted h-1.5 w-full overflow-hidden rounded-full'>
        <div
          className={cn(
            'h-full rounded-full transition-all',
            status === 'error' ? 'bg-red-500' : status === 'done' ? 'bg-green-500' : 'bg-primary'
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

// ─── 任务卡 ───
function TaskCard({ task, onRemove }: { task: ImageTask; onRemove?: () => void }) {
  const { t } = useTranslation()
  const [now, setNow] = useState(Date.now())

  useEffect(() => {
    if (task.status !== 'generating') return
    const timer = setInterval(() => setNow(Date.now()), PROGRESS_TICK_MS)
    return () => clearInterval(timer)
  }, [task.status])

  const elapsed = now - task.startMs

  if (task.status === 'error') {
    return (
      <div className='border-destructive/30 rounded-lg border p-3'>
        <div className='text-destructive text-sm'>{task.errorMsg}</div>
        <MetaStrip model={task.model} size={task.size} quality={task.quality} elapsedMs={elapsed} />
        {onRemove && (
          <button type='button' className='text-muted-foreground mt-1 text-xs hover:text-foreground' onClick={onRemove}>{t('Dismiss')}</button>
        )}
      </div>
    )
  }

  return (
    <div className='rounded-lg border p-3'>
      <p className='text-sm break-all line-clamp-2'>{task.prompt}</p>
      <div className='mt-2'>
        <CalibratedBar elapsedMs={elapsed} status={task.status} />
      </div>
      <MetaStrip model={task.model} size={task.size} quality={task.quality} elapsedMs={elapsed} />
    </div>
  )
}

// ─── 结果卡片 ───
function ResultCard({ record, onReuse, onRemove }: {
  record: ImageGenRecord
  onReuse?: (prompt: string) => void
  onRemove?: () => void
}) {
  const { t } = useTranslation()

  const handleDownload = () => {
    record.images.forEach((img, i) => {
      const a = document.createElement('a')
      a.href = img.url
      const slug = record.prompt.slice(0, 30).replace(/[^a-zA-Z0-9\u4e00-\u9fff]/g, '_')
      a.download = `${record.model}_${slug}_${i + 1}.png`
      a.click()
    })
  }

  const handleCopyPrompt = () => {
    navigator.clipboard?.writeText(record.prompt)
  }

  return (
    <div className='group overflow-hidden rounded-lg border'>
      {record.images[0] && (
        <div className='aspect-square overflow-hidden'>
          <img src={record.images[0].url} alt={record.prompt} className='h-full w-full object-cover' loading='lazy' />
        </div>
      )}
      <div className='p-2 space-y-1.5'>
        <p className='text-muted-foreground text-xs line-clamp-2'>{record.prompt}</p>
        <MetaStrip model={record.model} size={record.size} quality={record.quality} elapsedMs={record.elapsedMs} />
        <div className='flex gap-2'>
          <Button variant='ghost' size='sm' className='h-7 px-2 text-xs' onClick={handleDownload}>{t('Download')}</Button>
          <Button variant='ghost' size='sm' className='h-7 px-2 text-xs' onClick={() => onReuse?.(record.prompt)}>{t('Reuse')}</Button>
          <Button variant='ghost' size='sm' className='h-7 px-2 text-xs' onClick={handleCopyPrompt}>{t('Copy')}</Button>
          {onRemove && <Button variant='ghost' size='sm' className='h-7 px-2 text-xs' onClick={() => onRemove(record.id)}>×</Button>}
        </div>
      </div>
    </div>
  )
}

// ─── 结构化模板选择器 ───
function TemplateSelector({ active, onSelect }: { active: StructuredTemplate | null; onSelect: (tpl: StructuredTemplate | null) => void }) {
  const { t } = useTranslation()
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

// ─── 主组件 ───
export function ImageGenPanel({ models, model, onModelChange, group, priceBadge, pricing, onRecord, records, onRemoveRecord }: Props) {
  const { t } = useTranslation()
  const [prompt, setPrompt] = useState('')
  const [size, setSize] = useState('1024x1024')
  const [n, setN] = useState(1)
  const [quality, setQuality] = useState('low')
  const [template, setTemplate] = useState<StructuredTemplate | null>(null)
  const [templateValues, setTemplateValues] = useState<Record<string, string>>({})
  const [userEditedPreview, setUserEditedPreview] = useState(false)
  const [tasks, setTasks] = useState<ImageTask[]>([])
  const [loading, setLoading] = useState(false)

  // 模板组装
  const assembledPreview = useMemo(() => {
    if (!template) return prompt
    return assembleTemplatePrompt(template, templateValues)
  }, [template, templateValues, prompt])

  // 提交 prompt
  const effectivePrompt = template && !userEditedPreview ? assembledPreview : prompt

  const handleTemplateFieldChange = useCallback((key: string, value: string) => {
    setTemplateValues((prev) => ({ ...prev, [key]: value }))
    setUserEditedPreview(false)
  }, [])

  const handlePreviewEdit = useCallback((value: string) => {
    setPrompt(value)
    setUserEditedPreview(true)
  }, [])

  const handleGenerate = useCallback(async () => {
    if (!model || !effectivePrompt.trim()) return
    setLoading(true)
    const startMs = Date.now()
    const taskPrompt = effectivePrompt.trim()
    try {
      const body = { model, prompt: taskPrompt, n, size, quality }
      const res = await api.post<{ data?: { url: string }[] }>('/pg/images/generations', body)
      const images = (res.data?.data ?? []) as { url: string }[]
      const elapsedMs = Date.now() - startMs
      // 加入共享历史
      onRecord?.({
        model,
        prompt: taskPrompt,
        size,
        quality,
        n,
        images,
        elapsedMs,
        source: 'panel',
      })
      // 任务完成后不留在队列里（结果进历史网格）
    } catch (e) {
      setTasks((prev) => [
        {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          model,
          prompt: taskPrompt,
          size,
          quality,
          n,
          status: 'error',
          images: [],
          errorMsg: e instanceof Error ? e.message : String(e),
          startMs,
          elapsedMs: Date.now() - startMs,
        },
        ...prev,
      ])
    } finally {
      setLoading(false)
    }
  }, [model, effectivePrompt, n, size, quality, onRecord])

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

      {/* 模板 */}
      <div className='space-y-2'>
        <div className='text-foreground/80 text-xs font-medium'>{t('Templates')}</div>
        <TemplateSelector active={template} onSelect={setTemplate} />
      </div>

      {/* 模板字段 */}
      {template && (
        <div className='bg-muted/50 rounded-lg border p-3 space-y-2'>
          <div className='grid grid-cols-2 gap-2'>
            {template.fields.map((f) => (
              <div key={f.key} className='space-y-0.5'>
                <label className='text-muted-foreground text-xs'>{f.labelZh}</label>
                <input
                  className='border-input bg-background h-8 w-full rounded border px-2 text-sm'
                  placeholder={f.placeholder}
                  value={templateValues[f.key] ?? ''}
                  onChange={(e) => handleTemplateFieldChange(f.key, e.target.value)}
                />
              </div>
            ))}
          </div>
          <div className='space-y-0.5'>
            <div className='text-muted-foreground text-xs'>{t('Assembled prompt')}:</div>
            <textarea
              className='border-input bg-background min-h-[60px] w-full rounded border p-2 font-mono text-xs'
              value={assembledPreview}
              onChange={(e) => handlePreviewEdit(e.target.value)}
            />
          </div>
        </div>
      )}

      {/* Prompt 输入（无模板时显示） */}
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
          <Select value={size} onValueChange={setSize}>
            <SelectTrigger className='h-8 w-[130px] text-xs'><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value='1024x1024'>1024×1024</SelectItem>
              <SelectItem value='1024x1536'>1024×1536</SelectItem>
              <SelectItem value='1536x1024'>1536×1024</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className='space-y-0.5'>
          <div className='text-muted-foreground text-xs'>{t('Quality')}</div>
          <Select value={quality} onValueChange={setQuality}>
            <SelectTrigger className='h-8 w-[100px] text-xs'><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value='low'>{t('Fast')}</SelectItem>
              <SelectItem value='medium'>{t('Standard')}</SelectItem>
              <SelectItem value='high'>{t('HD')}</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className='space-y-0.5'>
          <div className='text-muted-foreground text-xs'>{t('Count')}</div>
          <Select value={String(n)} onValueChange={(v) => setN(Number(v))}>
            <SelectTrigger className='h-8 w-[80px] text-xs'><SelectValue /></SelectTrigger>
            <SelectContent>
              {[1, 2, 3, 4].map((v) => <SelectItem key={v} value={String(v)}>{v}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* 生成按钮 */}
      <Button onClick={handleGenerate} disabled={loading || !model || !effectivePrompt.trim()} className='w-full'>
        {loading ? t('Generating...') : t('Generate')}
      </Button>

      {/* 错误任务队列 */}
      {tasks.filter((t) => t.status === 'error').length > 0 && (
        <div className='space-y-2'>
          <div className='text-destructive text-sm font-medium'>{t('Failed')}</div>
          {tasks.filter((t) => t.status === 'error').map((task) => (
            <TaskCard key={task.id} task={task} onRemove={() => setTasks((p) => p.filter((t) => t.id !== task.id))} />
          ))}
        </div>
      )}

      {/* 历史结果网格 */}
      {records.length > 0 && (
        <div className='space-y-2'>
          <div className='text-foreground/80 text-sm font-semibold'>{t('History')}</div>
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
