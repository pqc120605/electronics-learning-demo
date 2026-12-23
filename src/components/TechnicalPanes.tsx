import { useState, type ReactNode } from 'react'
import { WorkbenchTabs } from './WorkbenchTabs'
import './TechnicalWorkspace.css'

type Pane = { id: string; label: string; content: ReactNode; mobile?: boolean }

/**
 * Wide: simultaneous named regions. Narrow: switch between the same mounted
 * contents so that editor, worker, graph cursor and fixture state continue.
 */
export function TechnicalPanes({ panes, initial, active: shown, onActive }: {
  panes: readonly Pane[]; initial?: string; active?: string; onActive?: (id: string) => void
}) {
  const [local, setLocal] = useState(initial ?? panes[0]?.id ?? '')
  const active = shown ?? local
  return <div className="tw-deck">
    <div className="tw-switch"><WorkbenchTabs label="Ngăn làm việc" value={active}
      options={panes.filter(pane => pane.mobile !== false).map(({ id, label }) => ({ id, label }))} onChange={onActive ?? setLocal}/></div>
    <div className="tw-panes">
      {panes.map(({ id, label, content, mobile }) => <section key={id} className="tw-pane"
        data-pane={id} data-mobile={mobile !== false} data-active={active === id} aria-label={label} tabIndex={0}>{content}</section>)}
    </div>
  </div>
}
