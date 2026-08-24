import { useState } from 'react'
import { useTranslation } from 'react-i18next'

type DetailItem = { label: string; value: string }

type DetailsPanelProps = {
  items: DetailItem[]
  requestBody?: string
  responseBody?: string
}

export function DetailsPanel({ items, requestBody, responseBody }: DetailsPanelProps) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)

  return (
    <div className='border-t'>
      <button
        type='button'
        className='text-muted-foreground hover:text-foreground flex w-full items-center gap-2 py-2 text-sm'
        onClick={() => setOpen(!open)}
      >
        <span>{open ? '▼' : '▶'}</span>
        <span>{t('Request details')}</span>
      </button>
      {open && (
        <div className='space-y-3 pb-3 text-sm'>
          {items.map((item) => (
            <div key={item.label} className='flex gap-2'>
              <span className='text-muted-foreground min-w-[100px]'>{item.label}:</span>
              <span className='font-mono break-all'>{item.value}</span>
            </div>
          ))}
          {requestBody && (
            <div>
              <div className='text-muted-foreground mb-1'>{t('Request body')}:</div>
              <pre className='bg-muted max-h-48 overflow-auto rounded p-2 text-xs'>{requestBody}</pre>
            </div>
          )}
          {responseBody && (
            <div>
              <div className='text-muted-foreground mb-1'>{t('Response body')}:</div>
              <pre className='bg-muted max-h-48 overflow-auto rounded p-2 text-xs'>{responseBody}</pre>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
