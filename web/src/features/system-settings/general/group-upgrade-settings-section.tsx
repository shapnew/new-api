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
import { ArrowUpCircle, Info, Plus, Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { EmptyState } from '@/components/empty-state'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Combobox } from '@/components/ui/combobox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { formatCurrencyFromUSD } from '@/lib/currency'

import { FormNavigationGuard } from '../components/form-navigation-guard'
import {
  SettingsControlChildren,
  SettingsControlGroup,
  SettingsSwitchField,
} from '../components/settings-form-layout'
import { SettingsPageFormActions } from '../components/settings-page-context'
import { SettingsSection } from '../components/settings-section'
import { useUpdateOption } from '../hooks/use-update-option'

const MAX_GROUP_UPGRADE_RULES = 50
const MAX_GROUP_NAME_LENGTH = 64
const MAX_THRESHOLD_USD = 100_000_000

type StoredGroupUpgradeRule = {
  group: string
  threshold_usd: number
}

type RuleDraft = {
  id: string
  group: string
  thresholdUsd: string
}

export interface GroupUpgradeSettingsSectionProps {
  defaultValues: {
    enabled: boolean
    includeRedemption: boolean
    upgradeMode?: string
    rules: string
  }
  groupRatio?: string
}

function normalizeUpgradeMode(value: unknown): 'manual' | 'auto' {
  if (typeof value === 'string' && value.trim().toLowerCase() === 'auto') {
    return 'auto'
  }
  return 'manual'
}

function createDraftId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `rule-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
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

function parseRules(raw: string): RuleDraft[] {
  const trimmed = (raw || '').trim()
  if (!trimmed) return []
  try {
    const parsed = JSON.parse(trimmed) as unknown
    if (!Array.isArray(parsed)) return []
    return parsed
      .filter(
        (item): item is StoredGroupUpgradeRule =>
          Boolean(item) && typeof item === 'object'
      )
      .map((item) => ({
        group: typeof item.group === 'string' ? item.group.trim() : '',
        thresholdUsd: Number(item.threshold_usd),
      }))
      .filter((item) => item.group !== '' || Number.isFinite(item.thresholdUsd))
      .sort((a, b) => (a.thresholdUsd || 0) - (b.thresholdUsd || 0))
      .map((item) => ({
        id: createDraftId(),
        group: item.group,
        thresholdUsd:
          Number.isFinite(item.thresholdUsd) && item.thresholdUsd > 0
            ? String(item.thresholdUsd)
            : '',
      }))
  } catch {
    return []
  }
}

function parseAvailableGroups(groupRatioJson?: string): string[] {
  if (!groupRatioJson) return []
  try {
    const parsed = JSON.parse(groupRatioJson) as unknown
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return []
    }
    return Object.keys(parsed)
      .map((name) => name.trim())
      .filter((name) => name !== '' && name !== 'default' && name !== 'auto')
      .sort((a, b) => a.localeCompare(b))
  } catch {
    return []
  }
}

export function GroupUpgradeSettingsSection(
  props: GroupUpgradeSettingsSectionProps
) {
  const { t } = useTranslation()
  const updateOption = useUpdateOption()

  const initialEnabled = normalizeBoolean(props.defaultValues.enabled, false)
  const initialIncludeRedemption = normalizeBoolean(
    props.defaultValues.includeRedemption,
    false
  )
  const initialUpgradeMode = normalizeUpgradeMode(
    props.defaultValues.upgradeMode
  )

  const [enabled, setEnabled] = useState(initialEnabled)
  const [includeRedemption, setIncludeRedemption] = useState(
    initialIncludeRedemption
  )
  const [upgradeMode, setUpgradeMode] = useState<'manual' | 'auto'>(
    initialUpgradeMode
  )
  const [rules, setRules] = useState<RuleDraft[]>(() =>
    parseRules(props.defaultValues.rules)
  )
  const [savedSnapshot, setSavedSnapshot] = useState(() => ({
    enabled: initialEnabled,
    includeRedemption: initialIncludeRedemption,
    upgradeMode: initialUpgradeMode,
    rulesJson: JSON.stringify(
      parseRules(props.defaultValues.rules).map((rule) => ({
        group: rule.group,
        threshold_usd: Number(rule.thresholdUsd),
      }))
    ),
  }))
  const [dirty, setDirty] = useState(false)

  const availableGroups = useMemo(
    () => parseAvailableGroups(props.groupRatio),
    [props.groupRatio]
  )

  const groupOptions = useMemo(
    () => availableGroups.map((group) => ({ value: group, label: group })),
    [availableGroups]
  )

  const isBusy = updateOption.isPending

  const updateRule = (index: number, patch: Partial<RuleDraft>) => {
    setRules((current) =>
      current.map((item, itemIndex) =>
        itemIndex === index ? { ...item, ...patch } : item
      )
    )
    setDirty(true)
  }

  const handleAddRule = () => {
    if (rules.length >= MAX_GROUP_UPGRADE_RULES) {
      toast.error(t('Too many group upgrade rules (maximum 50)'))
      return
    }
    const usedGroups = new Set(rules.map((item) => item.group.trim()))
    const nextSuggestedGroup =
      availableGroups.find((name) => !usedGroups.has(name)) ?? ''
    setRules((current) => [
      ...current,
      {
        id: createDraftId(),
        group: nextSuggestedGroup,
        thresholdUsd: '',
      },
    ])
    setDirty(true)
  }

  const handleRemoveRule = (index: number) => {
    setRules((current) => current.filter((_, itemIndex) => itemIndex !== index))
    setDirty(true)
  }

  const handleSave = async () => {
    if (rules.length > MAX_GROUP_UPGRADE_RULES) {
      toast.error(t('Too many group upgrade rules (maximum 50)'))
      return
    }

    const normalizedRules: StoredGroupUpgradeRule[] = []
    const seenGroups = new Set<string>()
    const seenThresholds = new Set<number>()

    for (const draft of rules) {
      const group = draft.group.trim()
      if (!group) {
        toast.error(t('Target group cannot be empty'))
        return
      }
      if (group.length > MAX_GROUP_NAME_LENGTH) {
        toast.error(t('Target group name is too long'))
        return
      }
      if (/[\s\p{Cc}]/u.test(group)) {
        toast.error(t('Target group name contains invalid characters'))
        return
      }
      if (group === 'default' || group === 'auto') {
        toast.error(t('Target group cannot be default or auto'))
        return
      }
      if (seenGroups.has(group)) {
        toast.error(t('Duplicate target group in upgrade rules'))
        return
      }
      seenGroups.add(group)

      const threshold = Number(draft.thresholdUsd.trim())
      if (
        !draft.thresholdUsd.trim() ||
        !Number.isFinite(threshold) ||
        threshold <= 0 ||
        threshold > MAX_THRESHOLD_USD
      ) {
        toast.error(t('Upgrade threshold must be a positive number'))
        return
      }
      if (seenThresholds.has(threshold)) {
        toast.error(t('Duplicate upgrade threshold in rules'))
        return
      }
      seenThresholds.add(threshold)

      normalizedRules.push({
        group,
        threshold_usd: threshold,
      })
    }

    normalizedRules.sort((a, b) => a.threshold_usd - b.threshold_usd)
    const nextRulesJson = JSON.stringify(normalizedRules)

    const updates: Array<{ key: string; value: string }> = []
    if (enabled !== savedSnapshot.enabled) {
      updates.push({
        key: 'group_upgrade_setting.enabled',
        value: String(enabled),
      })
    }
    if (includeRedemption !== savedSnapshot.includeRedemption) {
      updates.push({
        key: 'group_upgrade_setting.include_redemption',
        value: String(includeRedemption),
      })
    }
    if (upgradeMode !== savedSnapshot.upgradeMode) {
      updates.push({
        key: 'group_upgrade_setting.upgrade_mode',
        value: upgradeMode,
      })
    }
    if (nextRulesJson !== savedSnapshot.rulesJson) {
      updates.push({
        key: 'group_upgrade_setting.rules',
        value: nextRulesJson,
      })
    }

    if (updates.length === 0) {
      toast.info(t('No changes to save'))
      setDirty(false)
      return
    }

    for (const update of updates) {
      await updateOption.mutateAsync(update)
    }

    setRules(
      normalizedRules.map((item) => ({
        id: createDraftId(),
        group: item.group,
        thresholdUsd: String(item.threshold_usd),
      }))
    )
    setSavedSnapshot({
      enabled,
      includeRedemption,
      upgradeMode,
      rulesJson: nextRulesJson,
    })
    setDirty(false)
  }

  return (
    <SettingsSection title={t('Group Auto-Upgrade')}>
      <FormNavigationGuard when={dirty} />

      <SettingsPageFormActions
        onSave={handleSave}
        isSaving={isBusy}
        isSaveDisabled={!dirty}
        saveLabel='Save group auto-upgrade settings'
      />

      <div className='space-y-6'>
        <Alert>
          <Info className='size-4' />
          <AlertDescription>
            {t(
              'Users automatically upgrade to higher groups as their cumulative top-up reaches configured thresholds. Upgrades are one-way (never downgraded), and custom groups not listed below are protected from automatic changes.'
            )}
          </AlertDescription>
        </Alert>

        <SettingsControlGroup>
          <SettingsSwitchField
            controlId='group-upgrade-enabled'
            checked={enabled}
            onCheckedChange={(checked) => {
              setEnabled(checked)
              setDirty(true)
            }}
            disabled={isBusy}
            label={t('Enable Automatic Group Upgrade')}
            description={t(
              'Automatically upgrade eligible users based on cumulative completed online top-ups and admin-completed orders'
            )}
          />

          <SettingsControlChildren className='space-y-3'>
            <SettingsSwitchField
              controlId='group-upgrade-include-redemption'
              checked={includeRedemption}
              onCheckedChange={(checked) => {
                setIncludeRedemption(checked)
                setDirty(true)
              }}
              disabled={isBusy}
              label={t('Include Redemption Codes')}
              description={t(
                'Count redeemed top-up codes toward the cumulative top-up threshold'
              )}
            />

            <div className='flex flex-col justify-between gap-3 py-2 sm:flex-row sm:items-center'>
              <div className='min-w-0 space-y-0.5'>
                <Label
                  htmlFor='group-upgrade-mode'
                  className='text-sm font-medium'
                >
                  {t('Upgrade Trigger Mode')}
                </Label>
                <p className='text-muted-foreground text-xs'>
                  {t(
                    'Choose whether eligible users click an upgrade button in Wallet or upgrade silently right after top-up'
                  )}
                </p>
              </div>
              <Select
                items={[
                  {
                    value: 'manual',
                    label: t('User self-service button'),
                  },
                  {
                    value: 'auto',
                    label: t('Automatic silent upgrade'),
                  },
                ]}
                value={upgradeMode}
                onValueChange={(value) => {
                  if (value === 'manual' || value === 'auto') {
                    setUpgradeMode(value)
                    setDirty(true)
                  }
                }}
                disabled={isBusy}
              >
                <SelectTrigger
                  id='group-upgrade-mode'
                  aria-label={t('Upgrade Trigger Mode')}
                  className='w-full sm:w-64'
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent alignItemWithTrigger={false}>
                  <SelectItem value='manual'>
                    {t('User self-service button')}
                  </SelectItem>
                  <SelectItem value='auto'>
                    {t('Automatic silent upgrade')}
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>
          </SettingsControlChildren>
        </SettingsControlGroup>

        <div className='space-y-3'>
          <div className='flex flex-wrap items-center justify-between gap-3'>
            <div className='space-y-0.5'>
              <h3 className='text-sm font-medium'>
                {t('Upgrade Tier Rules')}
              </h3>
              <p className='text-muted-foreground text-xs'>
                {t(
                  'Configure one or more thresholds in system USD. Rules are sorted automatically from lowest to highest threshold on save.'
                )}
              </p>
            </div>
            <Button
              type='button'
              size='sm'
              disabled={isBusy || rules.length >= MAX_GROUP_UPGRADE_RULES}
              onClick={handleAddRule}
            >
              <Plus data-icon='inline-start' />
              {t('Add Upgrade Tier')}
            </Button>
          </div>

          {rules.length === 0 ? (
            <EmptyState
              bordered
              icon={ArrowUpCircle}
              className='min-h-[180px]'
              title={t('No upgrade tiers configured')}
              description={t(
                'Add at least one tier rule (for example, $50 to vip, $200 to svip) to enable automatic upgrades.'
              )}
            />
          ) : (
            <div className='space-y-3'>
              {rules.map((rule, index) => {
                const numericThreshold = Number(rule.thresholdUsd.trim())
                const hasValidPreview =
                  rule.thresholdUsd.trim() !== '' &&
                  Number.isFinite(numericThreshold) &&
                  numericThreshold > 0
                const isKnownGroup =
                  rule.group.trim() === '' ||
                  availableGroups.includes(rule.group.trim())

                return (
                  <div
                    key={rule.id}
                    className='bg-card rounded-lg border p-3.5 sm:p-4'
                  >
                    <div className='grid gap-3 sm:grid-cols-[auto_minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end'>
                      <div className='flex items-center sm:pb-1.5'>
                        <Badge variant='secondary'>
                          {t('Tier {{number}}', { number: index + 1 })}
                        </Badge>
                      </div>

                      <div className='space-y-1.5'>
                        <Label htmlFor={`upgrade-threshold-${index}`}>
                          {t('Cumulative Top-Up Threshold (USD)')}
                        </Label>
                        <Input
                          id={`upgrade-threshold-${index}`}
                          type='number'
                          min={0.01}
                          step='any'
                          placeholder='100'
                          disabled={isBusy}
                          value={rule.thresholdUsd}
                          onChange={(event) =>
                            updateRule(index, {
                              thresholdUsd: event.target.value,
                            })
                          }
                        />
                        <p className='text-muted-foreground min-h-4 text-xs'>
                          {hasValidPreview
                            ? t('Displayed to users as {{formatted}}', {
                                formatted:
                                  formatCurrencyFromUSD(numericThreshold),
                              })
                            : t('Enter a positive USD amount')}
                        </p>
                      </div>

                      <div className='space-y-1.5'>
                        <Label htmlFor={`upgrade-group-${index}`}>
                          {t('Target Group')}
                        </Label>
                        <Combobox
                          id={`upgrade-group-${index}`}
                          options={groupOptions}
                          value={rule.group}
                          onValueChange={(value) =>
                            updateRule(index, { group: value ?? '' })
                          }
                          placeholder={t('Select or enter group name')}
                          emptyText={t('No matching groups')}
                          allowCustomValue
                          disabled={isBusy}
                        />
                        <p className='text-muted-foreground min-h-4 text-xs'>
                          {!isKnownGroup
                            ? t(
                                'Group is not currently listed in Group Pricing'
                              )
                            : t('Group assigned when threshold is reached')}
                        </p>
                      </div>

                      <div className='flex justify-end sm:pb-5'>
                        <Button
                          type='button'
                          size='icon'
                          variant='ghost'
                          disabled={isBusy}
                          aria-label={t('Delete upgrade tier')}
                          onClick={() => handleRemoveRule(index)}
                        >
                          <Trash2 />
                        </Button>
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </div>
    </SettingsSection>
  )
}
