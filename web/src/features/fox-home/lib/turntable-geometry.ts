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
 * Turntable geometry, in plinth units (1220 × 1000). The record and the tone
 * arm share this space, so the needle lands exactly on each track's band.
 */
export const VIEWBOX = { width: 1220, height: 1000 } as const
/** Spindle centre. */
export const SPINDLE = { x: 470, y: 500 } as const
export const RECORD_RADIUS = 410
const OUTER_GROOVE = 396
const INNER_GROOVE = 176
/** Tone-arm pivot. */
export const PIVOT = { x: 1068, y: 172 } as const
/** Needle offset from the pivot when the arm points straight down (0°). */
export const ARM = { dx: -22, dy: 652 } as const
/** Degrees: needle parked beside the record. */
export const REST_ANGLE = 5

/** Radii separating the tracks, outermost first (count + 1 values). */
export function trackBands(count: number): number[] {
  const safe = Math.max(1, count)
  return Array.from(
    { length: safe + 1 },
    (_, index) => OUTER_GROOVE - (index * (OUTER_GROOVE - INNER_GROOVE)) / safe
  )
}

export function needleAt(degrees: number) {
  const angle = (degrees * Math.PI) / 180
  return {
    x: PIVOT.x + ARM.dx * Math.cos(angle) - ARM.dy * Math.sin(angle),
    y: PIVOT.y + ARM.dx * Math.sin(angle) + ARM.dy * Math.cos(angle),
  }
}

/** Arm angle whose needle sits at `radius` from the spindle (bisection). */
export function angleForRadius(radius: number) {
  let low = 0
  let high = 70
  for (let iteration = 0; iteration < 40; iteration++) {
    const middle = (low + high) / 2
    const needle = needleAt(middle)
    const distance = Math.hypot(needle.x - SPINDLE.x, needle.y - SPINDLE.y)
    if (distance > radius) {
      low = middle
    } else {
      high = middle
    }
  }
  return (low + high) / 2
}

/** Arm angle for the middle of every track band. */
export function trackAngles(count: number): number[] {
  const bands = trackBands(count)
  return bands
    .slice(0, -1)
    .map((outer, index) => angleForRadius((outer + bands[index + 1]) / 2 + 6))
}

/** Faint rings drawn between tracks, as a CSS radial-gradient stop list. */
export function bandRingStops(count: number) {
  return trackBands(count)
    .slice(1, -1)
    .map((band) => {
      const percent = (band / RECORD_RADIUS) * 100
      return `transparent ${percent - 0.45}%, rgb(255 244 230 / 0.075) ${percent - 0.45}% ${percent + 0.25}%, transparent ${percent + 0.25}%`
    })
    .join(', ')
}

/** Percentage of a viewBox dimension, for absolutely positioned layers. */
export function percentOf(value: number, of: number) {
  return `${(value / of) * 100}%`
}
