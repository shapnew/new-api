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
import { Link } from '@tanstack/react-router'
import { Plus, Wallet } from 'lucide-react'
import { AnimatePresence, LayoutGroup, motion } from 'motion/react'
import { useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Main } from '@/components/layout'
import { Button } from '@/components/ui/button'
import { ApiKeysMutateDrawer } from '@/features/keys/components/api-keys-mutate-drawer'
import {
  ApiKeysProvider,
  useApiKeys,
} from '@/features/keys/components/api-keys-provider'
import { API_KEY_STATUS } from '@/features/keys/constants'
import { useStatus } from '@/hooks/use-status'
import { toIntlLocale } from '@/i18n/languages'
import { ROLE } from '@/lib/roles'
import { useAuthStore } from '@/stores/auth-store'

import { AccessStub } from './components/access-stub'
import { BalanceCard } from './components/balance-card'
import { ContentPanels } from './components/content-panels'
import { KeyTickets } from './components/key-tickets'
import { OnboardingCard } from './components/onboarding-card'
import { Receipt } from './components/receipt'
import { ScrollHint } from './components/scroll-hint'
import { useContentPanelVisibility } from './hooks/use-content-panels'
import { useOnboardingFlow } from './hooks/use-onboarding-flow'
import {
  useAccountSnapshot,
  useBillBuckets,
  useExampleModels,
  useLiveSpend,
  useOverviewKeys,
} from './hooks/use-overview-data'
import { resolveApiRoot } from './lib/endpoint'
import { onboardingProgress } from './lib/onboarding'
import {
  aggregateByModel,
  foldLines,
  pendingQuota,
  runwayDays,
  totalsOf,
  type BillRange,
} from './lib/receipt'
import { pickExampleModel } from './lib/snippets'

type ApiInfoEntry = { url?: string }

function greetingKey(hour: number) {
  if (hour < 5) return 'Working late, {{name}}'
  if (hour < 12) return 'Good morning, {{name}}'
  if (hour < 18) return 'Good afternoon, {{name}}'
  return 'Good evening, {{name}}'
}

function vipGreetingKey(hour: number) {
  if (hour < 5) return 'Working late, esteemed {{group}} member'
  if (hour < 12) return 'Good morning, esteemed {{group}} member'
  if (hour < 18) return 'Good afternoon, esteemed {{group}} member'
  return 'Good evening, esteemed {{group}} member'
}

const MORNING_BLESSING_KEYS = [
  'Wishing you a bright, productive, and joyful day ahead.',
  'May the morning breeze bring fresh ideas and smooth progress all day.',
  'A brand-new day begins — wishing you high spirits and great results.',
  'Thank you for being with us — may every plan today unfold effortlessly.',
] as const

const AFTERNOON_BLESSING_KEYS = [
  'Wishing you a smooth and inspiring afternoon ahead.',
  'Take a short breather when needed — wishing you steady focus this afternoon.',
  'May your afternoon flow smoothly and bring every task to a great finish.',
  'Cheers to a productive afternoon — wishing you good mood and great output.',
] as const

const EVENING_BLESSING_KEYS = [
  'Thank you for your continued support — wishing you a pleasant evening.',
  'After a busy day, may your evening be calm, warm, and rewarding.',
  'Wishing you a peaceful evening with smooth work and gentle rest ahead.',
  'May the quiet night spark great ideas and leave you well rested.',
] as const

function vipBlessingKeys(hour: number): readonly string[] {
  if (hour < 5) {
    return [
      'Remember to rest well — wishing you smooth progress and a peaceful night.',
    ]
  }
  if (hour < 12) return MORNING_BLESSING_KEYS
  if (hour < 18) return AFTERNOON_BLESSING_KEYS
  return EVENING_BLESSING_KEYS
}

function formatMemberGroupLabel(group: string): string {
  const trimmed = group.trim()
  const lower = trimmed.toLowerCase()
  if (lower === 'vip') return 'VIP'
  if (lower === 'svip') return 'SVIP'
  return trimmed
}

/**
 * FoxAPI console overview ("today's bill"): the access stub with address and
 * key on top, the balance and a receipt of today's spend, then the keys as
 * stamped tickets. New users get a three-step guide instead.
 */
export function FoxOverview() {
  return (
    <ApiKeysProvider>
      <OverviewPage />
    </ApiKeysProvider>
  )
}

function OverviewPage() {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const { open, setOpen, refreshTrigger } = useApiKeys()
  const { status } = useStatus()
  const storeUser = useAuthStore((state) => state.auth.user)
  const isAdmin = (storeUser?.role ?? 0) >= ROLE.ADMIN
  const [range, setRange] = useState<BillRange>('today')
  const [blessingSeed] = useState(() => Math.random())
  const scrollerRef = useRef<HTMLDivElement>(null)
  const panelsRef = useRef<HTMLDivElement>(null)
  const panels = useContentPanelVisibility()

  // A user who has never called polls quickly so step 3 ticks off by itself.
  const neverCalled = Number(storeUser?.request_count ?? 0) === 0
  const accountPoll = neverCalled ? 10_000 : 30_000
  const account = useAccountSnapshot(accountPoll)
  const keysQuery = useOverviewKeys(refreshTrigger)
  const keys = useMemo(() => keysQuery.data ?? [], [keysQuery.data])
  // Only an enabled key is offered for copying; a disabled one would fail.
  const preferredKey =
    keys.find((key) => key.status === API_KEY_STATUS.ENABLED) ?? null
  const models = useExampleModels()

  const progress = onboardingProgress({
    quota: account.snapshot.quota,
    usedQuota: account.snapshot.usedQuota,
    requestCount: account.snapshot.requestCount,
    keyCount: keys.length,
  })
  const flow = useOnboardingFlow(
    progress,
    keysQuery.isFetched && account.isFetched
  )
  // The bill stays live while the dashboard is on screen.
  const polling = !flow.showOnboarding

  const bill = useBillBuckets(range, polling)
  const week = useBillBuckets('week', false)
  const liveSpend = useLiveSpend(range, polling)

  const lines = useMemo(
    () => aggregateByModel(bill.data?.buckets ?? []),
    [bill.data]
  )
  const totals = totalsOf(lines)
  const folded = foldLines(lines)
  const pending = pendingQuota(liveSpend.data, totals.quota)
  const weekSpend = totalsOf(aggregateByModel(week.data?.buckets ?? [])).quota
  const runway = runwayDays(account.snapshot.quota, weekSpend, 7)

  const siteName = (status?.system_name as string | undefined) || 'New API'
  const apiInfo = Array.isArray(status?.api_info)
    ? (status.api_info as ApiInfoEntry[])
    : []
  const apiRoot = resolveApiRoot({
    apiInfoUrl:
      status?.api_info_enabled === false ? undefined : apiInfo[0]?.url,
    serverAddress: status?.server_address as string | undefined,
    origin: window.location.origin,
  })
  const name = account.snapshot.displayName
  const userGroup = account.snapshot.group
  const isSpecialMemberGroup =
    userGroup !== '' && userGroup.toLowerCase() !== 'default'
  const memberGroupLabel = formatMemberGroupLabel(userGroup)
  const currentHour = new Date().getHours()
  const today = new Intl.DateTimeFormat(locale, { dateStyle: 'full' }).format(
    new Date()
  )
  const openCreate = () => setOpen('create')

  let headerTitle: string
  if (isSpecialMemberGroup) {
    headerTitle = t(vipGreetingKey(currentHour), {
      group: memberGroupLabel,
    })
  } else if (flow.showOnboarding) {
    headerTitle = t('Welcome to {{site}}, {{name}}', { site: siteName, name })
  } else {
    headerTitle = t(greetingKey(currentHour), { name })
  }

  const blessingCandidates = vipBlessingKeys(currentHour)
  const blessingKey =
    blessingCandidates[Math.floor(blessingSeed * blessingCandidates.length)] ??
    blessingCandidates[0]
  const blessingText = isSpecialMemberGroup ? t(blessingKey) : ''
  const primarySubtitle = flow.showOnboarding
    ? t(
        'Three steps to get started. When they are done, this page becomes your usage dashboard.'
      )
    : today

  return (
    <Main>
      <div className='relative flex min-h-0 flex-1 flex-col'>
        <div
          ref={scrollerRef}
          className='min-h-0 flex-1 overflow-auto px-3 pt-4 pb-10 sm:px-6 sm:pt-6'
        >
          <header className='mb-6 flex flex-wrap items-end justify-between gap-3'>
            <div className='min-w-0'>
              <h1 className='font-fox-serif text-foreground text-[clamp(1.6rem,2.6vw,2.2rem)] leading-tight font-semibold text-balance'>
                {headerTitle}
              </h1>
              {blessingText ? (
                <p className='text-foreground/80 mt-1 text-[14px]'>
                  {blessingText}
                </p>
              ) : null}
              <p className='text-muted-foreground mt-1 text-[14px]'>
                {primarySubtitle}
              </p>
            </div>
            {!flow.showOnboarding && (
              <div className='flex items-center gap-2'>
                <Button variant='outline' onClick={openCreate}>
                  <Plus data-icon='inline-start' />
                  {t('New key')}
                </Button>
                <Button render={<Link to='/wallet' />}>
                  <Wallet data-icon='inline-start' />
                  {t('Top up')}
                </Button>
              </div>
            )}
          </header>

          <LayoutGroup>
            <AnimatePresence mode='popLayout' initial={false}>
              {flow.showOnboarding ? (
                <OnboardingCard
                  key='onboarding'
                  progress={progress}
                  quota={account.snapshot.quota}
                  apiKey={preferredKey}
                  apiRoot={apiRoot}
                  model={pickExampleModel(models.data ?? [])}
                  onCreateKey={openCreate}
                  onDismiss={flow.dismiss}
                />
              ) : (
                <motion.div
                  key='dashboard'
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.3 }}
                  className='flex flex-col gap-6'
                >
                  <AccessStub
                    apiRoot={apiRoot}
                    preferredKey={preferredKey}
                    onCreateKey={openCreate}
                  />
                  <div className='grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start'>
                    <BalanceCard
                      className='lg:col-span-5'
                      snapshot={account.snapshot}
                      runway={runway}
                    />
                    <Receipt
                      className='lg:col-span-7'
                      range={range}
                      onRangeChange={setRange}
                      lines={folded.shown}
                      others={folded.others}
                      pending={pending}
                      grandTotal={Math.max(totals.quota, liveSpend.data ?? 0)}
                      loading={bill.isLoading}
                      available={bill.data?.ok !== false}
                      siteName={siteName}
                    />
                  </div>
                  <KeyTickets
                    keys={keys}
                    siteName={siteName}
                    onCreateKey={openCreate}
                  />
                </motion.div>
              )}
            </AnimatePresence>
          </LayoutGroup>
          {/* Announcements, FAQ and API addresses matter to new users too, so
            they follow both the guide and the dashboard. */}
          <div ref={panelsRef} className='scroll-mt-4'>
            <ContentPanels isAdmin={isAdmin} className='mt-6' />
          </div>
        </div>
        {flow.showOnboarding && (
          <ScrollHint
            targetRef={panelsRef}
            scrollerRef={scrollerRef}
            panels={panels}
          />
        )}
      </div>
      <ApiKeysMutateDrawer
        open={open === 'create'}
        onOpenChange={(isOpen) => {
          if (!isOpen) setOpen(null)
        }}
      />
    </Main>
  )
}
