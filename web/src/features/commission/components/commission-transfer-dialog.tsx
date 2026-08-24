import { Loader2 } from 'lucide-react'
import { useState, useEffect } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { getBillingCurrencyLabel } from '@/lib/currency'
import {
  formatQuotaAsBillingCurrency,
  quotaUnitsToBillingAmount,
} from '@/lib/format'

interface CommissionTransferDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onConfirm: (amount: number) => Promise<boolean>
  availableQuota: number
  quotaPerUnit: number
  transferring: boolean
}

export function CommissionTransferDialog({
  open,
  onOpenChange,
  onConfirm,
  availableQuota,
  quotaPerUnit,
  transferring,
}: CommissionTransferDialogProps) {
  const { t } = useTranslation()
  const currencyLabel = getBillingCurrencyLabel()
  const minimumQuota = Math.max(1, quotaPerUnit)
  const minimumAmount = quotaUnitsToBillingAmount(minimumQuota)
  const availableAmount = quotaUnitsToBillingAmount(availableQuota)
  const [amount, setAmount] = useState(minimumAmount)
  const amountInvalid =
    !Number.isFinite(amount) ||
    amount < minimumAmount ||
    amount > availableAmount

  useEffect(() => {
    if (open) setAmount(minimumAmount)
  }, [minimumAmount, open])

  const handleConfirm = async () => {
    const success = await onConfirm(amount)
    if (success) onOpenChange(false)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className='max-sm:w-[calc(100vw-1.5rem)] sm:max-w-md'>
        <DialogHeader>
          <DialogTitle className='text-xl font-semibold'>
            {t('Transfer to Balance')}
          </DialogTitle>
          <DialogDescription>
            {t('Transfer commission to account balance for spending')}
          </DialogDescription>
        </DialogHeader>
        <div className='space-y-4 py-3 sm:space-y-6 sm:py-4'>
          <div className='space-y-2'>
            <Label className='text-muted-foreground text-xs font-medium tracking-wider uppercase'>
              {t('Transferable Amount')}
            </Label>
            <div className='text-2xl font-semibold'>
              {formatQuotaAsBillingCurrency(availableQuota)}
            </div>
          </div>
          <div className='space-y-3'>
            <Label
              htmlFor='commission-transfer-amount'
              className='text-muted-foreground text-xs font-medium tracking-wider uppercase'
            >
              {t('Transfer Amount')} ({currencyLabel})
            </Label>
            <Input
              id='commission-transfer-amount'
              type='number'
              value={amount}
              onChange={(e) => setAmount(Number(e.target.value))}
              min={minimumAmount}
              max={availableAmount}
              step={0.01}
              className='font-mono text-lg'
            />
            <p className='text-muted-foreground text-xs'>
              {t('Minimum amount:')}{' '}
              {formatQuotaAsBillingCurrency(minimumQuota)}
            </p>
          </div>
        </div>
        <DialogFooter className='grid grid-cols-2 gap-2 sm:flex'>
          <Button
            variant='outline'
            onClick={() => onOpenChange(false)}
            disabled={transferring}
          >
            {t('Cancel')}
          </Button>
          <Button
            onClick={handleConfirm}
            disabled={transferring || amountInvalid}
          >
            {transferring && <Loader2 className='mr-2 h-4 w-4 animate-spin' />}
            {t('Confirm Transfer')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
