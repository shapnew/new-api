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
import { Plus, Trash2, Users } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useFieldArray, useForm, type Resolver } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { z } from 'zod'

import { EmptyState } from '@/components/empty-state'
import { Button } from '@/components/ui/button'
import { Combobox } from '@/components/ui/combobox'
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

import { FormNavigationGuard } from '../components/form-navigation-guard'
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

const MAX_GROUP_DAILY_LIMIT_RULES = 100
const MAX_GROUP_NAME_LENGTH = 64
const MAX_DAILY_LIMIT = 1000

type GroupDailyLimitEntry = {
  group: string
  dailyLimit: number
}

const _schema = z.object({
  enabled: z.boolean(),
  tabTitle: z.string().max(MAX_REFUND_CLAIM_TAB_TITLE_LENGTH),
  dailyLimit: z.coerce.number().int().min(0).max(MAX_DAILY_LIMIT),
  groupDailyLimits: z
    .array(
      z.object({
        group: z.string(),
        dailyLimit: z.coerce.number().int().min(0).max(MAX_DAILY_LIMIT),
      })
    )
    .max(MAX_GROUP_DAILY_LIMIT_RULES),
  lookbackDays: z.coerce.number().int().min(1).max(30),
  allowEmptyReply: z.boolean(),
  allowSafetyBlocked: z.boolean(),
  allowTruncated: z.boolean(),
})

type RefundClaimSettingsValues = z.infer<typeof _schema>

export interface RefundClaimSettingsSectionProps {
  defaultValues: {
    enabled: boolean
    tabTitle: string
    dailyLimit: number
    groupDailyLimits?: string
    lookbackDays: number
    allowEmptyReply: boolean
    allowSafetyBlocked: boolean
    allowTruncated: boolean
  }
  groupRatio?: string
  userUsableGroups?: string
  groupUpgradeRules?: string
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

function parseGroupDailyLimits(raw?: string): GroupDailyLimitEntry[] {
  const trimmed = (raw || '').trim()
  if (!trimmed) return []
  try {
    const parsed = JSON.parse(trimmed) as unknown
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return []
    }
    return Object.entries(parsed as Record<string, unknown>)
      .map(([group, value]) => ({
        group: group.trim(),
        dailyLimit: Number(value),
      }))
      .filter(
        (entry) =>
          entry.group !== '' &&
          Number.isInteger(entry.dailyLimit) &&
          entry.dailyLimit >= 0 &&
          entry.dailyLimit <= MAX_DAILY_LIMIT
      )
      .sort((a, b) => a.group.localeCompare(b.group))
  } catch {
    return []
  }
}

function serializeGroupDailyLimits(entries: GroupDailyLimitEntry[]): string {
  const sorted = entries
    .map((entry) => ({
      group: entry.group.trim(),
      dailyLimit: entry.dailyLimit,
    }))
    .filter((entry) => entry.group !== '')
    .sort((a, b) => a.group.localeCompare(b.group))

  const result: Record<string, number> = {}
  for (const entry of sorted) {
    result[entry.group] = entry.dailyLimit
  }
  return JSON.stringify(result)
}

function parseAvailableGroups(
  groupRatioJson?: string,
  userUsableGroupsJson?: string,
  groupUpgradeRulesJson?: string
): string[] {
  const names = new Set<string>()

  const addObjectKeys = (raw?: string) => {
    if (!raw) return
    try {
      const parsed = JSON.parse(raw) as unknown
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return
      for (const key of Object.keys(parsed)) {
        const trimmed = key.trim()
        if (trimmed && trimmed !== 'auto') {
          names.add(trimmed)
        }
      }
    } catch {
      /* ignore malformed JSON */
    }
  }

  addObjectKeys(groupRatioJson)
  addObjectKeys(userUsableGroupsJson)

  if (groupUpgradeRulesJson) {
    try {
      const parsed = JSON.parse(groupUpgradeRulesJson) as unknown
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (item && typeof item === 'object' && 'group' in item) {
            const rawGroup = (item as { group?: unknown }).group
            if (typeof rawGroup === 'string') {
              const trimmed = rawGroup.trim()
              if (trimmed && trimmed !== 'auto') {
                names.add(trimmed)
              }
            }
          }
        }
      }
    } catch {
      /* ignore malformed JSON */
    }
  }

  return [...names].sort((a, b) => a.localeCompare(b))
}

export function RefundClaimSettingsSection(
  props: RefundClaimSettingsSectionProps
) {
  const { t } = useTranslation()
  const updateOption = useUpdateOption()

  const normalizedDefaults: RefundClaimSettingsValues = {
    enabled: normalizeBoolean(props.defaultValues.enabled, false),
    tabTitle:
      typeof props.defaultValues.tabTitle === 'string'
        ? props.defaultValues.tabTitle
        : '',
    dailyLimit: normalizeNumber(props.defaultValues.dailyLimit, 3),
    groupDailyLimits: parseGroupDailyLimits(
      props.defaultValues.groupDailyLimits
    ),
    lookbackDays: normalizeNumber(props.defaultValues.lookbackDays, 3),
    allowEmptyReply: normalizeBoolean(
      props.defaultValues.allowEmptyReply,
      true
    ),
    allowSafetyBlocked: normalizeBoolean(
      props.defaultValues.allowSafetyBlocked,
      true
    ),
    allowTruncated: normalizeBoolean(props.defaultValues.allowTruncated, true),
  }

  const [savedSnapshot, setSavedSnapshot] = useState(() => ({
    enabled: normalizedDefaults.enabled,
    tabTitle: normalizedDefaults.tabTitle.trim(),
    dailyLimit: normalizedDefaults.dailyLimit,
    groupDailyLimitsJson: serializeGroupDailyLimits(
      normalizedDefaults.groupDailyLimits
    ),
    lookbackDays: normalizedDefaults.lookbackDays,
    allowEmptyReply: normalizedDefaults.allowEmptyReply,
    allowSafetyBlocked: normalizedDefaults.allowSafetyBlocked,
    allowTruncated: normalizedDefaults.allowTruncated,
  }))

  const availableGroups = useMemo(
    () =>
      parseAvailableGroups(
        props.groupRatio,
        props.userUsableGroups,
        props.groupUpgradeRules
      ),
    [props.groupRatio, props.userUsableGroups, props.groupUpgradeRules]
  )

  const groupOptions = useMemo(
    () => availableGroups.map((group) => ({ value: group, label: group })),
    [availableGroups]
  )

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
    dailyLimit: z.preprocess(
      parseStrictNumericInput,
      z
        .number({
          error: () =>
            t('Daily refund claim limit must be between 0 and 1000'),
        })
        .int({
          error: () =>
            t('Daily refund claim limit must be between 0 and 1000'),
        })
        .min(0, {
          error: () =>
            t('Daily refund claim limit must be between 0 and 1000'),
        })
        .max(MAX_DAILY_LIMIT, {
          error: () =>
            t('Daily refund claim limit must be between 0 and 1000'),
        })
    ),
    groupDailyLimits: z
      .array(
        z.object({
          group: z
            .string()
            .trim()
            .min(1, { error: () => t('Group name cannot be empty') })
            .max(MAX_GROUP_NAME_LENGTH, {
              error: () => t('Group name is too long'),
            })
            .refine((v) => !/[\s\p{Cc}]/u.test(v), {
              error: () => t('Group name contains invalid characters'),
            }),
          dailyLimit: z.preprocess(
            parseStrictNumericInput,
            z
              .number({
                error: () =>
                  t('Daily refund claim limit must be between 0 and 1000'),
              })
              .int({
                error: () =>
                  t('Daily refund claim limit must be between 0 and 1000'),
              })
              .min(0, {
                error: () =>
                  t('Daily refund claim limit must be between 0 and 1000'),
              })
              .max(MAX_DAILY_LIMIT, {
                error: () =>
                  t('Daily refund claim limit must be between 0 and 1000'),
              })
          ),
        })
      )
      .max(MAX_GROUP_DAILY_LIMIT_RULES, {
        error: () =>
          t('Too many group daily refund claim limit rules (maximum 100)'),
      })
      .superRefine((entries, ctx) => {
        const seen = new Set<string>()
        entries.forEach((entry, index) => {
          const name = entry.group.trim()
          if (!name) return
          if (seen.has(name)) {
            ctx.addIssue({
              code: 'custom',
              path: [index, 'group'],
              message: t('Duplicate group in daily refund claim limits'),
            })
            return
          }
          seen.add(name)
        })
      }),
    lookbackDays: z.preprocess(
      parseStrictNumericInput,
      z
        .number({
          error: () =>
            t('Refund claim lookback window must be between 1 and 30 days'),
        })
        .int({
          error: () =>
            t('Refund claim lookback window must be between 1 and 30 days'),
        })
        .min(1, {
          error: () =>
            t('Refund claim lookback window must be between 1 and 30 days'),
        })
        .max(30, {
          error: () =>
            t('Refund claim lookback window must be between 1 and 30 days'),
        })
    ),
    allowEmptyReply: z.boolean(),
    allowSafetyBlocked: z.boolean(),
    allowTruncated: z.boolean(),
  })

  const form = useForm<RefundClaimSettingsValues>({
    resolver: zodResolver(
      schemaWithI18n
    ) as unknown as Resolver<RefundClaimSettingsValues>,
    defaultValues: normalizedDefaults,
  })

  const { fields, append, remove } = useFieldArray({
    control: form.control,
    name: 'groupDailyLimits',
  })

  const { isDirty, isSubmitting } = form.formState
  const isBusy = updateOption.isPending || isSubmitting

  const handleAddGroupLimit = () => {
    if (fields.length >= MAX_GROUP_DAILY_LIMIT_RULES) {
      toast.error(
        t('Too many group daily refund claim limit rules (maximum 100)')
      )
      return
    }
    const currentEntries = form.getValues('groupDailyLimits')
    const usedGroups = new Set(currentEntries.map((item) => item.group.trim()))
    const nextSuggestedGroup =
      availableGroups.find(
        (name) => name !== 'default' && !usedGroups.has(name)
      ) ??
      availableGroups.find((name) => !usedGroups.has(name)) ??
      ''
    const currentDefaultLimit = normalizeNumber(
      form.getValues('dailyLimit'),
      savedSnapshot.dailyLimit
    )
    append({
      group: nextSuggestedGroup,
      dailyLimit: Math.min(Math.max(currentDefaultLimit, 0), MAX_DAILY_LIMIT),
    })
  }

  async function onSubmit(values: RefundClaimSettingsValues) {
    const trimmedTitle = values.tabTitle.trim()
    const normalizedGroupLimits = values.groupDailyLimits
      .map((entry) => ({
        group: entry.group.trim(),
        dailyLimit: entry.dailyLimit,
      }))
      .sort((a, b) => a.group.localeCompare(b.group))
    const nextGroupLimitsJson = serializeGroupDailyLimits(normalizedGroupLimits)
    const updates: Array<{ key: string; value: string }> = []

    if (values.enabled !== savedSnapshot.enabled) {
      updates.push({
        key: 'refund_claim_setting.enabled',
        value: String(values.enabled),
      })
    }
    if (trimmedTitle !== savedSnapshot.tabTitle) {
      updates.push({
        key: 'refund_claim_setting.tab_title',
        value: trimmedTitle,
      })
    }
    if (values.dailyLimit !== savedSnapshot.dailyLimit) {
      updates.push({
        key: 'refund_claim_setting.daily_limit',
        value: String(values.dailyLimit),
      })
    }
    if (nextGroupLimitsJson !== savedSnapshot.groupDailyLimitsJson) {
      updates.push({
        key: 'refund_claim_setting.group_daily_limits',
        value: nextGroupLimitsJson,
      })
    }
    if (values.lookbackDays !== savedSnapshot.lookbackDays) {
      updates.push({
        key: 'refund_claim_setting.lookback_days',
        value: String(values.lookbackDays),
      })
    }
    if (values.allowEmptyReply !== savedSnapshot.allowEmptyReply) {
      updates.push({
        key: 'refund_claim_setting.allow_empty_reply',
        value: String(values.allowEmptyReply),
      })
    }
    if (values.allowSafetyBlocked !== savedSnapshot.allowSafetyBlocked) {
      updates.push({
        key: 'refund_claim_setting.allow_safety_blocked',
        value: String(values.allowSafetyBlocked),
      })
    }
    if (values.allowTruncated !== savedSnapshot.allowTruncated) {
      updates.push({
        key: 'refund_claim_setting.allow_truncated',
        value: String(values.allowTruncated),
      })
    }

    if (updates.length === 0) {
      toast.info(t('No changes to save'))
      return
    }

    let nextSnapshot = { ...savedSnapshot }
    for (const update of updates) {
      await updateOption.mutateAsync(update)
      if (update.key === 'refund_claim_setting.enabled') {
        nextSnapshot = { ...nextSnapshot, enabled: values.enabled }
      } else if (update.key === 'refund_claim_setting.tab_title') {
        nextSnapshot = { ...nextSnapshot, tabTitle: trimmedTitle }
      } else if (update.key === 'refund_claim_setting.daily_limit') {
        nextSnapshot = { ...nextSnapshot, dailyLimit: values.dailyLimit }
      } else if (update.key === 'refund_claim_setting.group_daily_limits') {
        nextSnapshot = {
          ...nextSnapshot,
          groupDailyLimitsJson: nextGroupLimitsJson,
        }
      } else if (update.key === 'refund_claim_setting.lookback_days') {
        nextSnapshot = { ...nextSnapshot, lookbackDays: values.lookbackDays }
      } else if (update.key === 'refund_claim_setting.allow_empty_reply') {
        nextSnapshot = {
          ...nextSnapshot,
          allowEmptyReply: values.allowEmptyReply,
        }
      } else if (update.key === 'refund_claim_setting.allow_safety_blocked') {
        nextSnapshot = {
          ...nextSnapshot,
          allowSafetyBlocked: values.allowSafetyBlocked,
        }
      } else if (update.key === 'refund_claim_setting.allow_truncated') {
        nextSnapshot = {
          ...nextSnapshot,
          allowTruncated: values.allowTruncated,
        }
      }
      setSavedSnapshot(nextSnapshot)
    }

    form.reset({
      ...values,
      tabTitle: trimmedTitle,
      groupDailyLimits: normalizedGroupLimits,
    })
  }

  return (
    <SettingsSection title={t('Refund Claims')}>
      <FormNavigationGuard when={isDirty} />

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
                          max={MAX_DAILY_LIMIT}
                          disabled={isBusy}
                          {...field}
                        />
                      </FormControl>
                      <FormDescription>
                        {t(
                          'Default maximum number of self-service refunds each user can claim per day when no group-specific limit applies'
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

          <div className='space-y-3'>
            <div className='flex flex-wrap items-center justify-between gap-3'>
              <div className='space-y-0.5'>
                <h3 className='text-sm font-medium'>
                  {t('Group Daily Claim Limits')}
                </h3>
                <p className='text-muted-foreground text-xs'>
                  {t(
                    'Override the daily refund claim limit for specific user groups (for example, give VIP or SVIP users more claims per day). Groups not listed here fall back to the default limit above.'
                  )}
                </p>
              </div>
              <Button
                type='button'
                size='sm'
                disabled={isBusy || fields.length >= MAX_GROUP_DAILY_LIMIT_RULES}
                onClick={handleAddGroupLimit}
              >
                <Plus data-icon='inline-start' />
                {t('Add Group Limit')}
              </Button>
            </div>

            {fields.length === 0 ? (
              <EmptyState
                bordered
                icon={Users}
                className='min-h-[150px]'
                title={t('No group-specific limits configured')}
                description={t(
                  'All user groups currently use the default daily refund claim limit above.'
                )}
              />
            ) : (
              <div className='space-y-3'>
                {fields.map((fieldItem, index) => (
                  <div
                    key={fieldItem.id}
                    className='bg-card rounded-lg border p-3.5 sm:p-4'
                  >
                    <div className='grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-start'>
                      <FormField
                        control={form.control}
                        name={`groupDailyLimits.${index}.group`}
                        render={({ field }) => {
                          const trimmedGroup = field.value.trim()
                          const isKnownGroup =
                            trimmedGroup === '' ||
                            availableGroups.includes(trimmedGroup)
                          return (
                            <FormItem>
                              <FormLabel>{t('User Group')}</FormLabel>
                              <FormControl>
                                <Combobox
                                  options={groupOptions}
                                  name={field.name}
                                  value={field.value}
                                  onBlur={field.onBlur}
                                  onValueChange={(value) =>
                                    field.onChange(value ?? '')
                                  }
                                  placeholder={t('Select or enter group name')}
                                  emptyText={t('No matching groups')}
                                  allowCustomValue
                                  disabled={isBusy}
                                />
                              </FormControl>
                              <FormDescription>
                                {!isKnownGroup
                                  ? t(
                                      'Group is not currently listed in Group Pricing'
                                    )
                                  : t(
                                      'Users in this group use the custom daily claim limit on the right'
                                    )}
                              </FormDescription>
                              <FormMessage />
                            </FormItem>
                          )
                        }}
                      />

                      <FormField
                        control={form.control}
                        name={`groupDailyLimits.${index}.dailyLimit`}
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>{t('Group Daily Limit')}</FormLabel>
                            <FormControl>
                              <Input
                                type='number'
                                min={0}
                                max={MAX_DAILY_LIMIT}
                                disabled={isBusy}
                                {...field}
                              />
                            </FormControl>
                            <FormDescription>
                              {t(
                                'Maximum claims per day for this group (0 to 1000)'
                              )}
                            </FormDescription>
                            <FormMessage />
                          </FormItem>
                        )}
                      />

                      <div className='flex justify-end sm:pt-7'>
                        <Button
                          type='button'
                          size='icon'
                          variant='ghost'
                          disabled={isBusy}
                          aria-label={t('Delete group limit')}
                          onClick={() => remove(index)}
                        >
                          <Trash2 />
                        </Button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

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
