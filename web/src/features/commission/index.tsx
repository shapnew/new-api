import { useState, useEffect, useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { SectionPageLayout } from '@/components/layout'
import { getSelf } from '@/lib/api'
import { useSystemConfigStore } from '@/stores/system-config-store'

import { generateAffiliateLink } from '../wallet/lib'
import { getCommissionInfo, transferCommission } from './api'
import { CommissionLogsTable } from './components/commission-logs-table'
import { CommissionOverviewCard } from './components/commission-overview-card'
import { CommissionStatsPanel } from './components/commission-stats-panel'
import { CommissionTransferDialog } from './components/commission-transfer-dialog'
import type { CommissionInfo } from './types'

export function Commission() {
  const { t } = useTranslation()
  const maxLevel = useSystemConfigStore(
    (state) => state.config.commissionMaxLevel ?? 3
  )
  const [info, setInfo] = useState<CommissionInfo | null>(null)
  const [loading, setLoading] = useState(true)
  const [transferOpen, setTransferOpen] = useState(false)
  const [transferring, setTransferring] = useState(false)
  const [affiliateLink, setAffiliateLink] = useState('')

  const fetchInfo = useCallback(async () => {
    try {
      setLoading(true)
      const res = await getCommissionInfo()
      if (res.success && res.data) {
        setInfo(res.data)
        if (res.data.aff_code) {
          setAffiliateLink(generateAffiliateLink(res.data.aff_code))
        }
      }
    } catch {
      /* handled */
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchInfo()
  }, [fetchInfo])

  const handleTransfer = async (amount: number): Promise<boolean> => {
    try {
      setTransferring(true)
      const res = await transferCommission({ amount })
      if (res.success) {
        toast.success(res.message || t('Transfer successful'))
        await getSelf()
        await fetchInfo()
        return true
      }
      toast.error(res.message || t('Transfer failed'))
      return false
    } catch {
      toast.error(t('Transfer failed'))
      return false
    } finally {
      setTransferring(false)
    }
  }

  return (
    <>
      <SectionPageLayout>
        <SectionPageLayout.Title>
          {t('Commission Center')}
        </SectionPageLayout.Title>
        <SectionPageLayout.Content>
          <div className='mx-auto flex w-full max-w-7xl flex-col gap-4 sm:gap-5'>
            <CommissionOverviewCard
              info={info}
              affiliateLink={affiliateLink}
              loading={loading}
              onTransfer={() => setTransferOpen(true)}
            />
            <div className='grid gap-4 xl:grid-cols-[minmax(0,1.4fr)_minmax(320px,0.6fr)] xl:items-start'>
              <CommissionLogsTable />
              <CommissionStatsPanel maxLevel={maxLevel} />
            </div>
          </div>
        </SectionPageLayout.Content>
      </SectionPageLayout>
      <CommissionTransferDialog
        open={transferOpen}
        onOpenChange={setTransferOpen}
        onConfirm={handleTransfer}
        availableQuota={info?.aff_quota ?? 0}
        quotaPerUnit={info?.quota_per_unit ?? 1}
        transferring={transferring}
      />
    </>
  )
}
