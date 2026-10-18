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
import { useEffect, useState } from 'react'

import { cn } from '@/lib/utils'

interface SlotNumberProps {
  /** Already formatted value, e.g. "$12.34" or "¥ 1,280". */
  value: string
  className?: string
}

const DIGITS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9']

/**
 * Odometer-style number: every digit is a vertical strip that slides to its
 * value with a CSS transform transition (compositor only). Non-digit
 * characters — currency symbols, separators, suffixes — render as-is, so the
 * project's currency formatter stays the single source of the text.
 */
export function SlotNumber(props: SlotNumberProps) {
  const [mounted, setMounted] = useState(false)

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => setMounted(true))
    return () => window.cancelAnimationFrame(frame)
  }, [])

  const chars = [...props.value]
  return (
    <span
      role='img'
      aria-label={props.value}
      className={cn('inline-flex items-baseline tabular-nums', props.className)}
    >
      {chars.map((char, index) => {
        // Key digits by their position from the right so units stay put when
        // the number grows or shrinks.
        const slot = `slot-${chars.length - index}`
        if (!DIGITS.includes(char)) {
          return (
            <span key={`${slot}-${char}`} aria-hidden='true'>
              {char}
            </span>
          )
        }
        const digit = mounted ? Number(char) : 0
        return (
          <span
            key={slot}
            aria-hidden='true'
            className='relative inline-block h-[1.15em] w-[0.62em] overflow-hidden align-baseline'
          >
            <span
              className='absolute inset-x-0 top-0 flex flex-col transition-transform duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none'
              style={{ transform: `translateY(-${digit * 10}%)` }}
            >
              {DIGITS.map((value) => (
                <span
                  key={value}
                  className='flex h-[1.15em] items-center justify-center leading-none'
                >
                  {value}
                </span>
              ))}
            </span>
          </span>
        )
      })}
    </span>
  )
}
