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
import type { ColumnDef, PaginationState } from '@tanstack/react-table'
import { SearchX } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { DataTablePagination, useDataTable } from '@/components/data-table'
import { EmptyState } from '@/components/empty-state'
import { PageFooterPortal } from '@/components/layout'
import { Button } from '@/components/ui/button'
import { ModelCard } from '@/features/pricing/components/model-card'
import type { ModelPriceCellOptions } from '@/features/pricing/components/model-price-cell'
import {
  DEFAULT_PRICING_PAGE_SIZE,
  VIEW_MODES,
  type ViewMode,
} from '@/features/pricing/constants'
import type { PricingModel } from '@/features/pricing/types'

import { useModelHealthMap } from '../hooks/use-model-health-map'
import { usePerfMap } from '../hooks/use-perf-map'
import { MODEL_LIST_GRID } from '../lib/row-layout'
import { ModelPerfLine } from './model-perf-line'
import { ModelRow } from './model-row'

const NO_COLUMNS: ColumnDef<PricingModel, unknown>[] = []

type ModelResultsProps = {
  models: PricingModel[]
  viewMode: ViewMode
  priceOptions: ModelPriceCellOptions
  onOpen: (modelName: string) => void
  /** Present when the viewer can use the playground. */
  onTry?: (modelName: string) => void
  canTry: (model: PricingModel) => boolean
  /** Filter fingerprint; the list goes back to page 1 when it changes. */
  resetKey: string
  /** Console pages show pagination in the page footer; the public page inline. */
  paginationInFooter: boolean
  hasFilters: boolean
  searchQuery: string
  onClearFilters: () => void
}

export function ModelResults(props: ModelResultsProps) {
  const { t } = useTranslation()
  const perfMap = usePerfMap()
  const healthMap = useModelHealthMap()
  const [pagination, setPagination] = useState<PaginationState>({
    pageIndex: 0,
    pageSize: DEFAULT_PRICING_PAGE_SIZE,
  })
  const [seenResetKey, setSeenResetKey] = useState(props.resetKey)
  if (seenResetKey !== props.resetKey) {
    setSeenResetKey(props.resetKey)
    setPagination((current) => ({ ...current, pageIndex: 0 }))
  }

  const { table } = useDataTable({
    data: props.models,
    columns: NO_COLUMNS,
    pageCount: Math.ceil(props.models.length / pagination.pageSize),
    pagination,
    onPaginationChange: setPagination,
    manualPagination: false,
    withFilteredRowModel: false,
    withSortedRowModel: false,
    withFacetedRowModel: false,
  })
  const paged = table.getRowModel().rows.map((row) => row.original)

  if (props.models.length === 0) {
    const query = props.searchQuery.trim()
    return (
      <EmptyState
        bordered
        icon={SearchX}
        title={t('No models found')}
        description={
          query
            ? t(
                'No results for "{{query}}". Try adjusting your search or filters.',
                { query }
              )
            : t('No models match your current filters.')
        }
        action={
          props.hasFilters || query ? (
            <Button variant='outline' size='sm' onClick={props.onClearFilters}>
              {t('Clear all filters')}
            </Button>
          ) : undefined
        }
        className='bg-card rounded-[20px] border-dashed'
      />
    )
  }

  const pager =
    table.getPageCount() > 1 ? <DataTablePagination table={table} /> : null

  return (
    <>
      {props.viewMode === VIEW_MODES.CARD ? (
        <div className='grid grid-cols-1 gap-3 sm:gap-4 md:grid-cols-2 xl:grid-cols-3'>
          {paged.map((model) => {
            const perf = perfMap.get(model.model_name || '')
            const health = healthMap.get(model.model_name || '')
            return (
              <ModelCard
                key={model.id ?? model.model_name}
                model={model}
                tokenUnit={props.priceOptions.tokenUnit}
                priceRate={props.priceOptions.priceRate}
                usdExchangeRate={props.priceOptions.usdExchangeRate}
                showRechargePrice={props.priceOptions.showRechargePrice}
                selectedGroup={props.priceOptions.selectedGroup}
                perf={perf}
                perfFooter={<ModelPerfLine perf={perf} health={health} />}
                onClick={props.onOpen}
              />
            )
          })}
        </div>
      ) : (
        <div className='bg-card overflow-hidden rounded-[20px] border shadow-[0_1px_2px_rgb(0_0_0/0.04)]'>
          <ul aria-label={t('Model Square')} className={MODEL_LIST_GRID}>
            {paged.map((model) => (
              <ModelRow
                key={model.id ?? model.model_name}
                model={model}
                priceOptions={props.priceOptions}
                perf={perfMap.get(model.model_name || '')}
                health={healthMap.get(model.model_name || '')}
                onOpen={props.onOpen}
                onTry={props.canTry(model) ? props.onTry : undefined}
              />
            ))}
          </ul>
        </div>
      )}
      {pager &&
        (props.paginationInFooter ? (
          <PageFooterPortal>{pager}</PageFooterPortal>
        ) : (
          <div className='pt-4'>{pager}</div>
        ))}
    </>
  )
}
