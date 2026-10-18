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
import type { FoxFilterOption } from '@/components/fox/fox-filter-select'
import { playgroundModeFor } from '@/features/playground/lib/model-mode'
import {
  ENDPOINT_TYPES,
  FILTER_ALL,
  QUOTA_TYPES,
} from '@/features/pricing/constants'
import { hasTaskUsageSchema } from '@/features/pricing/lib/dynamic-price'
import { parseTags } from '@/features/pricing/lib/filters'
import type { PricingModel, PricingVendor } from '@/features/pricing/types'

export type VendorFacet = {
  value: string
  label: string
  count: number
  icon?: string
}

export type PricingFacets = {
  total: number
  vendors: VendorFacet[]
  quotaCounts: { token: number; request: number; task: number }
  endpointCounts: Map<string, number>
  tagCounts: Map<string, number>
}

/**
 * Count models per vendor, billing type, endpoint and tag, using the same
 * buckets as the pricing filters (task-usage models are their own bucket).
 * Vendors without any model are left out.
 */
export function countPricingFacets(
  models: PricingModel[],
  vendors: PricingVendor[]
): PricingFacets {
  const vendorCounts = new Map<string, number>()
  const tagCounts = new Map<string, number>()
  const endpointCounts = new Map<string, number>()
  const quotaCounts = { token: 0, request: 0, task: 0 }
  for (const model of models) {
    if (model.vendor_name) {
      vendorCounts.set(
        model.vendor_name,
        (vendorCounts.get(model.vendor_name) ?? 0) + 1
      )
    }
    for (const tag of new Set(
      parseTags(model.tags).map((tag) => tag.toLowerCase())
    )) {
      tagCounts.set(tag, (tagCounts.get(tag) ?? 0) + 1)
    }
    for (const endpoint of new Set(model.supported_endpoint_types ?? [])) {
      endpointCounts.set(endpoint, (endpointCounts.get(endpoint) ?? 0) + 1)
    }
    if (hasTaskUsageSchema(model)) quotaCounts.task++
    else if (model.quota_type === 0) quotaCounts.token++
    else if (model.quota_type === 1) quotaCounts.request++
  }
  return {
    total: models.length,
    vendors: vendors
      .map((vendor) => ({
        value: vendor.name,
        label: vendor.name,
        count: vendorCounts.get(vendor.name) ?? 0,
        icon: vendor.icon,
      }))
      .filter((vendor) => vendor.count > 0),
    quotaCounts,
    endpointCounts,
    tagCounts,
  }
}

/** "x0.8" style ratio hint; integers stay short, decimals keep up to 3 places. */
export function formatRatioHint(ratio: number | undefined): string | undefined {
  if (ratio == null || !Number.isFinite(ratio)) return undefined
  const text = Number.isInteger(ratio)
    ? ratio.toString()
    : ratio.toFixed(3).replace(/0+$/, '').replace(/\.$/, '')
  return `×${text}`
}

export function groupFilterOptions(
  groups: string[],
  groupRatios: Record<string, number> | undefined,
  allLabel: string
): FoxFilterOption[] {
  return [
    { value: FILTER_ALL, label: allLabel },
    ...groups.map((group) => ({
      value: group,
      label: group,
      hint: formatRatioHint(groupRatios?.[group]),
    })),
  ]
}

export function quotaFilterOptions(
  facets: PricingFacets,
  labels: Record<string, string>
): FoxFilterOption[] {
  const buckets = [
    { value: QUOTA_TYPES.TOKEN, count: facets.quotaCounts.token },
    { value: QUOTA_TYPES.REQUEST, count: facets.quotaCounts.request },
    { value: QUOTA_TYPES.TASK, count: facets.quotaCounts.task },
  ]
  return [
    { value: QUOTA_TYPES.ALL, label: labels[QUOTA_TYPES.ALL] },
    ...buckets
      .filter((bucket) => bucket.count > 0)
      .map((bucket) => ({
        value: bucket.value,
        label: labels[bucket.value],
        hint: String(bucket.count),
      })),
  ]
}

export function endpointFilterOptions(
  facets: PricingFacets,
  labels: Record<string, string>
): FoxFilterOption[] {
  return [
    { value: ENDPOINT_TYPES.ALL, label: labels[ENDPOINT_TYPES.ALL] },
    ...Object.entries(labels)
      .filter(([value]) => value !== ENDPOINT_TYPES.ALL)
      .map(([value, label]) => ({
        value,
        label,
        count: facets.endpointCounts.get(value) ?? 0,
      }))
      .filter((option) => option.count > 0)
      .map((option) => ({
        value: option.value,
        label: option.label,
        hint: String(option.count),
      })),
  ]
}

export function tagFilterOptions(
  facets: PricingFacets,
  tags: string[],
  allLabel: string
): FoxFilterOption[] {
  return [
    { value: FILTER_ALL, label: allLabel },
    ...tags.map((tag) => ({
      value: tag,
      label: tag,
      hint: String(facets.tagCounts.get(tag.toLowerCase()) ?? 0),
    })),
  ]
}

/**
 * Every model the playground can run can be tried: chat models whatever their
 * billing, image and video models in their own tabs. Embedding, rerank and
 * speech models have no playground tab.
 */
export function isPlaygroundModel(model: PricingModel): boolean {
  return playgroundModeFor(model.model_name, model) !== null
}
