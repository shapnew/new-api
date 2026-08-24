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
import { EXCLUDED_GROUPS, FILTER_ALL, QUOTA_TYPE_VALUES } from '../constants'
import type { PricingModel, RatioOverrideConfig } from '../types'

// ----------------------------------------------------------------------------
// Model Helper Utilities
// ----------------------------------------------------------------------------

/**
 * Get available groups for a model
 */
export function getAvailableGroups(
  model: PricingModel,
  usableGroup: Record<string, { desc: string; ratio: number }>
): string[] {
  const modelEnableGroups = Array.isArray(model.enable_groups)
    ? model.enable_groups
    : []

  return Object.keys(usableGroup)
    .filter((g) => !EXCLUDED_GROUPS.includes(g))
    .filter((g) => modelEnableGroups.includes(g))
}

/**
 * Read a configured group ratio while preserving valid zero ratios.
 */
export function getConfiguredGroupRatio(
  groupRatio: Record<string, number>,
  group: string
): number {
  const ratio = groupRatio[group]
  return typeof ratio === 'number' && Number.isFinite(ratio) ? ratio : 1
}

export function resolveModelRatioOverride(
  config: RatioOverrideConfig | null | undefined,
  modelName: string
): number {
  return findModelRatioOverride(config, modelName) ?? 1
}

export type UserPricingRatioSource = 'group' | 'direct' | 'tier'

export type UserPricingRatioResolution = {
  ratio: number
  source: UserPricingRatioSource
}

function findModelRatioOverride(
  config: RatioOverrideConfig | null | undefined,
  modelName: string
): number | undefined {
  const exact = config?.models?.[modelName]
  if (typeof exact === 'number' && Number.isFinite(exact) && exact > 0) {
    return exact
  }

  let longestPrefix = -1
  let prefixRatio = 0
  for (const [pattern, ratio] of Object.entries(config?.models ?? {})) {
    if (
      !pattern.endsWith('*') ||
      typeof ratio !== 'number' ||
      !Number.isFinite(ratio) ||
      ratio <= 0
    ) {
      continue
    }
    const prefix = pattern.slice(0, -1)
    if (modelName.startsWith(prefix) && prefix.length > longestPrefix) {
      longestPrefix = prefix.length
      prefixRatio = ratio
    }
  }
  if (prefixRatio > 0) return prefixRatio

  const fallback = config?.default
  return typeof fallback === 'number' && Number.isFinite(fallback) && fallback > 0
    ? fallback
    : undefined
}

/**
 * Resolve the final effective ratio exactly as the backend does.
 *
 * All configured candidates (group ratio G, direct personal ratio D,
 * tier ratio T) are collected and the minimum wins. No candidates are
 * multiplied together. E = min(G, D, T).
 */
export function resolveUserPricingRatio(
  groupRatio: number,
  customConfig: RatioOverrideConfig | null | undefined,
  tierConfig: RatioOverrideConfig | null | undefined,
  modelName: string
): UserPricingRatioResolution {
  const candidates: Array<{ ratio: number; source: UserPricingRatioSource }> = [
    { ratio: groupRatio, source: 'group' },
  ]

  const customRatio = findModelRatioOverride(customConfig, modelName)
  if (customRatio !== undefined) {
    candidates.push({ ratio: customRatio, source: 'direct' })
  }

  const tierRatio = findModelRatioOverride(tierConfig, modelName)
  if (tierRatio !== undefined) {
    candidates.push({ ratio: tierRatio, source: 'tier' })
  }

  let best = candidates[0]
  for (const c of candidates.slice(1)) {
    if (c.ratio < best.ratio) {
      best = c
    }
  }
  return best
}

/**
 * Resolve the group ratio used by model square summary prices.
 *
 * When no specific group is selected, the model square shows the best price
 * available to the viewer. When a group filter is active, it shows that
 * group's price instead.
 */
export function getDisplayGroupRatio(
  model: PricingModel,
  selectedGroup?: string
): number {
  const modelEnableGroups = Array.isArray(model.enable_groups)
    ? model.enable_groups
    : []
  const groupRatio = model.group_ratio || {}

  if (
    selectedGroup &&
    selectedGroup !== FILTER_ALL &&
    modelEnableGroups.includes(selectedGroup)
  ) {
    return getConfiguredGroupRatio(groupRatio, selectedGroup)
  }

  if (modelEnableGroups.length === 0) {
    return 1
  }

  let minRatio = Number.POSITIVE_INFINITY

  for (const group of modelEnableGroups) {
    const ratio = groupRatio[group]
    if (
      typeof ratio === 'number' &&
      Number.isFinite(ratio) &&
      ratio < minRatio
    ) {
      minRatio = ratio
    }
  }

  return minRatio === Number.POSITIVE_INFINITY ? 1 : minRatio
}

/**
 * Replace model placeholder in endpoint path
 */
export function replaceModelInPath(path: string, modelName: string): string {
  return path.replaceAll('{model}', modelName)
}

/**
 * Check if model is token-based pricing
 */
export function isTokenBasedModel(model: PricingModel): boolean {
  return model.quota_type === QUOTA_TYPE_VALUES.TOKEN
}
