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
import { Copy } from 'lucide-react'
import { motion } from 'motion/react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import type { ApiKey } from '@/features/keys/types'
import { toIntlLocale } from '@/i18n/languages'
import { formatQuotaWithCurrency } from '@/lib/currency'

import { useCopyWithKey } from '../hooks/use-copy-key'
import type { OnboardingProgress } from '../lib/onboarding'
import { maskKey } from '../lib/snippets'
import { ACCESS_LAYOUT_ID } from './access-stub'
import { FirstCallPanel } from './first-call-panel'
import { StepCard } from './onboarding-steps'

interface OnboardingCardProps {
  progress: OnboardingProgress
  quota: number
  apiKey: ApiKey | null
  apiRoot: string
  model: string
  onCreateKey: () => void
  onDismiss: () => void
}

/**
 * New users see three steps instead of an empty dashboard. Each step ticks
 * off from real account data; once all three are done the card morphs into
 * the access stub of the regular overview.
 */
export function OnboardingCard(props: OnboardingCardProps) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const { copy, pendingId } = useCopyWithKey()
  const progress = props.progress

  return (
    <motion.section
      layoutId={ACCESS_LAYOUT_ID}
      transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
      aria-label={t('Three steps to get started')}
      className='bg-card border-border shadow-fox-lift rounded-[26px] border p-5 md:p-8'
    >
      <div className='flex items-center justify-between gap-3'>
        <h2 className='font-fox-serif text-foreground text-[1.5rem] font-semibold'>
          {t('Three steps to get started')}
        </h2>
        <span className='text-muted-foreground font-mono text-[13px] tabular-nums'>
          {progress.done} / 3
        </span>
      </div>
      <div
        className='bg-fox-paper relative mt-3 h-1.5 overflow-hidden rounded-full'
        aria-hidden='true'
      >
        <motion.div
          className='bg-fox-clay h-full rounded-full shadow-[0_0_14px_var(--fox-clay)]'
          initial={false}
          animate={{ width: `${(progress.done / 3) * 100}%` }}
          transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
        />
      </div>

      {/* grid-cols-1 (minmax(0, 1fr)) keeps long code lines from widening
          the column past the phone screen. */}
      <div className='mt-6 grid grid-cols-1 items-start gap-4 lg:grid-cols-3'>
        <StepCard
          number={1}
          title={t('Top up')}
          description={t(
            'Top up in your wallet, or redeem a code you received.'
          )}
          done={progress.funded}
          active={progress.current === 0}
        >
          {progress.funded ? (
            <p className='text-fox-olive-ink text-[14px]'>
              {t('Balance ready: {{amount}}', {
                amount: formatQuotaWithCurrency(props.quota, {
                  digitsLarge: 2,
                  digitsSmall: 4,
                  abbreviate: false,
                  locale,
                }),
              })}
            </p>
          ) : (
            <div className='grid grid-cols-2 gap-2'>
              <Button
                className='h-10 rounded-xl'
                render={<Link to='/wallet' />}
              >
                {t('Top up')}
              </Button>
              <Button
                variant='outline'
                className='h-10 rounded-xl'
                render={<Link to='/wallet' />}
              >
                {t('Redeem a code')}
              </Button>
            </div>
          )}
        </StepCard>

        <StepCard
          number={2}
          title={t('Create a key')}
          description={t('One key works with every model.')}
          done={progress.hasKey}
          active={progress.current === 1}
        >
          {props.apiKey ? (
            <div className='bg-fox-paper rounded-xl px-3 py-2.5'>
              <div className='flex items-center gap-1'>
                <span className='text-foreground truncate font-mono text-[13px]'>
                  {maskKey(`sk-${props.apiKey.key}`)}
                </span>
                <Button
                  type='button'
                  variant='ghost'
                  size='icon'
                  className='size-7'
                  disabled={pendingId === props.apiKey.id}
                  aria-label={t('Copy key')}
                  onClick={() => {
                    const id = props.apiKey?.id
                    if (id !== undefined) void copy(id, (fullKey) => fullKey)
                  }}
                >
                  <Copy />
                </Button>
              </div>
              <p className='text-muted-foreground mt-1 truncate text-[12px]'>
                {t('Name: {{name}}', { name: props.apiKey.name })}
              </p>
            </div>
          ) : (
            <>
              <Button
                className='h-10 w-full rounded-xl'
                onClick={props.onCreateKey}
              >
                {t('Create key')}
              </Button>
              {!progress.funded && (
                <p className='text-muted-foreground mt-2 text-[12px]'>
                  {t('You can also create it first and top up later.')}
                </p>
              )}
            </>
          )}
        </StepCard>

        <StepCard
          number={3}
          title={t('Make your first call')}
          description={t('Put the address and key into your client.')}
          done={progress.called}
          active={progress.current === 2}
        >
          {progress.called ? (
            <p className='text-fox-olive-ink text-[14px]'>
              {t('Your first call arrived — the bill has started.')}
            </p>
          ) : (
            <FirstCallPanel
              apiRoot={props.apiRoot}
              apiKey={props.apiKey}
              model={props.model}
            />
          )}
        </StepCard>
      </div>

      <div className='bg-fox-paper text-muted-foreground mt-6 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl px-4 py-3 text-[13px]'>
        <span>{t('Popular clients:')}</span>
        <span className='text-foreground'>Cherry Studio</span>
        <span className='text-foreground'>Claude Code</span>
        <span className='text-foreground'>CC Switch</span>
        <span className='text-foreground'>LobeChat</span>
        <span className='sm:ml-auto'>
          {t('All they need is the address and a key.')}
        </span>
        <Button
          type='button'
          variant='ghost'
          size='sm'
          onClick={props.onDismiss}
        >
          {t('Skip the guide')}
        </Button>
      </div>
    </motion.section>
  )
}
