import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { PlaygroundChat } from './components/chat/playground-chat'
import { PlaygroundInput } from './components/input/playground-input'
import { ModeSwitcher, CATEGORY_TO_MODE } from './components/mode-switcher'
import { ImageGenPanel } from './components/image-gen-panel'
import { VideoGenPanel } from './components/video-gen-panel'
import { ProbeButton } from './components/probe-button'
import { usePlaygroundPricing, modelCategory, formatPriceBadge } from './hooks/use-playground-pricing'
import { useImageHistory } from './hooks/use-image-history'
import type { PlaygroundMode } from './components/mode-switcher'
import {
  useChatHandler,
  usePlaygroundConversation,
  usePlaygroundOptions,
  usePlaygroundState,
} from './hooks'

export function Playground() {
  const { t } = useTranslation()
  const {
    config, parameterEnabled, messages, isLoadingMessages,
    models, groups, updateMessages, setModels, setGroups,
    updateConfig, clearMessages,
  } = usePlaygroundState()

  const { byModel, groupRatio } = usePlaygroundPricing(config.group)
  const imageHistory = useImageHistory()

  const currentModelPricing = useMemo(() => byModel[config.model], [byModel, config.model])
  const autoMode = CATEGORY_TO_MODE[modelCategory(currentModelPricing)]

  const enabledModes = useMemo(() => {
    const modes = new Set<PlaygroundMode>(['chat'])
    for (const p of Object.values(byModel)) {
      const c = modelCategory(p)
      if (c === 'image') modes.add('image')
      if (c === 'video') modes.add('video')
    }
    return Array.from(modes)
  }, [byModel])

  const [manualMode, setManualMode] = useState<PlaygroundMode | null>(null)
  const activeMode = manualMode ?? autoMode

  const handleModeChange = (mode: PlaygroundMode) => setManualMode(mode)
  const handleModelChange = (value: string) => {
    updateConfig('model', value)
    setManualMode(null)
  }

  const { sendChat, stopGeneration, isGenerating } = useChatHandler({
    config, parameterEnabled, onMessageUpdate: updateMessages,
  })

  const {
    editingMessageKey, handleSendMessage, handleRegenerateMessage,
    handleEditMessage, handleEditOpenChange, applyEdit, handleDeleteMessage,
  } = usePlaygroundConversation({ messages, updateMessages, sendChat })

  const handleClearMessages = () => { handleEditOpenChange(false); clearMessages() }

  const { isLoadingModels } = usePlaygroundOptions({
    currentGroup: config.group, currentModel: config.model,
    setGroups, setModels, updateConfig,
  })

  const priceBadge = currentModelPricing ? formatPriceBadge(currentModelPricing, groupRatio) : ''

  return (
    <div className='relative flex size-full min-h-0 flex-col overflow-hidden'>
      <div className='flex min-h-0 flex-1 flex-col overflow-hidden'>
        {/* 顶部栏：模式切换 + 模型选择 + 探测 */}
        <div className='border-b px-4 py-2'>
          <div className='flex items-center gap-3'>
            <ModeSwitcher activeMode={activeMode} onModeChange={handleModeChange} enabledModes={enabledModes} />
            <div className='flex items-center gap-1.5'>
              <select
                className='border-input bg-background h-8 rounded-md border px-3 text-sm'
                value={config.model}
                onChange={(e) => handleModelChange(e.target.value)}
              >
                <option value=''>{t('Select model')}</option>
                {models.map((m) => <option key={m.value} value={m.value}>{m.value}</option>)}
              </select>
              <ProbeButton model={config.model} />
            </div>
          </div>
        </div>

        {/* Chat tab */}
        {activeMode === 'chat' && (
          <>
            <div className='flex min-h-0 flex-1 flex-col overflow-hidden'>
              <PlaygroundChat
                messages={messages}
                isLoadingMessages={isLoadingMessages}
                onRegenerateMessage={handleRegenerateMessage}
                onEditMessage={handleEditMessage}
                onDeleteMessage={handleDeleteMessage}
                onSelectPrompt={handleSendMessage}
                isGenerating={isGenerating}
                editingKey={editingMessageKey}
                onCancelEdit={handleEditOpenChange}
                onSaveEdit={(newContent) => applyEdit(newContent, false)}
                onSaveEditAndSubmit={(newContent) => applyEdit(newContent, true)}
              />
            </div>
            <div className='mx-auto w-full max-w-4xl'>
              <PlaygroundInput
                disabled={isGenerating}
                groups={groups}
                groupValue={config.group}
                isGenerating={isGenerating}
                isModelLoading={isLoadingModels}
                modelValue={config.model}
                models={models}
                onGroupChange={(value) => updateConfig('group', value)}
                onClearMessages={handleClearMessages}
                onModelChange={(value) => handleModelChange(value)}
                onStop={stopGeneration}
                onSubmit={handleSendMessage}
                hasMessages={messages.length > 0}
              />
            </div>
          </>
        )}

        {/* Image tab */}
        {activeMode === 'image' && (
          <div className='flex min-h-0 flex-1 flex-col overflow-hidden'>
            <div className='flex-1 overflow-y-auto p-4'>
              <div className='mx-auto max-w-4xl'>
                <ImageGenPanel
                  models={models}
                  model={config.model}
                  onModelChange={handleModelChange}
                  group={config.group}
                  priceBadge={priceBadge}
                  pricing={currentModelPricing}
                  onRecord={imageHistory.addRecord}
                  records={imageHistory.records}
                  onRemoveRecord={imageHistory.removeRecord}
                />
              </div>
            </div>
          </div>
        )}

        {/* Video tab */}
        {activeMode === 'video' && (
          <div className='flex min-h-0 flex-1 flex-col overflow-hidden'>
            <div className='flex-1 overflow-y-auto p-4'>
              <div className='mx-auto max-w-4xl'>
                <VideoGenPanel
                  models={models}
                  model={config.model}
                  onModelChange={handleModelChange}
                  group={config.group}
                  priceBadge={priceBadge}
                  pricing={currentModelPricing}
                />
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
