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
import { Copy, FlaskConical } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import type { ApiKey } from '@/features/keys/types'
import { useCopyToClipboard } from '@/hooks/use-copy-to-clipboard'

import { useCopyWithKey } from '../hooks/use-copy-key'
import {
  buildSnippet,
  maskKey,
  SNIPPET_TABS,
  type SnippetTab,
} from '../lib/snippets'

interface FirstCallPanelProps {
  apiRoot: string
  apiKey: ApiKey | null
  model: string
}

const TAB_LABEL: Record<SnippetTab, string> = {
  curl: 'cURL',
  python: 'Python',
  node: 'Node.js',
  cherry: 'Cherry Studio',
  'claude-code': 'Claude Code',
}

/** Code for the first request, with the user's address, key and a real model. */
export function FirstCallPanel(props: FirstCallPanelProps) {
  const { t } = useTranslation()
  const [tab, setTab] = useState<SnippetTab>('curl')
  const { copy, pendingId } = useCopyWithKey()
  const { copyToClipboard } = useCopyToClipboard()
  const snippetFor = (apiKey: string) =>
    buildSnippet(tab, {
      root: props.apiRoot,
      apiKey,
      model: props.model,
      cherrySteps: [
        t('Settings → Model providers → Add, choose the OpenAI type'),
        t('API address: {{root}}', { root: props.apiRoot }),
        t('API key: {{key}}', { key: apiKey }),
        t('Click "Check", pick a model and start chatting'),
      ],
    })
  const preview = snippetFor(
    props.apiKey ? maskKey(`sk-${props.apiKey.key}`) : 'sk-…'
  )

  return (
    <>
      <ToggleGroup
        value={[tab]}
        onValueChange={(values) => {
          const next = SNIPPET_TABS.find((item) => item === values[0])
          if (next) setTab(next)
        }}
        variant='outline'
        size='sm'
        spacing={1.5}
        aria-label={t('Code examples')}
        className='flex-wrap'
      >
        {SNIPPET_TABS.map((item) => (
          <ToggleGroupItem
            key={item}
            value={item}
            className='text-muted-foreground aria-pressed:border-fox-clay aria-pressed:bg-fox-clay-soft aria-pressed:text-fox-clay-ink rounded-full text-[12px] font-normal'
          >
            {TAB_LABEL[item]}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      <pre className='bg-fox-code-bg text-fox-code-fg mt-3 max-h-44 overflow-auto rounded-xl px-3.5 py-3 font-mono text-[11.5px] leading-relaxed whitespace-pre'>
        {preview}
      </pre>
      <div className='mt-3 flex flex-wrap items-center gap-2'>
        <Button
          type='button'
          variant='outline'
          size='sm'
          disabled={props.apiKey !== null && pendingId === props.apiKey.id}
          onClick={() => {
            if (props.apiKey) {
              void copy(props.apiKey.id, snippetFor)
            } else {
              void copyToClipboard(snippetFor('sk-…'))
            }
          }}
        >
          <Copy data-icon='inline-start' />
          {t('Copy code')}
        </Button>
        <Button variant='ghost' size='sm' render={<Link to='/playground' />}>
          <FlaskConical data-icon='inline-start' />
          {t('Try in the playground')}
        </Button>
      </div>
      <p className='text-muted-foreground mt-2 text-[12px]'>
        {props.apiKey
          ? t(
              'This step completes by itself as soon as your first request arrives.'
            )
          : t(
              'Finish step 2 first — your key will be filled in automatically.'
            )}
      </p>
    </>
  )
}
