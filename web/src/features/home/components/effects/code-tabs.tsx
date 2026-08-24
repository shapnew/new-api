import { useState } from 'react'

const SNIP: Record<string, string> = {
  curl: `curl https://foxapi.chat/v1/chat/completions \\
  -H "Authorization: Bearer $FOXAPI_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{
    "model": "gpt-4o",
    "messages": [{"role": "user", "content": "你好,FoxAPI!"}]
  }'`,
  python: `from openai import OpenAI

client = OpenAI(
    base_url="https://foxapi.chat/v1",  # 只改这一行
    api_key="sk-fox-************",
)

resp = client.chat.completions.create(
    model="claude-3-5-sonnet",
    messages=[{"role": "user", "content": "你好,FoxAPI!"}],
)
print(resp.choices[0].message.content)`,
  node: `import OpenAI from "openai";

const client = new OpenAI({
  baseURL: "https://foxapi.chat/v1",  // 只改这一行
  apiKey: process.env.FOXAPI_KEY,
});

const resp = await client.chat.completions.create({
  model: "gemini-2.0-flash",
  messages: [{ role: "user", content: "你好,FoxAPI!" }],
});
console.log(resp.choices[0].message.content);`,
  go: `package main

import (
    "context"
    "fmt"
    openai "github.com/sashabaranov/go-openai"
)

func main() {
    cfg := openai.DefaultConfig("sk-fox-************")
    cfg.BaseURL = "https://foxapi.chat/v1" // 只改这一行
    client := openai.NewClientWithConfig(cfg)
    resp, _ := client.CreateChatCompletion(context.Background(),
        openai.ChatCompletionRequest{
            Model:    "deepseek-chat",
            Messages: []openai.ChatCompletionMessage{{Role: "user", Content: "你好,FoxAPI!"}},
        })
    fmt.Println(resp.Choices[0].Message.Content)
}`,
}

const TABS = [
  ['curl', 'cURL'],
  ['python', 'Python'],
  ['node', 'Node.js'],
  ['go', 'Go'],
] as const

interface CodeTabsProps {
  className?: string
}

export function CodeTabs(props: CodeTabsProps) {
  const [cur, setCur] = useState<string>('curl')
  const [copied, setCopied] = useState(false)

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(SNIP[cur])
    } catch {
      const ta = document.createElement('textarea')
      ta.value = SNIP[cur]
      ta.style.position = 'fixed'
      ta.style.top = '-9999px'
      document.body.appendChild(ta)
      ta.select()
      try {
        document.execCommand('copy')
      } catch {
        /* noop */
      }
      document.body.removeChild(ta)
    }
    setCopied(true)
    setTimeout(() => setCopied(false), 1400)
  }

  const lines = SNIP[cur].split('\n').map((line, i) => {
    const t = line.trim()
    const cls =
      /foxapi\.com\/v1/.test(line)
        ? 'code-hl'
        : t.startsWith('#') || t.startsWith('//')
          ? 'code-cm'
          : undefined
    return (
      <div key={i} className={cls}>
        {line || '\u00A0'}
      </div>
    )
  })

  return (
    <div className={`code-card ${props.className || ''}`}>
      <div className='code-tabs'>
        {TABS.map(([id, label]) => (
          <button
            key={id}
            className={`code-tab${cur === id ? ' on' : ''}`}
            onClick={() => setCur(id)}
          >
            {label}
          </button>
        ))}
        <button className='code-cp' onClick={copy}>
          {copied ? '✓ 已复制' : '📋 复制'}
        </button>
      </div>
      <pre>
        <code>{lines}</code>
      </pre>
    </div>
  )
}
