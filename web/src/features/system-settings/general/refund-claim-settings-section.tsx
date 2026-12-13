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
import { useForm, type Resolver } from 'react-hook-form'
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
import { MAX_REFUND_CLAIM_TAB_TITLE_LENGTH } from '@/lib/refund-claims'

import {
  SettingsControlChildren,
  SettingsControlGroup,
  SettingsForm,
  SettingsFormGrid,
  SettingsSwitchContent,
  SettingsSwitchItem,
} from '../components/settings-form-layout'
import { SettingsPageFormActions } from '../components/settings-page-context'
import { SettingsSection } from '../components/settings-section'
import { useUpdateOption } from '../hooks/use-update-option'

const _schema = z.object({
  enabled: z.boolean(),
  tabTitle: z.string().max(MAX_REFUND_CLAIM_TAB_TITLE_LENGTH),
  dailyLimit: z.coerce.number().int().min(0).max(1000),
  lookbackDays: z.coerce.number().int().min(1).max(30),
  allowEmptyReply: z.boolean(),
  allowSafetyBlocked: z.boolean(),
  allowTruncated: z.boolean(),
})

type RefundClaimSettingsValues = z.infer<typeof _schema>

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
  const n = Number(value)
  return Number.isFinite(n) ? n : fallback
}

export function RefundClaimSettingsSection({
  defaultValues,
}: {
  defaultValues: {
    enabled: boolean
    tabTitle: string
    dailyLimit: number
    lookbackDays: number
    allowEmptyReply: boolean
    allowSafetyBlocked: boolean
    allowTruncated: boolean
  }
}) {
  const { t } = useTranslation()
  const updateOption = useUpdateOption()

  const normalizedDefaults: RefundClaimSettingsValues = {
    enabled: normalizeBoolean(defaultValues.enabled, false),
    tabTitle: typeof defaultValues.tabTitle === 'string' ? defaultValues.tabTitle : '',
    dailyLimit: normalizeNumber(defaultValues.dailyLimit, 3),
    lookbackDays: normalizeNumber(defaultValues.lookbackDays, 3),
    allowEmptyReply: normalizeBoolean(defaultValues.allowEmptyReply, true),
    allowSafetyBlocked: normalizeBoolean(defaultValues.allowSafetyBlocked, true),
    allowTruncated: normalizeBoolean(defaultValues.allowTruncated, true),
  }

  const schemaWithI18n = z.object({
    enabled: z.boolean(),
    tabTitle: z
      .string()
      .max(MAX_REFUND_CLAIM_TAB_TITLE_LENGTH, {
        error: () => t('Refund claim tab title is too long'),
      })
      .refine((v) => !/[\r\n\t]/.test(v), {
        error: () => t('Refund claim tab title contains invalid characters'),
      }),
    dailyLimit: z.coerce
      .number()
      .int()
      .min(0, { error: () => t('Daily refund claim limit must be between 0 and 1000') })
      .max(1000, { error: () => t('Daily refund claim limit must be between 0 and 1000') }),
    lookbackDays: z.coerce
      .number()
      .int()
      .min(1, { error: () => t('Refund claim lookback window must be between 1 and 30 days') })
      .max(30, { error: () => t('Refund claim lookback window must be between 1 and 30 days') }),
    allowEmptyReply: z.boolean(),
    allowSafetyBlocked: z.boolean(),
    allowTruncated: z.boolean(),
  })

  const form = useForm<RefundClaimSettingsValues>({
    resolver: zodResolver(schemaWithI18n) as unknown as Resolver<RefundClaimSettingsValues>,
    defaultValues: normalizedDefaults,
  })

  const { isDirty, isSubmitting } = form.formState
  const isBusy = updateOption.isPending || isSubmitting

  async function onSubmit(values: RefundClaimSettingsValues) {
    const trimmedTitle = values.tabTitle.trim()
    const updates: Array<{ key: string; value: string }> = []

    if (values.enabled !== normalizedDefaults.enabled) {
      updates.push({
        key: 'refund_claim_setting.enabled',
        value: String(values.enabled),
      })
    }
    if (trimmedTitle !== normalizedDefaults.tabTitle.trim()) {
      updates.push({
        key: 'refund_claim_setting.tab_title',
        value: trimmedTitle,
      })
    }
    if (values.dailyLimit !== normalizedDefaults.dailyLimit) {
      updates.push({
        key: 'refund_claim_setting.daily_limit',
        value: String(values.dailyLimit),
      })
    }
    if (values.lookbackDays !== normalizedDefaults.lookbackDays) {
      updates.push({
        key: 'refund_claim_setting.lookback_days',
        value: String(values.lookbackDays),
      })
    }
    if (values.allowEmptyReply !== normalizedDefaults.allowEmptyReply) {
      updates.push({
        key: 'refund_claim_setting.allow_empty_reply',
        value: String(values.allowEmptyReply),
      })
    }
    if (values.allowSafetyBlocked !== normalizedDefaults.allowSafetyBlocked) {
      updates.push({
        key: 'refund_claim_setting.allow_safety_blocked',
        value: String(values.allowSafetyBlocked),
      })
    }
    if (values.allowTruncated !== normalizedDefaults.allowTruncated) {
      updates.push({
        key: 'refund_claim_setting.allow_truncated',
        value: String(values.allowTruncated),
      })
    }

    if (updates.length === 0) {
      toast.info(t('No changes to save'))
      return
    }

    for (const update of updates) {
      await updateOption.mutateAsync(update)
    }

    form.reset({ ...values, tabTitle: trimmedTitle })
  }

  return (
    <SettingsSection title={t('Refund Claims')}>
      <Form {...form}>
        <SettingsForm onSubmit={form.handleSubmit(onSubmit)} autoComplete='off'>
          <SettingsPageFormActions
            onSave={form.handleSubmit(onSubmit)}
            isSaving={isBusy}
            isSaveDisabled={!isDirty}
            saveLabel='Save refund claim settings'
          />

          <SettingsControlGroup>
            <FormField
              control={form.control}
              name='enabled'
              render={({ field }) => (
                <SettingsSwitchItem>
                  <SettingsSwitchContent>
                    <FormLabel>{t('Enable Self-Service Refund Claims')}</FormLabel>
                    <FormDescription>
                      {t(
                        'Show the Refund Claims tab in the sidebar so users can review recent anomalous wallet-billed requests and claim one-click refunds'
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

            <SettingsControlChildren className='space-y-4'>
              <SettingsFormGrid>
                <FormField
                  control={form.control}
                  name='tabTitle'
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t('Sidebar Tab Title')}</FormLabel>
                      <FormControl>
                        <Input
                          placeholder={t('Refund Claims')}
                          disabled={isBusy}
                          {...field}
                        />
                      </FormControl>
                      <FormDescription>
                        {t(
                          'Custom label shown in the sidebar; leave empty to use the default localized name'
                        )}
                      </FormDescription>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name='dailyLimit'
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t('Daily Refund Claim Limit')}</FormLabel>
                      <FormControl>
                        <Input
                          type='number'
                          min={0}
                          max={1000}
                          disabled={isBusy}
                          {...field}
                        />
                      </FormControl>
                      <FormDescription>
                        {t(
                          'Maximum number of self-service refunds each user can claim per day'
                        )}
                      </FormDescription>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name='lookbackDays'
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t('Lookback Window (Days)')}</FormLabel>
                      <FormControl>
                        <Input
                          type='number'
                          min={1}
                          max={30}
                          disabled={isBusy}
                          {...field}
                        />
                      </FormControl>
                      <FormDescription>
                        {t(
                          'Only wallet-billed requests within this many days are eligible for refund claims'
                        )}
                      </FormDescription>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </SettingsFormGrid>
            </SettingsControlChildren>
          </SettingsControlGroup>

          <SettingsControlGroup>
            <FormField
              control={form.control}
              name='allowEmptyReply'
              render={({ field }) => (
                <SettingsSwitchItem>
                  <SettingsSwitchContent>
                    <FormLabel>{t('Allow Empty Reply Refunds')}</FormLabel>
                    <FormDescription>
                      {t(
                        'Include responses with no visible output, including reasoning-only replies with no final answer text'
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

            <FormField
              control={form.control}
              name='allowSafetyBlocked'
              render={({ field }) => (
                <SettingsSwitchItem>
                  <SettingsSwitchContent>
                    <FormLabel>{t('Allow Safety Block Refunds')}</FormLabel>
                    <FormDescription>
                      {t(
                        'Include responses blocked by official provider safety or content moderation filters'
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

            <FormField
              control={form.control}
              name='allowTruncated'
              render={({ field }) => (
                <SettingsSwitchItem>
                  <SettingsSwitchContent>
                    <FormLabel>{t('Allow Truncated Output Refunds')}</FormLabel>
                    <FormDescription>
                      {t(
                        'Include streams interrupted by upstream timeout or connection errors (client cancellations and max_tokens cutoffs are excluded)'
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
          </SettingsControlGroup>
        </SettingsForm>
      </Form>
    </SettingsSection>
  )
}
