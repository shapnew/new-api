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

import { detectPreset, rangeForPreset } from '../range'

describe('log range presets', () => {
  const now = new Date(2026, 9, 10, 14, 30).getTime()
  const midnight = new Date(2026, 9, 10).getTime()

  it('starts today at midnight and ends an hour from now', () => {
    expect(rangeForPreset('today', now)).toEqual({
      start: midnight,
      end: now + 3600 * 1000,
    })
  })

  it('covers 24 hours, 7 and 30 calendar days', () => {
    expect(rangeForPreset('day', now).start).toBe(now - 24 * 3600 * 1000)
    expect(rangeForPreset('week', now).start).toBe(
      new Date(2026, 9, 4).getTime()
    )
    expect(rangeForPreset('month', now).start).toBe(
      new Date(2026, 8, 11).getTime()
    )
  })

  it('recognises each preset again from the URL window', () => {
    for (const preset of ['today', 'day', 'week', 'month'] as const) {
      const range = rangeForPreset(preset, now)
      expect(detectPreset(range.start, range.end, now + 5000)).toBe(preset)
    }
    expect(detectPreset(undefined, undefined, now)).toBe('today')
  })

  it('treats any other window as custom', () => {
    expect(detectPreset(midnight - 3 * 3600 * 1000, now, now)).toBe('custom')
    expect(detectPreset(midnight, undefined, now)).toBe('custom')
  })
})
