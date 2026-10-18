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
import type { ReactNode } from 'react'

import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { cn } from '@/lib/utils'

export type FoxSegmentedOption<T extends string> = {
  value: T
  label: ReactNode
  title?: string
}

type FoxSegmentedProps<T extends string> = {
  value: T
  options: FoxSegmentedOption<T>[]
  onValueChange: (value: T) => void
  'aria-label': string
  size?: 'sm' | 'default'
  className?: string
}

/**
 * FoxAPI segmented control: a paper track with the active option raised as
 * a card. Single choice; clicking the active option keeps it selected.
 */
export function FoxSegmented<T extends string>(props: FoxSegmentedProps<T>) {
  const small = props.size === 'sm'
  return (
    <ToggleGroup
      value={[props.value]}
      onValueChange={(values) => {
        const next = props.options.find((option) => option.value === values[0])
        if (next && next.value !== props.value) props.onValueChange(next.value)
      }}
      aria-label={props['aria-label']}
      className={cn(
        'bg-fox-paper max-w-full shrink-0 rounded-[11px] p-[3px]',
        props.className
      )}
    >
      {props.options.map((option) => (
        <ToggleGroupItem
          key={option.value}
          value={option.value}
          title={option.title}
          className={cn(
            'text-muted-foreground hover:text-foreground rounded-[8px] px-3 font-normal hover:bg-transparent',
            'aria-pressed:bg-card aria-pressed:text-foreground aria-pressed:shadow-[0_1px_2px_rgb(0_0_0/0.06),0_0_0_1px_var(--border)]',
            small ? 'h-7 text-[12.5px]' : 'h-8 text-[13px]'
          )}
        >
          {option.label}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  )
}
