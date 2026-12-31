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
import { zodResolver } from '@hookform/resolvers/zod'
import { useState } from 'react'
import { useForm, useWatch, type Resolver } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { z } from 'zod'

import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { formatCurrencyFromUSD } from '@/lib/currency'

import { FormNavigationGuard } from '../components/form-navigation-guard'
import {
  SettingsControlChildren,
  SettingsControlGroup,
  SettingsForm,
  SettingsSwitchContent,
  SettingsSwitchItem,
} from '../components/settings-form-layout'
import { SettingsPageFormActions } from '../components/settings-page-context'
import { SettingsSection } from '../components/settings-section'
import { useUpdateOption } from '../hooks/use-update-option'

const MAX_MIN_TOPUP_USD = 100_000_000
const MAX_CHECKIN_REWARD_QUOTA = 2_147_483_647

const _schema = z.object({
  enabled: z.boolean(),
  minQuota: z.coerce.number().int().min(0),
  maxQuota: z.coerce.number().int().min(0),
  minTopUpUsd: z.coerce.number().min(0).max(MAX_MIN_TOPUP_USD),
  includeRedemption: z.boolean(),
})

type Values = z.infer<typeof _schema>

export interface CheckinSettingsSectionProps {
  defaultValues: {
    enabled: boolean
    minQuota: number
    maxQuota: number
    minTopUpUsd?: number
    includeRedemption?: boolean
  }
}

function normalizeBoolean(value: unknown, fallback: boolean): boolean {
  if (typeof value === 'boolean') return value
  if (typeof value === 'string') {
    const lower = value.trim().toLowerCase()
    if (lower === 'true') return true
    if (lower === 'false') return false
  }
  return fallback
}

function normalizeNumber(value: unknown, fallback: number): number {
  if (typeof value === 'string' && value.trim() === '') return fallback
  const n = Number(value)
  return Number.isFinite(n) ? n : fallback
}

function parseStrictNumericInput(value: unknown): unknown {
  if (typeof value === 'number') return value
  if (typeof value === 'string') {
    const trimmed = value.trim()
    if (trimmed === '') return Number.NaN
    return Number(trimmed)
  }
  return Number.NaN
}

export function CheckinSettingsSection(props: CheckinSettingsSectionProps) {
  const { t } = useTranslation()
  const updateOption = useUpdateOption()

  const normalizedDefaults: Values = {
    enabled: normalizeBoolean(props.defaultValues.enabled, false),
    minQuota: normalizeNumber(props.defaultValues.minQuota, 1000),
    maxQuota: normalizeNumber(props.defaultValues.maxQuota, 10000),
    minTopUpUsd: normalizeNumber(props.defaultValues.minTopUpUsd, 5),
    includeRedemption: normalizeBoolean(
      props.defaultValues.includeRedemption,
      false
    ),
  }

  const [savedSnapshot, setSavedSnapshot] = useState<Values>(normalizedDefaults)

  const schemaWithI18n = z
    .object({
      enabled: z.boolean(),
      minQuota: z.preprocess(
        parseStrictNumericInput,
        z
          .number({
            error: () => t('Check-in quota must be a non-negative integer'),
          })
          .int({
            error: () => t('Check-in quota must be a non-negative integer'),
          })
          .min(0, {
            error: () => t('Check-in quota must be a non-negative integer'),
          })
          .max(MAX_CHECKIN_REWARD_QUOTA, {
            error: () => t('Check-in quota must be a non-negative integer'),
          })
      ),
      maxQuota: z.preprocess(
        parseStrictNumericInput,
        z
          .number({
            error: () => t('Check-in quota must be a non-negative integer'),
          })
          .int({
            error: () => t('Check-in quota must be a non-negative integer'),
          })
          .min(0, {
            error: () => t('Check-in quota must be a non-negative integer'),
          })
          .max(MAX_CHECKIN_REWARD_QUOTA, {
            error: () => t('Check-in quota must be a non-negative integer'),
          })
      ),
      minTopUpUsd: z.preprocess(
        parseStrictNumericInput,
        z
          .number({
            error: () =>
              t(
                'Check-in minimum top-up threshold must be a non-negative number'
              ),
          })
          .min(0, {
            error: () =>
              t(
                'Check-in minimum top-up threshold must be a non-negative number'
              ),
          })
          .max(MAX_MIN_TOPUP_USD, {
            error: () =>
              t(
                'Check-in minimum top-up threshold must be a non-negative number'
              ),
          })
      ),
      includeRedemption: z.boolean(),
    })
    .superRefine((values, ctx) => {
      if (values.maxQuota < values.minQuota) {
        ctx.addIssue({
          code: 'custom',
          path: ['maxQuota'],
          message: t(
            'Maximum check-in quota must be greater than or equal to minimum check-in quota'
          ),
        })
      }
    })

  const form = useForm<Values>({
    resolver: zodResolver(schemaWithI18n) as unknown as Resolver<Values>,
    defaultValues: normalizedDefaults,
  })

  const { isDirty, isSubmitting } = form.formState
  const isBusy = updateOption.isPending || isSubmitting
  const enabled = useWatch({ control: form.control, name: 'enabled' })
  const watchedMinTopUpUsd = useWatch({
    control: form.control,
    name: 'minTopUpUsd',
  })
  const parsedMinTopUpPreview = parseStrictNumericInput(watchedMinTopUpUsd)
  const hasPositiveTopUpThreshold =
    typeof parsedMinTopUpPreview === 'number' &&
    Number.isFinite(parsedMinTopUpPreview) &&
    parsedMinTopUpPreview > 0

  async function onSubmit(values: Values) {
    const updates: Array<{ key: string; value: string }> = []

    if (values.enabled !== savedSnapshot.enabled) {
      updates.push({
        key: 'checkin_setting.enabled',
        value: String(values.enabled),
      })
    }

    if (values.minQuota !== savedSnapshot.minQuota) {
      updates.push({
        key: 'checkin_setting.min_quota',
        value: String(values.minQuota),
      })
    }

    if (values.maxQuota !== savedSnapshot.maxQuota) {
      updates.push({
        key: 'checkin_setting.max_quota',
        value: String(values.maxQuota),
      })
    }

    if (values.minTopUpUsd !== savedSnapshot.minTopUpUsd) {
      updates.push({
        key: 'checkin_setting.min_topup_usd',
        value: String(values.minTopUpUsd),
      })
    }

    if (values.includeRedemption !== savedSnapshot.includeRedemption) {
      updates.push({
        key: 'checkin_setting.include_redemption',
        value: String(values.includeRedemption),
      })
    }

    if (updates.length === 0) {
      toast.info(t('No changes to save'))
      return
    }

    let nextSnapshot = { ...savedSnapshot }
    for (const update of updates) {
      await updateOption.mutateAsync(update)
      if (update.key === 'checkin_setting.enabled') {
        nextSnapshot = { ...nextSnapshot, enabled: values.enabled }
      } else if (update.key === 'checkin_setting.min_quota') {
        nextSnapshot = { ...nextSnapshot, minQuota: values.minQuota }
      } else if (update.key === 'checkin_setting.max_quota') {
        nextSnapshot = { ...nextSnapshot, maxQuota: values.maxQuota }
      } else if (update.key === 'checkin_setting.min_topup_usd') {
        nextSnapshot = { ...nextSnapshot, minTopUpUsd: values.minTopUpUsd }
      } else if (update.key === 'checkin_setting.include_redemption') {
        nextSnapshot = {
          ...nextSnapshot,
          includeRedemption: values.includeRedemption,
        }
      }
      setSavedSnapshot(nextSnapshot)
    }

    form.reset(values)
  }

  return (
    <SettingsSection title={t('Check-in Settings')}>
      <FormNavigationGuard when={isDirty} />

      <Form {...form}>
        <SettingsForm onSubmit={form.handleSubmit(onSubmit)} autoComplete='off'>
          <SettingsPageFormActions
            onSave={form.handleSubmit(onSubmit)}
            isSaving={isBusy}
            isSaveDisabled={!isDirty}
            saveLabel='Save check-in settings'
          />
          <SettingsControlGroup>
            <FormField
              control={form.control}
              name='enabled'
              render={({ field }) => (
                <SettingsSwitchItem>
                  <SettingsSwitchContent>
                    <FormLabel>{t('Enable check-in feature')}</FormLabel>
                    <FormDescription>
                      {t(
                        'Allow users to check in daily for random quota rewards'
                      )}
                    </FormDescription>
                  </SettingsSwitchContent>
                  <FormControl>
                    <Switch
                      checked={field.value}
                      onCheckedChange={field.onChange}
                      disabled={isBusy}
                    />
                  </FormControl>
                </SettingsSwitchItem>
              )}
            />

            {enabled && (
              <SettingsControlChildren className='space-y-5'>
                <div className='grid gap-6 sm:grid-cols-2'>
                  <FormField
                    control={form.control}
                    name='minQuota'
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>{t('Minimum check-in quota')}</FormLabel>
                        <FormControl>
                          <Input
                            type='number'
                            min={0}
                            disabled={isBusy}
                            placeholder={t('1000')}
                            {...field}
                          />
                        </FormControl>
                        <FormDescription>
                          {t('Minimum quota amount awarded for check-in')}
                        </FormDescription>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name='maxQuota'
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>{t('Maximum check-in quota')}</FormLabel>
                        <FormControl>
                          <Input
                            type='number'
                            min={0}
                            disabled={isBusy}
                            placeholder={t('10000')}
                            {...field}
                          />
                        </FormControl>
                        <FormDescription>
                          {t('Maximum quota amount awarded for check-in')}
                        </FormDescription>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>

                <FormField
                  control={form.control}
                  name='minTopUpUsd'
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>
                        {t('Minimum Cumulative Top-Up for Check-in (USD)')}
                      </FormLabel>
                      <FormControl>
                        <Input
                          type='number'
                          min={0}
                          max={MAX_MIN_TOPUP_USD}
                          step='any'
                          disabled={isBusy}
                          placeholder='5'
                          {...field}
                        />
                      </FormControl>
                      <FormDescription>
                        {hasPositiveTopUpThreshold
                          ? t(
                              'Users must have at least {{formatted}} in cumulative top-ups to check in (set to 0 for no requirement)',
                              {
                                formatted: formatCurrencyFromUSD(
                                  parsedMinTopUpPreview
                                ),
                              }
                            )
                          : t(
                              'Set to 0 to allow all users to check in without top-up; enter a positive amount to require cumulative top-up before check-in'
                            )}
                      </FormDescription>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name='includeRedemption'
                  render={({ field }) => (
                    <SettingsSwitchItem>
                      <SettingsSwitchContent>
                        <FormLabel>{t('Include Redemption Codes')}</FormLabel>
                        <FormDescription>
                          {t(
                            'Count redeemed top-up codes toward the check-in top-up threshold'
                          )}
                        </FormDescription>
                      </SettingsSwitchContent>
                      <FormControl>
                        <Switch
                          checked={field.value}
                          onCheckedChange={field.onChange}
                          disabled={isBusy}
                        />
                      </FormControl>
                    </SettingsSwitchItem>
                  )}
                />
              </SettingsControlChildren>
            )}
          </SettingsControlGroup>
        </SettingsForm>
      </Form>
    </SettingsSection>
  )
}
