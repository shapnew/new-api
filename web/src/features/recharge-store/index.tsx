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
import { ExternalLink, RefreshCw, ShoppingBag } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from '@tanstack/react-router'

import { EmptyState } from '@/components/empty-state'
import { SectionPageLayout } from '@/components/layout'
import { Button } from '@/components/ui/button'
import { useStatus } from '@/hooks/use-status'
import {
  getRechargeStoreIframeSandbox,
  isSafeRechargeStoreUrl,
  resolveRechargeStoreConfig,
} from '@/lib/recharge-store'
import { useSystemConfigStore } from '@/stores/system-config-store'

export function RechargeStorePage() {
  const { t } = useTranslation()
  const { status } = useStatus()
  const [iframeKey, setIframeKey] = useState(0)

  const storedRechargeStore = useSystemConfigStore(
    (state) => state.config.rechargeStore
  )
  const rechargeStore = resolveRechargeStoreConfig(status, storedRechargeStore)

  const resolvedTitle =
    rechargeStore.title.trim() || t('Membership Recharge')
  const safeUrl = isSafeRechargeStoreUrl(rechargeStore.url)
    ? rechargeStore.url.trim()
    : ''

  if (!rechargeStore.enabled || !safeUrl) {
    return (
      <SectionPageLayout>
        <SectionPageLayout.Content>
          <EmptyState
            icon={ShoppingBag}
            title={t('Membership recharge page is not available')}
            description={t(
              'This feature is currently disabled or not configured.'
            )}
            action={
              <Button variant='outline' render={<Link to='/wallet' />}>
                {t('Back to Wallet')}
              </Button>
            }
          />
        </SectionPageLayout.Content>
      </SectionPageLayout>
    )
  }

  if (rechargeStore.displayMode === 'external') {
    return (
      <SectionPageLayout>
        <SectionPageLayout.Content>
          <EmptyState
            icon={ShoppingBag}
            title={resolvedTitle}
            description={t(
              'Open the membership recharge store in a new browser tab to browse and purchase.'
            )}
            action={
              <Button
                render={
                  <a href={safeUrl} target='_blank' rel='noopener noreferrer' />
                }
              >
                <ExternalLink className='size-4' aria-hidden='true' />
                {t('Open in new tab')}
              </Button>
            }
          />
        </SectionPageLayout.Content>
      </SectionPageLayout>
    )
  }

  const iframeSandbox = getRechargeStoreIframeSandbox(safeUrl)

  return (
    <SectionPageLayout fixedContent>
      <SectionPageLayout.Title>{resolvedTitle}</SectionPageLayout.Title>
      <SectionPageLayout.Description>
        {t(
          'If the page fails to load or redirect for payment, open it in a new tab.'
        )}
      </SectionPageLayout.Description>
      <SectionPageLayout.Actions>
        <Button
          type='button'
          variant='outline'
          size='sm'
          onClick={() => setIframeKey((key) => key + 1)}
        >
          <RefreshCw className='size-3.5' aria-hidden='true' />
          {t('Refresh')}
        </Button>
        <Button
          variant='outline'
          size='sm'
          render={
            <a href={safeUrl} target='_blank' rel='noopener noreferrer' />
          }
        >
          <ExternalLink className='size-3.5' aria-hidden='true' />
          {t('Open in new tab')}
        </Button>
      </SectionPageLayout.Actions>
      <SectionPageLayout.Content>
        <div className='h-full min-h-0 overflow-hidden rounded-xl border bg-white'>
          <iframe
            key={iframeKey}
            src={safeUrl}
            title={resolvedTitle}
            className='h-full w-full border-0'
            sandbox={iframeSandbox}
            allow='clipboard-read; clipboard-write; payment'
            referrerPolicy='no-referrer-when-downgrade'
          />
        </div>
      </SectionPageLayout.Content>
    </SectionPageLayout>
  )
}
