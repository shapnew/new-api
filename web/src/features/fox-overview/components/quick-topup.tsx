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
import { Link, useNavigate } from '@tanstack/react-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { getDiscountLabel } from '@/features/wallet/lib/format'
import { getMinTopupAmount } from '@/features/wallet/lib/payment'
import { getPaymentIcon } from '@/features/wallet/lib/ui'
import type {
  PaymentMethod,
  PresetAmount,
  TopupInfo,
} from '@/features/wallet/types'
import { toIntlLocale } from '@/i18n/languages'
import { formatBillingCurrencyFromUSD } from '@/lib/currency'
import { cn } from '@/lib/utils'

import { pickQuickPresets } from '../lib/quick-topup'

const CHIP_CLASS =
  'border-border bg-card text-foreground hover:bg-muted relative h-11 w-full rounded-md border text-[15px] font-medium aria-pressed:border-fox-clay aria-pressed:bg-fox-clay-soft aria-pressed:text-fox-clay-ink'

interface QuickTopupProps {
  topupInfo: TopupInfo
  presets: PresetAmount[]
}

function methodMinimum(method: PaymentMethod, siteMinimum: number) {
  return Math.max(method.min_topup || 0, siteMinimum)
}

/**
 * Console scheme B quick top-up: a few preset amounts and the site's
 * payment methods. "Top up now" opens the wallet with this choice and its
 * usual confirmation dialog, so payment always runs through the wallet.
 */
export function QuickTopup(props: QuickTopupProps) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const navigate = useNavigate()
  const presets = pickQuickPresets(props.presets)
  const siteMinimum = getMinTopupAmount(props.topupInfo)
  const methods = props.topupInfo.pay_methods ?? []

  const [amount, setAmount] = useState<number | null>(
    () => presets[1]?.value ?? presets[0]?.value ?? null
  )
  const [methodType, setMethodType] = useState<string | null>(
    () => methods[0]?.type ?? null
  )

  const usable = (method: PaymentMethod) =>
    amount !== null && amount >= methodMinimum(method, siteMinimum)
  const selectedMethod =
    methods.find((method) => method.type === methodType && usable(method)) ??
    methods.find(usable) ??
    null

  const topUpNow = () => {
    if (amount === null) {
      void navigate({ to: '/wallet' })
      return
    }
    void navigate({
      to: '/wallet',
      search: {
        topup_amount: amount,
        topup_method: selectedMethod?.type,
      },
    })
  }

  return (
    <div className='mt-5 flex flex-col gap-3'>
      {presets.length > 0 && (
        <div className='grid grid-cols-4 gap-2'>
          <ToggleGroup
            value={amount === null ? [] : [String(amount)]}
            onValueChange={(values) => {
              const next = Number(values[0])
              if (Number.isFinite(next) && next > 0) setAmount(next)
            }}
            spacing={2}
            aria-label={t('Amount')}
            className='col-span-3 grid w-full grid-cols-3 gap-2'
          >
            {presets.map((preset) => (
              <ToggleGroupItem
                key={preset.value}
                value={String(preset.value)}
                className={CHIP_CLASS}
              >
                {formatBillingCurrencyFromUSD(preset.value, {
                  digitsLarge: 0,
                  digitsSmall: 2,
                  abbreviate: false,
                  locale,
                })}
                {preset.discount !== undefined && preset.discount < 1 && (
                  <span className='bg-fox-olive-soft text-fox-olive-ink absolute -top-2 -right-1 rounded-full px-1.5 text-[10.5px] leading-4'>
                    {getDiscountLabel(preset.discount, t)}
                  </span>
                )}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          <Button
            variant='outline'
            className={cn(CHIP_CLASS, 'shadow-none')}
            render={<Link to='/wallet' />}
          >
            {t('Custom')}
          </Button>
        </div>
      )}

      {methods.length > 0 && (
        <ToggleGroup
          value={selectedMethod ? [selectedMethod.type] : []}
          onValueChange={(values) => {
            if (typeof values[0] === 'string') setMethodType(values[0])
          }}
          spacing={2}
          aria-label={t('Payment Method')}
          className='grid w-full grid-cols-2 gap-2'
        >
          {methods.map((method) => {
            const minimum = methodMinimum(method, siteMinimum)
            const disabled = !usable(method)
            return (
              <ToggleGroupItem
                key={method.type}
                value={method.type}
                disabled={disabled}
                title={
                  disabled
                    ? t('Minimum topup amount: {{amount}}', { amount: minimum })
                    : undefined
                }
                className={cn(CHIP_CLASS, 'h-12 justify-center gap-2 px-3')}
              >
                {getPaymentIcon(
                  method.type,
                  'size-5',
                  method.icon,
                  method.name
                )}
                <span className='truncate'>{t(method.name)}</span>
              </ToggleGroupItem>
            )
          })}
        </ToggleGroup>
      )}

      <Button
        size='lg'
        className='h-12 rounded-md text-[15px]'
        onClick={topUpNow}
      >
        {t('Top up now')}
      </Button>
    </div>
  )
}

export function QuickTopupSkeleton() {
  return (
    <div className='mt-5 flex flex-col gap-3' aria-hidden='true'>
      <div className='grid grid-cols-4 gap-2'>
        {['a', 'b', 'c', 'd'].map((key) => (
          <Skeleton key={key} className='h-11 rounded-md' />
        ))}
      </div>
      <div className='grid grid-cols-2 gap-2'>
        <Skeleton className='h-12 rounded-md' />
        <Skeleton className='h-12 rounded-md' />
      </div>
      <Skeleton className='h-12 rounded-md' />
    </div>
  )
}
