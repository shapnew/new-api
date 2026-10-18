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
  Cable,
  FlaskConical,
  Gift,
  KeyRound,
  Layers,
  ReceiptText,
  ScrollText,
  Wallet,
  type LucideIcon,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { DecorRecord } from './decor-record'

interface LinerNotesSectionProps {
  siteName: string
  showReferral: boolean
}

interface Note {
  icon: LucideIcon
  title: string
  description: string
}

/** "Liner notes": what the platform quietly does for every call. */
export function LinerNotesSection(props: LinerNotesSectionProps) {
  const { t } = useTranslation()
  const notes: Note[] = [
    {
      icon: Layers,
      title: t('One interface'),
      description: t(
        'Compatible with the OpenAI, Claude and Gemini request formats — just change the address.'
      ),
    },
    {
      icon: ReceiptText,
      title: t('Pay as you go'),
      description: t(
        'Every call is settled as it happens, and the bill is always itemised.'
      ),
    },
    {
      icon: Wallet,
      title: t('Easy top-ups'),
      description: t('Top up in your wallet, or redeem a code in seconds.'),
    },
    {
      icon: KeyRound,
      title: t('Key controls'),
      description: t(
        'Give each key its own quota, model list and IP allowlist.'
      ),
    },
    {
      icon: Cable,
      title: t('Multi-channel routing'),
      description: t(
        'Automatic retries and load balancing: if one route fails, another takes over.'
      ),
    },
    {
      icon: ScrollText,
      title: t('Usage logs'),
      description: t('The model, tokens and cost of every call are on record.'),
    },
    ...(props.showReferral
      ? [
          {
            icon: Gift,
            title: t('Referral rewards'),
            description: t('When friends you invite top up, you earn a share.'),
          },
        ]
      : []),
    {
      icon: FlaskConical,
      title: t('Online playground'),
      description: t('Try the models before writing a single line of code.'),
    },
  ]

  return (
    <section
      id='features'
      className='fox-paper-grain bg-background px-6 py-28 md:px-10'
    >
      <div className='mx-auto grid max-w-[1180px] gap-14 lg:grid-cols-[0.8fr_1.2fr]'>
        <div className='lg:sticky lg:top-28 lg:self-start'>
          <p className='text-muted-foreground font-mono text-[11px] tracking-[0.24em]'>
            LINER NOTES
          </p>
          <h2 className='font-fox-serif text-foreground mt-2 text-[clamp(2rem,3.6vw,3.1rem)] leading-tight font-semibold text-balance'>
            {t('Liner notes')}
          </h2>
          <p className='text-muted-foreground mt-3 max-w-sm text-[16px]'>
            {t(
              'These features work in the background for you. You just make the calls.'
            )}
          </p>
          <DecorRecord
            label={props.siteName}
            className='mt-10 hidden w-[260px] lg:block'
          />
        </div>
        <div className='grid gap-x-10 sm:grid-cols-2'>
          {notes.map((note, index) => (
            <div key={note.title} className='border-border border-t py-6'>
              <div className='flex items-baseline gap-3'>
                <span className='text-muted-foreground font-mono text-[12px] tabular-nums'>
                  {String(index + 1).padStart(2, '0')}
                </span>
                <h3 className='font-fox-serif text-foreground text-[1.25rem] font-semibold'>
                  {note.title}
                </h3>
                <note.icon
                  className='text-fox-clay ml-auto size-[18px] self-center'
                  strokeWidth={1.7}
                  aria-hidden='true'
                />
              </div>
              <p className='text-muted-foreground mt-2 pl-8 text-[14.5px] leading-relaxed'>
                {note.description}
              </p>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}
