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
import { Award, Check, Loader2, ShieldCheck, Sparkles } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { IconBadge } from '@/components/ui/icon-badge'
import { Progress } from '@/components/ui/progress'
import { toIntlLocale } from '@/i18n/languages'
import { formatNumber, formatQuota } from '@/lib/format'
import { cn } from '@/lib/utils'

import type { GroupUpgradeProgress } from '../types'

interface GroupUpgradeProgressCardProps {
  progress?: GroupUpgradeProgress
  onClaimUpgrade?: () => void
  claimingUpgrade?: boolean
}

export function GroupUpgradeProgressCard(props: GroupUpgradeProgressCardProps) {
  const { t, i18n } = useTranslation()
  const progress = props.progress

  if (!progress || !progress.enabled || progress.tiers.length === 0) {
    return null
  }

  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const clampedPercent =
    Math.round(Math.min(100, Math.max(0, progress.progress_percent)) * 100) /
    100
  const currentTierIndex = progress.tiers.findIndex(
    (tier) => tier.group === progress.current_group
  )
  const canClaimNow =
    !progress.protected &&
    progress.can_upgrade &&
    Boolean(progress.upgrade_target_group)
  const showUpgradeButton =
    !progress.protected &&
    !progress.reached_max_tier &&
    (canClaimNow || progress.upgrade_mode === 'manual')
  const targetButtonGroup =
    progress.upgrade_target_group || progress.next_group || ''

  let statusDescription: string
  if (progress.protected) {
    statusDescription = t(
      'Your current group is a custom group and is not affected by automatic upgrades.'
    )
  } else if (canClaimNow) {
    statusDescription = t(
      'Congratulations! You are eligible to upgrade to {{group}}. Click the button to upgrade now.',
      { group: progress.upgrade_target_group ?? '' }
    )
  } else if (progress.reached_max_tier) {
    statusDescription = t(
      'You have reached the highest automatic upgrade tier.'
    )
  } else if (progress.upgrade_mode === 'manual') {
    statusDescription = t(
      'Top up {{remaining}} more to unlock the upgrade to {{group}}',
      {
        remaining: formatQuota(progress.remaining_quota),
        group: progress.next_group ?? '',
      }
    )
  } else {
    statusDescription = t(
      'Top up {{remaining}} more to automatically upgrade to {{group}}',
      {
        remaining: formatQuota(progress.remaining_quota),
        group: progress.next_group ?? '',
      }
    )
  }

  let badgeTone: 'info' | 'success' | 'chart-2' = 'chart-2'
  let badgeIcon = <Award />
  if (progress.protected) {
    badgeTone = 'info'
    badgeIcon = <ShieldCheck />
  } else if (canClaimNow) {
    badgeTone = 'success'
    badgeIcon = <Sparkles />
  }

  return (
    <Card
      data-card-hover='false'
      className={cn(
        'py-0 transition-colors',
        canClaimNow ? 'border-primary/40 bg-primary/5' : 'bg-muted/20'
      )}
    >
      <CardContent className='space-y-3 p-3 sm:p-4'>
        <div className='flex flex-wrap items-center justify-between gap-2.5'>
          <div className='flex min-w-0 items-center gap-2.5'>
            <IconBadge tone={badgeTone}>{badgeIcon}</IconBadge>
            <div className='min-w-0'>
              <div className='flex flex-wrap items-center gap-2'>
                <h3 className='text-sm font-semibold'>
                  {t('Group Auto-Upgrade')}
                </h3>
                <Badge variant='secondary'>
                  {t('Current Group: {{group}}', {
                    group: progress.current_group,
                  })}
                </Badge>
              </div>
              <p className='text-muted-foreground mt-0.5 text-xs'>
                {statusDescription}
              </p>
            </div>
          </div>

          <div className='flex flex-wrap items-center gap-3'>
            <div className='text-right'>
              <div className='text-muted-foreground text-[11px] font-medium tracking-wider uppercase'>
                {t('Cumulative Top-Up')}
              </div>
              <div className='font-mono text-sm font-semibold tabular-nums'>
                {formatQuota(progress.cumulative_quota)}
                {!progress.protected &&
                !progress.reached_max_tier &&
                progress.next_threshold_quota ? (
                  <span className='text-muted-foreground font-normal'>
                    {' / '}
                    {formatQuota(progress.next_threshold_quota)}
                  </span>
                ) : null}
              </div>
            </div>

            {showUpgradeButton ? (
              <Button
                type='button'
                size='sm'
                variant={canClaimNow ? 'default' : 'outline'}
                disabled={!canClaimNow || props.claimingUpgrade}
                onClick={props.onClaimUpgrade}
              >
                {props.claimingUpgrade ? (
                  <Loader2
                    data-icon='inline-start'
                    className='animate-spin'
                    aria-hidden='true'
                  />
                ) : (
                  <Sparkles data-icon='inline-start' aria-hidden='true' />
                )}
                {targetButtonGroup
                  ? t('Upgrade to {{group}}', { group: targetButtonGroup })
                  : t('Upgrade Now')}
              </Button>
            ) : null}
          </div>
        </div>

        {!progress.protected ? (
          <>
            <div className='space-y-1.5'>
              <Progress
                value={clampedPercent}
                aria-label={t('Group auto-upgrade progress')}
              />
              <div className='text-muted-foreground flex flex-wrap items-center justify-between gap-2 text-xs'>
                <span>
                  {progress.include_redemption
                    ? t(
                        'Includes completed online top-ups and redemption codes'
                      )
                    : t('Counts completed online top-ups')}
                </span>
                <span className='font-mono tabular-nums'>
                  {formatNumber(Math.round(clampedPercent), locale)}%
                </span>
              </div>
            </div>

            <div className='flex flex-wrap items-center gap-1.5'>
              {progress.tiers.map((tier, index) => {
                const isReached =
                  currentTierIndex >= index ||
                  progress.cumulative_quota >= tier.threshold_quota
                const isCurrent = tier.group === progress.current_group
                let badgeVariant: 'default' | 'secondary' | 'outline' =
                  'outline'
                if (isCurrent) {
                  badgeVariant = 'default'
                } else if (isReached) {
                  badgeVariant = 'secondary'
                }

                return (
                  <Badge key={tier.group} variant={badgeVariant}>
                    {isReached ? <Check aria-hidden='true' /> : null}
                    <span>
                      {tier.group} · {formatQuota(tier.threshold_quota)}
                    </span>
                  </Badge>
                )
              })}
            </div>
          </>
        ) : null}
      </CardContent>
    </Card>
  )
}
