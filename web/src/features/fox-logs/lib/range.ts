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
export type LogRangePreset = 'today' | 'day' | 'week' | 'month' | 'custom'

const HOUR = 3600 * 1000
const DAY = 24 * HOUR

function startOfDay(time: number, daysBack: number) {
  const date = new Date(time)
  date.setHours(0, 0, 0, 0)
  date.setDate(date.getDate() - daysBack)
  return date.getTime()
}

/**
 * Time window of a preset. Every window ends an hour from now, like the
 * logs page's own default ("today"), so calls that land while the page is
 * open still show up.
 */
export function rangeForPreset(
  preset: Exclude<LogRangePreset, 'custom'>,
  now: number
): { start: number; end: number } {
  const end = now + HOUR
  if (preset === 'day') return { start: now - DAY, end }
  if (preset === 'week') return { start: startOfDay(now, 6), end }
  if (preset === 'month') return { start: startOfDay(now, 29), end }
  return { start: startOfDay(now, 0), end }
}

/**
 * Which preset a URL window came from. No window means the default (today);
 * a start that sits on midnight 0, 6 or 29 days back is today / 7 / 30 days;
 * a 25-hour window is "24 hours"; anything else is custom.
 */
export function detectPreset(
  startTime: number | undefined,
  endTime: number | undefined,
  now: number
): LogRangePreset {
  if (startTime == null && endTime == null) return 'today'
  if (startTime == null || endTime == null) return 'custom'
  if (startTime === startOfDay(now, 0)) return 'today'
  if (startTime === startOfDay(now, 6)) return 'week'
  if (startTime === startOfDay(now, 29)) return 'month'
  if (Math.abs(endTime - startTime - (DAY + HOUR)) < 60 * 1000) return 'day'
  return 'custom'
}
