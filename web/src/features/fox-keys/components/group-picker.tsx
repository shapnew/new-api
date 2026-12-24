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
import { useTranslation } from 'react-i18next'

import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import {
  ApiKeyGroupCombobox,
  type ApiKeyGroupOption,
} from '@/features/keys/components/api-key-group-combobox'
import { cn } from '@/lib/utils'

import { ratioText } from '../hooks/use-group-ratios'

/** Beyond this many choices the searchable combobox reads better. */
const MAX_CARDS = 6

type KeyGroupPickerProps = {
  options: ApiKeyGroupOption[]
  value: string
  onValueChange: (value: string) => void
  userGroup: string
  userGroupRatio?: number | string
  placeholder: string
}

type GroupCard = { value: string; title: string; description: string }

/**
 * Group choice as radio cards: follow the account's group (empty value,
 * the backend default), each usable group with its ratio, and cross-group
 * auto. Long lists fall back to the upstream searchable combobox.
 */
export function KeyGroupPicker(props: KeyGroupPickerProps) {
  const { t } = useTranslation()
  const plain = props.options.filter((option) => option.value !== 'auto')
  const auto = props.options.find((option) => option.value === 'auto')

  if (props.options.length > MAX_CARDS) {
    const comboboxOptions = props.options.some((option) => option.value === '')
      ? props.options
      : [{ value: '', label: t('Follow user group') }, ...props.options]
    return (
      <ApiKeyGroupCombobox
        options={comboboxOptions}
        value={props.value}
        onValueChange={props.onValueChange}
        placeholder={props.placeholder}
      />
    )
  }

  const cards: GroupCard[] = [
    {
      value: '',
      title: t('Follow your account group'),
      description: props.userGroup
        ? t('Currently {{group}} {{ratio}}', {
            group: props.userGroup,
            ratio: ratioText(props.userGroupRatio),
          }).trim()
        : t('Uses whatever group your account is in'),
    },
    ...plain.map((option) => ({
      value: option.value,
      title: option.label,
      description: [
        option.desc && option.desc !== option.value ? option.desc : '',
        ratioText(option.ratio),
      ]
        .filter(Boolean)
        .join(' · '),
    })),
    ...(auto
      ? [
          {
            value: 'auto',
            title: t('Cross-group (auto)'),
            description: t(
              "Tries your groups in order and moves to the next one when a group's channels fail"
            ),
          },
        ]
      : []),
  ]

  return (
    <RadioGroup
      value={props.value}
      onValueChange={(value) => props.onValueChange(String(value ?? ''))}
      className='gap-2'
    >
      {cards.map((card) => {
        const selected = props.value === card.value
        return (
          <label
            key={card.value || 'follow'}
            className={cn(
              'hover:border-fox-line-strong flex cursor-pointer items-start gap-3 rounded-xl border px-4 py-3 transition-colors',
              selected &&
                'border-fox-clay bg-fox-clay-soft/50 hover:border-fox-clay'
            )}
          >
            <RadioGroupItem value={card.value} className='mt-0.5' />
            <span className='min-w-0'>
              <span className='text-foreground block text-[14px] leading-5'>
                {card.title}
              </span>
              {card.description && (
                <span className='text-muted-foreground block text-[12.5px] leading-5'>
                  {card.description}
                </span>
              )}
            </span>
          </label>
        )
      })}
    </RadioGroup>
  )
}
