import { useMemo, useState } from 'react'
import { searchBenchNets, type BenchNet } from '../../lib/freestyle/benchNets'

/** The circuit as a list of joined points. Picking one lights the same points on the drawing. */
export function NetListPanel({ nets, selectedKey, showLevels, onPick }: {
  nets: readonly BenchNet[]; selectedKey?: string; showLevels: boolean; onPick: (endpointKey: string) => void
}) {
  const [query, setQuery] = useState('')
  const shown = useMemo(() => searchBenchNets(nets, query), [nets, query])
  if (!nets.length) return <div className="net-list"><p>Chưa có điểm nào nối với nhau. Nối dây để thấy danh sách.</p></div>
  return <div className="net-list">
    <label>Tìm chân, linh kiện hoặc dây<input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="led1, GND, w3" /></label>
    <p role="status">{shown.length} / {nets.length} nút nối</p>
    <table aria-label="Các nút nối trong mạch"><thead><tr><th scope="col">Nút</th><th scope="col">Chân nối chung</th><th scope="col">Dây</th>{showLevels && <th scope="col">Mức logic</th>}</tr></thead>
      <tbody>{shown.map(net => <tr key={net.key} aria-current={net.key === selectedKey || undefined}>
        <th scope="row">{net.name}</th>
        <td>{net.points.length ? net.points.map(point => <button type="button" className="freestyle-button" key={point.key} onClick={() => onPick(point.key)}>{point.label}</button>) : 'Chỉ có dây, chưa có chân'}</td>
        <td>{net.wireIds.join(', ') || 'chung dải breadboard'}</td>
        {showLevels && <td>{net.level ?? 'chưa rõ'}</td>}
      </tr>)}</tbody></table>
  </div>
}
