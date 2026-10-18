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
/**
 * Pure helpers behind the "today's bill" receipt. Inputs are the hourly
 * per-model quota buckets returned by /api/data/self.
 */
export interface QuotaBucket {
  model_name?: string
  /** Unix seconds at the start of the bucket's hour. */
  created_at?: number
  count?: number
  token_used?: number
  quota?: number
}

export interface DaySpend {
  /** Unix seconds at local midnight. */
  start: number
  quota: number
}

export interface ReceiptLine {
  model: string
  count: number
  tokens: number
  quota: number
}

export interface ReceiptTotals {
  count: number
  tokens: number
  quota: number
}

export type BillRange = 'today' | 'week' | 'month'

const RANGE_DAYS: Record<BillRange, number> = { today: 1, week: 7, month: 30 }

export function rangeDays(range: BillRange) {
  return RANGE_DAYS[range]
}

/** Unix-second window for a range: from local midnight N-1 days ago to now. */
export function rangeWindow(range: BillRange, now: Date = new Date()) {
  const start = new Date(now)
  start.setHours(0, 0, 0, 0)
  start.setDate(start.getDate() - (RANGE_DAYS[range] - 1))
  return {
    start_timestamp: Math.floor(start.getTime() / 1000),
    end_timestamp: Math.floor(now.getTime() / 1000),
  }
}

/** Sum hourly buckets per model, biggest spend first. */
export function aggregateByModel(
  buckets: readonly QuotaBucket[]
): ReceiptLine[] {
  const byModel = new Map<string, ReceiptLine>()
  for (const bucket of buckets) {
    const model = bucket.model_name?.trim() || '-'
    const line = byModel.get(model) ?? { model, count: 0, tokens: 0, quota: 0 }
    line.count += Number(bucket.count) || 0
    line.tokens += Number(bucket.token_used) || 0
    line.quota += Number(bucket.quota) || 0
    byModel.set(model, line)
  }
  return [...byModel.values()]
    .filter((line) => line.count > 0 || line.quota > 0)
    .sort(
      (a, b) =>
        b.quota - a.quota || b.count - a.count || a.model.localeCompare(b.model)
    )
}

export function totalsOf(lines: readonly ReceiptLine[]): ReceiptTotals {
  return lines.reduce(
    (sum, line) => ({
      count: sum.count + line.count,
      tokens: sum.tokens + line.tokens,
      quota: sum.quota + line.quota,
    }),
    { count: 0, tokens: 0, quota: 0 }
  )
}

/**
 * Keep the receipt short: the top `limit` models, plus one "others" line that
 * folds the rest together (null when nothing is folded).
 */
export function foldLines(lines: readonly ReceiptLine[], limit = 7) {
  // Folding a single line into "1 more model" saves nothing, so fold two or more.
  if (lines.length <= limit + 1) return { shown: [...lines], others: null }
  const shown = lines.slice(0, limit)
  const rest = lines.slice(limit)
  return {
    shown,
    others: { models: rest.length, ...totalsOf(rest) },
  }
}

/**
 * The aggregated buckets lag behind the logs (they are flushed every few
 * minutes). When the real-time log total is ahead, the difference is shown as
 * a "still being tallied" line instead of silently disagreeing.
 */
export function pendingQuota(
  liveTotal: number | null | undefined,
  aggregated: number
) {
  if (liveTotal == null || !Number.isFinite(liveTotal)) return 0
  const pending = liveTotal - aggregated
  return pending > 0 ? pending : 0
}

/**
 * Days the balance lasts at the average daily spend of the window.
 * Returns null when there was no spend to extrapolate from.
 */
export function runwayDays(
  balanceQuota: number,
  spentQuota: number,
  days: number
) {
  if (!(spentQuota > 0) || !(days > 0)) return null
  const perDay = spentQuota / days
  return Math.max(0, Math.floor(balanceQuota / perDay))
}

/** Spend per local calendar day for the last `days` days, oldest first. */
export function dailySpend(
  buckets: readonly QuotaBucket[],
  days: number,
  now: Date = new Date()
): DaySpend[] {
  const midnight = new Date(now)
  midnight.setHours(0, 0, 0, 0)
  const result = Array.from({ length: days }, (_, index) => {
    const day = new Date(midnight)
    day.setDate(midnight.getDate() - (days - 1 - index))
    return { start: Math.floor(day.getTime() / 1000), quota: 0 }
  })
  for (const bucket of buckets) {
    const at = Number(bucket.created_at)
    if (!Number.isFinite(at)) continue
    let index = result.length - 1
    while (index >= 0 && at < result[index].start) index -= 1
    if (index >= 0) result[index].quota += Number(bucket.quota) || 0
  }
  return result
}

/**
 * Date shown in the bill title: "October 9" for today, "October 3 – October 9"
 * for the longer periods (the same window the bill is queried for).
 */
export function rangeDateLabel(
  range: BillRange,
  locale: string | undefined,
  now: Date = new Date()
): string {
  // Each end is formatted on its own: ICU's range patterns turn CJK dates
  // into numeric "10/3 – 10/9", which reads poorly in a title.
  const format = new Intl.DateTimeFormat(locale, {
    month: 'long',
    day: 'numeric',
  })
  if (range === 'today') return format.format(now)
  const start = new Date(rangeWindow(range, now).start_timestamp * 1000)
  return `${format.format(start)} – ${format.format(now)}`
}
