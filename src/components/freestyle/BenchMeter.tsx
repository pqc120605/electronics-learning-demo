import { useMemo, useState } from 'react'
import { componentRegistry } from '../../data/componentRegistry'
import type { CircuitDocV2 } from '../../lib/circuitDocV2'
import type { CircuitNetIndexV2 } from '../../lib/circuitNetsV2'
import { readBenchMeter } from '../../lib/freestyle/benchMeter'
import type { CircuitEvaluation } from '../../lib/freestyle/freestyleCircuit'

type Point = { key: string; label: string }

/** Pins worth probing: every part pin, but only the board pins that are supplies or already wired. */
function probePoints(doc: CircuitDocV2, boardPinLabel: (pinId: string) => string): Point[] {
  const wired = new Set(doc.wires.flatMap(wire => [wire.from, wire.to]).flatMap(end => end.kind === 'pin' ? [`${end.partId}:${end.pinId}`] : []))
  return doc.parts.flatMap(part => {
    if (part.type === 'board') {
      const ids = new Set(['gnd', 'vcc', 'v5', ...[...wired].filter(key => key.startsWith(part.id + ':')).map(key => key.slice(part.id.length + 1))])
      return [...ids].map(id => ({ key: `${part.id}:${id}`, label: `Board · ${boardPinLabel(id)}` }))
    }
    return (componentRegistry.find(item => item.id === part.type)?.pins ?? []).map(pin => ({ key: `${part.id}:${pin.id}`, label: `${part.id} · ${pin.label}` }))
  })
}

export function BenchMeter({ doc, netIndex, evaluation, logicVolts, running, selected, boardPinLabel }: {
  doc: CircuitDocV2
  netIndex: CircuitNetIndexV2
  evaluation: CircuitEvaluation
  logicVolts: number
  running: boolean
  /** partId:pinId picked on the drawing. */
  selected: string
  boardPinLabel: (pinId: string) => string
}) {
  const points = useMemo(() => probePoints(doc, boardPinLabel), [doc, boardPinLabel])
  const [redKey, setRed] = useState('')
  const [blackKey, setBlack] = useState('')
  const known = (key: string) => points.some(point => point.key === key)
  const red = known(redKey) ? redKey : ''
  const black = known(blackKey) ? blackKey : points.find(point => point.key.endsWith(':gnd'))?.key ?? ''
  const reading = red && black ? readBenchMeter({ doc, netIndex, evaluation, logicVolts, red, black }) : null
  const picked = known(selected) ? selected : ''
  const probe = (name: string, value: string, set: (key: string) => void) => <div className="bench-meter-probe">
    <label>{name}
      <select value={value} onChange={event => set(event.target.value)}>
        <option value="">Chọn điểm đo</option>
        {points.map(point => <option key={point.key} value={point.key}>{point.label}</option>)}
      </select>
    </label>
    {picked && picked !== value && <button type="button" className="freestyle-button" onClick={() => set(picked)}>Dùng chân đang chọn</button>}
  </div>
  return <div className="freestyle-card bench-meter">
    <h3>Đồng hồ đo</h3>
    {!points.length ? <p className="freestyle-empty">Thêm board hoặc linh kiện để có điểm đo.</p> : <>
      <div className="bench-meter-probes">
        {probe('Que đỏ', red, setRed)}
        {probe('Que đen', black, setBlack)}
      </div>
      <div className="bench-meter-result" role="status">
        {!reading ? <p>Chọn điểm cho que đỏ.</p> : <>
          <strong>{reading.connected ? 'Nối thông' : reading.volts === undefined ? 'Chưa đo được' : `${reading.volts.toLocaleString('vi-VN')} V${reading.average ? ' (trung bình)' : ''}`}</strong>
          <p>{reading.detail}{!running && !reading.connected ? ' Chương trình chưa chạy, nên chân board chưa xuất mức.' : ''}</p>
        </>}
      </div>
    </>}
    <p className="freestyle-engine-note">Đo trên mô hình logic, không phải trên mạch thật.</p>
  </div>
}
