import { useState, useEffect, useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import { formatQuota } from '@/lib/format'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { getCommissionLogs } from '../api'
import type { CommissionLog } from '../types'

const PAGE_SIZE = 20

export function CommissionLogsTable() {
  const { t } = useTranslation()
  const [logs, setLogs] = useState<CommissionLog[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [statusFilter, setStatusFilter] = useState<string>('all')
  const [loading, setLoading] = useState(true)

  const fetchLogs = useCallback(async () => {
    setLoading(true)
    try {
      const params: Record<string, unknown> = { page, limit: PAGE_SIZE }
      if (statusFilter !== 'all') params.status = statusFilter
      const res = await getCommissionLogs(params as never)
      if (res.success && res.data) {
        setLogs(res.data.items)
        setTotal(res.data.total)
      }
    } catch {
      /* handled */
    } finally {
      setLoading(false)
    }
  }, [page, statusFilter])

  useEffect(() => {
    fetchLogs()
  }, [fetchLogs])

  const totalPages = Math.ceil(total / PAGE_SIZE)

  const statusBadge = (status: string) => {
    const map: Record<string, { label: string; cls: string }> = {
      pending: { label: t('Pending Settlement'), cls: 'bg-amber-500/10 text-amber-500' },
      settled: {
        label: t('Settled'),
        cls: 'bg-emerald-500/10 text-emerald-500',
      },
      refunded: { label: t('Refunded'), cls: 'bg-red-500/10 text-red-500' },
    }
    const cfg = map[status] || { label: status, cls: '' }
    return (
      <Badge variant="secondary" className={cfg.cls}>
        {cfg.label}
      </Badge>
    )
  }

  // P1-14: Handle both Unix timestamp (number) and RFC3339 string
  const formatDate = (ts: number | string) => {
    if (!ts) return '-'
    const date = typeof ts === 'number' ? new Date(ts * 1000) : new Date(ts)
    return date.toLocaleString()
  }

  return (
    <Card className="bg-muted/20 py-0">
      <CardHeader className="flex flex-row items-center justify-between p-4 sm:p-5">
        <CardTitle className="text-sm font-semibold">
          {t('Commission Details')}
        </CardTitle>
        <Select
          value={statusFilter}
          onValueChange={(v) => {
            setStatusFilter(v)
            setPage(1)
          }}
        >
          <SelectTrigger className="h-8 w-28 text-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t('All')}</SelectItem>
            <SelectItem value="pending">{t('Pending Settlement')}</SelectItem>
            <SelectItem value="settled">{t('Settled')}</SelectItem>
            <SelectItem value="refunded">{t('Refunded')}</SelectItem>
          </SelectContent>
        </Select>
      </CardHeader>
      <CardContent className="p-0">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t('Consumer')}</TableHead>
                <TableHead>{t('Level')}</TableHead>
                <TableHead>{t('Model')}</TableHead>
                <TableHead className="text-right">{t('Consumption Amount')}</TableHead>
                <TableHead className="text-right">{t('Rate')}</TableHead>
                <TableHead className="text-right">{t('Commission')}</TableHead>
                <TableHead>{t('Status')}</TableHead>
                <TableHead>{t('Time')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading
                ? Array.from({ length: 5 }).map((_, i) => (
                    <TableRow key={i}>
                      {Array.from({ length: 8 }).map((_, j) => (
                        <TableCell key={j}>
                          <Skeleton className="h-4 w-16" />
                        </TableCell>
                      ))}
                    </TableRow>
                  ))
                : logs.length === 0
                  ? (
                    <TableRow>
                      <TableCell
                        colSpan={8}
                        className="text-muted-foreground py-8 text-center text-sm"
                      >
                        {t('No commission records yet')}
                      </TableCell>
                    </TableRow>
                    )
                  : (
                      logs.map((log) => (
                        <TableRow key={log.id}>
                          <TableCell className="font-mono text-xs">
                            {log.username}
                          </TableCell>
                          <TableCell>
                            <Badge variant="outline" className="text-xs">
                              L{log.level}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-xs">
                            {log.model_name}
                          </TableCell>
                          <TableCell className="text-right font-mono text-xs tabular-nums">
                            {formatQuota(log.consumption_quota)}
                          </TableCell>
                          <TableCell className="text-right text-xs tabular-nums">
                            {(log.commission_rate * 100).toFixed(1)}%
                          </TableCell>
                          <TableCell className="text-right font-mono text-xs font-medium tabular-nums">
                            {formatQuota(log.commission_quota)}
                          </TableCell>
                          <TableCell>{statusBadge(log.status)}</TableCell>
                          <TableCell className="text-muted-foreground text-xs">
                            {formatDate(log.created_at)}
                          </TableCell>
                        </TableRow>
                      ))
                    )}
            </TableBody>
          </Table>
        </div>
        {totalPages > 1 && (
          <div className="flex items-center justify-between border-t px-4 py-3">
            <span className="text-muted-foreground text-xs">
              {t('Total {{count}} records', { count: total })}
            </span>
            <div className="flex items-center gap-1">
              <Button
                variant="outline"
                size="sm"
                className="h-7 px-2 text-xs"
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
              >
                {t('Previous Page')}
              </Button>
              <span className="px-2 text-xs tabular-nums">
                {page}/{totalPages}
              </span>
              <Button
                variant="outline"
                size="sm"
                className="h-7 px-2 text-xs"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => p + 1)}
              >
                {t('Next Page')}
              </Button>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
