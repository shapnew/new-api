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
import { Link } from '@tanstack/react-router'
import { ArrowRight } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { useTopupInfo } from '@/features/wallet/hooks/use-topup-info'
import { toIntlLocale } from '@/i18n/languages'
import { formatQuotaWithCurrency } from '@/lib/currency'
import { cn } from '@/lib/utils'

import type { AccountSnapshot } from '../hooks/use-overview-data'
import { hasQuickTopup } from '../lib/quick-topup'
import { QuickTopup, QuickTopupSkeleton } from './quick-topup'
import { SlotNumber } from './slot-number'

interface BalanceCardProps {
  snapshot: AccountSnapshot
  /** Days the balance lasts at the recent pace; null when unknown. */
  runway: number | null
  className?: string
}

function RunwayText(props: { runway: number | null; quota: number }) {
  const { t } = useTranslation()
  if (props.quota <= 0) {
    return <>{t('Top up first, then you can start calling.')}</>
  }
  if (props.runway === null) {
    return (
      <>
        {t(
          'Once you have some usage, we will estimate how long your balance lasts.'
        )}
      </>
    )
  }
  if (props.runway > 365) {
    return <>{t('At your recent pace, your balance is plenty.')}</>
  }
  if (props.runway < 2) {
    return (
      <>{t('At your recent pace, your balance may run out within two days.')}</>
    )
  }
  return (
    <>
      {t(
        'At your average daily spend over the last 7 days, this lasts about {{days}} days.',
        {
          days: props.runway,
        }
      )}
    </>
  )
}

/**
 * Balance card (console scheme B): the balance in large type, quick top-up
 * with the site's own presets and payment methods, then how long it lasts.
 */
export function BalanceCard(props: BalanceCardProps) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const topup = useTopupInfo()
  const online = hasQuickTopup(topup.topupInfo)
  const redemption = topup.topupInfo?.enable_redemption !== false
  const balance = formatQuotaWithCurrency(props.snapshot.quota, {
    digitsLarge: 2,
    digitsSmall: 4,
    abbreviate: false,
    locale,
  })

  let actions: React.ReactNode = null
  if (topup.loading) {
    actions = <QuickTopupSkeleton />
  } else if (online && topup.topupInfo) {
    actions = (
      <QuickTopup topupInfo={topup.topupInfo} presets={topup.presetAmounts} />
    )
  } else if (redemption) {
    actions = (
      <Button
        size='lg'
        className='mt-5 h-12 rounded-md text-[15px]'
        render={<Link to='/wallet' />}
      >
        {t('Redeem a code')}
      </Button>
    )
  }

  return (
    <section
      aria-label={t('Balance')}
      className={cn(
        'bg-card border-border shadow-fox-soft flex flex-col rounded-[22px] border p-6',
        props.className
      )}
    >
      <div className='flex items-center justify-between gap-3'>
        <h2 className='text-muted-foreground text-[15px]'>{t('Balance')}</h2>
        <Link
          to='/wallet'
          className='text-muted-foreground hover:text-foreground inline-flex items-center gap-1 text-[13px]'
        >
          {t('Wallet & top-up history')}
          <ArrowRight className='size-3.5' aria-hidden='true' />
        </Link>
      </div>
      <div className='font-fox-serif text-fox-clay-ink mt-1 text-[clamp(2.6rem,4.6vw,3.7rem)] leading-tight font-semibold'>
        <SlotNumber value={balance} />
      </div>
      {actions}
      <div className='mt-4 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1'>
        <p className='text-muted-foreground text-[13px]'>
          <RunwayText runway={props.runway} quota={props.snapshot.quota} />
        </p>
        {online && redemption && (
          <Link
            to='/wallet'
            className='text-muted-foreground hover:text-foreground text-[13px] underline-offset-4 hover:underline'
          >
            {t('Redeem a code')}
          </Link>
        )}
      </div>
    </section>
  )
}
