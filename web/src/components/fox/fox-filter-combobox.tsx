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
import { UnfoldMoreIcon } from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { cn } from '@/lib/utils'

import type { FoxFilterOption } from './fox-filter-select'

const ALL_ITEM = '\u0000all'
const CUSTOM_ITEM = '\u0000custom'

type FoxFilterComboboxProps = {
  /** Short field name shown inside the trigger, e.g. "Model". */
  label: string
  /** The chosen value; an empty string means "all". */
  value: string
  options: FoxFilterOption[]
  onValueChange: (value: string) => void
  allLabel: string
  /** Text shown in the trigger instead of the chosen label (e.g. masked). */
  displayValue?: string
  searchPlaceholder: string
  /** Let the typed text itself be chosen, for values the list does not know. */
  allowCustom?: boolean
  className?: string
}

/**
 * Searchable twin of FoxFilterSelect for long lists (models, key names): the
 * same "Model  All ▾" pill, opening a search box with the options under it.
 */
export function FoxFilterCombobox(props: FoxFilterComboboxProps) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')
  const term = search.trim()
  const active = props.value !== ''
  const selected = props.options.find((option) => option.value === props.value)
  const shown =
    props.displayValue ?? selected?.label ?? (props.value || props.allLabel)
  const filtered = useMemo(() => {
    const query = term.toLowerCase()
    if (!query) return props.options
    return props.options.filter(
      (option) =>
        option.value.toLowerCase().includes(query) ||
        option.label.toLowerCase().includes(query)
    )
  }, [props.options, term])
  const showCustom =
    props.allowCustom === true &&
    term !== '' &&
    !props.options.some((option) => option.value === term)

  const choose = (value: string) => {
    setOpen(false)
    setSearch('')
    if (value !== props.value) props.onValueChange(value)
  }

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (!next) setSearch('')
      }}
    >
      <PopoverTrigger
        render={
          <Button
            type='button'
            variant='outline'
            aria-label={`${props.label}: ${shown}`}
            className={cn(
              'bg-card h-9 max-w-full min-w-0 justify-start gap-1.5 rounded-full px-3.5 text-[13px] font-normal shadow-none',
              active &&
                'border-fox-clay/50 bg-fox-clay-soft text-fox-clay-ink hover:bg-fox-clay-soft hover:text-fox-clay-ink',
              props.className
            )}
          />
        }
      >
        <span
          className={cn(
            'shrink-0',
            active ? 'text-fox-clay-ink/75' : 'text-muted-foreground'
          )}
        >
          {props.label}
        </span>
        <span className='min-w-0 truncate'>{shown}</span>
        <HugeiconsIcon
          icon={UnfoldMoreIcon}
          strokeWidth={2}
          className='text-muted-foreground ml-auto size-4 shrink-0'
          aria-hidden='true'
        />
      </PopoverTrigger>
      <PopoverContent
        align='start'
        className='w-[min(20rem,calc(100vw-2rem))] gap-0 overflow-hidden p-0'
      >
        <Command shouldFilter={false}>
          <CommandInput
            placeholder={props.searchPlaceholder}
            value={search}
            onValueChange={setSearch}
          />
          <CommandList className='max-h-72'>
            <CommandEmpty>{t('No results found')}</CommandEmpty>
            <CommandGroup>
              {term === '' && (
                <CommandItem
                  value={ALL_ITEM}
                  data-checked={active ? undefined : 'true'}
                  onSelect={() => choose('')}
                >
                  <span className='min-w-0 flex-1 truncate'>
                    {props.allLabel}
                  </span>
                </CommandItem>
              )}
              {showCustom && (
                <CommandItem value={CUSTOM_ITEM} onSelect={() => choose(term)}>
                  <span className='min-w-0 flex-1 truncate'>
                    {t('Use “{{value}}”', { value: term })}
                  </span>
                </CommandItem>
              )}
              {filtered.map((option) => (
                <CommandItem
                  key={option.value}
                  value={option.value}
                  data-checked={
                    option.value === props.value ? 'true' : undefined
                  }
                  onSelect={() => choose(option.value)}
                >
                  {option.icon}
                  <span className='min-w-0 flex-1 truncate'>
                    {option.label}
                  </span>
                  {option.hint && (
                    <span className='text-muted-foreground font-mono text-xs'>
                      {option.hint}
                    </span>
                  )}
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}
