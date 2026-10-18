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
import { walletOffersPaymentMethods } from '@/features/wallet/lib/topup-handoff'
import type { PresetAmount, TopupInfo } from '@/features/wallet/types'

/** Preset chips shown on the balance card; "Custom" takes the fourth slot. */
export const QUICK_PRESET_COUNT = 3

/** The first presets in the order the site lists them, without duplicates. */
export function pickQuickPresets(presets: PresetAmount[]): PresetAmount[] {
  const seen = new Set<number>()
  const picked: PresetAmount[] = []
  for (const preset of presets) {
    if (!Number.isFinite(preset.value) || preset.value <= 0) continue
    if (seen.has(preset.value)) continue
    seen.add(preset.value)
    picked.push(preset)
    if (picked.length === QUICK_PRESET_COUNT) break
  }
  return picked
}

/**
 * The balance card offers quick top-up exactly when the wallet shows its
 * standard payment buttons, with the same methods. Creem products and
 * Waffo's own method list stay on the wallet page.
 */
export function hasQuickTopup(topupInfo: TopupInfo | null): boolean {
  return walletOffersPaymentMethods(topupInfo)
}
