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
import {
  ArrowRightLeft,
  Copy,
  ExternalLink,
  Link,
  Loader2,
  Pencil,
  Trash2,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { DataTableRowActionMenu } from '@/components/data-table/core/row-action-menu'
import { Button } from '@/components/ui/button'
import {
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
} from '@/components/ui/dropdown-menu'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import type { ApiKey } from '@/features/keys/types'
import { cn } from '@/lib/utils'

import { useKeyActions } from '../hooks/use-key-actions'
import { keyStateAction, type KeyStateAction } from '../lib/key-ticket'

const STATE_ACTION_LABEL: Record<KeyStateAction, string> = {
  disable: 'Disable',
  enable: 'Enable',
  renew: 'Renew',
  'top-up': 'Add quota',
}

const STATE_ACTION_CLASS: Record<KeyStateAction, string> = {
  disable: 'text-muted-foreground hover:text-destructive',
  enable: 'text-fox-olive-ink hover:text-fox-olive-ink',
  renew: 'text-fox-clay-ink hover:text-fox-clay-ink',
  'top-up': 'text-fox-clay-ink hover:text-fox-clay-ink',
}

const STATE_ACTION_HINT: Partial<Record<KeyStateAction, string>> = {
  renew: 'This key has expired. Set a new expiry time, then switch it back on.',
  'top-up':
    'This key has used up its quota. Raise the quota, then switch it back on.',
}

/**
 * Ticket actions: the state button (disable / enable, or renew / add quota
 * for keys the backend will not re-enable), edit, and the same menu as the
 * keys table.
 */
export function KeyActions(props: {
  apiKey: ApiKey
  now: number
  className?: string
}) {
  const { t } = useTranslation()
  const actions = useKeyActions(props.apiKey)
  const stateAction = keyStateAction(props.apiKey, props.now)
  const hint = STATE_ACTION_HINT[stateAction]
  const onStateAction =
    stateAction === 'disable' || stateAction === 'enable'
      ? () => void actions.toggleStatus()
      : actions.edit

  const stateButton = (
    <Button
      type='button'
      variant='ghost'
      size='sm'
      disabled={actions.toggling}
      onClick={onStateAction}
      className={cn('px-2 font-normal', STATE_ACTION_CLASS[stateAction])}
    >
      {actions.toggling && <Loader2 className='animate-spin' aria-hidden />}
      {t(STATE_ACTION_LABEL[stateAction])}
    </Button>
  )

  return (
    <div className={cn('flex items-center gap-0.5', props.className)}>
      {hint ? (
        <Tooltip>
          <TooltipTrigger render={stateButton} />
          <TooltipContent className='max-w-60'>{t(hint)}</TooltipContent>
        </Tooltip>
      ) : (
        stateButton
      )}
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              type='button'
              variant='ghost'
              size='icon-sm'
              aria-label={t('Edit')}
              onClick={actions.edit}
            />
          }
        >
          <Pencil aria-hidden />
        </TooltipTrigger>
        <TooltipContent>{t('Edit')}</TooltipContent>
      </Tooltip>
      <DataTableRowActionMenu
        ariaLabel={t('Open menu')}
        contentClassName='w-60'
        modal={false}
      >
        <DropdownMenuItem
          disabled={actions.keyLoading}
          onClick={() => void actions.copyKey()}
        >
          {t('Copy Key')}
          <DropdownMenuShortcut>
            <Copy size={16} />
          </DropdownMenuShortcut>
        </DropdownMenuItem>
        <DropdownMenuItem
          disabled={actions.keyLoading}
          onClick={() => void actions.copyConnectionInfo()}
        >
          {t('Copy Connection Info')}
          <DropdownMenuShortcut>
            <Link size={16} />
          </DropdownMenuShortcut>
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => void actions.openCcSwitch()}>
          {t('Import to CC Switch')}
          <DropdownMenuShortcut>
            <ArrowRightLeft size={16} />
          </DropdownMenuShortcut>
        </DropdownMenuItem>
        {actions.chatPresets.length > 0 && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuLabel>{t('Open in a client')}</DropdownMenuLabel>
              {actions.chatPresets.map((preset) => (
                <DropdownMenuItem
                  key={preset.id}
                  onClick={() => void actions.openChatPreset(preset)}
                >
                  {preset.name}
                  {preset.type !== 'web' && (
                    <DropdownMenuShortcut>
                      <ExternalLink size={16} />
                    </DropdownMenuShortcut>
                  )}
                </DropdownMenuItem>
              ))}
            </DropdownMenuGroup>
          </>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onClick={actions.remove}
          className='text-destructive focus:text-destructive'
        >
          {t('Delete')}
          <DropdownMenuShortcut>
            <Trash2 size={16} />
          </DropdownMenuShortcut>
        </DropdownMenuItem>
      </DataTableRowActionMenu>
    </div>
  )
}
