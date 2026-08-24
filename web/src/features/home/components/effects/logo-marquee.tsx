// FoxAPI 实际支持的模型供应商（基于数据库 models 表）
const PROVIDERS: [string, string][] = [
  ['OpenAI', '#10a37f'],        // gpt-5.5, gpt-5.4, gpt-image-2
  ['Claude', '#d97757'],        // claude-opus-4.7, claude-sonnet-4.6
  ['Gemini', '#4285f4'],        // gemini-3.5-flash, gemini-2.5-pro
  ['通义千问', '#7b5cff'],       // qwen3.7-max, qwen3.6-plus
  ['豆包', '#19c0c9'],          // doubao-seed-2.0-pro
  ['GLM/智谱', '#3859ff'],      // glm-5.1, glm-5
  ['Grok', '#9aa0aa'],          // grok-4
  ['Kimi', '#6a5cff'],          // kimi-k2.6
  ['MiniMax', '#f25c54'],       // MiniMax-M2.7
]

interface RowProps {
  items: [string, string][]
  reverse?: boolean
}

function Row(props: RowProps) {
  return (
    <div className='marquee-row' data-reverse={props.reverse ? '' : undefined}>
      {[...props.items, ...props.items].map(([n, c], i) => (
        <span className='logo-chip' key={`${n}-${i}`}>
          <span className='ld' style={{ background: c, color: c }} />
          {n}
        </span>
      ))}
    </div>
  )
}

interface LogoMarqueeProps {
  className?: string
}

export function LogoMarquee(props: LogoMarqueeProps) {
  // 两行都显示全部模型，但第二行从中间开始，视觉对称
  const mid = Math.ceil(PROVIDERS.length / 2)
  const row1 = PROVIDERS
  const row2 = [...PROVIDERS.slice(mid), ...PROVIDERS.slice(0, mid)]

  return (
    <div className={`logowall ${props.className || ''}`}>
      <p className='ll'>
        已接入 <b>{PROVIDERS.length}+</b> 主流模型 —— 统一一个接口，随意切换
      </p>
      <div className='marquee' aria-hidden>
        <Row items={row1} />
        <Row items={row2} reverse />
      </div>
    </div>
  )
}
