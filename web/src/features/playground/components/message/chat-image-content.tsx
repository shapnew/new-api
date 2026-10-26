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

import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Response } from '@/components/ai-elements/response'
import { Shimmer } from '@/components/ai-elements/shimmer'

import { loadChatImage } from '../../lib/chat-image-db'
import { downloadMedia } from '../../lib/media-download'
import {
  CHAT_IMAGE_REF_PREFIX,
  splitChatImages,
} from '../../lib/message/chat-images'

type ChatImageContentProps = {
  content: string
  final: boolean
}

/**
 * A reply with inline images: text goes through the markdown renderer, each
 * image is shown as a picture (base64 would otherwise exceed the renderer's
 * size limit and appear as text).
 */
export function ChatImageContent({ content, final }: ChatImageContentProps) {
  const { t } = useTranslation()
  const segments = splitChatImages(content)
  return (
    <div className='flex flex-col gap-3'>
      {segments.map((segment, index) => {
        const key = `${segment.kind}-${index}`
        if (segment.kind === 'text') {
          return (
            <Response key={key} final={final}>
              {segment.text}
            </Response>
          )
        }
        if (segment.kind === 'pending-image') {
          return (
            <Shimmer key={key} className='text-sm' duration={1}>
              {t('Receiving image...')}
            </Shimmer>
          )
        }
        return <ChatImage key={key} alt={segment.alt} src={segment.src} />
      })}
    </div>
  )
}

type ImageState =
  | { status: 'loading' }
  | { status: 'ready'; url: string }
  | { status: 'missing' }

function useChatImageUrl(src: string): ImageState {
  const isRef = src.startsWith(CHAT_IMAGE_REF_PREFIX)
  const [state, setState] = useState<ImageState>(() =>
    isRef ? { status: 'loading' } : { status: 'ready', url: src }
  )
  useEffect(() => {
    if (!isRef) {
      setState({ status: 'ready', url: src })
      return
    }
    let objectUrl = ''
    let cancelled = false
    setState({ status: 'loading' })
    void loadChatImage(src.slice(CHAT_IMAGE_REF_PREFIX.length)).then((blob) => {
      if (cancelled) return
      if (!blob) {
        setState({ status: 'missing' })
        return
      }
      objectUrl = URL.createObjectURL(blob)
      setState({ status: 'ready', url: objectUrl })
    })
    return () => {
      cancelled = true
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [isRef, src])
  return state
}

function ChatImage({ alt, src }: { alt: string; src: string }) {
  const { t } = useTranslation()
  const state = useChatImageUrl(src)
  if (state.status === 'loading') {
    return (
      <div className='bg-muted text-muted-foreground flex aspect-square w-full max-w-sm items-center justify-center rounded-lg text-sm'>
        {t('Loading image...')}
      </div>
    )
  }
  if (state.status === 'missing') {
    return (
      <div
        className='bg-muted text-muted-foreground w-full max-w-sm rounded-lg px-3 py-6 text-center text-sm'
        data-chat-image-expired
      >
        {t('Image expired (images in chat are kept for 24 hours)')}
      </div>
    )
  }
  return (
    <figure className='flex w-full max-w-md flex-col gap-1.5'>
      <img
        alt={alt || t('Generated image')}
        className='border-border w-full rounded-lg border object-contain'
        data-chat-image
        src={state.url}
      />
      <a
        className='text-muted-foreground hover:text-foreground self-start text-xs underline-offset-4 hover:underline'
        download={`image-${Date.now()}.png`}
        href={state.url}
        onClick={(event) => {
          event.preventDefault()
          void downloadMedia(state.url, `image-${Date.now()}.png`)
        }}
      >
        {t('Download')}
      </a>
    </figure>
  )
}
