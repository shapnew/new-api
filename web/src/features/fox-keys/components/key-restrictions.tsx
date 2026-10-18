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

import { Button } from '@/components/ui/button'
import {
  Popover,
  PopoverContent,
  PopoverTitle,
  PopoverTrigger,
} from '@/components/ui/popover'
import type { ApiKey } from '@/features/keys/types'

function ListValue(props: {
  items: string[]
  label: string
  title: string
  emptyLabel: string
}) {
  if (props.items.length === 0) {
    return <span className='text-foreground'>{props.emptyLabel}</span>
  }
  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button
            type='button'
            variant='link'
            aria-label={`${props.title}: ${props.label}`}
            className='text-foreground h-auto p-0 text-[13px] font-normal underline decoration-dotted underline-offset-4'
          />
        }
      >
        {props.label}
      </PopoverTrigger>
      <PopoverContent align='start' className='max-w-[calc(100vw-2rem)]'>
        <PopoverTitle>{props.title}</PopoverTitle>
        <div className='max-h-[200px] space-y-1 overflow-y-auto text-xs'>
          {props.items.map((item) => (
            <div key={item} className='font-mono break-all'>
              {item}
            </div>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  )
}

/** Model and IP limits as "Models  All models" / "IP  2 IP(s)" lines. */
export function KeyRestrictions(props: { apiKey: ApiKey }) {
  const { t } = useTranslation()
  const models = props.apiKey.model_limits_enabled
    ? (props.apiKey.model_limits || '').split(',').filter(Boolean)
    : []
  const ips = (props.apiKey.allow_ips || '')
    .split('\n')
    .map((ip) => ip.trim())
    .filter(Boolean)
  return (
    <>
      <p className='flex min-w-0 items-baseline gap-1.5'>
        <span className='text-muted-foreground shrink-0'>{t('Models')}</span>
        <ListValue
          items={models}
          label={t('{{count}} models', { count: models.length })}
          title={t('Models')}
          emptyLabel={t('All models')}
        />
      </p>
      <p className='flex min-w-0 items-baseline gap-1.5'>
        <span className='text-muted-foreground shrink-0'>IP</span>
        <ListValue
          items={ips}
          label={t('{{count}} IP(s)', { count: ips.length })}
          title={t('IP Restriction')}
          emptyLabel={t('Any IP')}
        />
      </p>
    </>
  )
}
