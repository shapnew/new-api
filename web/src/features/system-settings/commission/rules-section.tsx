import { Plus, Pencil, Trash2, Loader2, AlertCircle } from 'lucide-react'
import { useState, useEffect, useCallback, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'

import {
  listCommissionRules,
  createCommissionRule,
  updateCommissionRule,
  deleteCommissionRule,
  toggleCommissionRule,
  type CommissionRule,
  type CommissionRuleForm,
} from '../../commission/rule-api'

interface RulesSectionProps {
  maxLevel?: number
}

// P1-11: Form fields matching backend JSON tags
const EMPTY_FORM: CommissionRuleForm = {
  rule_code: '',
  rule_name: '',
  rule_type: 'percentage',
  fixed_amount: 0,
  level1_rate: 0,
  level2_rate: 0,
  level3_rate: 0,
  min_consumption: 0,
  max_commission: 0,
  daily_limit: 0,
  monthly_limit: 0,
  applicable_models: '',
  excluded_models: '',
  is_active: true,
  priority: 0,
}

const SKELETON_ROW_KEYS = ['row-1', 'row-2', 'row-3']
const SKELETON_CELL_KEYS = [
  'name',
  'code',
  'level-1',
  'level-2',
  'level-3',
  'minimum',
  'limit',
  'status',
  'priority',
  'actions',
]

export function RulesSection({ maxLevel = 3 }: RulesSectionProps) {
  const { t } = useTranslation()
  const [rules, setRules] = useState<CommissionRule[]>([])
  const [loading, setLoading] = useState(true)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [deleteId, setDeleteId] = useState<number | null>(null)
  const [editingId, setEditingId] = useState<number | null>(null)
  const [form, setForm] = useState<CommissionRuleForm>(EMPTY_FORM)
  const [saving, setSaving] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})

  const fetchRules = useCallback(async () => {
    setLoading(true)
    try {
      const res = await listCommissionRules()
      if (res.success && res.data) setRules(res.data)
    } catch {
      /* */
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchRules()
  }, [fetchRules])

  const openCreate = () => {
    setEditingId(null)
    setForm(EMPTY_FORM)
    setErrors({})
    setDialogOpen(true)
  }
  const openEdit = (rule: CommissionRule) => {
    setEditingId(rule.id)
    setForm({
      rule_code: rule.rule_code,
      rule_name: rule.rule_name,
      rule_type: rule.rule_type,
      fixed_amount: rule.fixed_amount,
      level1_rate: rule.level1_rate,
      level2_rate: rule.level2_rate,
      level3_rate: rule.level3_rate,
      min_consumption: rule.min_consumption,
      max_commission: rule.max_commission,
      daily_limit: rule.daily_limit,
      monthly_limit: rule.monthly_limit,
      applicable_models: rule.applicable_models || '',
      excluded_models: rule.excluded_models || '',
      is_active: rule.is_active,
      priority: rule.priority,
    })
    setErrors({})
    setDialogOpen(true)
  }

  const validate = (): boolean => {
    const errs: Record<string, string> = {}
    if (!form.rule_code.trim()) {
      errs.rule_code = t('Required')
    }
    if (!form.rule_name.trim()) {
      errs.rule_name = t('Required')
    }
    if (form.level1_rate < 0 || form.level1_rate > 1) {
      errs.level1_rate = t('Rate must be between 0-1')
    }
    if (form.min_consumption < 0) {
      errs.min_consumption = t('Cannot be negative')
    }
    setErrors(errs)
    return Object.keys(errs).length === 0
  }

  const handleSave = async () => {
    if (!validate()) return
    setSaving(true)
    try {
      const res = editingId
        ? await updateCommissionRule(editingId, form)
        : await createCommissionRule(form)
      if (res.success) {
        toast.success(
          editingId ? t('Updated successfully') : t('Created successfully')
        )
        setDialogOpen(false)
        fetchRules()
      } else toast.error(res.message || t('Operation failed'))
    } catch {
      toast.error(t('Operation failed'))
    } finally {
      setSaving(false)
    }
  }

  // P1-10: Add isActive parameter to handleToggle
  const handleToggle = async (id: number, isActive: boolean) => {
    try {
      const res = await toggleCommissionRule(id, isActive)
      if (res.success) fetchRules()
      else toast.error(res.message || t('Operation failed'))
    } catch {
      toast.error(t('Operation failed'))
    }
  }

  const handleDelete = async () => {
    if (deleteId === null) return
    try {
      const res = await deleteCommissionRule(deleteId)
      if (res.success) {
        toast.success(t('Deleted successfully'))
        fetchRules()
      } else toast.error(res.message || t('Delete failed'))
    } catch {
      toast.error(t('Delete failed'))
    }
    setDeleteId(null)
  }

  const updateForm = <K extends keyof CommissionRuleForm>(
    key: K,
    value: CommissionRuleForm[K]
  ) => setForm((prev) => ({ ...prev, [key]: value }))
  const rateToPercent = (rate: number) => Math.round(rate * 100)
  const percentToRate = (pct: number) => pct / 100

  let ruleRows: ReactNode
  if (loading) {
    ruleRows = SKELETON_ROW_KEYS.map((rowKey) => (
      <TableRow key={rowKey}>
        {SKELETON_CELL_KEYS.map((cellKey) => (
          <TableCell key={cellKey}>
            <Skeleton className='h-4 w-12' />
          </TableCell>
        ))}
      </TableRow>
    ))
  } else if (rules.length === 0) {
    ruleRows = (
      <TableRow>
        <TableCell
          colSpan={10}
          className='text-muted-foreground py-8 text-center'
        >
          <AlertCircle className='mx-auto mb-2 size-5 opacity-50' />
          {t('No rules yet')}
        </TableCell>
      </TableRow>
    )
  } else {
    ruleRows = rules.map((rule) => (
      <TableRow key={rule.id}>
        <TableCell className='text-xs font-medium'>{rule.rule_name}</TableCell>
        <TableCell className='font-mono text-xs'>{rule.rule_code}</TableCell>
        <TableCell className='text-center text-xs tabular-nums'>
          {rateToPercent(rule.level1_rate)}%
        </TableCell>
        {maxLevel >= 2 && (
          <TableCell className='text-center text-xs tabular-nums'>
            {rateToPercent(rule.level2_rate)}%
          </TableCell>
        )}
        {maxLevel >= 3 && (
          <TableCell className='text-center text-xs tabular-nums'>
            {rateToPercent(rule.level3_rate)}%
          </TableCell>
        )}
        <TableCell className='text-right text-xs tabular-nums'>
          {rule.min_consumption}
        </TableCell>
        <TableCell className='text-right text-xs tabular-nums'>
          {rule.max_commission}
        </TableCell>
        <TableCell className='text-center'>
          <Switch
            checked={rule.is_active}
            onCheckedChange={(v) => handleToggle(rule.id, v)}
            className='scale-75'
          />
        </TableCell>
        <TableCell className='text-center text-xs'>{rule.priority}</TableCell>
        <TableCell className='text-right'>
          <div className='flex items-center justify-end gap-1'>
            <Button
              variant='ghost'
              size='icon'
              className='size-7'
              onClick={() => openEdit(rule)}
            >
              <Pencil className='size-3.5' />
            </Button>
            <Button
              variant='ghost'
              size='icon'
              className='size-7 text-red-500 hover:text-red-600'
              onClick={() => setDeleteId(rule.id)}
            >
              <Trash2 className='size-3.5' />
            </Button>
          </div>
        </TableCell>
      </TableRow>
    ))
  }

  return (
    <>
      <Card className='bg-muted/20 py-0'>
        <CardHeader className='flex flex-row items-center justify-between p-4 sm:p-5'>
          <div>
            <CardTitle className='text-sm font-semibold'>
              {t('Commission Rules')}
            </CardTitle>
            <p className='text-muted-foreground mt-1 text-xs'>
              {rules.length === 0 &&
                t('No active rules yet; commission toggle cannot be enabled')}
            </p>
          </div>
          <Button size='sm' className='h-8' onClick={openCreate}>
            <Plus className='mr-1 size-3.5' />
            {t('New Rule')}
          </Button>
        </CardHeader>
        <CardContent className='p-0'>
          <div className='overflow-x-auto'>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('Name')}</TableHead>
                  <TableHead>{t('Code')}</TableHead>
                  <TableHead className='text-center'>L1 %</TableHead>
                  {maxLevel >= 2 && (
                    <TableHead className='text-center'>L2 %</TableHead>
                  )}
                  {maxLevel >= 3 && (
                    <TableHead className='text-center'>L3 %</TableHead>
                  )}
                  <TableHead className='text-right'>
                    {t('Minimum Consumption')}
                  </TableHead>
                  <TableHead className='text-right'>
                    {t('Single Limit')}
                  </TableHead>
                  <TableHead className='text-center'>{t('Status')}</TableHead>
                  <TableHead className='text-center'>{t('Priority')}</TableHead>
                  <TableHead className='text-right'>{t('Actions')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>{ruleRows}</TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className='max-h-[85vh] overflow-y-auto sm:max-w-lg'>
          <DialogHeader>
            <DialogTitle>
              {editingId ? t('Edit Rule') : t('New Rule')}
            </DialogTitle>
          </DialogHeader>
          <div className='space-y-4 py-2'>
            <div className='grid gap-4 sm:grid-cols-2'>
              <div className='space-y-1.5'>
                <Label className='text-xs'>{t('Rule Code')}</Label>
                <Input
                  value={form.rule_code}
                  onChange={(e) => updateForm('rule_code', e.target.value)}
                  disabled={!!editingId}
                  className='font-mono text-xs'
                />
                {errors.rule_code && (
                  <p className='text-xs text-red-500'>{errors.rule_code}</p>
                )}
              </div>
              <div className='space-y-1.5'>
                <Label className='text-xs'>{t('Rule Name')}</Label>
                <Input
                  value={form.rule_name}
                  onChange={(e) => updateForm('rule_name', e.target.value)}
                />
                {errors.rule_name && (
                  <p className='text-xs text-red-500'>{errors.rule_name}</p>
                )}
              </div>
            </div>
            <div className='grid gap-4 sm:grid-cols-3'>
              <div className='space-y-1.5'>
                <Label className='text-xs'>L1 {t('Rate')} (%)</Label>
                <Input
                  type='number'
                  value={rateToPercent(form.level1_rate)}
                  onChange={(e) =>
                    updateForm(
                      'level1_rate',
                      percentToRate(Number(e.target.value))
                    )
                  }
                  min={0}
                  max={100}
                  className='font-mono'
                />
              </div>
              <div className='space-y-1.5'>
                <Label className='text-xs'>L2 {t('Rate')} (%)</Label>
                <Input
                  type='number'
                  value={rateToPercent(form.level2_rate)}
                  onChange={(e) =>
                    updateForm(
                      'level2_rate',
                      percentToRate(Number(e.target.value))
                    )
                  }
                  min={0}
                  max={100}
                  disabled={maxLevel < 2}
                  className='font-mono'
                />
                {maxLevel < 2 && (
                  <p className='text-muted-foreground text-[10px]'>
                    {t('Current level is set to 1; this field is inactive')}
                  </p>
                )}
              </div>
              <div className='space-y-1.5'>
                <Label className='text-xs'>L3 {t('Rate')} (%)</Label>
                <Input
                  type='number'
                  value={rateToPercent(form.level3_rate)}
                  onChange={(e) =>
                    updateForm(
                      'level3_rate',
                      percentToRate(Number(e.target.value))
                    )
                  }
                  min={0}
                  max={100}
                  disabled={maxLevel < 3}
                  className='font-mono'
                />
                {maxLevel < 3 && (
                  <p className='text-muted-foreground text-[10px]'>
                    {t('Current level setting does not support level 3')}
                  </p>
                )}
              </div>
            </div>
            <div className='grid gap-4 sm:grid-cols-2'>
              <div className='space-y-1.5'>
                <Label className='text-xs'>{t('Minimum Consumption')}</Label>
                <Input
                  type='number'
                  value={form.min_consumption}
                  onChange={(e) =>
                    updateForm(
                      'min_consumption',
                      Math.max(0, Number(e.target.value))
                    )
                  }
                  min={0}
                  className='font-mono'
                />
              </div>
              <div className='space-y-1.5'>
                <Label className='text-xs'>
                  {t('Max Commission Per Transaction')}
                </Label>
                <Input
                  type='number'
                  value={form.max_commission}
                  onChange={(e) =>
                    updateForm(
                      'max_commission',
                      Math.max(0, Number(e.target.value))
                    )
                  }
                  min={0}
                  className='font-mono'
                />
              </div>
            </div>
            <div className='grid gap-4 sm:grid-cols-2'>
              <div className='space-y-1.5'>
                <Label className='text-xs'>{t('Daily Limit')}</Label>
                <Input
                  type='number'
                  value={form.daily_limit}
                  onChange={(e) =>
                    updateForm(
                      'daily_limit',
                      Math.max(0, Number(e.target.value))
                    )
                  }
                  min={0}
                  className='font-mono'
                />
                <p className='text-muted-foreground text-[10px]'>
                  {t('0 = unlimited')}
                </p>
              </div>
              <div className='space-y-1.5'>
                <Label className='text-xs'>{t('Monthly Limit')}</Label>
                <Input
                  type='number'
                  value={form.monthly_limit}
                  onChange={(e) =>
                    updateForm(
                      'monthly_limit',
                      Math.max(0, Number(e.target.value))
                    )
                  }
                  min={0}
                  className='font-mono'
                />
              </div>
            </div>
            <div className='grid gap-4 sm:grid-cols-2'>
              <div className='space-y-1.5'>
                <Label className='text-xs'>{t('Applicable Models')}</Label>
                <Input
                  value={form.applicable_models}
                  onChange={(e) =>
                    updateForm('applicable_models', e.target.value)
                  }
                  placeholder={t('Comma separated, empty = all')}
                  className='text-xs'
                />
              </div>
              <div className='space-y-1.5'>
                <Label className='text-xs'>{t('Excluded Models')}</Label>
                <Input
                  value={form.excluded_models}
                  onChange={(e) =>
                    updateForm('excluded_models', e.target.value)
                  }
                  placeholder={t('Comma separated')}
                  className='text-xs'
                />
              </div>
            </div>
            <div className='flex items-center gap-4'>
              <div className='space-y-1.5'>
                <Label className='text-xs'>{t('Priority')}</Label>
                <Input
                  type='number'
                  value={form.priority}
                  onChange={(e) =>
                    updateForm('priority', Number(e.target.value))
                  }
                  className='w-24 font-mono'
                />
              </div>
              <div className='flex items-center gap-2 pt-4'>
                <Switch
                  checked={form.is_active}
                  onCheckedChange={(v) => updateForm('is_active', v)}
                />
                <Label className='text-xs'>{t('Enabled')}</Label>
              </div>
            </div>
          </div>
          <DialogFooter className='grid grid-cols-2 gap-2 sm:flex'>
            <Button
              variant='outline'
              onClick={() => setDialogOpen(false)}
              disabled={saving}
            >
              {t('Cancel')}
            </Button>
            <Button onClick={handleSave} disabled={saving}>
              {saving && <Loader2 className='mr-2 h-4 w-4 animate-spin' />}
              {editingId ? t('Save') : t('Create')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={deleteId !== null}
        onOpenChange={(open) => !open && setDeleteId(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('Confirm Delete')}</AlertDialogTitle>
            <AlertDialogDescription>
              {t(
                'This action cannot be undone. Are you sure you want to delete this rule?'
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('Cancel')}</AlertDialogCancel>
            <AlertDialogAction
              className='bg-red-500 hover:bg-red-600'
              onClick={handleDelete}
            >
              {t('Delete')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
