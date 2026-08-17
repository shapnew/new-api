import { useEffect, useState } from 'react'
import { Megaphone, X, Bell } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useAnnouncements } from '@/features/dashboard/hooks/use-status-data'
import { formatDateTimeObject } from '@/lib/time'
import { Markdown } from '@/components/ui/markdown'
import { Button } from '@/components/ui/button'

const STORAGE_KEY = 'foxapi_announcement_last_seen_id'

function getLastSeenId(): number {
  try {
    const stored = localStorage.getItem(STORAGE_KEY)
    return stored ? parseInt(stored, 10) : 0
  } catch {
    return 0
  }
}

function setLastSeenId(id: number): void {
  localStorage.setItem(STORAGE_KEY, String(id))
}

export function HomeAnnouncementModal() {
  const { t } = useTranslation()
  const { items: announcements, loading } = useAnnouncements()
  const [isOpen, setIsOpen] = useState(false)
  const [notice, setNotice] = useState<string>('')

  useEffect(() => {
    // 获取 Notice 内容
    fetch('/api/notice')
      .then(res => res.json())
      .then(data => {
        if (data.success && data.data) {
          setNotice(data.data)
        }
      })
      .catch(() => {})
  }, [])

  useEffect(() => {
    if (loading || announcements.length === 0) return

    // 获取最新的公告 ID（列表第一个）
    const latestId = announcements[0]?.id ?? 0
    const lastSeenId = getLastSeenId()

    // 如果有新公告，弹窗
    if (latestId > lastSeenId) {
      setIsOpen(true)
    }
  }, [loading, announcements])

  const handleClose = () => {
    // 记录最新的公告 ID
    const latestId = announcements[0]?.id ?? 0
    if (latestId > 0) {
      setLastSeenId(latestId)
    }
    setIsOpen(false)
  }

  if (!isOpen || announcements.length === 0) {
    return null
  }

  return (
    <div className='fixed inset-0 z-50 flex items-center justify-center p-4'>
      {/* Backdrop */}
      <div
        className='fixed inset-0 bg-black/50 backdrop-blur-sm'
        onClick={handleClose}
      />
      
      {/* Modal */}
      <div className='relative bg-background rounded-2xl border shadow-2xl max-w-lg w-full flex flex-col animate-in fade-in-0 zoom-in-95 slide-in-from-bottom-4 duration-300' style={{ maxHeight: '85vh' }}>
        {/* Header - 固定 */}
        <div className='flex items-center justify-between p-5 pb-3 border-b shrink-0'>
          <div className='flex items-center gap-3'>
            <div className='bg-primary/10 p-2 rounded-xl'>
              <Megaphone className='size-5 text-primary' />
            </div>
            <div>
              <h2 className='text-lg font-semibold'>{t('Announcements')}</h2>
              <p className='text-muted-foreground text-xs'>
                {t('{{count}} announcements', { count: announcements.length })}
              </p>
            </div>
          </div>
          <Button
            variant='ghost'
            size='icon'
            className='size-8 rounded-lg'
            onClick={handleClose}
          >
            <X className='size-4' />
          </Button>
        </div>

        {/* Content - 可滚动区域 */}
        <div className='flex-1 overflow-y-auto min-h-0 p-5 space-y-4'>
          {/* Notice 通知 - 动态获取 */}
          {notice && (
            <div className='border rounded-xl p-4 bg-blue-500/5 border-blue-500/20'>
              <div className='flex items-center gap-2 mb-2'>
                <Bell className='size-4 text-blue-500' />
                <span className='text-sm font-medium text-blue-600 dark:text-blue-400'>
                  {t('Notice')}
                </span>
              </div>
              <div className='prose prose-sm dark:prose-invert max-w-none'>
                <div dangerouslySetInnerHTML={{ __html: notice }} />
              </div>
            </div>
          )}

          {/* 公告列表 */}
          {announcements.map((item, idx) => (
            <div
              key={item.id ?? idx}
              className='border rounded-xl p-4 hover:bg-muted/30 transition-colors'
            >
              <div className='flex items-center gap-2 mb-2'>
                {item.publishDate && (
                  <span className='text-muted-foreground text-xs'>
                    {formatDateTimeObject(new Date(item.publishDate))}
                  </span>
                )}
                {item.type === 'warning' && (
                  <span className='text-xs bg-yellow-500/10 text-yellow-600 dark:text-yellow-400 px-2 py-0.5 rounded-full'>
                    {t('Important')}
                  </span>
                )}
              </div>
              <div className='prose prose-sm dark:prose-invert max-w-none'>
                <Markdown>{item.content || ''}</Markdown>
              </div>
            </div>
          ))}
        </div>

        {/* Footer - 固定 */}
        <div className='flex items-center justify-end p-5 pt-3 border-t shrink-0'>
          <Button onClick={handleClose}>
            {t('Got it')}
          </Button>
        </div>
      </div>
    </div>
  )
}
