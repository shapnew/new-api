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
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { api } from '@/lib/api'

import { CheckinCalendarCard } from '../components/checkin-calendar-card'

async function renderCard() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  const router = createRouter({
    routeTree: createRootRoute({
      component: () => (
        <CheckinCalendarCard
          checkinEnabled
          turnstileEnabled={false}
          turnstileSiteKey=''
        />
      ),
    }),
    history: createMemoryHistory({ initialEntries: ['/profile'] }),
  })
  await router.load()

  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  )
}

describe('CheckinCalendarCard top-up threshold', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', {
      getItem: () => null,
      setItem: () => undefined,
      removeItem: () => undefined,
    })
  })

  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('locks check-in and displays top-up requirement when user is below threshold', async () => {
    vi.spyOn(api, 'get').mockResolvedValue({
      data: {
        success: true,
        data: {
          enabled: true,
          min_topup_usd: 5,
          min_topup_quota: 2500000,
          cumulative_topup_quota: 1000000,
          remaining_topup_quota: 1500000,
          eligible_to_checkin: false,
          stats: {
            checked_in_today: false,
            total_checkins: 0,
            total_quota: 0,
            checkin_count: 0,
            records: [],
          },
        },
      },
    })

    await renderCard()

    const lockButton = await screen.findByRole('button', {
      name: 'Top up to unlock',
    })
    expect(lockButton).toBeDisabled()
    expect(
      screen.getByText(/Top up at least .* to unlock daily check-in/i)
    ).toBeInTheDocument()
    expect(
      screen.getByText(/Requires cumulative top-up of at least/i)
    ).toBeInTheDocument()
    expect(
      screen.getByRole('link', { name: 'Go to Wallet' })
    ).toHaveAttribute('href', '/wallet')
  })

  it('allows check-in when user meets the top-up threshold', async () => {
    const user = userEvent.setup()
    vi.spyOn(api, 'get').mockResolvedValue({
      data: {
        success: true,
        data: {
          enabled: true,
          min_topup_usd: 5,
          min_topup_quota: 2500000,
          cumulative_topup_quota: 2500000,
          remaining_topup_quota: 0,
          eligible_to_checkin: true,
          stats: {
            checked_in_today: false,
            total_checkins: 2,
            total_quota: 4000,
            checkin_count: 2,
            records: [],
          },
        },
      },
    })
    const postSpy = vi.spyOn(api, 'post').mockResolvedValue({
      data: {
        success: true,
        data: { quota_awarded: 2000 },
      },
    })

    await renderCard()

    const btn = await screen.findByRole('button', { name: 'Check in now' })
    expect(btn).toBeEnabled()
    expect(
      screen.queryByRole('link', { name: 'Go to Wallet' })
    ).not.toBeInTheDocument()

    await user.click(btn)
    await waitFor(() => {
      expect(postSpy).toHaveBeenCalledWith('/api/user/checkin')
    })
  })

  it('hides threshold alert and rule when min_topup_quota is 0', async () => {
    vi.spyOn(api, 'get').mockResolvedValue({
      data: {
        success: true,
        data: {
          enabled: true,
          min_topup_usd: 0,
          min_topup_quota: 0,
          cumulative_topup_quota: 0,
          remaining_topup_quota: 0,
          eligible_to_checkin: true,
          stats: {
            checked_in_today: false,
            total_checkins: 0,
            total_quota: 0,
            checkin_count: 0,
            records: [],
          },
        },
      },
    })

    await renderCard()

    expect(
      await screen.findByRole('button', { name: 'Check in now' })
    ).toBeEnabled()
    expect(
      screen.queryByText(/Requires cumulative top-up of at least/i)
    ).not.toBeInTheDocument()
  })
})
