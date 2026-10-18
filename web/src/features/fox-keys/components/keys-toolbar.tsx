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
import type { Table } from '@tanstack/react-table'
import { Search, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import {
  DATA_TABLE_VIEW_MODES,
  DataTableViewOptions,
  type DataTableViewMode,
} from '@/components/data-table'
import { FoxSegmented } from '@/components/fox/fox-segmented'
import { Button } from '@/components/ui/button'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from '@/components/ui/input-group'
import { API_KEY_STATUS_OPTIONS } from '@/features/keys/constants'
import type { ApiKey } from '@/features/keys/types'
import { useDebounce } from '@/hooks/use-debounce'

export const KEY_STATUS_ALL = 'all'

type KeysToolbarProps = {
  table: Table<ApiKey>
  total: number
  status: string
  onStatusChange: (status: string) => void
  search: string
  onSearchChange: (value: string) => void
  view: DataTableViewMode
  onViewChange: (view: DataTableViewMode) => void
  selecting: boolean
  onSelectingChange: (selecting: boolean) => void
}

/**
 * One row of controls for both key views: status tabs, a single search box
 * (name, or a pasted sk- key), batch mode for tickets and the view switch.
 */
export function KeysToolbar(props: KeysToolbarProps) {
  const { t } = useTranslation()
  const [input, setInput] = useState(props.search)
  const [pending, setPending] = useState(props.search)
  const composing = useRef(false)
  const debounced = useDebounce(pending, 400)
  const onSearchChange = useRef(props.onSearchChange)
  onSearchChange.current = props.onSearchChange
  const latestSearch = useRef(props.search)
  latestSearch.current = props.search

  useEffect(() => {
    // Follow the URL when it changes elsewhere (reset, back button).
    if (!composing.current) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setInput(props.search)
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPending(props.search)
  }, [props.search])

  // Only a settled edit searches; an outside URL change resets pending above
  // and settles to the same value, so it never bounces back.
  useEffect(() => {
    if (debounced !== latestSearch.current) onSearchChange.current(debounced)
  }, [debounced])

  const update = (value: string) => {
    setInput(value)
    if (!composing.current) setPending(value)
  }
  const tickets = props.view === DATA_TABLE_VIEW_MODES.CARD

  return (
    <div className='flex flex-wrap items-center gap-2.5'>
      <FoxSegmented
        aria-label={t('Status')}
        value={props.status}
        onValueChange={props.onStatusChange}
        className='max-w-full [scrollbar-width:none] overflow-x-auto'
        options={[
          {
            value: KEY_STATUS_ALL,
            label: (
              <>
                {t('All')}
                <span className='tabular-nums opacity-70'>{props.total}</span>
              </>
            ),
          },
          ...API_KEY_STATUS_OPTIONS.map((option) => ({
            value: option.value,
            label: t(option.label),
          })),
        ]}
      />
      <InputGroup className='bg-card h-10 min-w-[220px] flex-1 rounded-full sm:max-w-sm'>
        <InputGroupAddon>
          <Search aria-hidden />
        </InputGroupAddon>
        <InputGroupInput
          value={input}
          onChange={(event) => update(event.target.value)}
          onCompositionStart={() => {
            composing.current = true
          }}
          onCompositionEnd={(event) => {
            composing.current = false
            update(event.currentTarget.value)
          }}
          placeholder={t('Search by name, or paste a key starting with sk-')}
          aria-label={t('Search API keys')}
        />
        {input && (
          <InputGroupAddon align='inline-end'>
            <InputGroupButton
              size='icon-xs'
              aria-label={t('Clear search')}
              onClick={() => update('')}
            >
              <X />
            </InputGroupButton>
          </InputGroupAddon>
        )}
      </InputGroup>
      <div className='ml-auto flex items-center gap-2'>
        {tickets ? (
          <Button
            type='button'
            variant={props.selecting ? 'outline' : 'ghost'}
            size='sm'
            className={
              props.selecting ? 'border-fox-clay text-fox-clay-ink' : undefined
            }
            onClick={() => {
              if (props.selecting) props.table.resetRowSelection()
              props.onSelectingChange(!props.selecting)
            }}
          >
            {props.selecting ? t('Done') : t('Batch manage')}
          </Button>
        ) : (
          <DataTableViewOptions table={props.table} />
        )}
        <FoxSegmented<DataTableViewMode>
          aria-label={t('View mode')}
          size='sm'
          value={props.view}
          onValueChange={(view) => {
            props.table.resetRowSelection()
            props.onSelectingChange(false)
            props.onViewChange(view)
          }}
          options={[
            { value: DATA_TABLE_VIEW_MODES.CARD, label: t('Tickets') },
            { value: DATA_TABLE_VIEW_MODES.TABLE, label: t('Table') },
          ]}
        />
      </div>
    </div>
  )
}
