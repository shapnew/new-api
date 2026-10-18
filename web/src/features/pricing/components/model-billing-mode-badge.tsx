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

import { FoxPill, type FoxPillTone } from '@/components/fox/fox-pill'
import { cn } from '@/lib/utils'

import {
  getBillingModeLabelKey,
  type BillingModeLabelKey,
} from '../lib/billing-mode'
import type { PricingModel } from '../types'

interface ModelBillingModeBadgeProps {
  model: PricingModel
  /** Kept for callers; both appearances render the same warm pill. */
  appearance?: 'default' | 'caption'
  className?: string
}

// FoxAPI warm palette: one tone per billing mode instead of upstream blue/purple.
const BILLING_MODE_TONE: Record<BillingModeLabelKey, FoxPillTone> = {
  'Token-based': 'clay',
  'Per Request': 'fig',
  'Dynamic Pricing': 'kraft',
  'Task billing': 'sky',
}

export function ModelBillingModeBadge(props: ModelBillingModeBadgeProps) {
  const { t } = useTranslation()
  const labelKey = getBillingModeLabelKey(props.model)

  return (
    <FoxPill
      tone={BILLING_MODE_TONE[labelKey]}
      className={cn('w-fit', props.className)}
    >
      {t(labelKey)}
    </FoxPill>
  )
}
