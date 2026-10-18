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
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { DateTimePicker } from '@/components/datetime-picker'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { toIntlLocale } from '@/i18n/languages'

type ExpiryPreset = 'never' | 'hour' | 'day' | 'month' | 'custom'

/** months, days, hours: the drawer's own preset arithmetic. */
const PRESET_OFFSET: Record<
  'hour' | 'day' | 'month',
  [number, number, number]
> = {
  hour: [0, 0, 1],
  day: [0, 1, 0],
  month: [1, 0, 0],
}

type KeyExpiryPickerProps = {
  value: Date | undefined
  onChange: (value: Date | undefined) => void
  /** The drawer's handleSetExpiry(months, days, hours); 0,0,0 means never. */
  onPreset: (months: number, days: number, hours: number) => void
}

/**
 * Expiry as chips: never, 1 hour, 1 day, 1 month, or a custom date. A key
 * that already has a date opens on "custom" so the exact time is visible.
 */
export function KeyExpiryPicker(props: KeyExpiryPickerProps) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const [preset, setPreset] = useState<ExpiryPreset>('never')
  // No date means "never". A date that no chip produced (an existing key,
  // or a value loaded after mount) shows as "custom" with the picker open.
  let active: ExpiryPreset = preset
  if (!props.value) active = 'never'
  else if (preset === 'never') active = 'custom'

  const choose = (next: ExpiryPreset) => {
    setPreset(next)
    if (next === 'never') {
      props.onPreset(0, 0, 0)
    } else if (next === 'custom') {
      if (!props.value) props.onPreset(...PRESET_OFFSET.month)
    } else {
      props.onPreset(...PRESET_OFFSET[next])
    }
  }

  const options: { value: ExpiryPreset; label: string }[] = [
    { value: 'never', label: t('Never expires') },
    { value: 'hour', label: t('1 Hour') },
    { value: 'day', label: t('1 Day') },
    { value: 'month', label: t('1 Month') },
    { value: 'custom', label: t('Custom') },
  ]

  return (
    <div className='space-y-2.5'>
      <ToggleGroup
        value={[active]}
        onValueChange={(values) => {
          const next = options.find((option) => option.value === values[0])
          if (next) choose(next.value)
        }}
        spacing={2}
        aria-label={t('Expiration Time')}
        className='flex-wrap'
      >
        {options.map((option) => (
          <ToggleGroupItem
            key={option.value}
            value={option.value}
            className='text-muted-foreground hover:text-foreground aria-pressed:border-fox-clay aria-pressed:bg-fox-clay-soft aria-pressed:text-fox-clay-ink h-9 rounded-full border px-3.5 text-[13px] font-normal'
          >
            {option.label}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      {active === 'custom' && (
        <DateTimePicker
          value={props.value}
          onChange={props.onChange}
          placeholder={t('Never expires')}
          className='min-w-0 [&_input[type=time]]:w-24 sm:[&_input[type=time]]:w-32'
        />
      )}
      {active !== 'custom' && props.value && (
        <p className='text-muted-foreground text-[12.5px]'>
          {t('Expires {{date}}', {
            date: new Intl.DateTimeFormat(locale, {
              dateStyle: 'medium',
              timeStyle: 'short',
            }).format(props.value),
          })}
        </p>
      )}
    </div>
  )
}
