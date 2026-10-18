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
import { cn } from '@/lib/utils'

interface DecorRecordProps {
  label: string
  className?: string
}

/** A small spinning record used as an ornament (one CSS transform loop). */
export function DecorRecord(props: DecorRecordProps) {
  return (
    <div
      className={cn('@container relative aspect-square', props.className)}
      aria-hidden='true'
    >
      <div
        className='fox-decor-spin absolute inset-0 rounded-full'
        style={{
          background:
            'radial-gradient(circle closest-side, var(--fox-clay) 0 31%, #0d0c0b 31% 33%, transparent 33%), repeating-radial-gradient(circle, #171513 0 1.2px, #211e1b 1.2px 2.4px)',
          boxShadow: '0 24px 40px -20px rgb(var(--fox-shadow-rgb) / 0.55)',
        }}
      >
        {/* Sized to the record (container units) so the site name fits small records too. */}
        <span className='font-fox-serif absolute top-[39%] left-1/2 max-w-[34%] -translate-x-1/2 truncate text-[6.5cqw] leading-none font-semibold text-[#fff6ea]'>
          {props.label}
        </span>
      </div>
      <div
        className='absolute inset-0 rounded-full'
        style={{
          background:
            'conic-gradient(from 20deg, transparent 0deg, rgb(255 244 228 / 0.16) 26deg, transparent 54deg, transparent 180deg, rgb(255 244 228 / 0.12) 206deg, transparent 234deg)',
        }}
      />
    </div>
  )
}
