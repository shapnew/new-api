import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '@/lib/api'
import { Button } from '@/components/ui/button'

type ProbeResult = {
  success: boolean
  latency_ms: number
  channel_id: number
  channel_name: string
  error_msg: string
  status_code: number
}

type ProbeButtonProps = {
  model: string
}

export function ProbeButton({ model }: ProbeButtonProps) {
  const { t } = useTranslation()
  const [loading, setLoading] = useState(false)
  const [result, setResult] = useState<ProbeResult | null>(null)
  const [showPopup, setShowPopup] = useState(false)

  const handleProbe = async () => {
    if (!model) return
    setLoading(true)
    setResult(null)
    setShowPopup(true)
    try {
      const res = await api.post<{ data: ProbeResult }>('/pg/models/probe', { model })
      setResult(res.data.data)
    } catch (e) {
      setResult({
        success: false,
        latency_ms: 0,
        channel_id: 0,
        channel_name: '',
        error_msg: e instanceof Error ? e.message : String(e),
        status_code: 0,
      })
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className='relative inline-block'>
      <Button
        variant='ghost'
        size='sm'
        disabled={!model || loading}
        onClick={handleProbe}
        className='text-muted-foreground hover:text-foreground h-8 gap-1 px-2 text-xs'
      >
        <span className={loading ? 'animate-spin' : ''}>{loading ? '⏳' : '🔍'}</span>
        <span>{t('Probe')}</span>
      </Button>

      {showPopup && result && (
        <div className='absolute right-0 top-full z-50 mt-1 w-72 rounded-lg border bg-popover p-3 shadow-md'>
          <div className='mb-2 flex items-center justify-between'>
            <span className='text-sm font-semibold'>{t('Probe result')}</span>
            <button type='button' className='text-muted-foreground hover:text-foreground text-xs' onClick={() => setShowPopup(false)}>✕</button>
          </div>
          <div className='space-y-1.5 text-sm'>
            <div className='flex items-center gap-2'>
              <span>{result.success ? '✅' : '❌'}</span>
              <span className={result.success ? 'text-green-600' : 'text-red-600'}>
                {result.success ? t('Connected') : t('Failed')}
              </span>
            </div>
            {result.success && (
              <>
                <div className='text-muted-foreground text-xs'>Latency: {result.latency_ms}ms</div>
                {result.channel_name && <div className='text-muted-foreground text-xs'>Channel: {result.channel_name}</div>}
              </>
            )}
            {!result.success && result.error_msg && (
              <div className='text-destructive text-xs break-all'>{result.error_msg}</div>
            )}
            {result.status_code > 0 && (
              <div className='text-muted-foreground text-xs'>Status: {result.status_code}</div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
