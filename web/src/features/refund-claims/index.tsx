/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Info,
  Loader2,
  RefreshCw,
  RotateCcw,
  Search,
} from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { CopyButton } from '@/components/copy-button'
import { EmptyState } from '@/components/empty-state'
import { SectionPageLayout } from '@/components/layout'
import { StatusBadge } from '@/components/status-badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useIsAdmin } from '@/hooks/use-admin'
import { useStatus } from '@/hooks/use-status'
import { formatLogQuota, formatTimestampToDate } from '@/lib/format'
import { handleServerError } from '@/lib/handle-server-error'
import {
  DEFAULT_REFUND_CLAIM_DAILY_LIMIT,
  DEFAULT_REFUND_CLAIM_LOOKBACK_DAYS,
  resolveRefundClaimConfig,
} from '@/lib/refund-claims'
import { useAuthStore } from '@/stores/auth-store'
import { useSystemConfigStore } from '@/stores/system-config-store'

import {
  getAllRefundClaims,
  getEligibleRefundClaims,
  getUserRefundClaimsHistory,
  submitRefundClaim,
} from './api'
import type { RefundAnomalyType } from './types'

const ANOMALY_BADGE_META: Record<
  RefundAnomalyType,
  { label: string; variant: 'warning' | 'danger' | 'info' }
> = {
  empty_reply: { label: 'Empty Reply', variant: 'warning' },
  safety_blocked: { label: 'Safety Blocked', variant: 'danger' },
  truncated: { label: 'Truncated Output', variant: 'info' },
}

const ANOMALY_DETAIL_LABELS: Record<string, string> = {
  reasoning_only: 'Reasoning only, no final answer',
  empty_output: 'No visible response content',
  safety_filter: 'Blocked by official safety filter',
  stream_timeout: 'Upstream stream timed out',
  stream_interrupted: 'Upstream stream interrupted',
  stream_error: 'Error occurred during stream',
  stream_incomplete: 'Response ended before completion',
}

export function RefundClaimsPage() {
  const { t } = useTranslation()
  const { status } = useStatus()
  const isAdmin = useIsAdmin()
  const queryClient = useQueryClient()

  const storedRefundClaim = useSystemConfigStore(
    (state) => state.config.refundClaim
  )
  const currentUserGroup = useAuthStore((state) => state.auth.user?.group ?? '')
  const refundClaimConfig = resolveRefundClaimConfig(status, storedRefundClaim)
  const resolvedTitle = refundClaimConfig.tabTitle.trim() || t('Refund Claims')

  const [activeTab, setActiveTab] = useState<'eligible' | 'history' | 'admin'>(
    'eligible'
  )
  const [anomalyFilter, setAnomalyFilter] = useState<string>('')
  const [requestIdInput, setRequestIdInput] = useState('')
  const [appliedRequestId, setAppliedRequestId] = useState('')
  const [adminKeywordInput, setAdminKeywordInput] = useState('')
  const [appliedAdminKeyword, setAppliedAdminKeyword] = useState('')
  const [adminAnomalyFilter, setAdminAnomalyFilter] = useState<string>('')
  const [claimingRequestId, setClaimingRequestId] = useState<string | null>(
    null
  )
  const [guideOpen, setGuideOpen] = useState(true)

  const eligibleQuery = useQuery({
    queryKey: [
      'refund-claims',
      'eligible',
      currentUserGroup,
      anomalyFilter,
      appliedRequestId,
    ],
    queryFn: () =>
      getEligibleRefundClaims({
        anomaly_type: anomalyFilter || undefined,
        request_id: appliedRequestId || undefined,
      }),
    enabled: refundClaimConfig.enabled,
  })

  const historyQuery = useQuery({
    queryKey: ['refund-claims', 'history'],
    queryFn: () => getUserRefundClaimsHistory(1, 50),
    enabled: refundClaimConfig.enabled && activeTab === 'history',
  })

  const adminQuery = useQuery({
    queryKey: [
      'refund-claims',
      'admin',
      appliedAdminKeyword,
      adminAnomalyFilter,
    ],
    queryFn: () =>
      getAllRefundClaims({
        keyword: appliedAdminKeyword || undefined,
        anomaly_type: adminAnomalyFilter || undefined,
        page: 1,
        pageSize: 50,
      }),
    enabled: refundClaimConfig.enabled && isAdmin && activeTab === 'admin',
  })

  const claimMutation = useMutation({
    mutationFn: (requestId: string) => submitRefundClaim(requestId),
    onMutate: (requestId) => {
      setClaimingRequestId(requestId)
    },
    onSuccess: (res) => {
      if (!res.success || !res.data) {
        handleServerError(res, t('Refund claim failed'))
        queryClient.invalidateQueries({
          queryKey: ['refund-claims', 'eligible'],
        })
        return
      }
      toast.success(
        t('Refunded {{amount}} to your wallet', {
          amount: formatLogQuota(res.data.claim.quota_refunded),
        })
      )
      queryClient.invalidateQueries({ queryKey: ['refund-claims'] })
      queryClient.invalidateQueries({ queryKey: ['self'] })
    },
    onError: (err) => {
      handleServerError(err, t('Refund claim failed'))
      queryClient.invalidateQueries({
        queryKey: ['refund-claims', 'eligible'],
      })
    },
    onSettled: () => {
      setClaimingRequestId(null)
    },
  })

  if (!refundClaimConfig.enabled) {
    return (
      <SectionPageLayout>
        <SectionPageLayout.Content>
          <EmptyState
            icon={RotateCcw}
            title={t('Self-service refund claims are not available')}
            description={t(
              'This feature is currently disabled by the administrator.'
            )}
            action={
              <Button
                variant='outline'
                render={
                  <Link to='/usage-logs/$section' params={{ section: 'common' }} />
                }
              >
                {t('Back to Usage Logs')}
              </Button>
            }
          />
        </SectionPageLayout.Content>
      </SectionPageLayout>
    )
  }

  const eligibleData = eligibleQuery.data?.data
  const eligibleItems = eligibleData?.items ?? []
  const isQuotaLoading = eligibleQuery.isLoading && !eligibleData
  const dailyLimit =
    eligibleData?.daily_limit ?? DEFAULT_REFUND_CLAIM_DAILY_LIMIT
  const remainingToday = eligibleData?.remaining_today ?? dailyLimit
  const lookbackDays =
    eligibleData?.lookback_days ?? DEFAULT_REFUND_CLAIM_LOOKBACK_DAYS
  const userGroup = eligibleData?.user_group?.trim() ?? ''
  const groupDailyLimitMatched = Boolean(
    eligibleData?.group_daily_limit_matched && userGroup
  )

  let dailyLimitGuideText: string
  if (isQuotaLoading) {
    dailyLimitGuideText = t(
      'Daily claim allowance depends on your account group; each Request ID can only be refunded once. Client cancellations, max_tokens length cutoffs, and subscription-billed calls are not eligible.'
    )
  } else if (groupDailyLimitMatched) {
    dailyLimitGuideText = t(
      'Current group ({{group}}) allows up to {{limit}} claims per day; each Request ID can only be refunded once. Client cancellations, max_tokens length cutoffs, and subscription-billed calls are not eligible.',
      { group: userGroup, limit: dailyLimit }
    )
  } else {
    dailyLimitGuideText = t(
      'Up to {{limit}} claims per day; each Request ID can only be refunded once. Client cancellations, max_tokens length cutoffs, and subscription-billed calls are not eligible.',
      { limit: dailyLimit }
    )
  }

  const historyItems = historyQuery.data?.data?.items ?? []
  const adminItems = adminQuery.data?.data?.items ?? []

  const handleRefresh = () => {
    if (activeTab === 'eligible') {
      eligibleQuery.refetch()
    } else if (activeTab === 'history') {
      historyQuery.refetch()
    } else {
      adminQuery.refetch()
    }
  }

  const filterButtons: Array<{ value: string; label: string }> = [
    { value: '', label: t('All Anomalies') },
    { value: 'empty_reply', label: t('Empty Reply') },
    { value: 'safety_blocked', label: t('Safety Blocked') },
    { value: 'truncated', label: t('Truncated Output') },
  ]

  return (
    <SectionPageLayout>
      <SectionPageLayout.Title>{resolvedTitle}</SectionPageLayout.Title>
      <SectionPageLayout.Description>
        {t(
          'Automatically scans your wallet-billed requests from the last {{days}} days for empty replies, official safety blocks, and truncated streams.',
          { days: lookbackDays }
        )}
      </SectionPageLayout.Description>
      <SectionPageLayout.Actions>
        <Button
          type='button'
          variant='outline'
          size='sm'
          onClick={handleRefresh}
          disabled={
            eligibleQuery.isFetching ||
            historyQuery.isFetching ||
            adminQuery.isFetching
          }
        >
          <RefreshCw className='size-3.5' aria-hidden='true' />
          {t('Refresh')}
        </Button>
      </SectionPageLayout.Actions>

      <SectionPageLayout.Content>
        <div className='space-y-4'>
          {/* Intro & usage guide card */}
          <div className='bg-muted/30 rounded-xl border px-4 py-3'>
            <div className='flex items-center justify-between gap-2'>
              <div className='flex items-center gap-2 text-sm font-medium'>
                <Info
                  className='text-primary size-4 shrink-0'
                  aria-hidden='true'
                />
                <span>{t('About Self-Service Refund Claims')}</span>
              </div>
              <Button
                type='button'
                variant='ghost'
                size='sm'
                className='h-7 px-2 text-xs'
                onClick={() => setGuideOpen((open) => !open)}
              >
                {guideOpen ? (
                  <>
                    <ChevronUp className='size-3.5' aria-hidden='true' />
                    {t('Hide guide')}
                  </>
                ) : (
                  <>
                    <ChevronDown className='size-3.5' aria-hidden='true' />
                    {t('Show guide')}
                  </>
                )}
              </Button>
            </div>
            {guideOpen && (
              <div className='text-muted-foreground mt-2.5 grid gap-3 border-t pt-2.5 text-xs leading-relaxed sm:grid-cols-2'>
                <div className='space-y-1'>
                  <p className='text-foreground font-medium'>
                    {t('What is this?')}
                  </p>
                  <p>
                    {t(
                      'When an API call is charged from your wallet but returns an empty reply (including reasoning-only output with no final answer), is blocked by official safety moderation, or is cut off mid-stream due to an upstream error, you can claim a refund for that request here.'
                    )}
                  </p>
                </div>
                <div className='space-y-1'>
                  <p className='text-foreground font-medium'>
                    {t('How to use')}
                  </p>
                  <ol className='list-decimal space-y-0.5 pl-4'>
                    <li>
                      {t(
                        'The list below automatically scans your anomalous wallet-billed requests from the last {{days}} days. You can also filter by anomaly type or search by Request ID.',
                        { days: lookbackDays }
                      )}
                    </li>
                    <li>
                      {t(
                        'Click "One-Click Refund" on a matching record to immediately credit the deducted quota back to your wallet.'
                      )}
                    </li>
                    <li>{dailyLimitGuideText}</li>
                  </ol>
                </div>
              </div>
            )}
          </div>

          {/* Daily quota summary bar */}
          <div className='bg-card flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3'>
            <div className='flex flex-wrap items-center gap-3 text-sm'>
              <span className='text-muted-foreground'>
                {t('Remaining claims today')}:
              </span>
              {isQuotaLoading ? (
                <Skeleton className='h-5 w-14 rounded-full' />
              ) : (
                <StatusBadge
                  label={`${remainingToday} / ${dailyLimit}`}
                  variant={remainingToday > 0 ? 'success' : 'warning'}
                  copyable={false}
                />
              )}
              {!isQuotaLoading && groupDailyLimitMatched && (
                <StatusBadge
                  label={t('Group: {{group}}', { group: userGroup })}
                  variant='info'
                  size='sm'
                  copyable={false}
                />
              )}
              <span className='text-muted-foreground text-xs'>
                {t('Wallet-billed requests within the last {{days}} days only', {
                  days: lookbackDays,
                })}
              </span>
            </div>
          </div>

          <Tabs
            value={activeTab}
            onValueChange={(value) =>
              setActiveTab(value as 'eligible' | 'history' | 'admin')
            }
          >
            <TabsList>
              <TabsTrigger value='eligible'>
                {t('Anomalous Requests')}
              </TabsTrigger>
              <TabsTrigger value='history'>{t('Claim History')}</TabsTrigger>
              {isAdmin && (
                <TabsTrigger value='admin'>{t('All User Claims')}</TabsTrigger>
              )}
            </TabsList>

            <TabsContent value='eligible' className='mt-4 space-y-4'>
              {/* Filter + Request ID search bar */}
              <div className='flex flex-wrap items-center justify-between gap-3'>
                <div className='flex flex-wrap items-center gap-1.5'>
                  {filterButtons.map((btn) => (
                    <Button
                      key={btn.value || 'all'}
                      type='button'
                      size='sm'
                      variant={anomalyFilter === btn.value ? 'default' : 'outline'}
                      onClick={() => setAnomalyFilter(btn.value)}
                    >
                      {btn.label}
                    </Button>
                  ))}
                </div>

                <form
                  className='flex w-full items-center gap-2 sm:w-auto'
                  onSubmit={(e) => {
                    e.preventDefault()
                    setAppliedRequestId(requestIdInput.trim())
                  }}
                >
                  <div className='relative min-w-0 flex-1 sm:w-64'>
                    <Search className='text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2' />
                    <Input
                      value={requestIdInput}
                      onChange={(e) => setRequestIdInput(e.target.value)}
                      placeholder={t('Filter by Request ID...')}
                      className='pl-8'
                    />
                  </div>
                  <Button type='submit' variant='outline' size='sm'>
                    {t('Search')}
                  </Button>
                  {appliedRequestId && (
                    <Button
                      type='button'
                      variant='ghost'
                      size='sm'
                      onClick={() => {
                        setRequestIdInput('')
                        setAppliedRequestId('')
                      }}
                    >
                      {t('Clear')}
                    </Button>
                  )}
                </form>
              </div>

              {eligibleQuery.isLoading && (
                <div className='space-y-3'>
                  {[1, 2, 3].map((item) => (
                    <Skeleton key={item} className='h-20 w-full rounded-xl' />
                  ))}
                </div>
              )}

              {!eligibleQuery.isLoading && eligibleItems.length === 0 && (
                <EmptyState
                  icon={CheckCircle2}
                  title={t('No anomalous requests found')}
                  description={t(
                    'No refundable empty replies, safety blocks, or truncated streams were found in the last {{days}} days.',
                    { days: lookbackDays }
                  )}
                />
              )}

              {!eligibleQuery.isLoading && eligibleItems.length > 0 && (
                <div className='space-y-3'>
                  {eligibleItems.map((item) => {
                    const badgeMeta = ANOMALY_BADGE_META[item.anomaly_type] ?? {
                      label: item.anomaly_type,
                      variant: 'warning' as const,
                    }
                    const detailText =
                      ANOMALY_DETAIL_LABELS[item.anomaly_detail] ?? ''
                    const isClaimingThis =
                      claimingRequestId === item.request_id &&
                      claimMutation.isPending
                    const canClaim = !item.claimed && remainingToday > 0

                    return (
                      <div
                        key={item.request_id}
                        className='bg-card flex flex-col justify-between gap-3 rounded-xl border p-4 sm:flex-row sm:items-center'
                      >
                        <div className='min-w-0 flex-1 space-y-1.5'>
                          <div className='flex flex-wrap items-center gap-2'>
                            <span className='font-mono text-sm font-medium'>
                              {item.model_name || '-'}
                            </span>
                            <StatusBadge
                              label={t(badgeMeta.label)}
                              variant={badgeMeta.variant}
                              size='sm'
                              copyable={false}
                            />
                            {detailText && (
                              <span className='text-muted-foreground text-xs'>
                                {t(detailText)}
                              </span>
                            )}
                          </div>
                          <div className='text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1 text-xs'>
                            <span className='inline-flex items-center gap-1 font-mono'>
                              <span>{item.request_id}</span>
                              <CopyButton
                                value={item.request_id}
                                className='size-5'
                                iconClassName='size-3'
                              />
                            </span>
                            <span>{formatTimestampToDate(item.created_at)}</span>
                            <span className='text-foreground font-mono font-medium'>
                              {t('Charged')}: {formatLogQuota(item.quota)}
                            </span>
                          </div>
                        </div>

                        <div className='flex shrink-0 items-center gap-2'>
                          {item.claimed ? (
                            <StatusBadge
                              label={t('Refunded')}
                              variant='success'
                              copyable={false}
                            />
                          ) : (
                            <Button
                              type='button'
                              size='sm'
                              disabled={!canClaim || isClaimingThis}
                              onClick={() =>
                                claimMutation.mutate(item.request_id)
                              }
                            >
                              {isClaimingThis ? (
                                <Loader2 className='size-3.5 animate-spin' />
                              ) : (
                                <RotateCcw className='size-3.5' />
                              )}
                              {t('One-Click Refund')}
                            </Button>
                          )}
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </TabsContent>

            <TabsContent value='history' className='mt-4 space-y-3'>
              {historyQuery.isLoading && (
                <div className='space-y-3'>
                  {[1, 2, 3].map((item) => (
                    <Skeleton key={item} className='h-16 w-full rounded-xl' />
                  ))}
                </div>
              )}
              {!historyQuery.isLoading && historyItems.length === 0 && (
                <EmptyState
                  icon={RotateCcw}
                  title={t('No refund claim history')}
                  description={t(
                    'Your completed self-service refund claims will appear here.'
                  )}
                />
              )}
              {!historyQuery.isLoading &&
                historyItems.map((record) => {
                  const badgeMeta = ANOMALY_BADGE_META[record.anomaly_type] ?? {
                    label: record.anomaly_type,
                    variant: 'warning' as const,
                  }
                  return (
                    <div
                      key={record.id}
                      className='bg-card flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4'
                    >
                      <div className='min-w-0 space-y-1'>
                        <div className='flex flex-wrap items-center gap-2'>
                          <span className='font-mono text-sm font-medium'>
                            {record.model_name || '-'}
                          </span>
                          <StatusBadge
                            label={t(badgeMeta.label)}
                            variant={badgeMeta.variant}
                            size='sm'
                            copyable={false}
                          />
                        </div>
                        <div className='text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1 text-xs'>
                          <span className='font-mono'>{record.request_id}</span>
                          <span>{formatTimestampToDate(record.created_at)}</span>
                        </div>
                      </div>
                      <StatusBadge
                        label={`+${formatLogQuota(record.quota_refunded)}`}
                        variant='success'
                        copyable={false}
                      />
                    </div>
                  )
                })}
            </TabsContent>

            {isAdmin && (
              <TabsContent value='admin' className='mt-4 space-y-4'>
                <div className='flex flex-wrap items-center justify-between gap-3'>
                  <div className='flex flex-wrap items-center gap-1.5'>
                    {filterButtons.map((btn) => (
                      <Button
                        key={btn.value || 'all-admin'}
                        type='button'
                        size='sm'
                        variant={
                          adminAnomalyFilter === btn.value
                            ? 'default'
                            : 'outline'
                        }
                        onClick={() => setAdminAnomalyFilter(btn.value)}
                      >
                        {btn.label}
                      </Button>
                    ))}
                  </div>
                  <form
                    className='flex flex-wrap items-center gap-2'
                    onSubmit={(e) => {
                      e.preventDefault()
                      setAppliedAdminKeyword(adminKeywordInput.trim())
                    }}
                  >
                    <Input
                      value={adminKeywordInput}
                      onChange={(e) => setAdminKeywordInput(e.target.value)}
                      placeholder={t(
                        'Search by username, model, or Request ID...'
                      )}
                      className='max-w-xs'
                    />
                    <Button type='submit' variant='outline' size='sm'>
                      {t('Search')}
                    </Button>
                  </form>
                </div>

                {adminQuery.isLoading && (
                  <div className='space-y-3'>
                    {[1, 2, 3].map((item) => (
                      <Skeleton key={item} className='h-16 w-full rounded-xl' />
                    ))}
                  </div>
                )}

                {!adminQuery.isLoading && adminItems.length === 0 && (
                  <EmptyState
                    icon={RotateCcw}
                    title={t('No refund claim records')}
                    description={t(
                      'Completed self-service refund claims across all users will appear here.'
                    )}
                  />
                )}

                {!adminQuery.isLoading &&
                  adminItems.map((record) => {
                    const badgeMeta = ANOMALY_BADGE_META[
                      record.anomaly_type
                    ] ?? {
                      label: record.anomaly_type,
                      variant: 'warning' as const,
                    }
                    return (
                      <div
                        key={record.id}
                        className='bg-card flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4'
                      >
                        <div className='min-w-0 space-y-1'>
                          <div className='flex flex-wrap items-center gap-2'>
                            <span className='text-sm font-medium'>
                              {record.username || `#${record.user_id}`}
                            </span>
                            <span className='text-muted-foreground font-mono text-xs'>
                              {record.model_name || '-'}
                            </span>
                            <StatusBadge
                              label={t(badgeMeta.label)}
                              variant={badgeMeta.variant}
                              size='sm'
                              copyable={false}
                            />
                          </div>
                          <div className='text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1 text-xs'>
                            <span className='font-mono'>
                              {record.request_id}
                            </span>
                            <span>
                              {formatTimestampToDate(record.created_at)}
                            </span>
                          </div>
                        </div>
                        <StatusBadge
                          label={`+${formatLogQuota(record.quota_refunded)}`}
                          variant='success'
                          copyable={false}
                        />
                      </div>
                    )
                  })}
              </TabsContent>
            )}
          </Tabs>
        </div>
      </SectionPageLayout.Content>
    </SectionPageLayout>
  )
}
