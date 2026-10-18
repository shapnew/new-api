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
import { Link } from '@tanstack/react-router'
import { ArrowRight } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { getLobeIcon } from '@/lib/lobe-icon'
import { resolveModelProvider } from '@/lib/model-provider'
import { cn } from '@/lib/utils'

import type { HomePrice, ScheduleRow } from '../hooks/use-home-catalog'
import { useSound } from '../hooks/use-sound'
import { soundEngine } from '../lib/sound-engine'
import { FAMILIES, type FamilyId } from '../lib/tracks'

interface ScheduleSectionProps {
  rows: ScheduleRow[]
  totalModels: number
}

function PriceCells(props: { price: HomePrice }) {
  const { t } = useTranslation()
  if (props.price.kind === 'token') {
    return (
      <>
        <TableCell className='text-foreground col-start-1 p-0 font-mono whitespace-normal tabular-nums md:px-5 md:text-right'>
          <span className='text-muted-foreground md:hidden'>{t('Input')} </span>
          {props.price.input}
        </TableCell>
        <TableCell className='text-foreground col-start-1 p-0 font-mono whitespace-normal tabular-nums md:px-5 md:text-right'>
          <span className='text-muted-foreground md:hidden'>
            {t('Output')}{' '}
          </span>
          {props.price.output}
        </TableCell>
      </>
    )
  }
  const text =
    props.price.kind === 'request'
      ? `${props.price.request} ${t('per request')}`
      : t('Dynamic Pricing')
  return (
    <TableCell
      colSpan={2}
      className='text-foreground col-start-1 p-0 font-mono whitespace-normal tabular-nums md:px-5 md:text-right'
    >
      {text}
    </TableCell>
  )
}

export function ScheduleSection(props: ScheduleSectionProps) {
  const { t } = useTranslation()
  const sound = useSound()
  const familyName = (id: FamilyId | null) => {
    const family = FAMILIES.find((item) => item.id === id)
    if (!family) return t('Other')
    return family.nameKey ? t(family.nameKey) : family.name
  }

  const listen = async (id: FamilyId | null) => {
    const family = FAMILIES.find((item) => item.id === id)
    if (!soundEngine.enabled) await soundEngine.enable()
    soundEngine.setTheme(family ? family.theme : 'hero')
  }

  return (
    <section id='schedule' className='bg-fox-paper/60 px-6 py-24 md:px-10'>
      <div className='mx-auto max-w-[1180px]'>
        <div className='flex flex-wrap items-end justify-between gap-4'>
          <div>
            <h2 className='font-fox-serif text-foreground text-[clamp(2rem,3.6vw,3.1rem)] leading-tight font-semibold text-balance'>
              {t('All tracks · Prices')}
            </h2>
            <p className='text-muted-foreground mt-3 text-[16px]'>
              {t(
                'Every model, one address. Prices per 1M tokens, exactly as on the pricing page.'
              )}
            </p>
          </div>
          <Link
            to='/pricing'
            className='text-fox-clay-ink inline-flex items-center gap-1 text-[14px] hover:underline'
          >
            {t('See all models ({{count}})', { count: props.totalModels })}
            <ArrowRight className='size-4' aria-hidden='true' />
          </Link>
        </div>
        <div className='bg-card border-border shadow-fox-soft mt-10 overflow-hidden rounded-2xl border'>
          <Table
            withContainer={false}
            className='border-collapse text-left text-[14px] [&_td]:text-[14px] [&_td]:font-normal'
          >
            <TableHeader className='bg-fox-paper hidden md:table-header-group'>
              <TableRow className='border-border hover:bg-transparent'>
                <TableHead className='text-muted-foreground h-auto px-5 py-3 text-[12px] font-medium tracking-[0.08em]'>
                  {t('Model')}
                </TableHead>
                <TableHead className='text-muted-foreground h-auto px-5 py-3 text-[12px] font-medium tracking-[0.08em]'>
                  {t('Family')}
                </TableHead>
                <TableHead className='text-muted-foreground h-auto px-5 py-3 text-right text-[12px] font-medium tracking-[0.08em]'>
                  {t('Input')}
                </TableHead>
                <TableHead className='text-muted-foreground h-auto px-5 py-3 text-right text-[12px] font-medium tracking-[0.08em]'>
                  {t('Output')}
                </TableHead>
                <TableHead className='text-muted-foreground h-auto px-5 py-3 text-right text-[12px] font-medium tracking-[0.08em]'>
                  {t('Soundtrack')}
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody className='[&>tr]:h-auto'>
              {props.rows.map((row) => {
                const family = FAMILIES.find((item) => item.id === row.familyId)
                const playing =
                  sound.enabled &&
                  family !== undefined &&
                  sound.theme === family.theme
                const provider = resolveModelProvider(row.modelName)
                return (
                  <TableRow
                    key={row.modelName}
                    className='border-border hover:bg-fox-paper/70 grid grid-cols-[1fr_auto] gap-x-4 border-t border-b-0 px-5 py-4 md:table-row md:px-0 md:py-0'
                  >
                    <TableCell className='p-0 whitespace-normal md:px-5 md:py-3.5'>
                      <div className='flex items-center gap-2.5'>
                        <span
                          aria-hidden='true'
                          className='inline-flex size-[18px] items-center justify-center'
                        >
                          {getLobeIcon(provider?.icon, 18)}
                        </span>
                        <span className='text-foreground font-mono text-[13.5px] break-all'>
                          {row.modelName}
                        </span>
                      </div>
                    </TableCell>
                    <TableCell className='hidden p-0 whitespace-normal md:table-cell md:px-5'>
                      <span className='text-muted-foreground inline-flex items-center gap-1.5'>
                        <span
                          className='size-2 rounded-full'
                          style={{
                            background: `var(--fox-l-${row.familyId ?? 'other'})`,
                          }}
                        />
                        {familyName(row.familyId)}
                      </span>
                    </TableCell>
                    <PriceCells price={row.price} />
                    <TableCell className='col-start-2 row-span-3 row-start-1 self-center p-0 whitespace-normal md:px-5 md:text-right'>
                      <Button
                        type='button'
                        variant='outline'
                        onClick={() => {
                          void listen(row.familyId)
                        }}
                        aria-pressed={playing}
                        className={cn(
                          'h-8 gap-2 rounded-full px-3 text-[13px] font-normal',
                          playing
                            ? 'border-fox-clay bg-fox-clay-soft text-fox-clay-ink hover:bg-fox-clay-soft hover:text-fox-clay-ink'
                            : 'text-muted-foreground hover:border-fox-line-strong'
                        )}
                      >
                        <span
                          className='fox-eq-bars'
                          data-on={playing}
                          aria-hidden='true'
                        >
                          <i />
                          <i />
                          <i />
                          <i />
                        </span>
                        {playing ? t('Playing') : t('Listen')}
                      </Button>
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        </div>
      </div>
    </section>
  )
}
