# 前端配置界面添加指南

## 🎯 目标

在**管理后台 → 设置 → 请求策略 → 渠道健康**页面添加"使用轻量级测试"选项。

---

## 📍 文件位置

```
web/src/features/system-settings/request-policies/channel-health-section.tsx
```

---

## 🔧 需要添加的代码

### 1. 在表单中添加开关

在现有的 "Scheduled channel tests" 开关后面添加：

```typescript
{/* 现有的定期测试开关 */}
<FormField
  control={form.control}
  name='monitor_setting.auto_test_channel_enabled'
  render={({ field }) => (
    // ... 现有代码
  )}
/>

{/* 新增：轻量级测试开关 */}
<FormField
  control={form.control}
  name='monitor_setting.use_lightweight_test'
  render={({ field }) => (
    <FormItem className='flex flex-row items-center justify-between rounded-lg border p-4'>
      <div className='space-y-0.5'>
        <FormLabel className='text-base'>
          {t('Use lightweight test (zero token cost)')}
        </FormLabel>
        <FormDescription>
          {t('Test channels using /v1/models endpoint instead of real API calls. Zero token consumption but cannot detect quota/rate limit issues.')}
        </FormDescription>
      </div>
      <FormControl>
        <Switch
          checked={field.value}
          onCheckedChange={field.onChange}
          disabled={!form.watch('monitor_setting.auto_test_channel_enabled')}
        />
      </FormControl>
    </FormItem>
  )}
/>
```

### 2. 添加国际化文本

#### 英文 (en.json)
```json
{
  "Use lightweight test (zero token cost)": "Use lightweight test (zero token cost)",
  "Test channels using /v1/models endpoint instead of real API calls. Zero token consumption but cannot detect quota/rate limit issues.": "Test channels using /v1/models endpoint instead of real API calls. Zero token consumption but cannot detect quota/rate limit issues."
}
```

#### 中文 (zh.json)
```json
{
  "Use lightweight test (zero token cost)": "使用轻量级测试（零 token 消耗）",
  "Test channels using /v1/models endpoint instead of real API calls. Zero token consumption but cannot detect quota/rate limit issues.": "使用 /v1/models 端点测试渠道，而非真实 API 调用。零 token 消耗，但无法检测配额/速率限制问题。"
}
```

---

## 📊 完整代码示例

```typescript
export function ChannelHealthSection() {
  const { t } = useTranslation()
  const form = useFormContext<SystemSettingsFormData>()

  return (
    <div className='space-y-6'>
      <div>
        <h3 className='text-lg font-medium'>{t('Channel Health')}</h3>
        <p className='text-sm text-muted-foreground'>
          {t('Configure automatic channel health monitoring')}
        </p>
      </div>

      {/* 定期测试开关 */}
      <FormField
        control={form.control}
        name='monitor_setting.auto_test_channel_enabled'
        render={({ field }) => (
          <FormItem className='flex flex-row items-center justify-between rounded-lg border p-4'>
            <div className='space-y-0.5'>
              <FormLabel className='text-base'>
                {t('Scheduled channel tests')}
              </FormLabel>
              <FormDescription>
                {t('Automatically test channels at regular intervals')}
              </FormDescription>
            </div>
            <FormControl>
              <Switch
                checked={field.value}
                onCheckedChange={field.onChange}
              />
            </FormControl>
          </FormItem>
        )}
      />

      {/* 新增：轻量级测试开关 */}
      <FormField
        control={form.control}
        name='monitor_setting.use_lightweight_test'
        render={({ field }) => (
          <FormItem className='flex flex-row items-center justify-between rounded-lg border p-4'>
            <div className='space-y-0.5'>
              <FormLabel className='text-base'>
                {t('Use lightweight test (zero token cost)')}
              </FormLabel>
              <FormDescription>
                {t('Test channels using /v1/models endpoint instead of real API calls. Zero token consumption but cannot detect quota/rate limit issues.')}
              </FormDescription>
            </div>
            <FormControl>
              <Switch
                checked={field.value}
                onCheckedChange={field.onChange}
                disabled={!form.watch('monitor_setting.auto_test_channel_enabled')}
              />
            </FormControl>
          </FormItem>
        )}
      />

      {/* 测试间隔 */}
      <FormField
        control={form.control}
        name='monitor_setting.auto_test_channel_minutes'
        render={({ field }) => (
          <FormItem>
            <FormLabel>
              {t('Test interval (minutes)')}
            </FormLabel>
            <FormControl>
              <Input
                type='number'
                min={1}
                max={1440}
                {...field}
                disabled={!form.watch('monitor_setting.auto_test_channel_enabled')}
              />
            </FormControl>
            <FormDescription>
              {form.watch('monitor_setting.use_lightweight_test') 
                ? t('Lightweight test has zero cost, you can set a shorter interval (e.g., 5 minutes)')
                : t('How often to test channels (default: 10 minutes)')}
            </FormDescription>
          </FormItem>
        )}
      />

      {/* 测试模式 */}
      <FormField
        control={form.control}
        name='monitor_setting.channel_test_mode'
        render={({ field }) => (
          <FormItem>
            <FormLabel>{t('Test mode')}</FormLabel>
            <Select
              value={field.value}
              onValueChange={field.onChange}
              disabled={!form.watch('monitor_setting.auto_test_channel_enabled')}
            >
              <FormControl>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
              </FormControl>
              <SelectContent>
                <SelectItem value='scheduled_all'>
                  {t('Actively check all channels')}
                </SelectItem>
                <SelectItem value='auto_ban_only'>
                  {t('Only check channels with auto-ban enabled')}
                </SelectItem>
                <SelectItem value='passive_recovery'>
                  {t('Only check disabled channels (recovery mode)')}
                </SelectItem>
              </SelectContent>
            </Select>
            <FormDescription>
              {t('Which channels to test automatically')}
            </FormDescription>
          </FormItem>
        )}
      />

      {/* 并发数 */}
      <FormField
        control={form.control}
        name='monitor_setting.channel_test_concurrency'
        render={({ field }) => (
          <FormItem>
            <FormLabel>{t('Concurrency')}</FormLabel>
            <FormControl>
              <Input
                type='number'
                min={1}
                max={32}
                {...field}
                disabled={!form.watch('monitor_setting.auto_test_channel_enabled')}
              />
            </FormControl>
            <FormDescription>
              {t('Number of channels to test simultaneously (1-32)')}
            </FormDescription>
          </FormItem>
        )}
      />

      {/* 说明卡片 */}
      {form.watch('monitor_setting.use_lightweight_test') && (
        <div className='rounded-lg border border-blue-200 bg-blue-50 p-4 dark:border-blue-800 dark:bg-blue-950'>
          <div className='flex items-start gap-3'>
            <svg
              className='h-5 w-5 text-blue-600 dark:text-blue-400 mt-0.5'
              fill='none'
              viewBox='0 0 24 24'
              stroke='currentColor'
            >
              <path
                strokeLinecap='round'
                strokeLinejoin='round'
                strokeWidth={2}
                d='M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z'
              />
            </svg>
            <div className='flex-1'>
              <h4 className='text-sm font-medium text-blue-900 dark:text-blue-100'>
                {t('Lightweight Test Mode')}
              </h4>
              <div className='mt-1 text-sm text-blue-800 dark:text-blue-200'>
                <p>{t('✓ Zero token consumption')}</p>
                <p>{t('✓ Fast response (typically <100ms)')}</p>
                <p>{t('✓ Detects: connectivity, API key validity, response time')}</p>
                <p className='mt-2'>{t('✗ Cannot detect: quota exhausted, rate limits, actual inference capability')}</p>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
```

---

## 🎨 UI 效果预览

### 开关关闭状态
```
┌─────────────────────────────────────────────────┐
│ Use lightweight test (zero token cost)    [OFF] │
│ Test channels using /v1/models endpoint         │
│ instead of real API calls. Zero token           │
│ consumption but cannot detect quota/rate        │
│ limit issues.                                   │
└─────────────────────────────────────────────────┘
```

### 开关开启状态
```
┌─────────────────────────────────────────────────┐
│ Use lightweight test (zero token cost)    [ON]  │
│ Test channels using /v1/models endpoint         │
│ instead of real API calls. Zero token           │
│ consumption but cannot detect quota/rate        │
│ limit issues.                                   │
└─────────────────────────────────────────────────┘

┌────────────────────────────────────────────────┐
│ ℹ️  Lightweight Test Mode                      │
│                                                 │
│ ✓ Zero token consumption                       │
│ ✓ Fast response (typically <100ms)             │
│ ✓ Detects: connectivity, API key validity,     │
│   response time                                 │
│                                                 │
│ ✗ Cannot detect: quota exhausted, rate         │
│   limits, actual inference capability          │
└────────────────────────────────────────────────┘
```

---

## 🔄 API 数据结构

### 请求格式
```json
{
  "monitor_setting": {
    "auto_test_channel_enabled": true,
    "auto_test_channel_minutes": 5.0,
    "channel_test_mode": "scheduled_all",
    "channel_test_concurrency": 4,
    "use_lightweight_test": true
  }
}
```

### 响应格式
```json
{
  "success": true,
  "message": "Settings updated successfully",
  "data": {
    "monitor_setting": {
      "auto_test_channel_enabled": true,
      "auto_test_channel_minutes": 5.0,
      "channel_test_mode": "scheduled_all",
      "channel_test_concurrency": 4,
      "use_lightweight_test": true
    }
  }
}
```

---

## ✅ 测试清单

### 功能测试
- [ ] 开关可以正常切换
- [ ] 定期测试关闭时，轻量级测试开关被禁用
- [ ] 开启轻量级测试后显示蓝色说明卡片
- [ ] 测试间隔的说明文本根据轻量级测试状态动态显示
- [ ] 保存设置后配置正确存储

### 国际化测试
- [ ] 英文界面显示正确
- [ ] 中文界面显示正确
- [ ] 所有提示文本都已翻译

### 样式测试
- [ ] 浅色主题显示正常
- [ ] 深色主题显示正常
- [ ] 移动端响应式布局正常
- [ ] 说明卡片颜色和图标正确显示

---

## 📝 注意事项

1. **开关联动**：轻量级测试开关应该在定期测试关闭时被禁用
2. **说明文本**：测试间隔的描述应该根据是否启用轻量级测试显示不同的提示
3. **信息卡片**：只在轻量级测试开启时显示蓝色信息卡片
4. **默认值**：`use_lightweight_test` 默认应该是 `false`

---

## 🚀 部署后验证

### 1. 前端验证
```bash
# 打开浏览器控制台，检查表单数据
console.log(form.getValues())

# 应该看到
{
  monitor_setting: {
    use_lightweight_test: true
  }
}
```

### 2. 后端验证
```bash
# 查看系统日志
tail -f logs/new-api.log | grep "lightweight"

# 应该看到类似：
# [INFO] Using lightweight channel test mode
# [INFO] Testing channel 1 with /v1/models endpoint
```

### 3. 数据库验证
```sql
-- 检查配置是否保存
SELECT * FROM options WHERE `key` = 'monitor_setting';

-- 应该看到 JSON 包含：
-- {"use_lightweight_test": true}
```

---

## 📚 相关文档

- [后端实现文档](./LIGHTWEIGHT_TEST_USAGE.md)
- [技术方案文档](./ZERO_COST_HEALTH_CHECK.md)

---

**前端开发完成后，记得通知后端开发者进行联调测试！** 🎉
