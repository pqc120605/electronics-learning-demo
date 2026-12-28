import type { BenchState } from '../../lib/freestyle/benchRunState'
import type { CircuitIssue } from '../../lib/freestyle/circuitIssues'

const tone = { error: 'Lỗi', warn: 'Cảnh báo', todo: 'Chưa xong' } as const
export const canLocateIssue = (issue: CircuitIssue) => issue.endpoints.length > 0 || issue.line !== undefined

/** Every problem in the same three parts: what is seen, why, how to fix. */
export function CircuitIssuesPanel({ issues, open, onOpenChange, onLocate }: {
  issues: CircuitIssue[]; open: boolean; onOpenChange: (open: boolean) => void; onLocate: (issue: CircuitIssue) => void
}) {
  if (!issues.length || !open) return null
  return <section className="bench-issues" id="bench-issues" aria-label="Cần sửa" onKeyDown={event => { if (event.key === 'Escape') onOpenChange(false) }}>
    <header><h3>Cần sửa ({issues.length})</h3><button type="button" className="freestyle-button" onClick={() => onOpenChange(false)}>Đóng</button></header>
    <ul>{issues.map(issue => <li key={issue.id} data-severity={issue.severity} data-issue={issue.id.split(':')[0]}>
      <p><span className="bench-issue-tone">{tone[issue.severity]}</span> <b>Thấy gì:</b> <strong>{issue.title}</strong></p>
      <p><b>Vì sao:</b> {issue.detail}</p>
      {issue.fix && <p><b>Cách sửa:</b> {issue.fix}</p>}
      {issue.evidence?.map(item => <p key={item.label} className="bench-issue-evidence">{item.label}: {item.value} · lấy từ {item.source}</p>)}
      {canLocateIssue(issue) && <button type="button" className="freestyle-button" onClick={() => onLocate(issue)}>{issue.line === undefined ? 'Chỉ trên mạch' : 'Chỉ dòng code'}</button>}
    </li>)}</ul>
  </section>
}

/** One line that is always present, so its text can change without moving the circuit. */
export function BenchNextStep({ state, text, count, open, action, onCancelWire, onLocate, onToggleIssues }: {
  state: BenchState; text: string; count: number; open: boolean; action?: { label: string; run: () => void }
  onCancelWire?: () => void; onLocate: (issue: CircuitIssue) => void; onToggleIssues: () => void
}) {
  const cause = state.cause
  return <div className="bench-next" data-state={state.kind} data-tone={state.tone}>
    <span className="bench-state">{state.label}</span>
    <p role="status" title={text}><b>Việc tiếp theo:</b> {text}</p>
    {!onCancelWire && action && <button type="button" className="freestyle-button" onClick={action.run}>{action.label}</button>}
    {!onCancelWire && cause && canLocateIssue(cause) && <button type="button" className="freestyle-button bench-locate" onClick={() => onLocate(cause)}>Chỉ chỗ sai</button>}
    {onCancelWire ? <button type="button" className="freestyle-button" onClick={onCancelWire}>Hủy nối</button>
      : count > 0 && <button type="button" className="freestyle-button" aria-expanded={open} aria-controls="bench-issues" onClick={onToggleIssues}>Cần sửa ({count})</button>}
  </div>
}
