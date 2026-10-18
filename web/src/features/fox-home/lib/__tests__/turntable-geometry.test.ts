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

import {
  angleForRadius,
  needleAt,
  percentOf,
  REST_ANGLE,
  SPINDLE,
  trackAngles,
  trackBands,
} from '../turntable-geometry'

const distanceFromSpindle = (degrees: number) => {
  const needle = needleAt(degrees)
  return Math.hypot(needle.x - SPINDLE.x, needle.y - SPINDLE.y)
}

describe('trackBands', () => {
  it('splits the groove area evenly from the outside in', () => {
    const bands = trackBands(4)
    expect(bands).toHaveLength(5)
    expect(bands[0]).toBe(396)
    expect(bands[4]).toBe(176)
    const widths = bands.slice(1).map((band, index) => bands[index] - band)
    for (const width of widths) expect(width).toBeCloseTo(55)
  })

  it('treats an empty track list as one track', () => {
    expect(trackBands(0)).toEqual([396, 176])
  })
})

describe('angleForRadius', () => {
  it('finds the arm angle that puts the needle on the requested radius', () => {
    for (const radius of [190, 250, 320, 390]) {
      expect(distanceFromSpindle(angleForRadius(radius))).toBeCloseTo(radius, 2)
    }
  })
})

describe('trackAngles', () => {
  it('moves the arm further in for each later track', () => {
    const angles = trackAngles(6)
    expect(angles).toHaveLength(6)
    expect(angles[0]).toBeGreaterThan(REST_ANGLE)
    angles.slice(1).forEach((angle, index) => {
      expect(angle).toBeGreaterThan(angles[index])
    })
  })

  it('lands every track inside its own band', () => {
    const bands = trackBands(3)
    trackAngles(3).forEach((angle, index) => {
      const radius = distanceFromSpindle(angle)
      expect(radius).toBeLessThan(bands[index])
      expect(radius).toBeGreaterThan(bands[index + 1])
    })
  })
})

describe('percentOf', () => {
  it('formats a share of the view box as a CSS percentage', () => {
    expect(percentOf(610, 1220)).toBe('50%')
  })
})
