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
import { useQuery } from '@tanstack/react-query'
import { useMemo } from 'react'

import { formatPrice, formatRequestPrice } from '@/features/pricing/lib/price'
import type { PricingData, PricingModel } from '@/features/pricing/types'
import { useStatus } from '@/hooks/use-status'
import { api } from '@/lib/api'
import { getModuleAccessFromStatus } from '@/lib/nav-modules'
import { useAuthStore } from '@/stores/auth-store'

import {
  brandTracks,
  FAMILIES,
  familyOf,
  sideLabel,
  type FamilyDefinition,
  type FamilyId,
} from '../lib/tracks'

export interface HomePrice {
  kind: 'token' | 'request' | 'dynamic'
  input?: string
  output?: string
  request?: string
}

export interface HomeTrack {
  family: FamilyDefinition
  side: string
  /** Featured model id (used for the brand icon), or null when the catalog is
   * not available. The turntable shows the brand name, never this id. */
  modelName: string | null
  /** How many of this brand's models the site serves, or null without a catalog. */
  modelCount: number | null
}

export interface ScheduleRow {
  modelName: string
  familyId: FamilyId | null
  price: HomePrice
}

const SCHEDULE_LIMIT = 12

/** Brands shown when the catalog is not public (no prices, no counts). */
const FALLBACK_FAMILIES = new Set<FamilyId>([
  'claude',
  'gpt',
  'gemini',
  'deepseek',
  'qwen',
])

type CatalogModel = PricingModel & { vendor_name?: string }

function isDynamic(model: PricingModel) {
  return (
    model.billing_mode === 'tiered_expr' ||
    Boolean(model.billing_plugin_variants?.length)
  )
}

/**
 * Prices are formatted with the same helpers as the pricing page, so the
 * landing page always shows exactly what the operator configured.
 */
function describePrice(
  model: PricingModel,
  priceRate: number,
  usdExchangeRate: number
): HomePrice {
  if (isDynamic(model)) return { kind: 'dynamic' }
  if (model.quota_type === 1) {
    return {
      kind: 'request',
      request: formatRequestPrice(model, false, priceRate, usdExchangeRate),
    }
  }
  return {
    kind: 'token',
    input: formatPrice(model, 'input', 'M', false, priceRate, usdExchangeRate),
    output: formatPrice(
      model,
      'output',
      'M',
      false,
      priceRate,
      usdExchangeRate
    ),
  }
}

function buildSchedule(
  models: CatalogModel[],
  featured: string[],
  priceRate: number,
  usdExchangeRate: number
): ScheduleRow[] {
  const order = new Map(FAMILIES.map((family, index) => [family.id, index]))
  const rank = (model: CatalogModel) => {
    const id = familyOf(model)
    return id === null ? FAMILIES.length : (order.get(id) ?? FAMILIES.length)
  }
  const rest = models
    .filter((model) => !featured.includes(model.model_name))
    .sort(
      (a, b) => rank(a) - rank(b) || a.model_name.localeCompare(b.model_name)
    )
  const leading = featured.flatMap((name) => {
    const model = models.find((item) => item.model_name === name)
    return model ? [model] : []
  })
  const picked = [...leading, ...rest].slice(0, SCHEDULE_LIMIT)
  return picked.map((model) => ({
    modelName: model.model_name,
    familyId: familyOf(model),
    price: describePrice(model, priceRate, usdExchangeRate),
  }))
}

/**
 * Public model catalog for the landing page. Errors are silent: when pricing
 * is not public, the turntable falls back to family names without prices and
 * the price list is hidden.
 */
export function useHomeCatalog() {
  const { status } = useStatus()
  const signedIn = useAuthStore((state) => Boolean(state.auth.user))
  const access = getModuleAccessFromStatus(status, 'pricing')
  const canRead =
    Boolean(status) && access.enabled && (signedIn || !access.requireAuth)

  const query = useQuery({
    queryKey: ['fox-home', 'pricing', signedIn],
    queryFn: async () => {
      // Silent request: a guest must never be bounced to the sign-in page
      // just because pricing became members-only after status was cached.
      const response = await api.get<PricingData>('/api/pricing', {
        skipAuthRefresh: true,
        skipErrorHandler: true,
      })
      return response.data.success ? response.data : null
    },
    enabled: canRead,
    staleTime: 5 * 60 * 1000,
    retry: false,
    meta: { errorToast: false },
  })

  const priceRate = Math.max(Number(status?.price ?? 1) || 1, 0.001)
  const usdExchangeRate = Math.max(
    Number(status?.usd_exchange_rate ?? priceRate) || priceRate,
    0.001
  )

  return useMemo(() => {
    const data = query.data
    const vendors = new Map(
      (data?.vendors ?? []).map((vendor) => [vendor.id, vendor])
    )
    const models: CatalogModel[] = (data?.data ?? []).map((model) => ({
      ...model,
      vendor_name: model.vendor_id
        ? vendors.get(model.vendor_id)?.name
        : undefined,
    }))

    const matches = brandTracks(models)
    const fallback = FAMILIES.filter((family) =>
      FALLBACK_FAMILIES.has(family.id)
    )
    const tracks: HomeTrack[] =
      matches.length > 0
        ? matches.map((match, index) => ({
            family: match.family,
            side: sideLabel(index, matches.length),
            modelName: match.featured.model_name,
            modelCount: match.models.length,
          }))
        : fallback.map((family, index) => ({
            family,
            side: sideLabel(index, fallback.length),
            modelName: null,
            modelCount: null,
          }))

    const schedule = buildSchedule(
      models,
      matches.map((match) => match.featured.model_name),
      priceRate,
      usdExchangeRate
    )

    return {
      tracks,
      schedule,
      totalModels: models.length,
      pricingPublic: access.enabled,
      isLoading: query.isLoading,
    }
  }, [query.data, query.isLoading, priceRate, usdExchangeRate, access.enabled])
}
