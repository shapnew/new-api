import { useState, useEffect, useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import { formatQuota } from '@/lib/format'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { getCommissionStats } from '../api'
import type { CommissionStatsResponse, CommissionPeriod } from '../types'

interface CommissionStatsPanelProps {
  maxLevel?: number
}

export function CommissionStatsPanel({ maxLevel = 3 }: CommissionStatsPanelProps) {
  const { t } = useTranslation()
  const [stats, setStats] = useState<CommissionStatsResponse | null>(null)
  const [period, setPeriod] = useState<CommissionPeriod>('all')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const fetchStats = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await getCommissionStats(period)
      if (res.success && res.data) {
        setStats(res.data)
      } else {
        setError(res.message || t('Failed to load statistics'))
      }
    } catch (err) {
      setError(t('Failed to load statistics'))
    } finally {
      setLoading(false)
    }
  }, [period, t])

  useEffect(() => { fetchStats() }, [fetchStats])

  const levelEntries = [
    { key: 'level1' as const, level: 1 },
    { key: 'level2' as const, level: 2 },
    { key: 'level3' as const, level: 3 },
  ].filter((e) => e.level <= maxLevel)

  return (
    <Card className='bg-muted/20 py-0'>
      <CardHeader className='flex flex-row items-center justify-between p-4 sm:p-5'>
        <CardTitle className='text-sm font-semibold'>{t('Commission Statistics')}</CardTitle>
        <Select value={period} onValueChange={(v) => setPeriod(v as CommissionPeriod)}>
          <SelectTrigger className='h-8 w-28 text-xs'><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value='all'>{t('All')}</SelectItem>
            <SelectItem value='daily'>{t('Today')}</SelectItem>
            <SelectItem value='weekly'>{t('This Week')}</SelectItem>
            <SelectItem value='monthly'>{t('This Month')}</SelectItem>
          </SelectContent>
        </Select>
      </CardHeader>
      <CardContent className='p-4 pt-0 sm:p-5 sm:pt-0'>
        {loading ? (
          <div className='space-y-3'>{Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className='h-16 rounded-lg' />)}</div>
        ) : error ? (
          <div className='bg-destructive/10 border-destructive/30 flex items-center justify-center rounded-lg border p-4'>
            <span className='text-destructive text-xs'>{error}</span>
          </div>
        ) : (
          <div className='space-y-2'>
            {levelEntries.map(({ key, level }) => {
              const lv = stats?.stats?.[key]
              return (
                <div key={level} className='bg-background flex items-center justify-between rounded-lg border px-3 py-2.5'>
                  <div className='flex items-center gap-2'>
                    <Badge variant='outline' className='text-xs'>L{level}</Badge>
                    <span className='text-muted-foreground text-xs'>{t('Invites')}: {lv?.count ?? 0}</span>
                  </div>
                  <span className='text-xs font-semibold tabular-nums'>{t('Commission')}: {formatQuota(lv?.total_commission ?? 0)}</span>
                </div>
              )
            })}
          </div>
        )}
      </CardContent>
    </Card>
  )
}
