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
import { motion, useInView } from 'motion/react'
import { useRef, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

interface AdvantagesSectionProps {
  siteName: string
  baseUrl: string
  reduced: boolean
}

interface AdvantageProps {
  number: string
  title: string
  tagline: string
  description: string
  index: number
  reduced: boolean
  children: ReactNode
}

function Advantage(props: AdvantageProps) {
  const ref = useRef<HTMLDivElement>(null)
  const inView = useInView(ref, { once: true, amount: 0.4 })
  const shown = inView || props.reduced
  return (
    <motion.div
      ref={ref}
      initial={props.reduced ? false : { opacity: 0, y: 18 }}
      animate={shown ? { opacity: 1, y: 0 } : undefined}
      transition={{
        duration: 0.55,
        ease: [0.22, 1, 0.36, 1],
        delay: props.index * 0.12,
      }}
      className='border-fox-line-strong relative flex min-w-0 flex-col border-t pt-6'
    >
      <span className='text-muted-foreground font-mono text-[12px] tracking-[0.24em]'>
        {props.number}
      </span>
      <h3 className='font-fox-serif text-foreground mt-3 text-[1.6rem] leading-tight font-semibold'>
        {props.title}
      </h3>
      <p className='text-fox-clay-ink mt-1.5 text-[15px] font-medium'>
        {props.tagline}
      </p>
      <p className='text-muted-foreground mt-2 max-w-sm text-[14.5px] leading-relaxed'>
        {props.description}
      </p>
      <div className='mt-6'>{props.children}</div>
    </motion.div>
  )
}

/**
 * Why this relay: native pass-through, high cache hit rate and
 * enterprise-grade calls. The claims are the operator's own; the visuals only
 * show things the site really offers (its address, keys, limits and logs).
 */
export function AdvantagesSection(props: AdvantagesSectionProps) {
  const { t } = useTranslation()
  const chips = [
    t('Per-project keys'),
    t('Quota limits'),
    t('Model & IP limits'),
    t('Itemised logs'),
  ]
  return (
    <section
      id='advantages'
      className='fox-paper-grain bg-background px-6 py-28 md:px-10'
    >
      <div className='mx-auto max-w-[1180px]'>
        <h2 className='font-fox-serif text-foreground text-[clamp(2rem,3.6vw,3.1rem)] leading-tight font-semibold text-balance'>
          {t('Why choose {{siteName}}', { siteName: props.siteName })}
        </h2>
        <p className='text-muted-foreground mt-3 max-w-xl text-[16px]'>
          {t(
            'Native pass-through, high cache hit rates and enterprise-grade calls — all with one key.'
          )}
        </p>
        <div className='mt-14 grid gap-12 md:grid-cols-3 md:gap-10'>
          <Advantage
            number='01'
            index={0}
            reduced={props.reduced}
            title={t('Native pass-through')}
            tagline={t('Nothing watered down. Test it anytime, anywhere.')}
            description={t(
              'Requests go straight to the official native interfaces, with no model swaps and no trimmed parameters. Compare the results yourself whenever you like.'
            )}
          >
            <pre className='bg-fox-code-bg text-fox-code-fg overflow-x-auto rounded-lg px-4 py-3 font-mono text-[12px] leading-relaxed whitespace-pre'>
              <span className='text-[#f2a66b]'>curl</span> {props.baseUrl}
              /chat/completions \{'\n'}
              {'  '}-H{' '}
              <span className='text-[#cfe0b4]'>
                &quot;Authorization: Bearer sk-…&quot;
              </span>{' '}
              \{'\n'}
              {'  '}-d{' '}
              <span className='text-[#cfe0b4]'>{`'{"model": "…", "messages": […]}'`}</span>
            </pre>
          </Advantage>
          <Advantage
            number='02'
            index={1}
            reduced={props.reduced}
            title={t('High cache hit rate')}
            tagline={t('Cache hit rate up to 99%')}
            description={t(
              'Long conversations and fixed system prompts hit the cache, and cached tokens are billed at the lower cache price.'
            )}
          >
            <div className='bg-card border-border rounded-lg border px-4 py-3'>
              <div className='flex items-baseline justify-between gap-3'>
                <span className='text-muted-foreground text-[13px]'>
                  {t('Highest cache hit rate')}
                </span>
                <span className='font-fox-serif text-fox-clay text-[2rem] leading-none font-semibold tabular-nums'>
                  99%
                </span>
              </div>
              <div className='bg-border mt-3 h-1.5 overflow-hidden rounded-full'>
                <div className='bg-fox-clay h-full w-[99%] rounded-full' />
              </div>
            </div>
          </Advantage>
          <Advantage
            number='03'
            index={2}
            reduced={props.reduced}
            title={t('Enterprise-grade calls')}
            tagline={t('Built for teams and production.')}
            description={t(
              'Stable lines for long-running production traffic. Give each project its own key, quota and model limits, with every call itemised in the usage logs.'
            )}
          >
            <div className='flex flex-wrap gap-2'>
              {chips.map((chip, index) => (
                <span
                  key={chip}
                  className={
                    index === 0
                      ? 'border-fox-clay bg-fox-clay-soft text-fox-clay-ink rounded-lg border px-3 py-1.5 text-sm'
                      : 'bg-card border-border text-muted-foreground rounded-lg border px-3 py-1.5 text-sm'
                  }
                >
                  {chip}
                </span>
              ))}
            </div>
          </Advantage>
        </div>
      </div>
    </section>
  )
}
