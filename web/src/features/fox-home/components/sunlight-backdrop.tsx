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
import leafShadow from '@/assets/fox/leaf-shadow.webp'
import { cn } from '@/lib/utils'

interface SunlightBackdropProps {
  strong?: boolean
  className?: string
}

/**
 * Late-afternoon light: two static gradients plus a slowly swaying leaf
 * shadow. Compositor-only (one transform animation), no filters or blending.
 */
export function SunlightBackdrop(props: SunlightBackdropProps) {
  const glow = props.strong ? 0.95 : 0.7
  const beam = props.strong ? 0.5 : 0.3
  return (
    <div
      aria-hidden='true'
      className={cn(
        'pointer-events-none absolute inset-0 overflow-hidden',
        props.className
      )}
    >
      <div
        className='absolute inset-0 dark:opacity-15'
        style={{
          background: `radial-gradient(110% 75% at 88% -12%, rgb(255 233 200 / ${glow}), transparent 58%), linear-gradient(112deg, transparent 32%, rgb(255 240 214 / ${beam}) 50%, transparent 66%)`,
        }}
      />
      <img
        src={leafShadow}
        alt=''
        draggable={false}
        className='fox-leaf-sway absolute -top-[6%] -right-[4%] w-[min(1180px,86vw)] max-w-none opacity-90 select-none dark:opacity-0'
      />
    </div>
  )
}
