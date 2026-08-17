import { useRef, useState } from 'react'
import { GlobeIcon, PaperclipIcon, Trash2Icon, Image, FileText, Download } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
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
import { exportAsMarkdown, exportAsCsv, exportAsJson } from '../../lib/export-utils'
import type { Message } from '../../types'

/** 附件类型 */
export type AttachmentItem =
  | { type: 'image'; name: string; base64: string; size: number }
  | { type: 'file'; name: string; text: string; size: number }

type Props = {
  disabled?: boolean
  hasMessages?: boolean
  onClearMessages?: () => void
  attachments: AttachmentItem[]
  onAttach: (files: AttachmentItem[]) => void
  onRemoveAttachment: (index: number) => void
  messages: Message[]
}

const MAX_IMAGE_SIZE = 5 * 1024 * 1024 // 5MB
const MAX_FILE_TEXT_LENGTH = 50000
const MAX_IMAGES = 4

export function PlaygroundInputTools({
  disabled,
  hasMessages = false,
  onClearMessages,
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
    const imageFiles = Array.from(files).filter((f) => f.type.startsWith('image/'))
    if (imageFiles.length === 0) { toast.error(t('Only image files are supported')); return }
    if (attachments.filter((a) => a.type === 'image').length + imageFiles.length > MAX_IMAGES) {
      toast.error(t('Maximum 4 images allowed')); return
    }
    const items: AttachmentItem[] = []
    for (const file of imageFiles) {
      if (file.size > MAX_IMAGE_SIZE) {
        toast.error(t('Image too large') + ` (>5MB: ${file.name})`); continue
      }
      const base64 = await fileToBase64(file)
      items.push({ type: 'image', name: file.name, base64, size: file.size })
    }
    if (items.length > 0) onAttach(items)
  }

  const handleTextFile = async (files: FileList) => {
    const textExtensions = ['.txt', '.md', '.json', '.csv', '.log', '.go', '.ts', '.js', '.py', '.java', '.xml', '.yaml', '.yml', '.toml']
    for (const file of files) {
      const ext = '.' + file.name.split('.').pop()?.toLowerCase()
      if (!textExtensions.includes(ext)) {
        toast.error(t('Unsupported file type') + `: ${ext}`); continue
      }
      if (file.size > 1024 * 1024) { // 1MB max for text files
        toast.error(t('File too large') + ` (>1MB: ${file.name})`); continue
      }
      const text = await file.text()
      onAttach([{ type: 'file', name: file.name, text: text.slice(0, MAX_FILE_TEXT_LENGTH), size: file.size }])
    }
  }

  return (
    <>
      {/* 附件缩略图预览 */}
      {attachments.length > 0 && (
        <div className='flex flex-wrap gap-2 px-1 py-1'>
          {attachments.map((att, i) => (
            <div key={i} className='group relative'>
              {att.type === 'image' ? (
                <img src={att.base64} alt={att.name} className='h-14 w-14 rounded-md object-cover' />
              ) : (
                <div className='bg-muted flex h-14 w-14 items-center justify-center rounded-md'>
                  <FileText size={20} className='text-muted-foreground' />
                </div>
              )}
              <button
                type='button'
                className='absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-red-500 text-white opacity-0 group-hover:opacity-100'
                onClick={() => onRemoveAttachment(i)}
              >
                ×
              </button>
              <div className='text-muted-foreground w-14 truncate text-center text-[10px]'>{att.name}</div>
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
                      className='text-muted-foreground hover:text-foreground hover:bg-muted/70 font-medium'
                      disabled={disabled}
                      variant='ghost'
                    />
                  }
                >
                  <PaperclipIcon size={16} />
                </DropdownMenuTrigger>
              }
            />
            <TooltipContent><p>{t('Attach')}</p></TooltipContent>
            <DropdownMenuContent align='start'>
              <DropdownMenuItem onClick={() => imageInputRef.current?.click()}>
                <Image className='mr-2' size={16} />
                {t('Upload photo')}
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => fileInputRef.current?.click()}>
                <FileText className='mr-2' size={16} />
                {t('Upload file')}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </Tooltip>

        <Tooltip>
          <TooltipTrigger
            render={
              <PromptInputButton
                aria-label={t('Search')}
                className='text-muted-foreground hover:text-foreground hover:bg-muted/70 font-medium'
                disabled={disabled}
                variant='ghost'
              >
                <GlobeIcon size={16} />
              </PromptInputButton>
            }
          />
          <TooltipContent><p>{t('Search')}</p></TooltipContent>
        </Tooltip>

        {/* 导出下拉菜单 */}
        <Tooltip>
          <DropdownMenu>
            <TooltipTrigger
              render={
                <DropdownMenuTrigger
                  render={
                    <PromptInputButton
                      aria-label={t('Export')}
                      className='text-muted-foreground hover:text-foreground hover:bg-muted/70 font-medium'
                      disabled={disabled || !hasMessages}
                      variant='ghost'
                    />
                  }
                >
                  <Download size={16} />
                </DropdownMenuTrigger>
              }
            />
            <TooltipContent><p>{t('Export')}</p></TooltipContent>
            <DropdownMenuContent align='end'>
              <DropdownMenuItem disabled={messages.length === 0} onClick={() => { exportAsMarkdown(messages); toast.success(t('Exported as Markdown')) }}>
                <FileText className='mr-2' size={16} />
                {t('Export as Markdown')}
              </DropdownMenuItem>
              <DropdownMenuItem disabled={messages.length === 0} onClick={() => {
                try { exportAsCsv(messages); toast.success(t('Exported as CSV')) }
                catch { toast.error(t('No tables found in conversation')) }
              }}>
                <FileText className='mr-2' size={16} />
                {t('Export tables as CSV')}
              </DropdownMenuItem>
              <DropdownMenuItem disabled={messages.length === 0} onClick={() => { exportAsJson(messages); toast.success(t('Exported as JSON')) }}>
                <FileText className='mr-2' size={16} />
                {t('Export as JSON')}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </Tooltip>

        <Tooltip>
          <TooltipTrigger
            render={
              <PromptInputButton
                aria-label={t('Clear chat history')}
                className='text-muted-foreground hover:text-destructive hover:bg-destructive/10 font-medium'
                disabled={disabled || !hasMessages || !onClearMessages}
                onClick={() => setClearConfirmOpen(true)}
                variant='ghost'
              >
                <Trash2Icon size={16} />
              </PromptInputButton>
            }
          />
          <TooltipContent><p>{t('Clear chat history')}</p></TooltipContent>
        </Tooltip>
      </PromptInputTools>

      {/* 隐藏文件选择器 */}
      <input ref={imageInputRef} type='file' accept='image/*' multiple className='hidden' onChange={(e) => { if (e.target.files) handleImageFiles(e.target.files); e.target.value = '' }} />
      <input ref={fileInputRef} type='file' accept='.txt,.md,.json,.csv,.log,.go,.ts,.js,.py,.java,.xml,.yaml,.yml,.toml' className='hidden' onChange={(e) => { if (e.target.files) handleTextFile(e.target.files); e.target.value = '' }} />

      <ConfirmDialog
        destructive
        desc={t('All playground messages saved in this browser will be removed. This cannot be undone.')}
        confirmText={t('Clear')}
        handleConfirm={() => { onClearMessages?.(); setClearConfirmOpen(false); toast.success(t('Conversation cleared')) }}
        open={clearConfirmOpen}
        onOpenChange={setClearConfirmOpen}
        title={t('Clear chat history?')}
      />
    </>
  )
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = reject
    reader.readAsDataURL(file)
  })
}
