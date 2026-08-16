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
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { PlaygroundChat } from './components/chat/playground-chat'
import { PlaygroundInput } from './components/input/playground-input'
import { ModeSwitcher, CATEGORY_TO_MODE } from './components/mode-switcher'
import { ImageGenPanel } from './components/image-gen-panel'
import { VideoGenPanel } from './components/video-gen-panel'
import { ProbeButton } from './components/probe-button'
import { usePlaygroundPricing, modelCategory, formatPriceBadge } from './hooks/use-playground-pricing'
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
    config,
    parameterEnabled,
    messages,
    isLoadingMessages,
    models,
    groups,
    updateMessages,
    setModels,
    setGroups,
    updateConfig,
    clearMessages,
  } = usePlaygroundState()

  const { byModel, groupRatio, isLoading: isLoadingPricing } = usePlaygroundPricing(config.group)

  // 根据 pricing 数据判断当前模型类别，决定模式
  const currentModelPricing = useMemo(() => byModel[config.model], [byModel, config.model])
  const autoMode = CATEGORY_TO_MODE[modelCategory(currentModelPricing)]

  // 可用模式：始终有 chat；如果存在 image/video 模型则启用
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
    setManualMode(null) // 切模型时回到自动模式
  }

  const { sendChat, stopGeneration, isGenerating } = useChatHandler({
    config,
    parameterEnabled,
    onMessageUpdate: updateMessages,
  })

  const {
    editingMessageKey,
    handleSendMessage,
    handleRegenerateMessage,
    handleEditMessage,
    handleEditOpenChange,
    applyEdit,
    handleDeleteMessage,
  } = usePlaygroundConversation({
    messages,
    updateMessages,
    sendChat,
  })

  const handleClearMessages = () => {
    handleEditOpenChange(false)
    clearMessages()
  }

  const { isLoadingModels } = usePlaygroundOptions({
    currentGroup: config.group,
    currentModel: config.model,
    setGroups,
    setModels,
    updateConfig,
  })

  const imageModels = useMemo(
    () => models.filter((m) => modelCategory(byModel[m.value]) === 'image'),
    [models, byModel]
  )

  const priceBadge = currentModelPricing ? formatPriceBadge(currentModelPricing, groupRatio) : ''

  return (
    <div className='relative flex size-full min-h-0 flex-col overflow-hidden'>
      <div className='flex min-h-0 flex-1 flex-col overflow-hidden'>
        <div className='flex items-center justify-between border-b px-4 py-2'>
          <ModeSwitcher activeMode={activeMode} onModeChange={handleModeChange} enabledModes={enabledModes} />
          <div className='flex items-center gap-1'>
            <select
              className='border-input bg-background h-8 rounded border px-2 text-sm'
              value={config.model}
              onChange={(e) => handleModelChange(e.target.value)}
            >
              <option value=''>{t('Select model')}</option>
              {models.map((m) => <option key={m.value} value={m.value}>{m.value}</option>)}
            </select>
            <ProbeButton model={config.model} />
          </div>
        </div>

        {activeMode === 'chat' && (
          <>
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

        {activeMode === 'image' && (
          <div className='mx-auto w-full max-w-4xl overflow-y-auto p-4'>
            <ImageGenPanel
              models={imageModels.length > 0 ? imageModels : models}
              model={config.model}
              onModelChange={handleModelChange}
              group={config.group}
              priceBadge={priceBadge}
              pricing={currentModelPricing}
            />
          </div>
        )}

        {activeMode === 'video' && (
          <div className='mx-auto w-full max-w-4xl overflow-y-auto p-4'>
            <VideoGenPanel
              models={models}
              model={config.model}
              onModelChange={handleModelChange}
              group={config.group}
              priceBadge={priceBadge}
              pricing={currentModelPricing}
            />
          </div>
        )}
      </div>
    </div>
  )
}
