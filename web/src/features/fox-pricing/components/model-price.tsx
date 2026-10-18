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

import {
  ModelPriceCell,
  type ModelPriceCellOptions,
} from '@/features/pricing/components/model-price-cell'
import { DEFAULT_TOKEN_UNIT } from '@/features/pricing/constants'
import {
  hasTaskUsageSchema,
  isDynamicPricingModel,
} from '@/features/pricing/lib/dynamic-price'
import { isTokenBasedModel } from '@/features/pricing/lib/model-helpers'
import { formatPrice, formatRequestPrice } from '@/features/pricing/lib/price'
import type { PricingModel } from '@/features/pricing/types'
import { useSystemConfigStore } from '@/stores/system-config-store'

type ModelPriceProps = {
  model: PricingModel
  options: ModelPriceCellOptions
}

/** Plain ratio or per-request pricing; everything else is dynamic. */
function isSimplePricing(model: PricingModel): boolean {
  return (
    !model.billing_plugin_variants?.length &&
    !isDynamicPricingModel(model) &&
    !hasTaskUsageSchema(model)
  )
}

/**
 * Price block for a model-square row: "Input $3 · Output $15" with the cache
 * price and unit underneath. Dynamic, tiered and task pricing fall back to
 * the upstream price cell, which knows every billing expression.
 */
export function ModelPrice(props: ModelPriceProps) {
  const { t } = useTranslation()
  // Prices follow the site currency; re-render when it changes.
  useSystemConfigStore((state) => state.config.currency)
  const options = props.options
  const tokenUnit = options.tokenUnit ?? DEFAULT_TOKEN_UNIT
  const model = props.model

  if (isSimplePricing(model) && isTokenBasedModel(model)) {
    if (!Number.isFinite(model.model_ratio)) {
      return <ModelPriceCell model={model} options={options} />
    }
    const price = (type: 'input' | 'output' | 'cache') =>
      formatPrice(
        model,
        type,
        tokenUnit,
        options.showRechargePrice,
        options.priceRate,
        options.usdExchangeRate,
        options.selectedGroup
      )
    const unitLabel =
      tokenUnit === 'K' ? t('Per 1K tokens') : t('Per 1M tokens')
    return (
      <div className='min-w-0 text-[13.5px] leading-6 tabular-nums'>
        <p className='flex flex-wrap items-baseline gap-x-2'>
          <span className='whitespace-nowrap'>
            <span className='text-muted-foreground text-[12.5px]'>
              {t('Input')}{' '}
            </span>
            <span className='font-mono'>{price('input')}</span>
          </span>
          <span aria-hidden className='text-fox-line-strong'>
            ·
          </span>
          <span className='whitespace-nowrap'>
            <span className='text-muted-foreground text-[12.5px]'>
              {t('Output')}{' '}
            </span>
            <span className='font-mono'>{price('output')}</span>
          </span>
        </p>
        <p className='text-muted-foreground text-[12px] leading-5'>
          {model.cache_ratio != null && (
            <>
              {t('Cache')} <span className='font-mono'>{price('cache')}</span>
              {' · '}
            </>
          )}
          {unitLabel}
        </p>
      </div>
    )
  }

  if (
    isSimplePricing(model) &&
    !isTokenBasedModel(model) &&
    Number.isFinite(model.model_price)
  ) {
    return (
      <div className='min-w-0 text-[13.5px] leading-6 tabular-nums'>
        <p>
          <span className='font-mono'>
            {formatRequestPrice(
              model,
              options.showRechargePrice,
              options.priceRate,
              options.usdExchangeRate,
              options.selectedGroup
            )}
          </span>
          <span className='text-muted-foreground text-[12.5px]'>
            {' '}
            / {t('request')}
          </span>
        </p>
        <p className='text-muted-foreground text-[12px] leading-5'>
          {t('Fixed price per request, regardless of tokens')}
        </p>
      </div>
    )
  }

  return (
    <ModelPriceCell model={model} options={options} showExpression={false} />
  )
}
