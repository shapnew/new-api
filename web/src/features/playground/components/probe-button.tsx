import { Activity, Loader2, X } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { api } from '@/lib/api'

type ProbeResult = {
  success: boolean
  route_only: boolean
  upstream_ok: boolean
  charged_quota: number
  probe_type: string
  latency_ms: number
  channel_id: number
  channel_name: string
  error_msg: string
  status_code: number
}

type Props = { model: string }

export function ProbeButton({ model }: Props) {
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
      const res = await api.post<{ data: ProbeResult }>('/pg/models/probe', {
        model,
      })
      setResult(res.data.data)
    } catch (e) {
      setResult({
        success: false,
        route_only: true,
        upstream_ok: false,
        charged_quota: 0,
        probe_type: 'route',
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
        className='h-8 gap-1 px-2 text-xs'
      >
        {loading ? (
          <Loader2 size={13} className='animate-spin' />
        ) : (
          <Activity size={13} />
        )}
        <span>{t('Probe')}</span>
      </Button>
      {showPopup && result && (
        <div className='bg-popover absolute top-full right-0 z-50 mt-1 w-72 rounded-lg border p-3 shadow-md'>
          <div className='mb-2 flex items-center justify-between'>
            <span className='text-sm font-semibold'>{t('Probe result')}</span>
            <Button
              aria-label={t('Close')}
              className='size-6'
              onClick={() => setShowPopup(false)}
              size='icon-sm'
              variant='ghost'
            >
              <X aria-hidden='true' size={14} />
            </Button>
          </div>
          <div className='space-y-1.5 text-sm'>
            <div className='flex items-center gap-2'>
              {result.success ? (
                <span className='text-green-600 dark:text-green-500'>●</span>
              ) : (
                <span className='text-red-500'>●</span>
              )}
              <span
                className={
                  result.success
                    ? 'text-green-600 dark:text-green-500'
                    : 'text-red-500'
                }
              >
                {result.success ? t('Route available') : t('Failed')}
              </span>
            </div>
            {result.success && (
              <div className='text-muted-foreground text-xs'>
                {t('Route-only probe; no upstream request or charge was made.')}
                <br />
                {result.latency_ms}ms
                {result.channel_name ? ` · ${result.channel_name}` : ''}
              </div>
            )}
            {!result.success && result.error_msg && (
              <div className='text-destructive text-xs break-all'>
                {result.error_msg}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
