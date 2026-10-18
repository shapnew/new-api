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
import { Check } from 'lucide-react'
import type { ReactNode } from 'react'

import { cn } from '@/lib/utils'

interface StepCardProps {
  number: number
  title: string
  description: string
  done: boolean
  active: boolean
  children: ReactNode
}

/** One numbered step of the onboarding card. */
export function StepCard(props: StepCardProps) {
  let badgeClass = 'bg-fox-paper text-muted-foreground'
  if (props.done) {
    badgeClass = 'bg-fox-olive text-white'
  } else if (props.active) {
    badgeClass =
      'bg-primary text-primary-foreground shadow-[0_0_0_6px_var(--fox-clay-soft)]'
  }

  return (
    <div
      className={cn(
        'relative rounded-2xl border p-5 transition-colors',
        props.active ? 'border-fox-clay/50 bg-card' : 'border-border bg-card/70'
      )}
    >
      <div className='flex items-center gap-3'>
        <span
          className={cn(
            'font-fox-serif relative z-10 inline-flex size-10 shrink-0 items-center justify-center rounded-full text-[17px] font-semibold transition-colors',
            badgeClass
          )}
        >
          {props.done ? (
            <Check className='size-[18px]' strokeWidth={2.6} />
          ) : (
            props.number
          )}
        </span>
        <div className='min-w-0'>
          <h3 className='font-fox-serif text-foreground text-[1.15rem] font-semibold'>
            {props.title}
          </h3>
          <p className='text-muted-foreground text-[13px]'>
            {props.description}
          </p>
        </div>
      </div>
      <div className='mt-4'>{props.children}</div>
    </div>
  )
}
