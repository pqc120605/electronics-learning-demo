import { useRef } from 'react'

export type WorkbenchTab<K extends string> = { id: K; label: string; controls?: string }

/** Controlled by the tool so changing a panel never replaces its circuit or runtime. */
export function WorkbenchTabs<K extends string>({ label, value, options, onChange, className = '' }: {
  label: string
  value: K
  options: readonly WorkbenchTab<K>[]
  onChange: (value: K) => void
  className?: string
}) {
  const refs = useRef<Array<HTMLButtonElement | null>>([])
  const tablist = options.every(option => !!option.controls)
  return <div className={`workbench-tabs ${className}`} role={tablist ? 'tablist' : 'group'} aria-label={label}>
    {options.map((option, index) => <button key={option.id} ref={node => { refs.current[index] = node }} type="button"
      role={tablist ? 'tab' : undefined} aria-controls={option.controls} aria-selected={tablist ? value === option.id : undefined}
      aria-pressed={tablist ? undefined : value === option.id} tabIndex={tablist && option.id !== value ? -1 : undefined}
      onClick={() => onChange(option.id)} onKeyDown={event => {
        const offset = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0
        if (!offset && event.key !== 'Home' && event.key !== 'End') return
        event.preventDefault()
        const next = event.key === 'Home' ? 0 : event.key === 'End' ? options.length - 1 : (options.length + index + offset) % options.length
        onChange(options[next].id)
        refs.current[next]?.focus()
      }}>{option.label}</button>)}
  </div>
}
