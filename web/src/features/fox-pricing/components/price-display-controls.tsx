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
import { useTranslation } from 'react-i18next'

import { FoxSegmented } from '@/components/fox/fox-segmented'
import type { TokenUnit } from '@/features/pricing/types'

type PriceMode = 'standard' | 'recharge'

type PriceDisplayControlsProps = {
  showRechargePrice: boolean
  onRechargePriceChange: (value: boolean) => void
  tokenUnit: TokenUnit
  onTokenUnitChange: (value: TokenUnit) => void
}

/** Header switches: standard or recharge price, per 1M or per 1K tokens. */
export function PriceDisplayControls(props: PriceDisplayControlsProps) {
  const { t } = useTranslation()
  return (
    <div className='flex flex-wrap items-center gap-2'>
      <FoxSegmented<PriceMode>
        aria-label={t('Price display mode')}
        size='sm'
        value={props.showRechargePrice ? 'recharge' : 'standard'}
        onValueChange={(mode) =>
          props.onRechargePriceChange(mode === 'recharge')
        }
        options={[
          { value: 'standard', label: t('Standard price') },
          {
            value: 'recharge',
            label: t('Recharge price'),
            title: t(
              "What you actually pay when topping up, converted at this site's top-up rate"
            ),
          },
        ]}
      />
      <FoxSegmented<TokenUnit>
        aria-label={t('Token unit')}
        size='sm'
        value={props.tokenUnit}
        onValueChange={props.onTokenUnitChange}
        options={[
          { value: 'M', label: t('Per 1M tokens') },
          { value: 'K', label: t('Per 1K tokens') },
        ]}
      />
    </div>
  )
}
