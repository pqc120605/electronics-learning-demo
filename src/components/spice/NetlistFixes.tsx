import { useMemo, useState } from 'react'
import { suggestSpiceFixes } from '../../simulation/spiceFixes'

/** Shows each mistake with its line, the reason and the corrected line. Nothing changes until the learner applies it. */
export function NetlistFixes({ netlist, onApply }: { netlist: string; onApply: (netlist: string) => void }) {
  const fixes = useMemo(() => suggestSpiceFixes(netlist), [netlist])
  const [last, setLast] = useState<{ before: string; after: string }>()
  const undo = last && last.after === netlist ? last : undefined
  if (!fixes.length && !undo) return null
  return <section className="spice-fixes" aria-label="Gợi ý sửa netlist">
    {fixes.length > 0 && <><h3>Gợi ý sửa ({fixes.length})</h3>
      <ul>{fixes.map(fix => <li key={fix.id}>
        <strong>{fix.line ? `Dòng ${fix.line}. ` : ''}{fix.title}</strong>
        <p>{fix.why}</p>
        <pre aria-label="Xem trước thay đổi"><del>{fix.before}</del>{'\n'}<ins>{fix.after}</ins></pre>
        {fix.meaning === 'choice' && <p><b>Thay đổi này có thể đổi kết quả mạch.</b></p>}
        <button type="button" onClick={() => { setLast({ before: netlist, after: fix.source }); onApply(fix.source) }}>Áp dụng<span className="sr-only">: {fix.title}</span></button>
      </li>)}</ul></>}
    {undo && <p role="status">Đã sửa netlist. <button type="button" onClick={() => { onApply(undo.before); setLast(undefined) }}>Hoàn tác</button></p>}
  </section>
}
