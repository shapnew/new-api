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

export type FoxPillTone =
  | 'clay'
  | 'olive'
  | 'sky'
  | 'kraft'
  | 'fig'
  | 'danger'
  | 'neutral'

const TONE_CLASS: Record<FoxPillTone, string> = {
  clay: 'bg-fox-clay-soft text-fox-clay-ink',
  olive: 'bg-fox-olive-soft text-fox-olive-ink',
  sky: 'bg-fox-sky/12 text-fox-sky',
  kraft: 'bg-fox-kraft-soft text-fox-kraft',
  fig: 'bg-fox-fig/12 text-fox-fig',
  danger: 'bg-destructive/10 text-destructive',
  neutral: 'bg-fox-paper text-muted-foreground',
}

interface FoxPillProps {
  tone: FoxPillTone
  children: React.ReactNode
  className?: string
  title?: string
}

/** A small warm label: billing mode, key status, log type. */
export function FoxPill(props: FoxPillProps) {
  return (
    <span
      title={props.title}
      className={cn(
        'inline-flex items-center rounded-md px-1.5 py-px text-[12px] leading-5 font-normal whitespace-nowrap',
        TONE_CLASS[props.tone],
        props.className
      )}
    >
      {props.children}
    </span>
  )
}
