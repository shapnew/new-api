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
import { describe, expect, it } from 'vitest'

import { ENDPOINT_TYPES, FILTER_ALL } from '@/features/pricing/constants'
import type { PricingModel, PricingVendor } from '@/features/pricing/types'

import {
  countPricingFacets,
  formatRatioHint,
  groupFilterOptions,
  isPlaygroundModel,
} from '../facets'

const model = (fields: Partial<PricingModel>) =>
  ({
    model_name: 'm',
    quota_type: 0,
    supported_endpoint_types: [ENDPOINT_TYPES.OPENAI],
    ...fields,
  }) as PricingModel

describe('pricing facets', () => {
  it('counts vendors, billing types, endpoints and tags', () => {
    const vendors = [
      { id: 1, name: 'OpenAI' },
      { id: 2, name: 'Empty' },
    ] as PricingVendor[]
    const facets = countPricingFacets(
      [
        model({ vendor_name: 'OpenAI', tags: 'chat,Vision' }),
        model({ vendor_name: 'OpenAI', quota_type: 1, tags: 'vision' }),
        model({ supported_endpoint_types: [] }),
      ],
      vendors
    )
    expect(facets.total).toBe(3)
    expect(
      facets.vendors.map((vendor) => [vendor.value, vendor.count])
    ).toEqual([['OpenAI', 2]])
    expect(facets.quotaCounts).toEqual({ token: 2, request: 1, task: 0 })
    expect(facets.endpointCounts.get(ENDPOINT_TYPES.OPENAI)).toBe(2)
    expect(facets.tagCounts.get('vision')).toBe(2)
  })

  it('writes ratio hints compactly', () => {
    expect(formatRatioHint(1)).toBe('×1')
    expect(formatRatioHint(0.85)).toBe('×0.85')
    expect(formatRatioHint(1.23456)).toBe('×1.235')
    expect(formatRatioHint(undefined)).toBeUndefined()
  })

  it('puts "all" first and adds each group ratio', () => {
    expect(groupFilterOptions(['vip'], { vip: 0.8 }, 'All')).toEqual([
      { value: FILTER_ALL, label: 'All' },
      { value: 'vip', label: 'vip', hint: '×0.8' },
    ])
  })

  it('offers the playground for every model it can run', () => {
    expect(isPlaygroundModel(model({}))).toBe(true)
    expect(isPlaygroundModel(model({ quota_type: 1 }))).toBe(true)
    expect(
      isPlaygroundModel(
        model({ supported_endpoint_types: [ENDPOINT_TYPES.IMAGE_GENERATION] })
      )
    ).toBe(true)
    expect(
      isPlaygroundModel(
        model({ supported_endpoint_types: [ENDPOINT_TYPES.EMBEDDINGS] })
      )
    ).toBe(false)
  })
})
