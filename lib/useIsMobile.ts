// lib/useIsMobile.ts
// Client hook: true when the viewport is below `breakpoint` (default 768px → md).
// SSR-safe (starts false, corrects on mount). Used to drive mobile layouts in the
// inline-styled dashboard (no Tailwind classes on those components).

import { useState, useEffect } from 'react'

export function useIsMobile(breakpoint = 768): boolean {
  const [isMobile, setIsMobile] = useState(false)
  useEffect(() => {
    const mq = window.matchMedia(`(max-width: ${breakpoint - 1}px)`)
    const update = () => setIsMobile(mq.matches)
    update()
    mq.addEventListener('change', update)
    return () => mq.removeEventListener('change', update)
  }, [breakpoint])
  return isMobile
}
