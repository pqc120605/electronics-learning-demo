import { accuracyCases, logicCases } from '../../data/accuracyCases'
import results from '../../data/accuracyResults.json'

const measured: Record<string, number> = results.measured
const show = (value: number, unit: string) => unit === 'A' ? `${(value * 1000).toLocaleString('vi-VN', { maximumFractionDigits: 3 })} mA` : `${value.toLocaleString('vi-VN', { maximumFractionDigits: 4 })} ${unit}`
const error = (actual: number, expected: number) => expected ? `${(Math.abs(actual - expected) / Math.abs(expected) * 100).toLocaleString('vi-VN', { maximumFractionDigits: 3 })}%` : show(Math.abs(actual), '')

/** Hand formula beside the measured answer. The numbers come from the automated check, not from this page. */
export function AccuracyTable() {
  return <details className="tw-note spice-accuracy">
    <summary>Độ chính xác đã đối chiếu · {accuracyCases.length + logicCases.length} bài</summary>
    <p>Mỗi bài so kết quả mô phỏng với công thức tính tay. Bảng này chỉ nói về đúng các mạch bên dưới, với linh kiện lý tưởng. Nó không chứng minh mọi mạch đều đúng và không thay phép đo thật.</p>
    <div className="spice-accuracy-scroll" tabIndex={0} role="region" aria-label="Bảng đối chiếu độ chính xác">
      <table><thead><tr><th scope="col">Bài</th><th scope="col">Công thức</th><th scope="col">Tính tay</th><th scope="col">Mô phỏng</th><th scope="col">Lệch</th><th scope="col">Cho phép</th><th scope="col">Giới hạn</th></tr></thead>
        <tbody>{[...accuracyCases, ...logicCases].map(item => <tr key={item.id}>
          <th scope="row">{item.title}</th><td>{item.formula}</td><td>{show(item.expected, item.unit)}</td><td>{show(measured[item.id], item.unit)}</td>
          <td>{error(measured[item.id], item.expected)}</td><td>{(item.tolerance * 100).toLocaleString('vi-VN')}%</td><td>{item.limit}</td>
        </tr>)}</tbody></table>
    </div>
    <p>Bộ giải tương tự: {results.engine} (ngspice). Năm bài cuối dùng trình chạy sketch trên web.</p>
  </details>
}
