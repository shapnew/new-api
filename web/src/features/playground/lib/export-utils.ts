import type { Message } from '../types'

/** 从消息中提取 markdown 表格并转为 CSV */
function extractTablesFromMessages(messages: Message[]): string[] {
  const tables: string[] = []
  for (const msg of messages) {
    if (msg.from !== 'assistant') continue
    const content = msg.versions[msg.versions.length - 1]?.content
    if (typeof content !== 'string') continue
    // 匹配 markdown 表格：以 | 开头的连续行
    const tableRegex = /(\|.+\|[\r\n]+\|[-| :]+\|[\r\n](?:\|.+\|[\r\n]*)+)/g
    let match
    while ((match = tableRegex.exec(content)) !== null) {
      tables.push(match[0])
    }
  }
  return tables
}

/** markdown 表格转 CSV 字符串 */
function markdownTableToCsv(mdTable: string): string {
  const lines = mdTable.trim().split('\n').filter((line) => !line.match(/^\|[-| :]+\|$/))
  return lines.map((line) =>
    line.split('|').slice(1, -1).map((cell) => cell.trim()).join(',')
  ).join('\n')
}

/** 下载字符串为文件 */
function downloadFile(content: string, filename: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}

/** 导出对话为 Markdown 文件 */
export function exportAsMarkdown(messages: Message[]) {
  const lines: string[] = ['# Playground Conversation', '']
  for (const msg of messages) {
    const content = msg.versions[msg.versions.length - 1]?.content
    if (typeof content !== 'string') continue
    const role = msg.from === 'user' ? '## User' : '## Assistant'
    lines.push(role, '', content, '')
  }
  const ts = new Date().toISOString().slice(0, 19).replace(/[:.]/g, '-')
  downloadFile(lines.join('\n'), `playground-${ts}.md`, 'text/markdown')
}

/** 导出对话中的表格为 CSV */
export function exportAsCsv(messages: Message[]) {
  const tables = extractTablesFromMessages(messages)
  if (tables.length === 0) {
    throw new Error('No tables found in conversation')
  }
  const csv = tables.map((t, i) => `--- Table ${i + 1} ---\n${markdownTableToCsv(t)}`).join('\n\n')
  const ts = new Date().toISOString().slice(0, 19).replace(/[:.]/g, '-')
  downloadFile(csv, `playground-tables-${ts}.csv`, 'text/csv')
}

/** 导出对话为 JSON（结构化数据） */
export function exportAsJson(messages: Message[]) {
  const data = messages.map((msg) => ({
    role: msg.from,
    content: msg.versions[msg.versions.length - 1]?.content ?? '',
    timestamp: msg.createdAt,
  }))
  const ts = new Date().toISOString().slice(0, 19).replace(/[:.]/g, '-')
  downloadFile(JSON.stringify(data, null, 2), `playground-${ts}.json`, 'application/json')
}

/** 检查消息中是否有 markdown 表格 */
export function hasTables(messages: Message[]): boolean {
  return extractTablesFromMessages(messages).length > 0
}
