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
import { Copy, Loader2, Trash2 } from 'lucide-react'
import { useCallback, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { ApiKeysMultiDeleteDialog } from '@/features/keys/components/api-keys-multi-delete-dialog'
import { useApiKeys } from '@/features/keys/components/api-keys-provider'
import type { ApiKey } from '@/features/keys/types'
import { copyToClipboard } from '@/lib/copy-to-clipboard'

/** Batch strip for the ticket view: select all, copy keys, delete. */
export function KeyBatchStrip(props: { table: Table<ApiKey> }) {
  const { t } = useTranslation()
  const { resolveRealKeysBatch } = useApiKeys()
  const [copying, setCopying] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const selected = props.table.getFilteredSelectedRowModel().rows
  const allSelected = props.table.getIsAllPageRowsSelected()
  const someSelected = props.table.getIsSomePageRowsSelected()

  // Same output as the table's bulk copy: one "name<TAB>key" line per key.
  const copySelected = useCallback(async () => {
    if (selected.length === 0) return
    setCopying(true)
    try {
      const keys = await resolveRealKeysBatch(
        selected.map((row) => row.original.id)
      )
      const lines = selected.flatMap((row) =>
        keys[row.original.id]
          ? [`${row.original.name}\t${keys[row.original.id]}`]
          : []
      )
      if (lines.length > 0) {
        if (await copyToClipboard(lines.join('\n'))) {
          toast.success(t('Copied {{count}} key(s)', { count: lines.length }))
        } else {
          toast.error(t('Failed to copy keys'))
        }
      }
    } catch {
      toast.error(t('Failed to copy keys'))
    } finally {
      setCopying(false)
    }
  }, [resolveRealKeysBatch, selected, t])

  return (
    <div className='border-fox-clay/40 bg-fox-clay-soft/70 flex flex-wrap items-center gap-3 rounded-2xl border px-4 py-3'>
      <Checkbox
        checked={allSelected}
        indeterminate={someSelected && !allSelected}
        onCheckedChange={(value) =>
          props.table.toggleAllPageRowsSelected(!!value)
        }
        aria-label={t('Select all')}
      />
      <span className='text-foreground text-[13.5px]'>
        {t('Selected: {{count}}', { count: selected.length })}
      </span>
      <div className='ml-auto flex flex-wrap items-center gap-2'>
        <Button
          type='button'
          variant='outline'
          size='sm'
          disabled={selected.length === 0 || copying}
          onClick={() => void copySelected()}
        >
          {copying ? <Loader2 className='animate-spin' /> : <Copy />}
          {t('Copy selected keys')}
        </Button>
        <Button
          type='button'
          variant='destructive'
          size='sm'
          disabled={selected.length === 0}
          onClick={() => setConfirmDelete(true)}
        >
          <Trash2 />
          {t('Delete selected API keys')}
        </Button>
      </div>
      <ApiKeysMultiDeleteDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        table={props.table}
      />
    </div>
  )
}
