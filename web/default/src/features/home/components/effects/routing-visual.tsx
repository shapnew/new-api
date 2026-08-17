import { useEffect, useRef } from 'react'
import { useTheme } from '@/context/theme-provider'

interface RoutingVisualProps {
  className?: string
}

export function RoutingVisual(props: RoutingVisualProps) {
  const ref = useRef<HTMLCanvasElement>(null)
  const { resolvedTheme } = useTheme()

  useEffect(() => {
    const cv = ref.current
    if (!cv) return
    const ctx = cv.getContext('2d')
    if (!ctx) return

    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let W = 0, H = 0, raf = 0, timer = 0

    const MODELS = ['OpenAI', 'Claude', 'Gemini', 'DeepSeek', '通义千问', 'Llama']
    const COL = ['#60a5fa', '#a78bfa', '#c084fc', '#5b8def', '#7dd3fc', '#b46cf5']

    interface Node {
      x: number
      y: number
      label: string
      col?: string
      flash?: number
      _w?: number
      _h?: number
    }

    let nodes: {
      client: Node
      gw: Node
      models: Node[]
    } = { client: { x: 0, y: 0, label: '' }, gw: { x: 0, y: 0, label: '' }, models: [] }

    let C = {
      link: '150,160,210',
      chipfill: 'rgba(255,255,255,.05)',
      chipbd: 'rgba(255,255,255,.18)',
      text: '#e9ebf2',
      gwfill: 'rgba(124,108,240,.18)',
      gwbd: 'rgba(167,139,250,.7)',
      gwtext: '#fff',
    }

    interface Segment {
      a: Node
      b: Node
      len: number
    }

    interface Packet {
      seg: Segment[]
      d: number
      sp: number
      col: string
      kind: 'req' | 'resp'
      target: Node
    }

    const packets: Packet[] = []

    const readColors = () => {
      const s = getComputedStyle(cv)
      C = {
        link: s.getPropertyValue('--rt-link').trim() || '150,160,210',
        chipfill: s.getPropertyValue('--rt-chipfill').trim() || 'rgba(255,255,255,.05)',
        chipbd: s.getPropertyValue('--rt-chipbd').trim() || 'rgba(255,255,255,.18)',
        text: s.getPropertyValue('--rt-text').trim() || '#e9ebf2',
        gwfill: s.getPropertyValue('--rt-gwfill').trim() || 'rgba(124,108,240,.18)',
        gwbd: s.getPropertyValue('--rt-gwbd').trim() || 'rgba(167,139,250,.7)',
        gwtext: s.getPropertyValue('--rt-gwtext').trim() || '#fff',
      }
    }

    const layout = () => {
      const r = cv.getBoundingClientRect()
      W = cv.width = Math.round(r.width * dpr)
      H = cv.height = Math.round(r.height * dpr)
      nodes.client = { x: W * 0.12, y: H * 0.5, label: '你的应用' }
      nodes.gw = { x: W * 0.46, y: H * 0.5, label: 'FoxAPI' }
      nodes.models = MODELS.map((m, i) => ({
        x: W * 0.86,
        y: H * (0.16 + 0.68 * (i / (MODELS.length - 1))),
        label: m,
        col: COL[i],
        flash: 0,
      }))
    }

    const rr = (x: number, y: number, w: number, h: number, r: number) => {
      ctx.beginPath()
      ctx.moveTo(x + r, y)
      ctx.arcTo(x + w, y, x + w, y + h, r)
      ctx.arcTo(x + w, y + h, x, y + h, r)
      ctx.arcTo(x, y + h, x, y, r)
      ctx.arcTo(x, y, x + w, y, r)
      ctx.closePath()
    }

    const chip = (n: Node, big: boolean, glow: string | null) => {
      const pad = 10 * dpr, fs = (big ? 15 : 12.5) * dpr
      ctx.font = `${big ? 700 : 500} ${fs}px 'Space Grotesk',sans-serif`
      const tw = ctx.measureText(n.label).width
      const w = tw + pad * 2.4, h = (big ? 40 : 32) * dpr
      const x = n.x - w / 2, y = n.y - h / 2
      ctx.save()
      if (glow) {
        ctx.shadowColor = glow
        ctx.shadowBlur = (big ? 28 : 14) * dpr
      }
      rr(x, y, w, h, 9 * dpr)
      ctx.fillStyle = big ? C.gwfill : C.chipfill
      ctx.fill()
      ctx.lineWidth = dpr
      ctx.strokeStyle = big ? C.gwbd : (n.col ? n.col + '66' : C.chipbd)
      ctx.stroke()
      ctx.restore()
      ctx.fillStyle = big ? C.gwtext : C.text
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.font = `${big ? 700 : 500} ${fs}px 'Space Grotesk',sans-serif`
      ctx.fillText(n.label, n.x, n.y)
      n._w = w
      n._h = h
    }

    const link = (a: Node, b: Node, o: number) => {
      ctx.strokeStyle = `rgba(${C.link},${o})`
      ctx.lineWidth = dpr
      ctx.beginPath()
      ctx.moveTo(a.x, a.y)
      ctx.lineTo(b.x, b.y)
      ctx.stroke()
    }

    const build = (pts: Node[]): Segment[] => {
      const s: Segment[] = []
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i], b = pts[i + 1]
        s.push({ a, b, len: Math.hypot(b.x - a.x, b.y - a.y) })
      }
      return s
    }

    const total = (s: Segment[]) => s.reduce((t, x) => t + x.len, 0)

    const posAt = (pk: Packet) => {
      let d = pk.d
      for (const sg of pk.seg) {
        if (d <= sg.len) {
          const t = d / sg.len
          return { x: sg.a.x + (sg.b.x - sg.a.x) * t, y: sg.a.y + (sg.b.y - sg.a.y) * t }
        }
        d -= sg.len
      }
      const last = pk.seg[pk.seg.length - 1]
      return { x: last.b.x, y: last.b.y }
    }

    const spawn = () => {
      const m = nodes.models[Math.floor(Math.random() * nodes.models.length)]
      packets.push({
        seg: build([nodes.client, nodes.gw, m]),
        d: 0,
        sp: (2.6 + Math.random() * 1.2) * dpr,
        col: m.col || '#60a5fa',
        kind: 'req',
        target: m,
      })
    }

    const frame = () => {
      ctx.clearRect(0, 0, W, H)
      // links
      link(nodes.client, nodes.gw, 0.22)
      nodes.models.forEach(m => link(nodes.gw, m, 0.13))
      // packets
      for (let i = packets.length - 1; i >= 0; i--) {
        const pk = packets[i]
        pk.d += pk.sp
        const p = posAt(pk)
        const tot = total(pk.seg)
        // trail
        ctx.save()
        ctx.shadowColor = pk.col
        ctx.shadowBlur = 14 * dpr
        ctx.fillStyle = pk.kind === 'resp' ? '#34d399' : pk.col
        ctx.beginPath()
        ctx.arc(p.x, p.y, 3.2 * dpr, 0, 7)
        ctx.fill()
        ctx.restore()
        // 经过网关：网关脉冲；到达模型：模型闪一下并发回响应
        if (pk.kind === 'req' && pk.d >= tot) {
          pk.target.flash = 1
          packets.splice(i, 1)
          packets.push({
            seg: build([pk.target, nodes.gw, nodes.client]),
            d: 0,
            sp: pk.sp,
            col: '#34d399',
            kind: 'resp',
            target: pk.target,
          })
          continue
        }
        if (pk.kind === 'resp' && pk.d >= tot) {
          packets.splice(i, 1)
          continue
        }
      }
      // model flashes
      nodes.models.forEach(m => {
        if (m.flash && m.flash > 0) {
          ctx.save()
          ctx.globalAlpha = m.flash * 0.5
          ctx.strokeStyle = m.col || '#60a5fa'
          ctx.lineWidth = 2 * dpr
          rr(
            m.x - (m._w || 60) / 2 - 4 * dpr,
            m.y - (m._h || 32) / 2 - 4 * dpr,
            (m._w || 60) + 8 * dpr,
            (m._h || 32) + 8 * dpr,
            11 * dpr
          )
          ctx.stroke()
          ctx.restore()
          m.flash -= 0.04
        }
      })
      // gateway pulse ring
      const t = Date.now() / 1000
      const pr = 1 + Math.sin(t * 2) * 0.12
      ctx.save()
      ctx.globalAlpha = 0.18 + 0.1 * Math.sin(t * 2)
      ctx.strokeStyle = '#a78bfa'
      ctx.lineWidth = 1.5 * dpr
      ctx.beginPath()
      ctx.arc(nodes.gw.x, nodes.gw.y, 38 * dpr * pr, 0, 7)
      ctx.stroke()
      ctx.restore()
      // nodes
      chip(nodes.client, false, null)
      nodes.models.forEach(m => chip(m, false, m.flash && m.flash > 0 ? m.col || null : null))
      chip(nodes.gw, true, '#7c6cf0')
      raf = requestAnimationFrame(frame)
    }

    const staticDraw = () => {
      ctx.clearRect(0, 0, W, H)
      link(nodes.client, nodes.gw, 0.3)
      nodes.models.forEach(m => link(nodes.gw, m, 0.18))
      chip(nodes.client, false, null)
      nodes.models.forEach(m => chip(m, false, null))
      chip(nodes.gw, true, '#7c6cf0')
    }

    const start = () => {
      readColors()
      layout()
      cancelAnimationFrame(raf)
      if (reduce) {
        staticDraw()
        return
      }
      frame()
    }

    window.addEventListener('resize', start)
    start()
    if (!reduce) timer = window.setInterval(spawn, 640)

    return () => {
      cancelAnimationFrame(raf)
      window.clearInterval(timer)
      window.removeEventListener('resize', start)
    }
  }, [resolvedTheme])

  return (
    <canvas
      ref={ref}
      style={{ display: 'block', width: '100%', height: 360 }}
      className={props.className}
    />
  )
}
