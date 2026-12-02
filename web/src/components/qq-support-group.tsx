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
import { MessagesSquare } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { CopyButton } from '@/components/copy-button'
import { Button } from '@/components/ui/button'
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from '@/components/ui/popover'
import { isSafeQQSupportQRCodeUrl } from '@/lib/qq-support-group'
import { cn } from '@/lib/utils'
import {
  DEFAULT_QQ_SUPPORT_GROUP_CONFIG,
  useSystemConfigStore,
} from '@/stores/system-config-store'

const DRAG_THRESHOLD = 4
const VIEWPORT_MARGIN = 8

type FloatingPosition = {
  right: number
  bottom: number
}

type DragState = {
  pointerId: number
  startX: number
  startY: number
  startRight: number
  startBottom: number
  moved: boolean
}

export function QQSupportGroup() {
  const { t } = useTranslation()
  const qqSupportGroup = useSystemConfigStore(
    (state) => state.config.qqSupportGroup
  )
  const containerRef = useRef<HTMLDivElement>(null)
  const dragStateRef = useRef<DragState | null>(null)
  const suppressClickRef = useRef(false)
  const [position, setPosition] = useState<FloatingPosition | null>(null)
  const [isDragging, setIsDragging] = useState(false)
  const [open, setOpen] = useState(false)

  const resolvedConfig = qqSupportGroup ?? DEFAULT_QQ_SUPPORT_GROUP_CONFIG
  const groupNumber = resolvedConfig.groupNumber.trim()
  const qrCodeUrl = isSafeQQSupportQRCodeUrl(resolvedConfig.qrCodeUrl)
    ? resolvedConfig.qrCodeUrl.trim()
    : ''

  useEffect(() => {
    const handlePointerMove = (event: PointerEvent) => {
      const dragState = dragStateRef.current
      const container = containerRef.current
      if (!dragState || !container || event.pointerId !== dragState.pointerId) {
        return
      }

      const deltaX = event.clientX - dragState.startX
      const deltaY = event.clientY - dragState.startY
      if (!dragState.moved) {
        if (
          Math.abs(deltaX) < DRAG_THRESHOLD &&
          Math.abs(deltaY) < DRAG_THRESHOLD
        ) {
          return
        }
        dragState.moved = true
        setIsDragging(true)
      }

      const maxRight = Math.max(
        VIEWPORT_MARGIN,
        window.innerWidth - container.offsetWidth - VIEWPORT_MARGIN
      )
      const maxBottom = Math.max(
        VIEWPORT_MARGIN,
        window.innerHeight - container.offsetHeight - VIEWPORT_MARGIN
      )
      const right = Math.min(
        maxRight,
        Math.max(VIEWPORT_MARGIN, dragState.startRight - deltaX)
      )
      const bottom = Math.min(
        maxBottom,
        Math.max(VIEWPORT_MARGIN, dragState.startBottom - deltaY)
      )

      setPosition({ right, bottom })
      event.preventDefault()
    }

    const finishDrag = (event: PointerEvent) => {
      const dragState = dragStateRef.current
      if (!dragState || event.pointerId !== dragState.pointerId) {
        return
      }
      if (dragState.moved) {
        suppressClickRef.current = true
      }
      dragStateRef.current = null
      setIsDragging(false)
      window.setTimeout(() => {
        suppressClickRef.current = false
      }, 100)
    }

    window.addEventListener('pointermove', handlePointerMove)
    window.addEventListener('pointerup', finishDrag)
    window.addEventListener('pointercancel', finishDrag)
    return () => {
      window.removeEventListener('pointermove', handlePointerMove)
      window.removeEventListener('pointerup', finishDrag)
      window.removeEventListener('pointercancel', finishDrag)
    }
  }, [])

  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || !containerRef.current) {
      return
    }

    const rect = containerRef.current.getBoundingClientRect()
    dragStateRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      startRight: window.innerWidth - rect.right,
      startBottom: window.innerHeight - rect.bottom,
      moved: false,
    }
  }

  const handleClick = (event: React.MouseEvent<HTMLDivElement>) => {
    if (!suppressClickRef.current) {
      return
    }
    event.preventDefault()
    event.stopPropagation()
  }

  if (!resolvedConfig.enabled || (!groupNumber && !qrCodeUrl)) {
    return null
  }

  let descriptionText = t(
    'Scan the QR code or search the group number in QQ to join.'
  )
  if (qrCodeUrl && !groupNumber) {
    descriptionText = t('Scan the QR code in QQ to join.')
  } else if (!qrCodeUrl && groupNumber) {
    descriptionText = t('Search the group number in QQ to join.')
  }

  return (
    <div
      ref={containerRef}
      className={cn(
        // --floating-bottom-offset lets a layout lift the button above its own bottom bar.
        // z-40 keeps it under drawers and dialogs (z-50) so it never covers their buttons.
        'fixed right-4 bottom-[calc(1rem+var(--floating-bottom-offset,0px))] z-40 touch-none select-none sm:right-6 sm:bottom-[calc(1.5rem+var(--floating-bottom-offset,0px))]',
        isDragging ? 'cursor-grabbing' : 'cursor-grab'
      )}
      style={position ?? undefined}
      onPointerDown={handlePointerDown}
      onClick={handleClick}
    >
      <Popover
        open={open}
        onOpenChange={(nextOpen) => {
          if (suppressClickRef.current) {
            return
          }
          setOpen(nextOpen)
        }}
      >
        <PopoverTrigger
          render={
            <Button
              size='lg'
              className='shadow-primary/20 h-10 gap-2 rounded-full px-3.5 shadow-lg'
              aria-label={t('QQ Support Group')}
            >
              <MessagesSquare className='size-4' aria-hidden='true' />
              <span className='hidden sm:inline'>{t('QQ Support Group')}</span>
            </Button>
          }
        />
        <PopoverContent
          side='top'
          align='end'
          sideOffset={12}
          className='w-72 gap-4 p-4'
        >
          <PopoverHeader className='gap-1'>
            <PopoverTitle>{t('QQ Support Group')}</PopoverTitle>
            <PopoverDescription className='text-xs leading-relaxed'>
              {descriptionText}
            </PopoverDescription>
          </PopoverHeader>
          {qrCodeUrl && (
            <img
              src={qrCodeUrl}
              alt={t('QQ support group QR code')}
              width={176}
              height={176}
              className='border-border/60 mx-auto size-44 rounded-md border bg-white object-contain p-1'
            />
          )}
          {groupNumber && (
            <div className='border-border/60 bg-muted/40 flex items-center justify-between gap-3 rounded-md border px-3 py-2'>
              <div className='min-w-0'>
                <p className='text-muted-foreground text-xs'>
                  {t('QQ Group Number')}
                </p>
                <code className='text-sm font-semibold tabular-nums'>
                  {groupNumber}
                </code>
              </div>
              <CopyButton
                value={groupNumber}
                tooltip={t('Copy to clipboard')}
                aria-label={t('Copy QQ group number')}
              />
            </div>
          )}
        </PopoverContent>
      </Popover>
    </div>
  )
}
