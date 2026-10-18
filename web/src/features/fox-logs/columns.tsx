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
import type { ColumnDef } from '@tanstack/react-table'
import { useTranslation } from 'react-i18next'

import { useCommonLogsColumns } from '@/features/usage-logs/components/columns/common-logs-columns'
import type { UsageLog } from '@/features/usage-logs/data/schema'

import {
  LogCostCell,
  LogDetailsTrigger,
  LogKeyCell,
  LogModelCell,
  LogTimeCell,
  LogTimingCell,
  LogTokensCell,
} from './components/log-cells'

/**
 * FoxAPI columns for the call logs. Column ids match the upstream ones so
 * saved column visibility and the URL filters keep working; the admin
 * channel and user cells are reused unchanged. Stream and timing share one
 * column, and every row opens the receipt drawer.
 */
export function useFoxCommonLogsColumns(
  isAdmin: boolean,
  isRoot: boolean,
  showBillingSource: boolean,
  onOpenLog: (log: UsageLog) => void
): ColumnDef<UsageLog>[] {
  const { t } = useTranslation()
  const base = useCommonLogsColumns(isAdmin, isRoot, showBillingSource)
  const baseColumn = (id: string) =>
    base.find(
      (column) =>
        column.id === id ||
        ('accessorKey' in column && column.accessorKey === id)
    )
  const time = baseColumn('created_at')
  const channel = baseColumn('channel')
  const user = baseColumn('user')

  const columns: ColumnDef<UsageLog>[] = [
    {
      ...time,
      accessorKey: 'created_at',
      header: t('Time'),
      cell: ({ row }) => <LogTimeCell log={row.original} />,
      enableHiding: false,
      size: 120,
    },
  ]
  if (isAdmin && channel) columns.push(channel)
  if (isAdmin && user) columns.push(user)
  columns.push(
    {
      accessorKey: 'model_name',
      header: t('Model'),
      cell: ({ row }) => <LogModelCell log={row.original} />,
      meta: { mobileTitle: true },
    },
    {
      accessorKey: 'token_name',
      header: t('Key'),
      cell: ({ row }) => <LogKeyCell log={row.original} />,
      size: 160,
    },
    {
      accessorKey: 'use_time',
      header: t('Mode · Time'),
      cell: ({ row }) => <LogTimingCell log={row.original} />,
      meta: { label: t('Mode · Time') },
    },
    {
      accessorKey: 'prompt_tokens',
      header: t('Input / Output'),
      cell: ({ row }) => <LogTokensCell log={row.original} />,
      meta: { label: t('Input / Output') },
    },
    {
      accessorKey: 'quota',
      header: t('Cost'),
      cell: ({ row }) => (
        <LogCostCell log={row.original} showBillingSource={showBillingSource} />
      ),
    },
    {
      accessorKey: 'content',
      header: () => <span className='sr-only'>{t('Details')}</span>,
      cell: ({ row }) => (
        <LogDetailsTrigger log={row.original} onOpen={onOpenLog} />
      ),
      enableHiding: false,
      enableSorting: false,
      size: 48,
      maxSize: 56,
    }
  )
  return columns
}
