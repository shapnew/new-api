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
  ArrowDown01Icon,
  ArrowUp01Icon,
  Camera01Icon,
  Cancel01Icon,
  ChatSearch01Icon,
} from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import {
  Conversation,
  ConversationContent,
  ConversationScrollButton,
} from '@/components/ai-elements/conversation'
import { Loader } from '@/components/ai-elements/loader'
import { Message } from '@/components/ai-elements/message'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip'

import {
  getChatMessageRenderState,
  getEditingMessageContent,
  getMessageAlignment,
  getPreviousUserMessage,
  isErrorMessage,
  downloadChatScreenshot,
  findChatSearchResults,
} from '../../lib'
import type {
  Message as MessageType,
  PlaygroundMessageLayoutMode,
} from '../../types'
import { MessageActions } from '../message/message-actions'
import { MessageErrorActions } from '../message/message-error-actions'
import { PlaygroundMessageContent } from '../message/playground-message-content'
import { PlaygroundMessageEditor } from '../message/playground-message-editor'
import { PlaygroundEmptyState } from './playground-empty-state'

const MAX_RENDERED_HISTORY_MESSAGES = 24

interface PlaygroundChatProps {
  messages: MessageType[]
  onCopyMessage?: (message: MessageType) => void
  onRegenerateMessage?: (message: MessageType) => void
  onEditMessage?: (message: MessageType) => void
  onDeleteMessage?: (message: MessageType) => void
  onSelectPrompt?: (prompt: string) => void
  isGenerating?: boolean
  isLoadingMessages?: boolean
  editingKey?: string | null
  onSaveEdit?: (newContent: string) => void
  onCancelEdit?: (open: boolean) => void
  onSaveEditAndSubmit?: (newContent: string) => void
  messageLayoutMode?: PlaygroundMessageLayoutMode
}

export function PlaygroundChat({
  messages,
  onCopyMessage,
  onRegenerateMessage,
  onEditMessage,
  onDeleteMessage,
  onSelectPrompt,
  isGenerating = false,
  isLoadingMessages = false,
  editingKey,
  onSaveEdit,
  onCancelEdit,
  onSaveEditAndSubmit,
  messageLayoutMode = 'alternating',
}: PlaygroundChatProps) {
  const { t } = useTranslation()
  const [editText, setEditText] = useState('')
  const [originalText, setOriginalText] = useState('')
  const [sourceMessageKeys, setSourceMessageKeys] = useState<
    ReadonlySet<string>
  >(() => new Set())
  const [searchOpen, setSearchOpen] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [activeSearchIndex, setActiveSearchIndex] = useState(0)
  const [isExporting, setIsExporting] = useState(false)
  const searchInputRef = useRef<HTMLInputElement>(null)
  const conversationContentRef = useRef<HTMLDivElement>(null)
  const searchResults = useMemo(
    () => findChatSearchResults(messages, searchQuery),
    [messages, searchQuery]
  )
  const activeSearchResult = searchResults[activeSearchIndex]
  const isSearching = searchOpen && searchQuery.trim().length > 0
  let searchResultLabel = ''
  if (searchResults.length > 0) {
    searchResultLabel = `${activeSearchIndex + 1}/${searchResults.length}`
  } else if (searchQuery.trim()) {
    searchResultLabel = t('No results')
  }
  const visibleMessageOffset = Math.max(
    0,
    messages.length - MAX_RENDERED_HISTORY_MESSAGES
  )
  const visibleMessages =
    isSearching || isExporting ? messages : messages.slice(visibleMessageOffset)
  const renderedMessageOffset =
    isSearching || isExporting ? 0 : visibleMessageOffset

  function handleToggleMessageSource(message: MessageType): void {
    setSourceMessageKeys((currentKeys) => {
      const nextKeys = new Set(currentKeys)

      if (nextKeys.has(message.key)) {
        nextKeys.delete(message.key)
      } else {
        nextKeys.add(message.key)
      }

      return nextKeys
    })
  }

  useEffect(() => {
    if (!editingKey) return
    const content = getEditingMessageContent(messages, editingKey)
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setEditText(content)

    setOriginalText(content)
  }, [editingKey, messages])

  const handleOpenSearch = useCallback(() => {
    setSearchOpen(true)
    window.requestAnimationFrame(() => searchInputRef.current?.focus())
  }, [])

  const handleCloseSearch = useCallback(() => {
    setSearchOpen(false)
    setSearchQuery('')
    setActiveSearchIndex(0)
  }, [])

  const handleSearchChange = useCallback((value: string) => {
    setSearchQuery(value)
    setActiveSearchIndex(0)
  }, [])

  const handleSelectSearchResult = useCallback(
    (direction: 1 | -1) => {
      if (searchResults.length === 0) return
      setActiveSearchIndex(
        (current) =>
          (current + direction + searchResults.length) % searchResults.length
      )
    },
    [searchResults.length]
  )

  const handleScreenshot = useCallback(async () => {
    if (isGenerating || isExporting) return
    setIsExporting(true)
    await new Promise<void>((resolve) =>
      window.requestAnimationFrame(() => resolve())
    )

    try {
      const content = conversationContentRef.current
      if (!content) return
      await downloadChatScreenshot(content)
      toast.success(t('Chat screenshot downloaded'))
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : t('Failed to create chat screenshot')
      )
    } finally {
      setIsExporting(false)
    }
  }, [isExporting, isGenerating, t])

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'f') {
        event.preventDefault()
        handleOpenSearch()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [handleOpenSearch])

  useEffect(() => {
    if (!activeSearchResult) return
    const target = document.querySelector<HTMLElement>(
      `#playground-message-${CSS.escape(activeSearchResult.messageKey)}`
    )
    target?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }, [activeSearchResult])

  let chatContent = visibleMessages.map((message, visibleMessageIndex) => {
    const messageIndex = renderedMessageOffset + visibleMessageIndex
    const { alwaysShowActions, content, isEditing } = getChatMessageRenderState(
      messages,
      message,
      messageIndex,
      editingKey
    )
    const isError = isErrorMessage(message)
    const previousUserMessage = isError
      ? getPreviousUserMessage(messages, messageIndex)
      : null
    const alignment = getMessageAlignment(message, messageLayoutMode)
    const isSourceVisible = sourceMessageKeys.has(message.key)

    return (
      <div
        className={
          activeSearchResult?.messageKey === message.key
            ? 'ring-primary/60 ring-offset-background rounded-md ring-2 ring-offset-2'
            : ''
        }
        id={`playground-message-${message.key}`}
        key={message.key}
      >
        <Message className='group flex-row-reverse py-2.5' from={message.from}>
          <div className='w-full min-w-0 flex-1 basis-full'>
            {isEditing ? (
              <PlaygroundMessageEditor
                editText={editText}
                message={message}
                onCancelEdit={onCancelEdit}
                onEditTextChange={setEditText}
                onSaveEdit={onSaveEdit}
                onSaveEditAndSubmit={onSaveEditAndSubmit}
                originalText={originalText}
              />
            ) : (
              <PlaygroundMessageContent
                alignment={alignment}
                actions={
                  <MessageActions
                    message={message}
                    onCopy={onCopyMessage}
                    onRegenerate={onRegenerateMessage}
                    onToggleSource={handleToggleMessageSource}
                    onEdit={onEditMessage}
                    onDelete={onDeleteMessage}
                    isSourceVisible={isSourceVisible}
                    isGenerating={isGenerating}
                    alwaysVisible={alwaysShowActions}
                    className='mt-1.5'
                  />
                }
                isSourceVisible={isSourceVisible}
                message={message}
                errorActions={
                  isError ? (
                    <MessageErrorActions
                      disabled={isGenerating}
                      onRetry={
                        onRegenerateMessage
                          ? () => onRegenerateMessage(message)
                          : undefined
                      }
                      onEditPrompt={
                        onEditMessage && previousUserMessage
                          ? () => onEditMessage(previousUserMessage)
                          : undefined
                      }
                      onDelete={
                        onDeleteMessage
                          ? () => onDeleteMessage(message)
                          : undefined
                      }
                    />
                  ) : undefined
                }
                versionContent={content}
              />
            )}
          </div>
        </Message>
      </div>
    )
  })

  if (visibleMessages.length === 0 && onSelectPrompt) {
    chatContent = [
      <PlaygroundEmptyState key='empty' onSelectPrompt={onSelectPrompt} />,
    ]
  }

  if (isLoadingMessages) {
    chatContent = [
      <div
        className='text-muted-foreground flex min-h-[min(520px,calc(100svh-18rem))] items-center justify-center gap-2 text-sm'
        key='loading'
      >
        <Loader />
        <span>{t('Loading conversation...')}</span>
      </div>,
    ]
  }

  return (
    <Conversation>
      <ConversationContent className='p-0'>
        <div className='mx-auto w-full max-w-4xl px-4 py-4'>
          <div className='mb-2 flex min-h-8 items-center justify-end gap-1'>
            {searchOpen && (
              <div className='flex min-w-0 flex-1 items-center gap-1 sm:max-w-md'>
                <Input
                  aria-label={t('Search conversation')}
                  className='h-8'
                  onChange={(event) => handleSearchChange(event.target.value)}
                  placeholder={t('Search conversation')}
                  ref={searchInputRef}
                  value={searchQuery}
                />
                <span className='text-muted-foreground shrink-0 text-xs tabular-nums'>
                  {searchResultLabel}
                </span>
                <Button
                  aria-label={t('Previous result')}
                  disabled={searchResults.length === 0}
                  onClick={() => handleSelectSearchResult(-1)}
                  size='icon-sm'
                  variant='ghost'
                >
                  <HugeiconsIcon icon={ArrowUp01Icon} strokeWidth={2} />
                </Button>
                <Button
                  aria-label={t('Next result')}
                  disabled={searchResults.length === 0}
                  onClick={() => handleSelectSearchResult(1)}
                  size='icon-sm'
                  variant='ghost'
                >
                  <HugeiconsIcon icon={ArrowDown01Icon} strokeWidth={2} />
                </Button>
                <Button
                  aria-label={t('Close search')}
                  onClick={handleCloseSearch}
                  size='icon-sm'
                  variant='ghost'
                >
                  <HugeiconsIcon icon={Cancel01Icon} strokeWidth={2} />
                </Button>
              </div>
            )}
            <TooltipProvider>
              <Tooltip>
                <TooltipTrigger
                  render={
                    <Button
                      aria-label={t('Search conversation')}
                      onClick={handleOpenSearch}
                      size='icon-sm'
                      variant='ghost'
                    >
                      <HugeiconsIcon icon={ChatSearch01Icon} strokeWidth={2} />
                    </Button>
                  }
                />
                <TooltipContent>{t('Search conversation')}</TooltipContent>
              </Tooltip>
              <Tooltip>
                <TooltipTrigger
                  render={
                    <Button
                      aria-label={t('Take chat screenshot')}
                      disabled={
                        isGenerating || isExporting || messages.length === 0
                      }
                      onClick={handleScreenshot}
                      size='icon-sm'
                      variant='ghost'
                    >
                      <HugeiconsIcon icon={Camera01Icon} strokeWidth={2} />
                    </Button>
                  }
                />
                <TooltipContent>{t('Take chat screenshot')}</TooltipContent>
              </Tooltip>
            </TooltipProvider>
          </div>
          <div ref={conversationContentRef}>{chatContent}</div>
        </div>
      </ConversationContent>
      <ConversationScrollButton />
    </Conversation>
  )
}
