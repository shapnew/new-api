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

import { DecorRecord } from './decor-record'

interface FinalCtaSectionProps {
  siteName: string
  startHref: '/dashboard' | '/sign-up' | '/sign-in'
  signedIn: boolean
}

export function FinalCtaSection(props: FinalCtaSectionProps) {
  const { t } = useTranslation()
  return (
    <section className='bg-fox-paper/60 relative overflow-hidden px-6 py-28 text-center md:px-10'>
      <div className='mx-auto max-w-2xl'>
        <DecorRecord label={props.siteName} className='mx-auto w-[150px]' />
        <h2 className='font-fox-serif text-foreground mt-10 text-[clamp(2.1rem,4vw,3.4rem)] leading-tight font-semibold text-balance'>
          {t('Drop the needle and play your first track.')}
        </h2>
        <p className='text-muted-foreground mt-4 text-[16px]'>
          {props.signedIn
            ? t('Your console is ready. Pick up where you left off.')
            : t('Sign up to open the console and get your key in three steps.')}
        </p>
        <div className='mt-8 flex flex-wrap justify-center gap-3'>
          <Button
            size='lg'
            className='group h-12 rounded-xl px-6 text-[15px]'
            render={<Link to={props.startHref} />}
          >
            {props.signedIn ? t('Open console') : t('Get started')}
            <ArrowRight
              data-icon='inline-end'
              className='transition-transform group-hover:translate-x-0.5'
            />
          </Button>
          <Button
            variant='outline'
            size='lg'
            className='h-12 rounded-xl px-6 text-[15px]'
            render={<Link to='/pricing' />}
          >
            {t('View prices')}
          </Button>
        </div>
      </div>
    </section>
  )
}
