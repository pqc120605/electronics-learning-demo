import { useEffect, useRef, type ReactNode } from 'react'
import './PopoverMenu.css'

/** A summary button with a floating panel. Escape or a click outside closes it, and with closeOnAction so does choosing an action. */
export function PopoverMenu({ label, className = '', closeOnAction = false, children }: { label: ReactNode; className?: string; closeOnAction?: boolean; children: ReactNode }) {
  const ref = useRef<HTMLDetailsElement>(null)
  useEffect(() => {
    const close = (event: PointerEvent) => { if (ref.current?.open && !ref.current.contains(event.target as Node)) ref.current.open = false }
    document.addEventListener('pointerdown', close)
    return () => document.removeEventListener('pointerdown', close)
  }, [])
  return <details ref={ref} className={`popover-menu ${className}`} onKeyDown={event => {
    if (event.key !== 'Escape' || !ref.current?.open) return
    event.stopPropagation()
    ref.current.open = false
    ref.current.querySelector('summary')?.focus()
  }}>
    <summary>{label}</summary>
    <div className="popover-panel" onClickCapture={event => {
      // Close first, so a dialog opened by the action hands focus back to the visible summary.
      if (!closeOnAction || !ref.current || !(event.target as Element).closest('button')) return
      ref.current.open = false
      ref.current.querySelector('summary')?.focus()
    }}>{children}</div>
  </details>
}
