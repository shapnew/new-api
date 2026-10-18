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
import { useNavigate } from '@tanstack/react-router'
import { FlaskConical } from 'lucide-react'
import { useCallback, useMemo, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { SectionPageLayout } from '@/components/layout'
import { PageTransition } from '@/components/page-transition'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { ModelDetailsDrawer } from '@/features/pricing/components/model-details'
import { EXCLUDED_GROUPS, FILTER_ALL } from '@/features/pricing/constants'
import { useFilters } from '@/features/pricing/hooks/use-filters'
import { usePricingData } from '@/features/pricing/hooks/use-pricing-data'

import { ModelResults } from './components/model-results'
import { PriceDisplayControls } from './components/price-display-controls'
import { PricingControls } from './components/pricing-controls'
import { isPlaygroundModel } from './lib/facets'
import {
  isPlaygroundAvailable,
  preselectPlaygroundModel,
} from './lib/playground'

const SKELETON_ROWS = ['a', 'b', 'c', 'd', 'e', 'f']

function PricingSkeleton() {
  return (
    <div aria-busy='true' className='space-y-4'>
      <div className='flex flex-wrap gap-2.5'>
        <Skeleton className='h-10 w-full max-w-md rounded-full' />
        <Skeleton className='ml-auto h-9 w-40 rounded-full' />
      </div>
      <div className='flex gap-2'>
        {SKELETON_ROWS.slice(0, 4).map((key) => (
          <Skeleton key={key} className='h-9 w-24 rounded-full' />
        ))}
      </div>
      <div className='bg-card overflow-hidden rounded-[20px] border'>
        {SKELETON_ROWS.map((key) => (
          <div
            key={key}
            className='flex gap-6 border-b px-5 py-5 last:border-0'
          >
            <Skeleton className='h-5 w-48' />
            <Skeleton className='h-5 flex-1' />
            <Skeleton className='h-5 w-24' />
          </div>
        ))}
      </div>
    </div>
  )
}

type FoxPricingPageProps = {
  /** console: signed in, inside the console shell; public: guests. */
  shell: 'console' | 'public'
}

/**
 * FoxAPI model square. One page for both audiences: signed-in users see it
 * inside the console (sidebar stays), guests on the public site. Data,
 * filters and URL params are the upstream pricing feature's.
 */
export function FoxPricingPage(props: FoxPricingPageProps) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const inConsole = props.shell === 'console'
  const [selectedModelName, setSelectedModelName] = useState<string | null>(
    null
  )
  const data = usePricingData()
  const models = data.models
  const filters = useFilters(models)

  const selectedModel = useMemo(
    () =>
      selectedModelName
        ? (models.find((model) => model.model_name === selectedModelName) ??
          null)
        : null,
    [models, selectedModelName]
  )
  const groups = useMemo(
    () =>
      Object.keys(data.usableGroup || {}).filter(
        (group) => !EXCLUDED_GROUPS.includes(group)
      ),
    [data.usableGroup]
  )
  const priceOptions = useMemo(
    () => ({
      tokenUnit: filters.tokenUnit,
      priceRate: data.priceRate,
      usdExchangeRate: data.usdExchangeRate,
      showRechargePrice: filters.showRechargePrice,
      selectedGroup: filters.groupFilter,
    }),
    [
      filters.tokenUnit,
      data.priceRate,
      data.usdExchangeRate,
      filters.showRechargePrice,
      filters.groupFilter,
    ]
  )

  const playground = inConsole && isPlaygroundAvailable()
  const tryModel = useCallback(
    (modelName: string) => {
      const model = models.find((item) => item.model_name === modelName)
      if (!model) return
      preselectPlaygroundModel(model)
      void navigate({ to: '/playground' })
    },
    [models, navigate]
  )
  const clearFilters = filters.clearFilters
  const clearSearch = filters.clearSearch
  const clearAll = useCallback(() => {
    clearFilters()
    clearSearch()
  }, [clearFilters, clearSearch])

  const resetKey = [
    filters.searchInput,
    filters.vendorFilter,
    filters.groupFilter,
    filters.quotaTypeFilter,
    filters.endpointTypeFilter,
    filters.tagFilter,
    filters.sortBy,
  ].join('\u001f')

  const priceBasis =
    filters.groupFilter === FILTER_ALL
      ? t('Without a group selected, each model shows its lowest group price.')
      : t('Prices are for the {{group}} group.', { group: filters.groupFilter })
  const description: ReactNode = (
    <>
      {t('{{count}} models are enabled on this site.', {
        count: models.length,
      })}{' '}
      {priceBasis}{' '}
      {t('Open a model to see every group price and code samples.')}
      {data.hasRatioOverride && (
        <span className='text-fox-clay-ink block'>
          {t('Your account discount is included in the displayed prices.')}
        </span>
      )}
    </>
  )
  const actions = (
    <PriceDisplayControls
      showRechargePrice={filters.showRechargePrice}
      onRechargePriceChange={filters.setShowRechargePrice}
      tokenUnit={filters.tokenUnit}
      onTokenUnitChange={filters.setTokenUnit}
    />
  )
  const body = data.isLoading ? (
    <PricingSkeleton />
  ) : (
    <div className='space-y-5'>
      <PricingControls
        filters={filters}
        models={models}
        vendors={data.vendors}
        groups={groups}
        groupRatios={data.groupRatio}
      />
      <ModelResults
        models={filters.filteredModels}
        viewMode={filters.viewMode}
        priceOptions={priceOptions}
        onOpen={setSelectedModelName}
        onTry={playground ? tryModel : undefined}
        canTry={isPlaygroundModel}
        resetKey={resetKey}
        paginationInFooter={inConsole}
        hasFilters={filters.hasActiveFilters}
        searchQuery={filters.searchInput}
        onClearFilters={clearAll}
      />
    </div>
  )
  const drawer = selectedModel && (
    <ModelDetailsDrawer
      open
      onOpenChange={(open) => {
        if (!open) setSelectedModelName(null)
      }}
      model={selectedModel}
      groupRatio={selectedModel.group_ratio || data.groupRatio || {}}
      usableGroup={data.usableGroup || {}}
      endpointMap={
        (data.endpointMap as Record<
          string,
          { path?: string; method?: string }
        >) || {}
      }
      autoGroups={data.autoGroups || []}
      priceRate={data.priceRate ?? 1}
      usdExchangeRate={data.usdExchangeRate ?? 1}
      tokenUnit={filters.tokenUnit}
      showRechargePrice={filters.showRechargePrice}
      footer={
        playground && isPlaygroundModel(selectedModel) ? (
          <Button
            size='lg'
            className='w-full'
            onClick={() => tryModel(selectedModel.model_name)}
          >
            <FlaskConical aria-hidden />
            {t('Try it in the playground')}
          </Button>
        ) : undefined
      }
    />
  )

  if (inConsole) {
    return (
      <>
        <SectionPageLayout display>
          <SectionPageLayout.Title>{t('Model Square')}</SectionPageLayout.Title>
          <SectionPageLayout.Description>
            {description}
          </SectionPageLayout.Description>
          <SectionPageLayout.Actions>{actions}</SectionPageLayout.Actions>
          <SectionPageLayout.Content>{body}</SectionPageLayout.Content>
        </SectionPageLayout>
        {drawer}
      </>
    )
  }

  return (
    <PageTransition className='mx-auto w-full max-w-7xl px-4 pt-20 pb-12 sm:pt-24 md:px-8'>
      <header className='mb-6 flex flex-wrap items-end justify-between gap-4'>
        <div className='min-w-0'>
          <h1 className='font-fox-serif text-foreground text-[clamp(1.8rem,3vw,2.5rem)] leading-tight font-semibold'>
            {t('Model Square')}
          </h1>
          <p className='text-muted-foreground mt-1 max-w-3xl text-sm leading-relaxed'>
            {description}
          </p>
        </div>
        {actions}
      </header>
      {body}
      {drawer}
    </PageTransition>
  )
}
