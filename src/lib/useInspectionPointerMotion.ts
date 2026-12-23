import { useLayoutEffect, useRef } from 'react'

/** Transient pointer intent only; each consumer owns its state and listener. */
export function useInspectionPointerMotion() {
  const motion = useRef<{ x: number; y: number; moved: boolean } | undefined>(undefined)
  useLayoutEffect(() => {
    const track = (event: globalThis.PointerEvent) => {
      if (event.pointerType === 'touch') return
      const previous = motion.current
      motion.current = { x: event.clientX, y: event.clientY,
        moved: !previous || previous.x !== event.clientX || previous.y !== event.clientY }
    }
    // Native first entry may have movementX/Y=0. Capture precedes React handlers;
    // unchanged client coordinates distinguish layout/scroll from actual motion.
    document.addEventListener('pointermove', track, true)
    return () => document.removeEventListener('pointermove', track, true)
  }, [])
  return motion
}
