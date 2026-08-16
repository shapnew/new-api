import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '@/lib/api'
import { Button } from '@/components/ui/button'
import { DetailsPanel } from './details-panel'
import type { PricingModel } from '@/features/pricing/types'
import type { ModelOption } from '../types'

type GeneratedImage = { url: string; index: number }
type GenResult = { images: GeneratedImage[]; model: string; elapsed: number; requestBody: string; responseBody: string; priceBadge: string }

type ImageGenPanelProps = {
  models: ModelGroupOption[]
  model: string
  onModelChange: (model: string) => void
  group: string
  priceBadge: string
  pricing?: PricingModel
}

const SIZES = ['1024x1024', '1024x1536', '1536x1024']
const QUALITIES = ['low', 'medium', 'high']

export function ImageGenPanel({ models, model, onModelChange, group, priceBadge, pricing }: ImageGenPanelProps) {
  const { t } = useTranslation()
  const [prompt, setPrompt] = useState('')
  const [size, setSize] = useState('1024x1024')
  const [n, setN] = useState(1)
  const [quality, setQuality] = useState('low')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState<GenResult | null>(null)

  const handleGenerate = async () => {
    if (!model || !prompt.trim()) return
    setLoading(true)
    setError('')
    setResult(null)
    const start = Date.now()
    try {
      const body = { model, prompt: prompt.trim(), n, size, quality }
      const res = await api.post<{ data?: GeneratedImage[] }>('/pg/images/generations', body)
      const images = (res.data?.data ?? res.data ?? []) as GeneratedImage[]
      setResult({
        images,
        model,
        elapsed: Date.now() - start,
        requestBody: JSON.stringify(body, null, 2),
        responseBody: JSON.stringify(res.data, null, 2),
        priceBadge,
      })
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setLoading(false)
    }
  }

  const handleDownload = (url: string, index: number) => {
    const a = document.createElement('a')
    a.href = url
    a.download = `generated-${model}-${index}.png`
    a.click()
  }

  return (
    <div className='space-y-4'>
      <div className='flex gap-2'>
        <select className='border-input bg-background h-9 rounded-md border px-3 text-sm' value={model} onChange={(e) => onModelChange(e.target.value)}>
          <option value=''>{t('Select model')}</option>
          {models.map((m) => <option key={m.value} value={m.value}>{m.value}</option>)}
        </select>
        {priceBadge && <span className='bg-muted text-muted-foreground flex items-center rounded px-2 py-1 text-xs'>{priceBadge}</span>}
      </div>

      <textarea
        className='border-input bg-background min-h-[80px] w-full rounded-md border p-3 text-sm'
        placeholder={t('Describe the image you want to generate...')}
        value={prompt}
        onChange={(e) => setPrompt(e.target.value)}
      />

      <div className='flex flex-wrap gap-3'>
        <div className='flex flex-col gap-1'>
          <label className='text-muted-foreground text-xs'>{t('Size')}</label>
          <select className='border-input bg-background h-8 rounded border px-2 text-sm' value={size} onChange={(e) => setSize(e.target.value)}>
            {SIZES.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </div>
        <div className='flex flex-col gap-1'>
          <label className='text-muted-foreground text-xs'>{t('Quality')}</label>
          <select className='border-input bg-background h-8 rounded border px-2 text-sm' value={quality} onChange={(e) => setQuality(e.target.value)}>
            {QUALITIES.map((q) => <option key={q} value={q}>{q}</option>)}
          </select>
        </div>
        <div className='flex flex-col gap-1'>
          <label className='text-muted-foreground text-xs'>{t('Count')}</label>
          <select className='border-input bg-background h-8 rounded border px-2 text-sm' value={n} onChange={(e) => setN(Number(e.target.value))}>
            {[1, 2, 3, 4].map((v) => <option key={v} value={v}>{v}</option>)}
          </select>
        </div>
      </div>

      <Button onClick={handleGenerate} disabled={loading || !model || !prompt.trim()} className='w-full'>
        {loading ? t('Generating...') : t('Generate')}
      </Button>
      {error && <p className='text-destructive text-sm'>{error}</p>}

      {result && result.images.length > 0 && (
        <div className='space-y-2'>
          <div className='grid grid-cols-2 gap-2'>
            {result.images.map((img, i) => (
              <div key={i} className='group relative overflow-hidden rounded-lg border'>
                <img src={img.url} alt={`${result.model} #${i}`} className='w-full object-contain' />
                <div className='absolute inset-0 flex items-center justify-center bg-black/0 transition-colors group-hover:bg-black/30'>
                  <Button size='sm' variant='secondary' className='opacity-0 transition-opacity group-hover:opacity-100' onClick={() => handleDownload(img.url, i)}>
                    {t('Download')}
                  </Button>
                </div>
              </div>
            ))}
          </div>
          <DetailsPanel
            items={[
              { label: t('Model'), value: result.model },
              { label: t('Price'), value: result.priceBadge },
              { label: t('Time'), value: `${(result.elapsed / 1000).toFixed(1)}s` },
            ]}
            requestBody={result.requestBody}
            responseBody={result.responseBody}
          />
        </div>
      )}
    </div>
  )
}
