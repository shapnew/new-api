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
import { Plus, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Dialog } from '@/components/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

import { getUserRatioOverride, updateUserRatioOverride } from '../api'
import type { RatioOverrideConfig } from '../types'

type Props = {
  open: boolean
  onOpenChange: (open: boolean) => void
  userId: number
  username: string
  onSuccess: () => void
}

type ModelRatioRow = { id: string; model: string; ratio: string }

let _rowIdCounter = 0
function newRowId(): string {
  return `row-${++_rowIdCounter}-${Date.now()}`
}
function makeRow(model = '', ratio = '1'): ModelRatioRow {
  return { id: newRowId(), model, ratio }
}

export function UsersRatioOverrideDialog({
  open,
  onOpenChange,
  userId,
  username,
  onSuccess,
}: Props) {
  const { t } = useTranslation()
  const [defaultRatio, setDefaultRatio] = useState('')
  const [rows, setRows] = useState<ModelRatioRow[]>([])
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (!open) return
    setLoading(true)
    getUserRatioOverride(userId)
      .then((response) => {
        const data = response.data as RatioOverrideConfig | undefined
        setDefaultRatio(data?.default ? String(data.default) : '')
        setRows(
          Object.entries(data?.models ?? {}).map(([model, ratio]) =>
            makeRow(model, String(ratio))
          )
        )
      })
      .catch((error: unknown) => {
        toast.error(error instanceof Error ? error.message : t('Failed to load ratio override'))
      })
      .finally(() => setLoading(false))
  }, [open, t, userId])

  const save = async () => {
    const defaultValue = Number(defaultRatio)
    if (!Number.isFinite(defaultValue) || defaultValue < 0 || defaultValue > 10) {
      toast.error(t('Ratio must be between 0 and 10'))
      return
    }
    const models: Record<string, number> = {}
    for (const row of rows) {
      const model = row.model.trim()
      const ratio = Number(row.ratio)
      if (!model) continue
      if (!Number.isFinite(ratio) || ratio < 0 || ratio > 10) {
        toast.error(t('Ratio must be between 0 and 10'))
        return
      }
      if (ratio > 0) models[model] = ratio
    }

    setLoading(true)
    try {
      const response = await updateUserRatioOverride(userId, {
        default: defaultValue,
        models,
      })
      if (!response.success) {
        toast.error(response.message || t('Failed to update ratio override'))
        return
      }
      toast.success(t('Ratio override updated'))
      onOpenChange(false)
      onSuccess()
    } catch (error: unknown) {
      toast.error(error instanceof Error ? error.message : t('Failed to update ratio override'))
    } finally {
      setLoading(false)
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={t('Pricing ratio override')}
      description={t('Edit the default and model-specific multiplier for {{username}}.', { username })}
      bodyClassName='space-y-4'
      footer={
        <>
          <Button variant='outline' onClick={() => onOpenChange(false)}>
            {t('Cancel')}
          </Button>
          <Button onClick={save} disabled={loading}>
            {loading ? t('Saving...') : t('Save changes')}
          </Button>
        </>
      }
    >
      <div className='space-y-2'>
        <Label htmlFor='ratio-default'>
          {t('Default multiplier (optional)')}
        </Label>
        <Input
          id='ratio-default'
          type='number'
          min={0}
          max={1}
          step={0.01}
          value={defaultRatio}
          placeholder={t('No default override')}
          onChange={(event) => setDefaultRatio(event.target.value)}
        />
        <p className='text-muted-foreground text-xs'>
          {t(
            'Leave blank to keep the assigned discount level for models without a custom rule.'
          )}
        </p>
      </div>

      <div className='space-y-2'>
        <div className='flex items-center justify-between gap-2'>
          <Label>{t('Model-specific multipliers')}</Label>
          <Button
            type='button'
            variant='outline'
            size='sm'
            onClick={() => setRows((current) => [...current, makeRow()])}
          >
            <Plus />
            {t('Add model')}
          </Button>
        </div>
        {rows.map((row, index) => (
          <div className='flex items-center gap-2' key={row.id}>
            <Input
              value={row.model}
              placeholder={t('Model name')}
              onChange={(event) =>
                setRows((current) =>
                  current.map((item, itemIndex) =>
                    itemIndex === index ? { ...item, model: event.target.value } : item
                  )
                )
              }
            />
            <Input
              className='w-28'
              type='number'
              min={0}
              max={1}
              step={0.01}
              value={row.ratio}
              onChange={(event) =>
                setRows((current) =>
                  current.map((item, itemIndex) =>
                    itemIndex === index ? { ...item, ratio: event.target.value } : item
                  )
                )
              }
            />
            <Button
              type='button'
              variant='ghost'
              size='icon'
              aria-label={t('Remove')}
              onClick={() => setRows((current) => current.filter((_, itemIndex) => itemIndex !== index))}
            >
              <Trash2 />
            </Button>
          </div>
        ))}
      </div>
    </Dialog>
  )
}
