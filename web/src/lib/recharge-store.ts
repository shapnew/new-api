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
export const DEFAULT_RECHARGE_STORE_URL = 'https://aicharge.vip?from=31291'
export const MAX_RECHARGE_STORE_TITLE_LENGTH = 64
export const MAX_RECHARGE_STORE_URL_LENGTH = 2048

export type RechargeStoreDisplayMode = 'embed' | 'external'

export interface RechargeStoreConfig {
  enabled: boolean
  title: string
  url: string
  displayMode: RechargeStoreDisplayMode
}

export const DEFAULT_RECHARGE_STORE_CONFIG: RechargeStoreConfig = {
  enabled: false,
  title: '',
  url: DEFAULT_RECHARGE_STORE_URL,
  displayMode: 'embed',
}

export interface RechargeStoreStatusLike {
  recharge_store_enabled?: unknown
  recharge_store_title?: unknown
  recharge_store_url?: unknown
  recharge_store_display_mode?: unknown
}

const BASE_IFRAME_SANDBOX =
  'allow-forms allow-popups allow-popups-to-escape-sandbox allow-scripts allow-top-navigation-by-user-activation'
const CROSS_ORIGIN_IFRAME_SANDBOX =
  'allow-forms allow-popups allow-popups-to-escape-sandbox allow-same-origin allow-scripts allow-top-navigation-by-user-activation'

/** Normalize an unknown display mode value to a safe embed/external fallback. */
export function normalizeRechargeStoreDisplayMode(
  value: unknown
): RechargeStoreDisplayMode {
  return value === 'external' ? 'external' : 'embed'
}

/** Resolve active recharge store settings from live `/api/status` data with persisted fallback. */
export function resolveRechargeStoreConfig(
  status: RechargeStoreStatusLike | null | undefined,
  stored?: RechargeStoreConfig
): RechargeStoreConfig {
  const fallback = stored ?? DEFAULT_RECHARGE_STORE_CONFIG
  if (typeof status?.recharge_store_enabled !== 'boolean') {
    return fallback
  }

  return {
    enabled: status.recharge_store_enabled,
    title:
      typeof status.recharge_store_title === 'string'
        ? status.recharge_store_title.trim()
        : fallback.title,
    url:
      typeof status.recharge_store_url === 'string'
        ? status.recharge_store_url.trim()
        : fallback.url,
    displayMode: normalizeRechargeStoreDisplayMode(
      typeof status.recharge_store_display_mode === 'string'
        ? status.recharge_store_display_mode
        : fallback.displayMode
    ),
  }
}

/**
 * Grant `allow-same-origin` only for cross-origin recharge stores so embedded
 * third-party / sub-site apps can access their own cookies, localStorage, and
 * same-origin APIs while preventing same-origin sandbox escape.
 */
export function getRechargeStoreIframeSandbox(
  url: string,
  currentOrigin?: string
): string {
  const origin =
    currentOrigin ??
    (typeof window !== 'undefined' ? window.location.origin : undefined)
  if (!origin) {
    return BASE_IFRAME_SANDBOX
  }
  try {
    const parsed = new URL(url)
    return parsed.origin !== origin
      ? CROSS_ORIGIN_IFRAME_SANDBOX
      : BASE_IFRAME_SANDBOX
  } catch {
    return BASE_IFRAME_SANDBOX
  }
}

/** Whether a string is a safe, embeddable/clickable HTTP(S) URL with no credentials or whitespace. */
export function isSafeRechargeStoreUrl(value: string): boolean {
  const trimmed = value.trim()
  if (!trimmed || trimmed.length > MAX_RECHARGE_STORE_URL_LENGTH) {
    return false
  }
  if (/\s/.test(trimmed)) {
    return false
  }
  try {
    const parsed = new URL(trimmed)
    return (
      (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
      parsed.hostname !== '' &&
      parsed.username === '' &&
      parsed.password === ''
    )
  } catch {
    return false
  }
}

/** Form validation helper: empty string is allowed, non-empty must be a safe URL. */
export function isValidRechargeStoreUrlInput(value: string | undefined): boolean {
  const trimmed = (value ?? '').trim()
  if (!trimmed) return true
  return isSafeRechargeStoreUrl(trimmed)
}
