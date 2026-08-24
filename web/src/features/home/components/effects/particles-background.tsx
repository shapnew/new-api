import { useEffect, useRef } from 'react'
import { useTheme } from '@/context/theme-provider'

interface ParticlesBackgroundProps {
  className?: string
}

export function ParticlesBackground(props: ParticlesBackgroundProps) {
  const ref = useRef<HTMLCanvasElement>(null)
  const { resolvedTheme } = useTheme()

  useEffect(() => {
    const cv = ref.current
    if (!cv) return
    const ctx = cv.getContext('2d')
    if (!ctx) return

    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const mouse = { x: -9999, y: -9999 }
    let w = 0, h = 0, raf = 0
    let pts: { x: number; y: number; vx: number; vy: number; r: number }[] = []
    let dot = '150,170,255', line = '130,150,250'
    const LINK = 112 * dpr, MLINK = 160 * dpr

    const colors = () => {
      const s = getComputedStyle(cv)
      dot = s.getPropertyValue('--pt-dot').trim() || dot
      line = s.getPropertyValue('--pt-line').trim() || line
    }

    const resize = () => {
      const r = cv.getBoundingClientRect()
      w = cv.width = Math.max(1, Math.round(r.width * dpr))
      h = cv.height = Math.max(1, Math.round(r.height * dpr))
    }

    const init = () => {
      const n = Math.max(24, Math.min(74, Math.floor((w / dpr) * (h / dpr) / 16000)))
      pts = Array.from({ length: n }, () => ({
        x: Math.random() * w,
        y: Math.random() * h,
        vx: (Math.random() - 0.5) * 0.18 * dpr,
        vy: (Math.random() - 0.5) * 0.18 * dpr,
        r: (Math.random() * 1.5 + 0.6) * dpr,
      }))
    }

    const edges = (stroke: number) => {
      for (let i = 0; i < pts.length; i++) {
        for (let j = i + 1; j < pts.length; j++) {
          const a = pts[i], b = pts[j]
          const d = Math.hypot(a.x - b.x, a.y - b.y)
          if (d < LINK) {
            ctx.strokeStyle = `rgba(${line},${((1 - d / LINK) * stroke).toFixed(3)})`
            ctx.lineWidth = dpr
            ctx.beginPath()
            ctx.moveTo(a.x, a.y)
            ctx.lineTo(b.x, b.y)
            ctx.stroke()
          }
        }
      }
    }

    const drawDots = (alpha: number) => {
      for (const p of pts) {
        ctx.fillStyle = `rgba(${dot},${alpha})`
        ctx.beginPath()
        ctx.arc(p.x, p.y, p.r, 0, 7)
        ctx.fill()
      }
    }

    const step = () => {
      ctx.clearRect(0, 0, w, h)
      for (const p of pts) {
        p.x += p.vx
        p.y += p.vy
        if (p.x < 0 || p.x > w) p.vx *= -1
        if (p.y < 0 || p.y > h) p.vy *= -1
      }
      edges(0.5)
      if (mouse.x > -9000) {
        for (const a of pts) {
          const md = Math.hypot(a.x - mouse.x, a.y - mouse.y)
          if (md < MLINK) {
            ctx.strokeStyle = `rgba(167,139,250,${((1 - md / MLINK) * 0.6).toFixed(3)})`
            ctx.lineWidth = dpr
            ctx.beginPath()
            ctx.moveTo(a.x, a.y)
            ctx.lineTo(mouse.x, mouse.y)
            ctx.stroke()
          }
        }
      }
      drawDots(0.6)
      raf = requestAnimationFrame(step)
    }

    const drawStatic = () => {
      ctx.clearRect(0, 0, w, h)
      edges(0.4)
      drawDots(0.5)
    }

    const start = () => {
      colors()
      resize()
      init()
      cancelAnimationFrame(raf)
      reduce ? drawStatic() : step()
    }

    const parent = cv.parentElement
    const onMove = (e: MouseEvent) => {
      const r = cv.getBoundingClientRect()
      mouse.x = (e.clientX - r.left) * dpr
      mouse.y = (e.clientY - r.top) * dpr
    }
    const onLeave = () => {
      mouse.x = -9999
      mouse.y = -9999
    }

    window.addEventListener('resize', start)
    if (!reduce && parent) {
      parent.addEventListener('mousemove', onMove)
      parent.addEventListener('mouseleave', onLeave)
    }
    start()

    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('resize', start)
      if (parent) {
        parent.removeEventListener('mousemove', onMove)
        parent.removeEventListener('mouseleave', onLeave)
      }
    }
  }, [resolvedTheme])

  return (
    <canvas
      ref={ref}
      aria-hidden
      className={props.className}
      style={{
        position: 'absolute',
        inset: 0,
        width: '100%',
        height: '100%',
        pointerEvents: 'none',
        zIndex: 0,
      }}
    />
  )
}
