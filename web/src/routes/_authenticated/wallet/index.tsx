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
import { createFileRoute } from '@tanstack/react-router'
import { z } from 'zod'

import { Wallet } from '@/features/wallet'

const walletSearchSchema = z.object({
  show_history: z.boolean().optional(),
  // Quick top-up from the console overview: preselect an amount and method,
  // then open the usual confirmation. Invalid values are simply ignored.
  topup_amount: z.coerce.number().positive().optional().catch(undefined),
  topup_method: z.string().max(64).optional().catch(undefined),
})

export const Route = createFileRoute('/_authenticated/wallet/')({
  component: RouteComponent,
  validateSearch: walletSearchSchema,
})

function RouteComponent() {
  const { show_history, topup_amount, topup_method } = Route.useSearch()
  return (
    <Wallet
      initialShowHistory={show_history}
      initialTopup={
        topup_amount
          ? { amount: topup_amount, method: topup_method }
          : undefined
      }
    />
  )
}
