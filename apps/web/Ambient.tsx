import { memo, useEffect, useRef } from 'react'

type Mode = 'idle' | 'search' | 'monitor'

export default memo(function Ambient({ mode }: { mode: Mode }) {
  const holder = useRef<HTMLDivElement>(null)
  const still = mode === 'monitor'
  useEffect(() => {
    const node = holder.current
    if (!node) return
    const canvas = document.createElement('canvas')
    node.appendChild(canvas)
    let active = true
    let dispose: (() => void) | undefined
    void import('./glass.ts').then(({ mountGlass }) => {
      if (active) dispose = mountGlass(canvas, still)
    }).catch(() => { canvas.style.opacity = '0' })
    return () => { active = false; dispose?.(); canvas.remove() }
  }, [still])
  return <div ref={holder} className="editorial-scene" data-mode={mode} aria-hidden="true"/>
})
