/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.
*/
import { Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

import { SettingsPageFormActions } from '../components/settings-page-context'
import { SettingsSection } from '../components/settings-section'
import { useUpdateOption } from '../hooks/use-update-option'

type ModelRule = { id: string; pattern: string; ratio: string }
type TierDraft = {
  id: string
  name: string
  defaultRatio: string
  models: ModelRule[]
}
type StoredTier = { default?: number; models?: Record<string, number> }

function createDraftId(): string {
  return crypto.randomUUID()
}

function parseTiers(value: string): TierDraft[] {
  try {
    const parsed = JSON.parse(value || '{}') as Record<string, StoredTier>
    return Object.entries(parsed)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([name, config]) => ({
        id: createDraftId(),
        name,
        defaultRatio: config.default ? String(config.default) : '',
        models: Object.entries(config.models ?? {}).map(([pattern, ratio]) => ({
          id: createDraftId(),
          pattern,
          ratio: String(ratio),
        })),
      }))
  } catch {
    return []
  }
}

function nextTierName(tiers: TierDraft[]): string {
  const used = new Set(tiers.map((tier) => tier.name))
  let index = 1
  while (used.has(`L${index}`)) index += 1
  return `L${index}`
}

export function UserRatioTierSettings(props: { defaultValue: string }) {
  const { t } = useTranslation()
  const updateOption = useUpdateOption()
  const [tiers, setTiers] = useState<TierDraft[]>(() =>
    parseTiers(props.defaultValue)
  )
  const [dirty, setDirty] = useState(false)

  const updateTier = (index: number, update: Partial<TierDraft>) => {
    setTiers((current) =>
      current.map((tier, tierIndex) =>
        tierIndex === index ? { ...tier, ...update } : tier
      )
    )
    setDirty(true)
  }

  const save = async () => {
    const result: Record<string, StoredTier> = {}
    for (const tier of tiers) {
      const name = tier.name.trim()
      if (!/^[A-Za-z0-9_-]{1,32}$/.test(name)) {
        toast.error(t('Level name may only contain letters, numbers, hyphens, and underscores.'))
        return
      }
      if (result[name]) {
        toast.error(t('Level names must be unique.'))
        return
      }
      const config: StoredTier = {}
      if (tier.defaultRatio.trim()) {
        const defaultRatio = Number(tier.defaultRatio)
        if (!Number.isFinite(defaultRatio) || defaultRatio < 0 || defaultRatio > 1) {
          toast.error(t('Discount rate must be between 0 and 1'))
          return
        }
        if (defaultRatio > 0) config.default = defaultRatio
      }
      const models: Record<string, number> = {}
      for (const rule of tier.models) {
        const pattern = rule.pattern.trim()
        const ratio = Number(rule.ratio)
        if (!pattern) continue
        if (!/^[^*]{1,255}\*?$/.test(pattern)) {
          toast.error(t('Use an exact model name or one trailing wildcard, such as gpt-*.'))
          return
        }
        if (!Number.isFinite(ratio) || ratio <= 0 || ratio > 1) {
          toast.error(t('Discount rate must be greater than 0 and at most 1.'))
          return
        }
        models[pattern] = ratio
      }
      if (Object.keys(models).length > 0) config.models = models
      result[name] = config
    }

    const response = await updateOption.mutateAsync({
      key: 'UserRatioOverrideTiers',
      value: JSON.stringify(result),
    })
    if (response.success) setDirty(false)
  }

  return (
    <SettingsSection title={t('User Discount Levels')}>
      <SettingsPageFormActions
        onSave={save}
        isSaving={updateOption.isPending}
        isSaveDisabled={!dirty}
        saveLabel='Save discount levels'
      />

      <div className='flex items-center justify-between gap-3'>
        <p className='text-muted-foreground text-sm'>
          {t('Create reusable model multipliers and assign them from user editing.')}
        </p>
        <Button
          type='button'
          size='sm'
          onClick={() => {
            setTiers((current) => [
              ...current,
              {
                id: createDraftId(),
                name: nextTierName(current),
                defaultRatio: '',
                models: [],
              },
            ])
            setDirty(true)
          }}
        >
          <Plus data-icon='inline-start' />
          {t('Add level')}
        </Button>
      </div>

      {tiers.length === 0 ? (
        <div className='text-muted-foreground rounded-md border border-dashed p-6 text-center text-sm'>
          {t('No discount levels configured.')}
        </div>
      ) : (
        <div className='space-y-3'>
          {tiers.map((tier, tierIndex) => (
            <div className='space-y-4 rounded-md border p-4' key={tier.id}>
              <div className='grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end'>
                <div className='space-y-2'>
                  <Label htmlFor={`tier-name-${tierIndex}`}>{t('Level name')}</Label>
                  <Input
                    id={`tier-name-${tierIndex}`}
                    value={tier.name}
                    placeholder='L1'
                    onChange={(event) => updateTier(tierIndex, { name: event.target.value })}
                  />
                </div>
                <div className='space-y-2'>
                  <Label htmlFor={`tier-default-${tierIndex}`}>{t('Default discount rate')}</Label>
                  <Input
                    id={`tier-default-${tierIndex}`}
                    type='number'
                    min={0}
                    max={1}
                    step={0.01}
                    value={tier.defaultRatio}
                    placeholder={t('No default override')}
                    onChange={(event) =>
                      updateTier(tierIndex, { defaultRatio: event.target.value })
                    }
                  />
                </div>
                <Button
                  type='button'
                  size='icon'
                  variant='ghost'
                  aria-label={t('Delete level')}
                  onClick={() => {
                    setTiers((current) => current.filter((_, index) => index !== tierIndex))
                    setDirty(true)
                  }}
                >
                  <Trash2 />
                </Button>
              </div>

              <div className='space-y-2'>
                <div className='flex items-center justify-between gap-3'>
                  <Label>{t('Model rules')}</Label>
                  <Button
                    type='button'
                    size='sm'
                    variant='outline'
                    onClick={() =>
                      updateTier(tierIndex, {
                        models: [
                          ...tier.models,
                          { id: createDraftId(), pattern: '', ratio: '0.9' },
                        ],
                      })
                    }
                  >
                    <Plus data-icon='inline-start' />
                    {t('Add model rule')}
                  </Button>
                </div>
                {tier.models.length === 0 ? (
                  <p className='text-muted-foreground text-xs'>
                    {t('Add exact names or prefix rules such as gpt-*.')}
                  </p>
                ) : (
                  tier.models.map((rule, ruleIndex) => (
                    <div className='grid grid-cols-[minmax(0,1fr)_7rem_2.25rem] gap-2' key={rule.id}>
                      <Input
                        value={rule.pattern}
                        placeholder='gpt-*'
                        aria-label={t('Model name or prefix')}
                        onChange={(event) =>
                          updateTier(tierIndex, {
                            models: tier.models.map((item, index) =>
                              index === ruleIndex
                                ? { ...item, pattern: event.target.value }
                                : item
                            ),
                          })
                        }
                      />
                      <Input
                        type='number'
                        min={0.01}
                        max={1}
                        step={0.01}
                        value={rule.ratio}
                        aria-label={t('Discount rate')}
                        onChange={(event) =>
                          updateTier(tierIndex, {
                            models: tier.models.map((item, index) =>
                              index === ruleIndex
                                ? { ...item, ratio: event.target.value }
                                : item
                            ),
                          })
                        }
                      />
                      <Button
                        type='button'
                        size='icon'
                        variant='ghost'
                        aria-label={t('Remove')}
                        onClick={() =>
                          updateTier(tierIndex, {
                            models: tier.models.filter((_, index) => index !== ruleIndex),
                          })
                        }
                      >
                        <Trash2 />
                      </Button>
                    </div>
                  ))
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </SettingsSection>
  )
}
