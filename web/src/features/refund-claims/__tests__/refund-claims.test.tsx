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
import { cleanup, render, renderHook, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { useSidebarData } from '@/hooks/use-sidebar-data'
import { api } from '@/lib/api'
import {
  DEFAULT_REFUND_CLAIM_CONFIG,
  useSystemConfigStore,
} from '@/stores/system-config-store'

import { RefundClaimsPage } from '..'

function createStatusClient(statusPayload: Record<string, unknown>) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  client.setQueryData(['status'], statusPayload)
  return client
}

async function renderRefundClaimsPage(statusPayload: Record<string, unknown>) {
  const client = createStatusClient(statusPayload)
  const router = createRouter({
    routeTree: createRootRoute({ component: RefundClaimsPage }),
    history: createMemoryHistory({ initialEntries: ['/refund-claims'] }),
  })
  await router.load()

  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  )
}

describe('useSidebarData refund claims tab', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', {
      getItem: () => null,
      setItem: () => undefined,
      removeItem: () => undefined,
    })
    useSystemConfigStore.getState().setConfig({
      refundClaim: { ...DEFAULT_REFUND_CLAIM_CONFIG },
    })
  })

  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    useSystemConfigStore.getState().setConfig({
      refundClaim: { ...DEFAULT_REFUND_CLAIM_CONFIG },
    })
  })

  it('hides the refund claims tab when disabled', () => {
    const client = createStatusClient({ refund_claim_enabled: false })
    function Wrapper(props: { children: ReactNode }) {
      return (
        <QueryClientProvider client={client}>
          {props.children}
        </QueryClientProvider>
      )
    }

    const { result } = renderHook(() => useSidebarData(), { wrapper: Wrapper })
    const generalItems =
      result.current.navGroups.find((g) => g.id === 'general')?.items ?? []
    expect(generalItems.some((item) => item.url === '/refund-claims')).toBe(
      false
    )
  })

  it('places the refund claims tab immediately after Usage Logs when enabled', () => {
    const client = createStatusClient({
      refund_claim_enabled: true,
      refund_claim_tab_title: '自助补款',
    })
    function Wrapper(props: { children: ReactNode }) {
      return (
        <QueryClientProvider client={client}>
          {props.children}
        </QueryClientProvider>
      )
    }

    const { result } = renderHook(() => useSidebarData(), { wrapper: Wrapper })
    const generalItems =
      result.current.navGroups.find((g) => g.id === 'general')?.items ?? []
    const logsIndex = generalItems.findIndex(
      (item) => item.url === '/usage-logs/common'
    )
    expect(logsIndex).toBeGreaterThanOrEqual(0)
    expect(generalItems[logsIndex + 1]).toMatchObject({
      title: '自助补款',
      url: '/refund-claims',
    })
  })
})

describe('RefundClaimsPage', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', {
      getItem: () => null,
      setItem: () => undefined,
      removeItem: () => undefined,
    })
    useSystemConfigStore.getState().setConfig({
      refundClaim: { ...DEFAULT_REFUND_CLAIM_CONFIG },
    })
  })

  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    useSystemConfigStore.getState().setConfig({
      refundClaim: { ...DEFAULT_REFUND_CLAIM_CONFIG },
    })
  })

  it('lists eligible anomalies and submits a one-click refund claim', async () => {
    const user = userEvent.setup()
    vi.spyOn(api, 'get').mockResolvedValue({
      data: {
        success: true,
        message: '',
        data: {
          daily_limit: 3,
          used_today: 1,
          remaining_today: 2,
          lookback_days: 3,
          enabled_types: {
            empty_reply: true,
            safety_blocked: true,
            truncated: true,
          },
          items: [
            {
              log_id: 101,
              request_id: 'REQ_EMPTY_001',
              model_name: 'o3-mini',
              quota: 5000,
              prompt_tokens: 100,
              completion_tokens: 40,
              is_stream: true,
              created_at: 1734000000,
              anomaly_type: 'empty_reply',
              anomaly_types: ['empty_reply'],
              anomaly_detail: 'reasoning_only',
              reasoning_only: true,
              claimed: false,
            },
          ],
        },
      },
    })
    const postSpy = vi.spyOn(api, 'post').mockResolvedValue({
      data: {
        success: true,
        message: '',
        data: {
          claim: {
            id: 1,
            request_id: 'REQ_EMPTY_001',
            quota_refunded: 5000,
          },
          daily_limit: 3,
          used_today: 2,
          remaining_today: 1,
        },
      },
    })

    await renderRefundClaimsPage({
      refund_claim_enabled: true,
      refund_claim_tab_title: '异常补款',
    })

    expect(await screen.findByText('REQ_EMPTY_001')).toBeInTheDocument()
    expect(
      screen.getByText('About Self-Service Refund Claims')
    ).toBeInTheDocument()
    expect(screen.getByText('What is this?')).toBeInTheDocument()
    expect(screen.getByText('How to use')).toBeInTheDocument()
    expect(screen.getByText('2 / 3')).toBeInTheDocument()
    expect(
      screen.getByText('Reasoning only, no final answer')
    ).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /One-Click Refund/i }))
    await waitFor(() => {
      expect(postSpy).toHaveBeenCalledWith('/api/user/refund-claims', {
        request_id: 'REQ_EMPTY_001',
      })
    })
  })

  it('shows dynamic group allowance in the intro and summary bar for matched groups', async () => {
    vi.spyOn(api, 'get').mockResolvedValue({
      data: {
        success: true,
        message: '',
        data: {
          daily_limit: 8,
          default_daily_limit: 3,
          user_group: 'vip',
          group_daily_limit_matched: true,
          used_today: 2,
          remaining_today: 6,
          lookback_days: 3,
          enabled_types: {
            empty_reply: true,
            safety_blocked: true,
            truncated: true,
          },
          items: [],
        },
      },
    })

    await renderRefundClaimsPage({
      refund_claim_enabled: true,
      refund_claim_tab_title: '异常补款',
    })

    expect(await screen.findByText('6 / 8')).toBeInTheDocument()
    expect(screen.getByText('Group: vip')).toBeInTheDocument()
    expect(
      screen.getByText(/Current group \(vip\) allows up to 8 claims per day/i)
    ).toBeInTheDocument()
  })

  it('disables refund button and shows 0 limit when group limit is 0', async () => {
    vi.spyOn(api, 'get').mockResolvedValue({
      data: {
        success: true,
        message: '',
        data: {
          daily_limit: 0,
          default_daily_limit: 3,
          user_group: 'restricted',
          group_daily_limit_matched: true,
          used_today: 0,
          remaining_today: 0,
          lookback_days: 3,
          enabled_types: {
            empty_reply: true,
            safety_blocked: true,
            truncated: true,
          },
          items: [
            {
              log_id: 202,
              request_id: 'REQ_EMPTY_ZERO',
              model_name: 'o3-mini',
              quota: 5000,
              prompt_tokens: 100,
              completion_tokens: 0,
              is_stream: false,
              created_at: 1734000000,
              anomaly_type: 'empty_reply',
              anomaly_types: ['empty_reply'],
              anomaly_detail: 'empty_output',
              reasoning_only: false,
              claimed: false,
            },
          ],
        },
      },
    })

    await renderRefundClaimsPage({
      refund_claim_enabled: true,
      refund_claim_tab_title: '异常补款',
    })

    expect(await screen.findByText('REQ_EMPTY_ZERO')).toBeInTheDocument()
    expect(screen.getByText('0 / 0')).toBeInTheDocument()
    expect(
      screen.getByText(
        /Current group \(restricted\) allows up to 0 claims per day/i
      )
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: /One-Click Refund/i })
    ).toBeDisabled()
  })

  it('shows unavailable EmptyState when disabled', async () => {
    await renderRefundClaimsPage({ refund_claim_enabled: false })
    expect(
      screen.getByText('Self-service refund claims are not available')
    ).toBeInTheDocument()
  })
})
