import { memo, useEffect, useRef } from 'react'

export default memo(function Ambient() {
  const holder = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const node = holder.current
    if (!node) return
    const canvas = document.createElement('canvas')
    node.appendChild(canvas)
    let active = true
    let dispose: (() => void) | undefined
    void import('./glass.ts').then(({ mountGlass }) => {
      if (active) dispose = mountGlass(canvas)
    }).catch(() => { canvas.style.opacity = '0' })
    return () => { active = false; dispose?.(); canvas.remove() }
  }, [])
  return <div ref={holder} className="editorial-scene" aria-hidden="true"/>
})
