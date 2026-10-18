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
import { Copy, Plus } from 'lucide-react'
import { motion } from 'motion/react'
import { useTranslation } from 'react-i18next'

import { CopyButton } from '@/components/copy-button'
import { Button } from '@/components/ui/button'
import type { ApiKey } from '@/features/keys/types'

import { useCopyWithKey } from '../hooks/use-copy-key'
import { apiBaseUrl } from '../lib/endpoint'
import { maskKey } from '../lib/snippets'

interface AccessStubProps {
  apiRoot: string
  preferredKey: ApiKey | null
  onCreateKey: () => void
}

export const ACCESS_LAYOUT_ID = 'fox-overview-access'

/**
 * The ticket stub at the top of the console: the two things every client
 * needs — the address and a key — each one click away from the clipboard.
 */
export function AccessStub(props: AccessStubProps) {
  const { t } = useTranslation()
  const { copy, pendingId } = useCopyWithKey()
  const baseUrl = apiBaseUrl(props.apiRoot)
  const key = props.preferredKey

  return (
    <motion.div
      layoutId={ACCESS_LAYOUT_ID}
      transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
      className='fox-drop-paper'
    >
      <div className='fox-ticket-notch bg-card grid items-center gap-x-6 gap-y-4 rounded-2xl px-6 py-4 md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)_auto]'>
        <div className='min-w-0'>
          <p className='text-muted-foreground text-[12px] tracking-[0.08em]'>
            {t('API address')}
          </p>
          <div className='mt-1 flex items-center gap-1'>
            <span className='text-foreground truncate font-mono text-[14.5px]'>
              {baseUrl}
            </span>
            <CopyButton
              value={baseUrl}
              size='icon'
              className='size-7'
              tooltip={t('Copy API address')}
            />
          </div>
        </div>
        <span
          className='fox-perforation-v hidden h-12 w-2 md:block'
          aria-hidden='true'
        />
        <div className='min-w-0'>
          <p className='text-muted-foreground truncate text-[12px] tracking-[0.08em]'>
            {key
              ? t('Default key · {{name}}', { name: key.name })
              : t('Default key')}
          </p>
          {key ? (
            <div className='mt-1 flex items-center gap-1'>
              <span className='text-foreground truncate font-mono text-[14.5px]'>
                {maskKey(`sk-${key.key}`)}
              </span>
              <Button
                type='button'
                variant='ghost'
                size='icon'
                className='size-7'
                disabled={pendingId === key.id}
                aria-label={t('Copy key')}
                onClick={() => {
                  void copy(key.id, (fullKey) => fullKey)
                }}
              >
                <Copy />
              </Button>
            </div>
          ) : (
            <p className='text-muted-foreground mt-1 text-[14px]'>
              {t('No usable key yet')}
            </p>
          )}
        </div>
        {/* The page header already offers "New key"; repeat it only when it is the next step. */}
        {!key && (
          <Button
            type='button'
            variant='outline'
            className='justify-self-start md:justify-self-end'
            onClick={props.onCreateKey}
          >
            <Plus data-icon='inline-start' />
            {t('New key')}
          </Button>
        )}
      </div>
    </motion.div>
  )
}
