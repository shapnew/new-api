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
import { cleanup, render, renderHook, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { useSidebarData } from '@/hooks/use-sidebar-data'
import {
  DEFAULT_RECHARGE_STORE_URL,
  getRechargeStoreIframeSandbox,
  isSafeRechargeStoreUrl,
  isValidRechargeStoreUrlInput,
} from '@/lib/recharge-store'
import {
  DEFAULT_RECHARGE_STORE_CONFIG,
  useSystemConfigStore,
} from '@/stores/system-config-store'

import { RechargeStorePage } from '..'

function createStatusClient(statusPayload: Record<string, unknown>) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  client.setQueryData(['status'], statusPayload)
  return client
}

async function renderRechargeStorePage(statusPayload: Record<string, unknown>) {
  const client = createStatusClient(statusPayload)
  const router = createRouter({
    routeTree: createRootRoute({ component: RechargeStorePage }),
    history: createMemoryHistory({ initialEntries: ['/recharge-store'] }),
  })
  await router.load()

  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  )
}

describe('recharge store helpers', () => {
  it('accepts safe HTTP(S) URLs and rejects unsafe schemes, whitespace, or userinfo', () => {
    expect(isSafeRechargeStoreUrl(DEFAULT_RECHARGE_STORE_URL)).toBe(true)
    expect(isSafeRechargeStoreUrl('http://pay.example.com/store')).toBe(true)
    expect(isSafeRechargeStoreUrl('')).toBe(false)
    expect(isSafeRechargeStoreUrl('javascript:alert(1)')).toBe(false)
    expect(isSafeRechargeStoreUrl('data:text/html,<h1>x</h1>')).toBe(false)
    expect(isSafeRechargeStoreUrl('https://alice@example.com/recharge')).toBe(
      false
    )
    expect(isSafeRechargeStoreUrl('https://example.com/re charge')).toBe(false)

    expect(isValidRechargeStoreUrlInput('')).toBe(true)
    expect(isValidRechargeStoreUrlInput('   ')).toBe(true)
    expect(isValidRechargeStoreUrlInput(DEFAULT_RECHARGE_STORE_URL)).toBe(true)
    expect(isValidRechargeStoreUrlInput('javascript:alert(1)')).toBe(false)
  })

  it('grants allow-same-origin only for cross-origin iframe targets', () => {
    const crossOriginSandbox = getRechargeStoreIframeSandbox(
      'https://shop.example.com/recharge',
      'https://api.example.com'
    )
    expect(crossOriginSandbox).toContain('allow-same-origin')
    expect(crossOriginSandbox).toContain('allow-scripts')

    const sameOriginSandbox = getRechargeStoreIframeSandbox(
      'https://api.example.com/recharge',
      'https://api.example.com'
    )
    expect(sameOriginSandbox).not.toContain('allow-same-origin')
    expect(sameOriginSandbox).toContain('allow-scripts')
  })
})

describe('useSidebarData recharge store placement', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', {
      getItem: () => null,
      setItem: () => undefined,
      removeItem: () => undefined,
    })
    useSystemConfigStore.getState().setConfig({
      rechargeStore: { ...DEFAULT_RECHARGE_STORE_CONFIG },
    })
  })

  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
    useSystemConfigStore.getState().setConfig({
      rechargeStore: { ...DEFAULT_RECHARGE_STORE_CONFIG },
    })
  })

  it('hides the recharge tab when disabled', () => {
    const client = createStatusClient({
      recharge_store_enabled: false,
      recharge_store_url: DEFAULT_RECHARGE_STORE_URL,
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
    expect(generalItems.some((item) => item.url === '/recharge-store')).toBe(
      false
    )
  })

  it('places the custom-titled embed tab immediately after Wallet', () => {
    const client = createStatusClient({
      recharge_store_enabled: true,
      recharge_store_title: 'GPT/Gemini 代充',
      recharge_store_url: DEFAULT_RECHARGE_STORE_URL,
      recharge_store_display_mode: 'embed',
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
    const walletIndex = generalItems.findIndex((item) => item.url === '/wallet')
    expect(walletIndex).toBeGreaterThanOrEqual(0)
    expect(generalItems[walletIndex + 1]).toMatchObject({
      title: 'GPT/Gemini 代充',
      url: '/recharge-store',
    })
  })

  it('uses the default localized title and external link when display mode is external', () => {
    const client = createStatusClient({
      recharge_store_enabled: true,
      recharge_store_title: '',
      recharge_store_url: DEFAULT_RECHARGE_STORE_URL,
      recharge_store_display_mode: 'external',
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
    const walletIndex = generalItems.findIndex((item) => item.url === '/wallet')
    expect(walletIndex).toBeGreaterThanOrEqual(0)
    expect(generalItems[walletIndex + 1]).toMatchObject({
      title: 'Membership Recharge',
      url: DEFAULT_RECHARGE_STORE_URL,
      external: true,
    })
  })
})

describe('RechargeStorePage', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', {
      getItem: () => null,
      setItem: () => undefined,
      removeItem: () => undefined,
    })
    useSystemConfigStore.getState().setConfig({
      rechargeStore: { ...DEFAULT_RECHARGE_STORE_CONFIG },
    })
  })

  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
    useSystemConfigStore.getState().setConfig({
      rechargeStore: { ...DEFAULT_RECHARGE_STORE_CONFIG },
    })
  })

  it('renders an iframe, Refresh button, and Open in new tab link in embed mode', async () => {
    await renderRechargeStorePage({
      recharge_store_enabled: true,
      recharge_store_title: 'GPT 代充中心',
      recharge_store_url: DEFAULT_RECHARGE_STORE_URL,
      recharge_store_display_mode: 'embed',
    })

    const iframe = screen.getByTitle('GPT 代充中心')
    expect(iframe.tagName).toBe('IFRAME')
    expect(iframe).toHaveAttribute('src', DEFAULT_RECHARGE_STORE_URL)
    expect(iframe.getAttribute('sandbox')).toContain('allow-same-origin')
    expect(
      screen.getByRole('button', { name: /Refresh/i })
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: /Open in new tab/i })
    ).toHaveAttribute('href', DEFAULT_RECHARGE_STORE_URL)
  })

  it('renders an external launch EmptyState in external mode', async () => {
    await renderRechargeStorePage({
      recharge_store_enabled: true,
      recharge_store_title: '会员代充站',
      recharge_store_url: DEFAULT_RECHARGE_STORE_URL,
      recharge_store_display_mode: 'external',
    })

    expect(screen.getByText('会员代充站')).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: /Open in new tab/i })
    ).toHaveAttribute('href', DEFAULT_RECHARGE_STORE_URL)
  })

  it('renders an unavailable EmptyState when disabled', async () => {
    await renderRechargeStorePage({
      recharge_store_enabled: false,
      recharge_store_url: DEFAULT_RECHARGE_STORE_URL,
    })

    expect(
      screen.getByText('Membership recharge page is not available')
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: /Back to Wallet/i })
    ).toHaveAttribute('href', '/wallet')
  })
})
