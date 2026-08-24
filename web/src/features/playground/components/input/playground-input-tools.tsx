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
  Download,
  FileText,
  GlobeIcon,
  Image,
  PaperclipIcon,
  Trash2Icon,
} from 'lucide-react'
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import {
  PromptInputButton,
  PromptInputTools,
} from '@/components/ai-elements/prompt-input'
import { ConfirmDialog } from '@/components/confirm-dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip'

import {
  ATTACHMENT_ACTIONS,
  exportAsCsv,
  exportAsJson,
  exportAsMarkdown,
  getAttachmentActionNotice,
  getSearchActionNotice,
} from '../../lib'
import type { Message, ParameterEnabled, PlaygroundConfig } from '../../types'
import { PlaygroundParameterPanel } from './playground-parameter-panel'

export type AttachmentItem =
  | { type: 'image'; name: string; base64: string; size: number }
  | { type: 'file'; name: string; text: string; size: number }

type Props = {
  config: PlaygroundConfig
  disabled?: boolean
  hasMessages?: boolean
  onClearMessages?: () => void
  onConfigChange: <K extends keyof PlaygroundConfig>(
    key: K,
    value: PlaygroundConfig[K]
  ) => void
  onParameterEnabledChange: (
    key: keyof ParameterEnabled,
    value: boolean
  ) => void
  parameterEnabled: ParameterEnabled
  attachments: AttachmentItem[]
  onAttach: (files: AttachmentItem[]) => void
  onRemoveAttachment: (index: number) => void
  messages: Message[]
}

const MAX_IMAGE_SIZE = 5 * 1024 * 1024
const MAX_FILE_TEXT_LENGTH = 50_000
const MAX_IMAGES = 4

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result ?? ''))
    reader.onerror = reject
    reader.readAsDataURL(file)
  })
}

export function PlaygroundInputTools({
  config,
  disabled,
  hasMessages = false,
  onClearMessages,
  onConfigChange,
  onParameterEnabledChange,
  parameterEnabled,
  attachments,
  onAttach,
  onRemoveAttachment,
  messages,
}: Props) {
  const { t } = useTranslation()
  const [clearConfirmOpen, setClearConfirmOpen] = useState(false)
  const imageInputRef = useRef<HTMLInputElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const handleImageFiles = async (files: FileList) => {
    const imageFiles = Array.from(files).filter((file) =>
      file.type.startsWith('image/')
    )
    if (imageFiles.length === 0) {
      toast.error(t('Only image files are supported'))
      return
    }
    if (
      attachments.filter((attachment) => attachment.type === 'image').length +
        imageFiles.length >
      MAX_IMAGES
    ) {
      toast.error(t('Maximum 4 images allowed'))
      return
    }
    const items: AttachmentItem[] = []
    for (const file of imageFiles) {
      if (file.size > MAX_IMAGE_SIZE) {
        toast.error(`${t('Image too large')} (>5MB: ${file.name})`)
        continue
      }
      items.push({
        type: 'image',
        name: file.name,
        base64: await fileToBase64(file),
        size: file.size,
      })
    }
    if (items.length > 0) onAttach(items)
  }

  const handleTextFile = async (files: FileList) => {
    const extensions = new Set([
      '.txt',
      '.md',
      '.json',
      '.csv',
      '.log',
      '.go',
      '.ts',
      '.tsx',
      '.js',
      '.jsx',
      '.py',
      '.java',
      '.xml',
      '.yaml',
      '.yml',
      '.toml',
    ])
    for (const file of Array.from(files)) {
      const extension = `.${file.name.split('.').pop()?.toLowerCase() ?? ''}`
      if (!extensions.has(extension)) {
        toast.error(`${t('Unsupported file type')}: ${extension}`)
        continue
      }
      if (file.size > 1024 * 1024) {
        toast.error(`${t('File too large')} (>1MB: ${file.name})`)
        continue
      }
      onAttach([
        {
          type: 'file',
          name: file.name,
          text: (await file.text()).slice(0, MAX_FILE_TEXT_LENGTH),
          size: file.size,
        },
      ])
    }
  }

  const handleClearMessages = () => {
    onClearMessages?.()
    setClearConfirmOpen(false)
    toast.success(t('Conversation cleared'))
  }

  return (
    <>
      {attachments.length > 0 && (
        <div className='flex flex-wrap gap-2 px-1 py-1'>
          {attachments.map((attachment, index) => (
            <div className='group relative' key={`${attachment.name}-${index}`}>
              {attachment.type === 'image' ? (
                <img
                  src={attachment.base64}
                  alt={attachment.name}
                  className='h-14 w-14 rounded-md object-cover'
                />
              ) : (
                <div className='bg-muted flex h-14 w-14 items-center justify-center rounded-md'>
                  <FileText size={20} className='text-muted-foreground' />
                </div>
              )}
              <button
                type='button'
                className='absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-red-500 text-xs text-white opacity-0 transition-opacity group-hover:opacity-100'
                onClick={() => onRemoveAttachment(index)}
                aria-label={t('Remove')}
              >
                x
              </button>
              <div className='text-muted-foreground w-14 truncate text-center text-[10px]'>
                {attachment.name}
              </div>
            </div>
          ))}
        </div>
      )}

      <PromptInputTools className='bg-background/70 border-border/60 rounded-lg border p-1 shadow-xs'>
        <Tooltip>
          <DropdownMenu>
            <TooltipTrigger
              render={
                <DropdownMenuTrigger
                  render={
                    <PromptInputButton
                      aria-label={t('Attach')}
                      className='text-muted-foreground hover:bg-muted/70 hover:text-foreground font-medium'
                      disabled={disabled}
                      variant='ghost'
                    />
                  }
                >
                  <PaperclipIcon size={16} />
                </DropdownMenuTrigger>
              }
            />
            <TooltipContent>{t('Attach')}</TooltipContent>
            <DropdownMenuContent align='start'>
              <DropdownMenuItem onClick={() => imageInputRef.current?.click()}>
                <Image className='mr-2' size={16} />
                {t('Upload photo')}
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => fileInputRef.current?.click()}>
                <FileText className='mr-2' size={16} />
                {t('Upload file')}
              </DropdownMenuItem>
              {ATTACHMENT_ACTIONS.filter(
                ({ action }) => action === 'take-screenshot' || action === 'take-photo'
              ).map(({ action, icon: Icon, label }) => (
                <DropdownMenuItem
                  key={action}
                  onClick={() => {
                    const notice = getAttachmentActionNotice(action)
                    toast.info(t(notice.title), { description: notice.description })
                  }}
                >
                  <Icon className='mr-2' size={16} />
                  {t(label)}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </Tooltip>

        <Tooltip>
          <TooltipTrigger
            render={
              <PromptInputButton
                aria-label={t('Search')}
                className='text-muted-foreground hover:bg-muted/70 hover:text-foreground font-medium'
                disabled={disabled}
                onClick={() => {
                  const notice = getSearchActionNotice()
                  toast.info(t(notice.title))
                }}
                variant='ghost'
              >
                <GlobeIcon size={16} />
              </PromptInputButton>
            }
          />
          <TooltipContent>{t('Search')}</TooltipContent>
        </Tooltip>

        <Tooltip>
          <DropdownMenu>
            <TooltipTrigger
              render={
                <DropdownMenuTrigger
                  render={
                    <PromptInputButton
                      aria-label={t('Export')}
                      className='text-muted-foreground hover:bg-muted/70 hover:text-foreground font-medium'
                      disabled={disabled || !hasMessages}
                      variant='ghost'
                    />
                  }
                >
                  <Download size={16} />
                </DropdownMenuTrigger>
              }
            />
            <TooltipContent>{t('Export')}</TooltipContent>
            <DropdownMenuContent align='end'>
              <DropdownMenuItem onClick={() => { exportAsMarkdown(messages); toast.success(t('Exported as Markdown')) }}>
                <FileText className='mr-2' size={16} />
                {t('Export as Markdown')}
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => {
                try { exportAsCsv(messages); toast.success(t('Exported as CSV')) }
                catch { toast.error(t('No tables found in conversation')) }
              }}>
                <FileText className='mr-2' size={16} />
                {t('Export tables as CSV')}
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => { exportAsJson(messages); toast.success(t('Exported as JSON')) }}>
                <FileText className='mr-2' size={16} />
                {t('Export as JSON')}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </Tooltip>

        <PlaygroundParameterPanel
          config={config}
          disabled={disabled}
          onConfigChange={onConfigChange}
          onParameterEnabledChange={onParameterEnabledChange}
          parameterEnabled={parameterEnabled}
        />

        <Tooltip>
          <TooltipTrigger
            render={
              <PromptInputButton
                aria-label={t('Clear chat history')}
                className='text-muted-foreground hover:bg-destructive/10 hover:text-destructive font-medium'
                disabled={disabled || !hasMessages || !onClearMessages}
                onClick={() => setClearConfirmOpen(true)}
                variant='ghost'
              >
                <Trash2Icon size={16} />
              </PromptInputButton>
            }
          />
          <TooltipContent>{t('Clear chat history')}</TooltipContent>
        </Tooltip>
      </PromptInputTools>

      <input
        ref={imageInputRef}
        type='file'
        accept='image/*'
        multiple
        className='hidden'
        onChange={(event) => {
          if (event.target.files) void handleImageFiles(event.target.files)
          event.target.value = ''
        }}
      />
      <input
        ref={fileInputRef}
        type='file'
        className='hidden'
        onChange={(event) => {
          if (event.target.files) void handleTextFile(event.target.files)
          event.target.value = ''
        }}
      />

      <ConfirmDialog
        destructive
        desc={t('All playground messages saved in this browser will be removed. This cannot be undone.')}
        confirmText={t('Clear')}
        handleConfirm={handleClearMessages}
        open={clearConfirmOpen}
        onOpenChange={setClearConfirmOpen}
        title={t('Clear chat history?')}
      />
    </>
  )
}
