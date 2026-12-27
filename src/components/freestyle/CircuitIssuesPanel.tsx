import type { CircuitIssue } from '../../lib/freestyle/circuitIssues'

const tone = { error: 'Lỗi', warn: 'Cảnh báo', todo: 'Chưa xong' } as const

/** Wiring problems with the fix for each. "Chỉ trên mạch" marks the pins on the drawing. */
export function CircuitIssuesPanel({ issues, open, onOpenChange, onLocate }: {
  issues: CircuitIssue[]; open: boolean; onOpenChange: (open: boolean) => void; onLocate: (endpoint: string) => void
}) {
  if (!issues.length || !open) return null
  return <section className="bench-issues" id="bench-issues" aria-label="Cần sửa" onKeyDown={event => { if (event.key === 'Escape') onOpenChange(false) }}>
    <header><h3>Cần sửa ({issues.length})</h3><button type="button" className="freestyle-button" onClick={() => onOpenChange(false)}>Đóng</button></header>
    <ul>{issues.map(issue => <li key={issue.id} data-severity={issue.severity}>
      <p><span className="bench-issue-tone">{tone[issue.severity]}</span> <strong>{issue.title}</strong></p>
      <p>{issue.detail}</p>
      <p><b>Cách sửa:</b> {issue.fix}</p>
      {issue.endpoints.length > 0 && <button type="button" className="freestyle-button" onClick={() => onLocate(issue.endpoints[0])}>Chỉ trên mạch</button>}
    </li>)}</ul>
  </section>
}

/** One line that is always present, so its text can change without moving the circuit. */
export function BenchNextStep({ text, count, open, action, onCancelWire, onToggleIssues }: {
  text: string; count: number; open: boolean; action?: { label: string; run: () => void }; onCancelWire?: () => void; onToggleIssues: () => void
}) {
  return <div className="bench-next">
    <p role="status" title={text}><b>Việc tiếp theo:</b> {text}</p>
    {!onCancelWire && action && <button type="button" className="freestyle-button" onClick={action.run}>{action.label}</button>}
    {onCancelWire ? <button type="button" className="freestyle-button" onClick={onCancelWire}>Hủy nối</button>
      : count > 0 && <button type="button" className="freestyle-button" aria-expanded={open} aria-controls="bench-issues" onClick={onToggleIssues}>Cần sửa ({count})</button>}
  </div>
}
