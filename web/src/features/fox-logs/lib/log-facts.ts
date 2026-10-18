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
import type { FoxPillTone } from '@/components/fox/fox-pill'
import { LOG_TYPE_ENUM } from '@/features/usage-logs/constants'
import type { UsageLog } from '@/features/usage-logs/data/schema'
import {
  getEffectiveLogRatio,
  parseLogOther,
} from '@/features/usage-logs/lib/format'

/** Plain facts about a log line, shared by the table, phone list and receipt. */

export const HIDDEN_VALUE = '••••'

/** Warm tone per log type, as in the approved design. */
export const LOG_TYPE_TONE: Record<number, FoxPillTone> = {
  [LOG_TYPE_ENUM.TOPUP]: 'sky',
  [LOG_TYPE_ENUM.CONSUME]: 'olive',
  [LOG_TYPE_ENUM.MANAGE]: 'fig',
  [LOG_TYPE_ENUM.SYSTEM]: 'neutral',
  [LOG_TYPE_ENUM.ERROR]: 'danger',
  [LOG_TYPE_ENUM.REFUND]: 'kraft',
  [LOG_TYPE_ENUM.LOGIN]: 'neutral',
}

/** "1.5", "0.8": a group ratio without trailing zeros. */
export function formatLogRatio(ratio: number) {
  return Number.isInteger(ratio)
    ? String(ratio)
    : String(Number(ratio.toFixed(4)))
}

/** The group a call was billed in and its ratio, e.g. "default ×1". */
export function logGroupText(log: UsageLog) {
  const other = parseLogOther(log.other)
  const group = log.group || other?.group || ''
  const ratio = getEffectiveLogRatio(other)
  const ratioPart = ratio == null ? '' : `×${formatLogRatio(ratio)}`
  return [group, ratioPart].filter(Boolean).join(' ')
}

/** Tokens per second of a finished call, or null when unknown. */
export function logTokensPerSecond(log: UsageLog) {
  return log.use_time > 0 && log.completion_tokens > 0
    ? Math.round(log.completion_tokens / log.use_time)
    : null
}

/** Cache tokens read and written, summing the 5m / 1h split when present. */
export function logCacheTokens(log: UsageLog) {
  const other = parseLogOther(log.other)
  const split =
    (other?.cache_creation_tokens_5m || 0) +
    (other?.cache_creation_tokens_1h || 0)
  return {
    read: other?.cache_tokens || 0,
    write: split || other?.cache_creation_tokens || 0,
  }
}

/** An error the user was not charged for. */
export function isUnchargedError(log: UsageLog) {
  return log.type === LOG_TYPE_ENUM.ERROR && !log.quota
}
