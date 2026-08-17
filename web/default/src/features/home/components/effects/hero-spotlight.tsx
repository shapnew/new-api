import { useRef } from 'react'

interface HeroSpotlightProps {
  className?: string
}

export function HeroSpotlight(props: HeroSpotlightProps) {
  const ref = useRef<HTMLDivElement>(null)

  const onMove = (e: React.MouseEvent) => {
    const el = ref.current
    if (!el) return
    const r = el.getBoundingClientRect()
    el.style.setProperty('--mx', `${e.clientX - r.left}px`)
    el.style.setProperty('--my', `${e.clientY - r.top}px`)
  }

  return (
    <div
      ref={ref}
      aria-hidden
      onMouseMove={onMove}
      className={props.className}
      style={{
        position: 'absolute',
        inset: 0,
        zIndex: 0,
        pointerEvents: 'none',
        background:
          'radial-gradient(420px circle at var(--mx, 50%) var(--my, 30%), rgba(124,108,240,.16), transparent 60%)',
        transition: 'background .12s',
      }}
    />
  )
}
