import { MessageSquare, Image, Video } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/utils'
import type { ModelCategory } from '../hooks/use-playground-pricing'

export type PlaygroundMode = 'chat' | 'image' | 'video'

const MODES: { id: PlaygroundMode; icon: React.ReactNode; i18nKey: string }[] = [
  { id: 'chat', icon: <MessageSquare size={14} />, i18nKey: 'Chat' },
  { id: 'image', icon: <Image size={14} />, i18nKey: 'Image' },
  { id: 'video', icon: <Video size={14} />, i18nKey: 'Video' },
]

export const CATEGORY_TO_MODE: Record<ModelCategory, PlaygroundMode> = {
  chat: 'chat', image: 'image', video: 'video', embedding: 'chat', unknown: 'chat',
}

type Props = {
  activeMode: PlaygroundMode
  onModeChange: (mode: PlaygroundMode) => void
  enabledModes: PlaygroundMode[]
}

export function ModeSwitcher({ activeMode, onModeChange, enabledModes }: Props) {
  const { t } = useTranslation()
  return (
    <div className='flex gap-1 rounded-lg bg-muted p-1'>
      {MODES.map((m) => (
        <button
          key={m.id}
          type='button'
          disabled={!enabledModes.includes(m.id)}
          className={cn(
            'flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors',
            activeMode === m.id
              ? 'bg-background text-foreground shadow-sm'
              : 'text-muted-foreground hover:text-foreground disabled:opacity-30'
          )}
          onClick={() => onModeChange(m.id)}
        >
          {m.icon}
          <span>{t(m.i18nKey)}</span>
        </button>
      ))}
    </div>
  )
}
