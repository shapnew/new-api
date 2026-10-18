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
import { LayoutGrid, List, RotateCcw, Search, X } from 'lucide-react'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'

import { FoxFilterSelect } from '@/components/fox/fox-filter-select'
import { FoxSegmented } from '@/components/fox/fox-segmented'
import { Button } from '@/components/ui/button'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from '@/components/ui/input-group'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import {
  FILTER_ALL,
  getEndpointTypeLabels,
  getQuotaTypeLabels,
  getSortLabels,
  QUOTA_TYPES,
  ENDPOINT_TYPES,
  VIEW_MODES,
  type ViewMode,
} from '@/features/pricing/constants'
import type { useFilters } from '@/features/pricing/hooks/use-filters'
import type { PricingModel, PricingVendor } from '@/features/pricing/types'
import { getLobeIcon } from '@/lib/lobe-icon'

import {
  countPricingFacets,
  endpointFilterOptions,
  groupFilterOptions,
  quotaFilterOptions,
  tagFilterOptions,
} from '../lib/facets'

type PricingControlsProps = {
  filters: ReturnType<typeof useFilters>
  models: PricingModel[]
  vendors: PricingVendor[]
  groups: string[]
  groupRatios: Record<string, number>
}

/**
 * Model-square filters: search, sort and view on top, vendor chips with
 * counts, then compact dropdowns for group (with ratio), billing type,
 * endpoint and tag. Same filter state and URL params as the upstream page.
 */
export function PricingControls(props: PricingControlsProps) {
  const { t } = useTranslation()
  const filters = props.filters
  const facets = useMemo(
    () => countPricingFacets(props.models, props.vendors),
    [props.models, props.vendors]
  )
  const sortLabels = getSortLabels(t)
  const groupOptions = groupFilterOptions(
    props.groups,
    props.groupRatios,
    t('All')
  )
  const quotaOptions = quotaFilterOptions(facets, {
    ...getQuotaTypeLabels(t),
    [QUOTA_TYPES.ALL]: t('All'),
  })
  const endpointOptions = endpointFilterOptions(facets, {
    ...getEndpointTypeLabels(t),
    [ENDPOINT_TYPES.ALL]: t('All'),
  })
  const tagOptions = tagFilterOptions(facets, filters.availableTags, t('All'))
  const total = props.models.length
  const shown = filters.filteredModels.length
  const searching = filters.searchInput.trim() !== ''

  return (
    <div className='space-y-3'>
      <div className='flex flex-wrap items-center gap-2.5'>
        <InputGroup className='bg-card h-10 min-w-[220px] flex-1 rounded-full sm:max-w-md'>
          <InputGroupAddon>
            <Search aria-hidden />
          </InputGroupAddon>
          <InputGroupInput
            value={filters.searchInput}
            onChange={(event) => filters.setSearchInput(event.target.value)}
            placeholder={t('Search model, provider or tag')}
            aria-label={t('Search models')}
          />
          {searching && (
            <InputGroupAddon align='inline-end'>
              <InputGroupButton
                size='icon-xs'
                aria-label={t('Clear search')}
                onClick={filters.clearSearch}
              >
                <X />
              </InputGroupButton>
            </InputGroupAddon>
          )}
        </InputGroup>
        <div className='ml-auto flex flex-wrap items-center gap-2'>
          <FoxFilterSelect
            label={t('Sort')}
            value={filters.sortBy}
            onValueChange={filters.setSortBy}
            options={Object.entries(sortLabels).map(([value, label]) => ({
              value,
              label,
            }))}
          />
          <FoxSegmented<ViewMode>
            aria-label={t('View mode')}
            value={filters.viewMode}
            onValueChange={filters.setViewMode}
            options={[
              {
                value: VIEW_MODES.TABLE,
                label: (
                  <>
                    <List aria-hidden />
                    {t('List')}
                  </>
                ),
              },
              {
                value: VIEW_MODES.CARD,
                label: (
                  <>
                    <LayoutGrid aria-hidden />
                    {t('Cards')}
                  </>
                ),
              },
            ]}
          />
        </div>
      </div>

      {facets.vendors.length > 0 && (
        <ToggleGroup
          value={[filters.vendorFilter]}
          onValueChange={(values) => {
            const next = values[0]
            if (typeof next === 'string' && next !== filters.vendorFilter) {
              filters.setVendorFilter(next)
            }
          }}
          spacing={2}
          aria-label={t('Vendor')}
          className='-mx-1 w-auto max-w-[calc(100%+0.5rem)] [scrollbar-width:none] overflow-x-auto px-1 pb-1'
        >
          {[
            { value: FILTER_ALL, label: t('All'), count: facets.total },
            ...facets.vendors,
          ].map((vendor) => (
            <ToggleGroupItem
              key={vendor.value}
              value={vendor.value}
              className='bg-card text-muted-foreground hover:text-foreground aria-pressed:border-fox-clay aria-pressed:bg-fox-clay-soft aria-pressed:text-fox-clay-ink h-9 rounded-full border px-3.5 text-[13px] font-normal'
            >
              {'icon' in vendor && vendor.icon
                ? getLobeIcon(vendor.icon, 14)
                : null}
              {vendor.label}
              <span className='text-[12px] tabular-nums opacity-70'>
                {vendor.count}
              </span>
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      )}

      <div className='flex flex-wrap items-center gap-2'>
        {props.groups.length > 0 && (
          <FoxFilterSelect
            label={t('Group')}
            value={filters.groupFilter}
            allValue={FILTER_ALL}
            onValueChange={filters.setGroupFilter}
            options={groupOptions}
          />
        )}
        <FoxFilterSelect
          label={t('Billing')}
          value={filters.quotaTypeFilter}
          allValue={QUOTA_TYPES.ALL}
          onValueChange={filters.setQuotaTypeFilter}
          options={quotaOptions}
        />
        {endpointOptions.length > 1 && (
          <FoxFilterSelect
            label={t('Endpoint')}
            value={filters.endpointTypeFilter}
            allValue={ENDPOINT_TYPES.ALL}
            onValueChange={filters.setEndpointTypeFilter}
            options={endpointOptions}
          />
        )}
        {tagOptions.length > 1 && (
          <FoxFilterSelect
            label={t('Tag')}
            value={filters.tagFilter}
            allValue={FILTER_ALL}
            onValueChange={filters.setTagFilter}
            options={tagOptions}
          />
        )}
        <span className='text-muted-foreground ml-auto text-[13px] tabular-nums'>
          {shown === total
            ? t('Models: {{count}}', { count: total })
            : t('Models: {{shown}} of {{count}}', { shown, count: total })}
        </span>
        {(filters.hasActiveFilters || searching) && (
          <Button
            type='button'
            variant='ghost'
            size='sm'
            className='text-fox-clay-ink'
            onClick={() => {
              filters.clearFilters()
              filters.clearSearch()
            }}
          >
            <RotateCcw aria-hidden />
            {t('Reset')}
          </Button>
        )}
      </div>
    </div>
  )
}
