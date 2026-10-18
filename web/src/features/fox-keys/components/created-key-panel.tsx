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
import { useTranslation } from 'react-i18next'

import { CopyButton } from '@/components/copy-button'
import { Input } from '@/components/ui/input'
import { useApiInfo } from '@/features/dashboard/hooks/use-status-data'
import {
  apiBaseUrl,
  resolveApiRoot,
} from '@/features/fox-overview/lib/endpoint'
import { useStatus } from '@/hooks/use-status'

/**
 * Shown in the drawer right after one key is created: the full key with a
 * copy button and the API address, so the user can fill in a client now.
 */
export function CreatedKeyPanel(props: { apiKey: string }) {
  const { t } = useTranslation()
  const { status } = useStatus()
  const { items } = useApiInfo()
  const root = resolveApiRoot({
    apiInfoUrl: items[0]?.url,
    serverAddress: status?.server_address as string | undefined,
    origin: window.location.origin,
  })
  const address = apiBaseUrl(root)

  return (
    <div className='space-y-5'>
      <p className='text-muted-foreground text-[14px]'>
        {t(
          'Copy the key below and paste it into your client together with the API address:'
        )}
      </p>
      <div className='space-y-2'>
        <Input
          readOnly
          value={props.apiKey}
          aria-label={t('API Key')}
          onFocus={(event) => event.currentTarget.select()}
          className='bg-fox-paper text-foreground h-11 rounded-xl border-0 px-4 font-mono text-[13px] md:text-[13px]'
        />
        <CopyButton
          value={props.apiKey}
          variant='outline'
          size='sm'
          iconClassName='size-3.5'
          aria-label={t('Copy full key')}
        >
          {t('Copy full key')}
        </CopyButton>
      </div>
      <div className='rounded-xl border px-4 py-3'>
        <p className='text-muted-foreground text-[12.5px]'>
          {t('API address')}
        </p>
        <div className='mt-0.5 flex min-w-0 items-center gap-1'>
          <code className='text-foreground min-w-0 truncate text-[13.5px]'>
            {address}
          </code>
          <CopyButton
            value={address}
            className='size-7'
            iconClassName='size-3.5'
            tooltip={t('Copy API URL')}
          />
        </div>
      </div>
      <p className='text-muted-foreground text-[13px]'>
        {t(
          'You can copy it from the list any time. If it ever leaks, disable or delete it there.'
        )}
      </p>
    </div>
  )
}
