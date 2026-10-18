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
import { Minus, Plus } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

type QuantityStepperProps = {
  value: number | undefined
  onChange: (value: number) => void
  max?: number
  /** Set by FormControl so the field label points at the number input. */
  id?: string
  'aria-describedby'?: string
  'aria-invalid'?: boolean
}

/** − 1 + stepper for how many keys to create at once. */
export function QuantityStepper(props: QuantityStepperProps) {
  const { t } = useTranslation()
  const value = props.value && props.value > 0 ? props.value : 1
  const max = props.max ?? 100
  const set = (next: number) => props.onChange(Math.min(max, Math.max(1, next)))
  return (
    <div className='inline-flex w-fit items-center rounded-xl border'>
      <Button
        type='button'
        variant='ghost'
        size='icon-lg'
        aria-label={t('Decrease quantity')}
        disabled={value <= 1}
        onClick={() => set(value - 1)}
      >
        <Minus />
      </Button>
      <Input
        type='number'
        inputMode='numeric'
        min={1}
        max={max}
        value={value}
        id={props.id}
        aria-label={props.id ? undefined : t('Quantity')}
        aria-describedby={props['aria-describedby']}
        aria-invalid={props['aria-invalid']}
        onChange={(event) => set(Number.parseInt(event.target.value, 10) || 1)}
        className='h-9 w-14 [appearance:textfield] border-0 bg-transparent px-0 text-center shadow-none focus-visible:ring-0 dark:bg-transparent [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none'
      />
      <Button
        type='button'
        variant='ghost'
        size='icon-lg'
        aria-label={t('Increase quantity')}
        disabled={value >= max}
        onClick={() => set(value + 1)}
      >
        <Plus />
      </Button>
    </div>
  )
}
