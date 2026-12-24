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
import { memo } from 'react'
import { useTranslation } from 'react-i18next'

import { CopyButton } from '@/components/copy-button'
import { Button } from '@/components/ui/button'
import { ModelBillingModeBadge } from '@/features/pricing/components/model-billing-mode-badge'
import type { ModelPerfBadgeData } from '@/features/pricing/components/model-perf-badge'
import type { ModelPriceCellOptions } from '@/features/pricing/components/model-price-cell'
import { getEndpointTypeLabels } from '@/features/pricing/constants'
import { parseTags } from '@/features/pricing/lib/filters'
import type { PricingModel } from '@/features/pricing/types'
import { getLobeIcon } from '@/lib/lobe-icon'
import { cn } from '@/lib/utils'

import type { ModelHealthEntry } from '../hooks/use-model-health-map'
import { MODEL_ROW_SUBGRID } from '../lib/row-layout'
import { ModelPerfLine } from './model-perf-line'
import { ModelPrice } from './model-price'

export function ModelIcon(props: { model: PricingModel; size: number }) {
  const iconKey = props.model.icon || props.model.vendor_icon
  if (iconKey) return <>{getLobeIcon(iconKey, props.size)}</>
  return (
    <span
      aria-hidden
      className='text-muted-foreground inline-flex items-center justify-center text-xs font-bold'
      style={{ width: props.size, height: props.size }}
    >
      {props.model.model_name?.charAt(0).toUpperCase() || '?'}
    </span>
  )
}

export function ModelTags(props: { model: PricingModel; max?: number }) {
  const tags = parseTags(props.model.tags)
  const max = props.max ?? 2
  if (tags.length === 0) return null
  return (
    <div className='flex min-w-0 flex-wrap items-center gap-1.5'>
      {tags.slice(0, max).map((tag) => (
        <span
          key={tag}
          className='bg-fox-paper text-muted-foreground rounded-full px-2 py-px text-[12px] leading-5'
        >
          {tag}
        </span>
      ))}
      {tags.length > max && (
        <span
          className='text-muted-foreground/80 text-[12px]'
          title={tags.slice(max).join(', ')}
        >
          +{tags.length - max}
        </span>
      )}
    </div>
  )
}

type ModelRowProps = {
  model: PricingModel
  priceOptions: ModelPriceCellOptions
  perf: ModelPerfBadgeData | undefined
  /** Last-24-hour status bar from scheduled channel tests. */
  health?: ModelHealthEntry
  onOpen: (modelName: string) => void
  /** Shown when the viewer can use the playground and the playground runs this model. */
  onTry?: (modelName: string) => void
}

/**
 * One model in the model-square list: name and billing mode, tags and
 * endpoints, prices, last-24h health, then actions. Clicking the row opens
 * the details drawer; the name is also a button for keyboard users.
 */
export const ModelRow = memo(function ModelRow(props: ModelRowProps) {
  const { t } = useTranslation()
  const model = props.model
  const endpointLabels = getEndpointTypeLabels(t) as Record<string, string>
  const endpoints = (model.supported_endpoint_types ?? []).map(
    (endpoint) => endpointLabels[endpoint] ?? endpoint
  )
  const open = () => props.onOpen(model.model_name)

  return (
    <li
      className={cn(
        'group hover:bg-fox-paper/60 grid cursor-pointer grid-cols-[minmax(0,1fr)_auto] items-center gap-x-5 gap-y-2 border-b px-4 py-4 transition-colors last:border-0 sm:px-5',
        MODEL_ROW_SUBGRID
      )}
      onClick={open}
    >
      <div className='min-w-0'>
        <div className='flex min-w-0 items-center gap-2.5'>
          <span className='flex size-5 shrink-0 items-center justify-center'>
            <ModelIcon model={model} size={20} />
          </span>
          <Button
            type='button'
            variant='link'
            className='text-foreground hover:text-fox-clay-ink h-auto min-w-0 justify-start truncate p-0 font-mono text-[14px] font-normal hover:no-underline'
            title={model.model_name}
            onClick={(event) => {
              event.stopPropagation()
              open()
            }}
          >
            <span className='truncate'>{model.model_name}</span>
          </Button>
          <span onClick={(event) => event.stopPropagation()}>
            <CopyButton
              value={model.model_name}
              tooltip={t('Copy model name')}
              className='size-6'
              iconClassName='size-3.5'
            />
          </span>
        </div>
        <p className='text-muted-foreground mt-1 flex min-w-0 items-center gap-2 pl-[30px] text-[12.5px]'>
          {model.vendor_name && (
            <span className='truncate'>{model.vendor_name}</span>
          )}
          <ModelBillingModeBadge model={model} />
        </p>
      </div>

      <div className='hidden min-w-0 md:block'>
        <ModelTags model={model} />
        {endpoints.length > 0 && (
          <p
            className='text-muted-foreground/80 mt-1 truncate text-[12px]'
            title={endpoints.join(' · ')}
          >
            {endpoints.join(' · ')}
          </p>
        )}
      </div>

      <div className='col-start-1 min-w-0 pl-[30px] md:col-start-auto md:pl-0'>
        <ModelPrice model={model} options={props.priceOptions} />
      </div>

      <div className='col-span-2 min-w-0 pl-[30px] md:col-span-1 md:pl-0'>
        <ModelPerfLine perf={props.perf} health={props.health} />
      </div>

      <div
        className='col-start-2 row-span-2 row-start-1 flex items-center justify-end gap-1.5 md:col-start-auto md:row-span-1 md:row-start-auto'
        onClick={(event) => event.stopPropagation()}
      >
        <Button
          type='button'
          variant='ghost'
          size='sm'
          className={props.onTry ? 'hidden lg:inline-flex' : undefined}
          onClick={open}
        >
          {t('Details')}
        </Button>
        {props.onTry && (
          <Button
            type='button'
            variant='outline'
            size='sm'
            onClick={() => props.onTry?.(model.model_name)}
          >
            {t('Try it')}
          </Button>
        )}
      </div>
    </li>
  )
})
