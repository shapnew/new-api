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

import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { cn } from '@/lib/utils'

export type FoxFilterOption = {
  value: string
  label: string
  /** Extra text on the right of the option, e.g. a group ratio. */
  hint?: string
  icon?: ReactNode
}

type FoxFilterSelectProps = {
  /** Short field name shown inside the trigger, e.g. "Group". */
  label: string
  value: string
  options: FoxFilterOption[]
  onValueChange: (value: string) => void
  /** The "everything" value; the trigger is highlighted when another value is chosen. */
  allValue?: string
  /** Text shown in the trigger instead of the chosen label (e.g. masked). */
  displayValue?: string
  className?: string
  disabled?: boolean
}

/**
 * Compact filter dropdown for FoxAPI list pages: "Group  All ▾" in a pill.
 * The trigger turns clay when a filter other than "all" is active.
 */
export function FoxFilterSelect(props: FoxFilterSelectProps) {
  const selected = props.options.find((option) => option.value === props.value)
  const active = props.allValue != null && props.value !== props.allValue
  return (
    <Select
      items={props.options.map((option) => ({
        value: option.value,
        label: option.label,
      }))}
      value={props.value}
      disabled={props.disabled}
      onValueChange={(value) => {
        if (value != null) props.onValueChange(String(value))
      }}
    >
      <SelectTrigger
        aria-label={props.label}
        className={cn(
          'bg-card h-9 max-w-full min-w-0 rounded-full px-3.5 text-[13px] shadow-none',
          active && 'border-fox-clay/50 bg-fox-clay-soft text-fox-clay-ink',
          props.className
        )}
      >
        <span
          className={cn(
            'shrink-0',
            active ? 'text-fox-clay-ink/75' : 'text-muted-foreground'
          )}
        >
          {props.label}
        </span>
        <SelectValue className='min-w-0'>
          <span className='truncate'>
            {props.displayValue ?? selected?.label ?? props.value}
          </span>
        </SelectValue>
      </SelectTrigger>
      <SelectContent
        alignItemWithTrigger={false}
        align='start'
        className='max-h-80 max-w-[calc(100vw-2rem)] min-w-48'
      >
        <SelectGroup>
          {props.options.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.icon}
              <span className='truncate'>{option.label}</span>
              {option.hint && (
                <span className='text-muted-foreground ml-auto pl-3 font-mono text-xs'>
                  {option.hint}
                </span>
              )}
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  )
}
