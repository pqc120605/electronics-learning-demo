import { TechnicalPanes } from '../components/TechnicalPanes'
import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react'
import { SpiceProbeMap } from '../components/spice/SpiceProbeMap'
import { formatEngineering, parseSpiceTopology, probeValue } from '../simulation/spiceProbes'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useProductRoute } from '../lib/useProductRoute'
import { readCalculatorSpiceHandoff, type CalculatorSpiceHandoff } from '../lib/calculatorSpice'
import { compileKicadXmlNetlist, type KicadSpiceImportResult } from '../lib/kicadSpiceImport'
import { clearWorkspaceSpiceHandoff, readWorkspaceSpiceHandoff, storeWorkspaceSpiceObservation, type WorkspaceSpiceAnalysisResult, type WorkspaceSpiceHandoff } from '../lib/workspaceSpice'
import { getBrowserStorage } from '../lib/workspaceStorage'
import { createSimulationRunId, isCurrentSimulationRun } from '../lib/workspaceSimulationSession'
import { inspectSpiceNetlist, type SpiceNetlistInspection } from '../simulation/spiceNetlist'
import { KicadPcbSpiceImport } from '../components/spice/KicadPcbSpiceImport'
import { AnalysisPicker } from '../components/spice/AnalysisPicker'
import { AccuracyTable } from '../components/spice/AccuracyTable'
import { NetlistFixes } from '../components/spice/NetlistFixes'
import { SpiceGuidedPractice } from '../components/spice/SpiceGuidedPractice'
import { findSpicePractice, spicePractices, type SpicePractice } from '../simulation/spicePractice'
import { formatAxisDeltaSymbol, measureAnalogCursors } from '../lib/waveformMeasure'
import { signalWindow } from '../lib/signalWindow'
import { spiceLedReferenceR1 } from '../simulation/spiceLedReferenceR1'
import './SpiceWorkbenchPage.css'

type SpiceSeries = { name: string; type: string; values: number[] }
type SpiceResult = { analysis: string; dataType: 'real' | 'complex'; numPoints: number; displayedPoints: number; series: SpiceSeries[]; warnings: string[]; netlist?: string; guide?: { id: string; caseIndex: number; probe: string } }
type SpiceWorkerMessage =
  | { type: 'progress'; runId: string; stage: 'loading' | 'initializing' | 'solving'; message: string }
  | { type: 'result'; runId: string; analysis: string; dataType: 'real' | 'complex'; numPoints: number; displayedPoints: number; series: SpiceSeries[]; warnings: string[] }
  | { type: 'error'; runId: string; message: string }
type RunState = 'idle' | 'running' | 'complete' | 'error'
const WORKER_TIMEOUT_MS = 30_000

function guidedCaseIndex(practice: SpicePractice | undefined, raw: string | null): number {
  if (!practice) return -1
  const index = raw !== null && /^[1-9]\d*$/.test(raw) ? Number(raw) - 1 : 0
  return Number.isSafeInteger(index) && index < practice.variants.length ? index : 0
}

const examples = [
  {
    id: 'divider',
    name: 'Bộ chia áp · DC',
    description: 'Nguồn 5 V và hai điện trở bằng nhau. Thử dự đoán điện áp ở giữa.',
    netlist: `Voltage divider · two equal resistors
V1 IN 0 DC 5
R1 IN OUT 1k
R2 OUT 0 1k
.op
.end`,
  },
  {
    id: 'rc',
    name: 'Đáp ứng RC · quá độ',
    description: 'Quan sát điện áp tụ khi đầu vào chuyển mức.',
    netlist: `RC step response · 1kΩ and 10µF
V1 IN 0 PULSE(0 5 0 1us 1us 5ms 10ms)
R1 IN OUT 1k
C1 OUT 0 10u
.tran 10us 50ms
.end`,
  },
  {
    id: 'led',
    name: 'Diode chung và điện trở · ví dụ cũ',
    description: 'Ví dụ dùng diode lý tưởng hóa, chưa phải model của một mã LED đã đo. Điện áp thuận tính được có thể khác LED thật; không dùng kết quả để chọn linh kiện. Máy tính LED dùng điện áp thuận do bạn nhập từ datasheet.',
    netlist: `LED with series resistor · idealized model
V1 VIN 0 DC 5
R1 VIN ANODE 330
D1 ANODE 0 DLED
.model DLED D(IS=1e-14 N=2)
.op
.end`,
  },
  spiceLedReferenceR1,
] as const

function compact(value: number, digits = 4): string {
  if (!Number.isFinite(value)) return '—'
  return new Intl.NumberFormat('vi-VN', { useGrouping: false, maximumFractionDigits: digits }).format(value)
}

function DividerPractice({ result, running, prediction, run, showResults }: { result?: SpiceResult; running: boolean; prediction: number | null; run: (prediction: number) => void; showResults: () => void }) {
  const [input, setInput] = useState('')
  const trimmed = input.trim()
  const expected = /^\d+(?:[.,]\d+)?$/.test(trimmed) ? Number(trimmed.replace(',', '.')) : Number.NaN
  const canRun = Number.isFinite(expected) && expected >= 0 && expected <= 5 && !running
  const voltage = result?.analysis === 'op' && result.dataType === 'real' && result.netlist === examples[0].netlist
    ? probeValue(result.series, 'v(out)', 0)
    : undefined
  return <section className="spice-divider-practice" aria-labelledby="spice-divider-title">
    <h3 id="spice-divider-title">Đo điện áp bộ chia</h3>
    <p>Điện áp từ nút OUT ở giữa R1–R2 về GND là bao nhiêu?</p>
    <form onSubmit={event => {
      event.preventDefault()
      if (canRun) run(expected)
    }}>
      <label htmlFor="spice-divider-guess">Dự đoán V(OUT), đơn vị V</label>
      <div className="spice-divider-actions">
        <input id="spice-divider-guess" type="text" inputMode="decimal" placeholder="0–5" maxLength={16} value={input} onChange={event => setInput(event.target.value)} />
        <button type="submit" disabled={!canRun}>Ghi dự đoán và chạy</button>
      </div>
    </form>
    <div role="status" aria-live="polite">
      {voltage !== undefined && prediction !== null && <>
        <p><strong>Ngspice · V(OUT) = {compact(voltage)} V</strong></p>
        <p>Dự đoán {compact(prediction)} V · Chênh lệch {compact(Math.abs(voltage - prediction))} V.</p>
        <p>R1 và R2 bằng nhau nên mỗi điện trở nhận một nửa điện áp nguồn trong mạch này. Chọn nút OUT trên <a href="#spice-results-heading" onClick={event => { event.preventDefault(); showResults() }}>sơ đồ kết quả</a> để xem điểm đo.</p>
      </>}
      {running && prediction !== null && <p>Đang kiểm dự đoán {compact(prediction)} V bằng ngspice.</p>}
    </div>
  </section>
}

function downloadCsv(result: SpiceResult) {
  const header = result.series.map(series => series.name).join(',')
  const rows = Array.from({ length: result.displayedPoints }, (_, index) => result.series.map(series => String(series.values[index] ?? '')).join(','))
  const blob = new Blob([`${header}\n${rows.join('\n')}`], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = 'mach-mo-spice-results.csv'
  anchor.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 0)
}

const spiceUnits: Record<string, string> = { time: 's', frequency: 'Hz', voltage: 'V', current: 'A' }
const spiceUnit = (type: string) => spiceUnits[type] ?? ''

function SpicePlot({ x, y, comparison, complex, cursors, zoom, position }: { x: SpiceSeries; y: SpiceSeries; comparison?: SpiceSeries; complex: boolean; cursors: [number, number]; zoom: number; position: number }) {
  const signals = comparison ? [y, comparison] : [y]
  const points = Math.min(x.values.length, ...signals.map(signal => signal.values.length))
  if (points < 2) return <p className="spice-plot-note">Phép phân tích có một điểm; xem giá trị trong bảng kết quả.</p>
  const { start, end } = signalWindow(points, zoom, position)
  const xValues = x.values.slice(start, end)
  const values = signals.map(signal => signal.values.slice(start, end))
  const xMin = Math.min(...xValues)
  const xMax = Math.max(...xValues)
  const yMin = Math.min(...values.flat())
  const yMax = Math.max(...values.flat())
  const width = 720
  const height = 240
  const pad = { left: 48, right: 16, top: 14, bottom: 34 }
  const innerW = width - pad.left - pad.right
  const innerH = height - pad.top - pad.bottom
  const xSpan = xMax - xMin || 1
  const ySpan = yMax - yMin || 1
  const xAt = (value: number) => pad.left + ((value - xMin) / xSpan) * innerW
  const yAt = (value: number) => pad.top + innerH - ((value - yMin) / ySpan) * innerH
  const label = `${signals.map(signal => signal.name).join(' và ')} theo ${x.name}${complex ? ' · độ lớn AC' : ''}`

  return <figure className="spice-plot">
    <figcaption>{label}</figcaption>
    <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`Đồ thị ${label}; trục ngang ${x.name}, trục dọc ${y.name}`}>
      {[0, 1, 2, 3].map(line => { const yPos = pad.top + (innerH * line / 3); return <line key={line} x1={pad.left} x2={width - pad.right} y1={yPos} y2={yPos} className="spice-grid-line" /> })}
      <line x1={pad.left} x2={pad.left} y1={pad.top} y2={height - pad.bottom} className="spice-axis-line" />
      <line x1={pad.left} x2={width - pad.right} y1={height - pad.bottom} y2={height - pad.bottom} className="spice-axis-line" />
      {signals.map((signal, channel) => <path key={signal.name} d={xValues.map((value, index) => `${index ? 'L' : 'M'}${xAt(value).toFixed(2)},${yAt(values[channel][index]).toFixed(2)}`).join(' ')} className={`spice-plot-line${channel === 1 ? ' spice-plot-compare' : ''}`} data-spice-series={signal.name} />)}
      {cursors.map((index, cursor) => index >= start && index < end && <g key={cursor} aria-hidden="true"><line x1={xAt(x.values[index])} x2={xAt(x.values[index])} y1={pad.top} y2={height - pad.bottom} className="spice-plot-cursor"/><text x={xAt(x.values[index])} y={pad.top - 2} className="spice-axis-label">{cursor === 0 ? 'A' : 'B'}</text></g>)}
      <text x={pad.left} y={height - 9} className="spice-axis-label">{formatEngineering(xMin, spiceUnit(x.type))}</text>
      <text x={width - pad.right} y={height - 9} textAnchor="end" className="spice-axis-label">{formatEngineering(xMax, spiceUnit(x.type))}</text>
      <text x={pad.left - 8} y={pad.top + 5} textAnchor="end" className="spice-axis-label">{formatEngineering(yMax, spiceUnit(y.type))}</text>
      <text x={pad.left - 8} y={height - pad.bottom} textAnchor="end" className="spice-axis-label">{formatEngineering(yMin, spiceUnit(y.type))}</text>
    </svg>
  </figure>
}

function Results({ result, onDownload }: { result: SpiceResult; onDownload: () => void }) {
  const x = result.series.find(series => series.type === 'time' || series.type === 'frequency')
  const candidates = result.series.filter(series => series !== x)
  const defaultSeries = candidates.find(series => result.guide?.probe === series.name.toLowerCase())
    ?? candidates.find(series => series.type === 'voltage') ?? candidates[0]
  const seriesSignature = candidates.map(series => `${series.name}:${series.type}`).join('|')
  const [selectedSeriesName, setSelectedSeriesName] = useState(defaultSeries?.name ?? '')
  const selected = candidates.find(series => series.name === selectedSeriesName) ?? defaultSeries
  const [comparisonName, setComparisonName] = useState('')
  const compatible = candidates.filter(series => series !== selected && series.type === selected?.type)
  const comparison = compatible.find(series => series.name === comparisonName)
  const indices = [...new Set([0, Math.floor((result.displayedPoints - 1) / 2), Math.max(0, result.displayedPoints - 1)])]
  const topology = useMemo(() => result.netlist ? parseSpiceTopology(result.netlist) : undefined, [result.netlist])
  const notices = useMemo(() => result.netlist ? inspectSpiceNetlist(result.netlist).notices : [], [result.netlist])
  const denseTopology = Boolean(topology && (topology.nodes.length > 7 || topology.elements.length > 12))
  const lastIndex = Math.max(0, result.displayedPoints - 1)
  const largeIdealCurrent = result.series.some(series => series.type === 'current' && series.values.some(value => Number.isFinite(value) && Math.abs(value) > 10))
  const [cursorIndex, setCursorIndex] = useState(lastIndex)
  const cursorX = x?.values[Math.min(cursorIndex, lastIndex)]
  const selectedUnit = selected?.type === 'current' ? 'A' : selected?.type === 'voltage' ? 'V' : ''
  const [cursorA, setCursorA] = useState(0)
  const [zoom, setZoom] = useState(1)
  const [position, setPosition] = useState(0)

  const defaultSeriesName = defaultSeries?.name ?? ''
  useEffect(() => { setSelectedSeriesName(defaultSeriesName) }, [seriesSignature, defaultSeriesName])
  useEffect(() => { setCursorIndex(lastIndex); setCursorA(0); setZoom(1); setPosition(0); setComparisonName('') }, [lastIndex, seriesSignature])

  return <section className="spice-results" aria-labelledby="spice-results-heading">
    <div className="spice-results-heading"><div><p>KẾT QUẢ · NGSPICE WASM</p><h2 id="spice-results-heading" tabIndex={-1}>Mô phỏng hoàn tất</h2></div><button type="button" onClick={onDownload}>Tải CSV</button></div>
    <p className="spice-result-meta">Phân tích {result.analysis.toUpperCase()} · {result.numPoints.toLocaleString('vi-VN')} điểm solver · hiển thị {result.displayedPoints.toLocaleString('vi-VN')} điểm để giữ giao diện nhẹ.</p>
    {largeIdealCurrent && <p className="spice-netlist-help" role="note">Mô hình cho dòng lớn hơn 10 A. Nguồn và linh kiện lý tưởng có thể cho dòng rất lớn khi điện trở gần bằng 0; kết quả không mô tả giới hạn dòng, nhiệt hoặc khả năng chịu tải của phần cứng thật. Kiểm tra lại đơn vị và model trước khi áp dụng.</p>}
    {notices.length > 0 && <div className="spice-connection-notice" role="alert"><strong>Kết quả chưa đáng tin: mạch chưa kín</strong>{notices.map(notice => <p key={notice}>{notice}</p>)}</div>}
    {result.warnings.length > 0 && <details className="spice-warnings"><summary>{result.warnings.length} thông báo từ engine</summary><ul>{result.warnings.map((warning, index) => <li key={`${warning}-${index}`}>{warning}</li>)}</ul></details>}
        <div className="tw-spice-viz" data-dense={denseTopology ? 'true' : undefined}>
  {topology && topology.elements.length > 0 && <SpiceProbeMap topology={topology} series={result.series} index={Math.min(cursorIndex, lastIndex)} magnitudeOnly={result.dataType === 'complex'} selectedProbe={selected?.name ?? ''} onSelectProbe={name => { if (candidates.some(item => item.name === name)) setSelectedSeriesName(name) }} />}
      {x && selected && <SpicePlot x={x} y={selected} comparison={comparison} complex={result.dataType === 'complex'} cursors={[cursorA, Math.min(cursorIndex, lastIndex)]} zoom={zoom} position={position} />}
    </div>
    {x && selected && lastIndex > 0 && <fieldset className="spice-chart-controls">
      <legend>Đồ thị SPICE · Con trỏ A/B</legend>
      <label>Con trỏ A <input type="range" min={0} max={lastIndex} value={cursorA} onChange={event => setCursorA(event.target.valueAsNumber)} /></label>
      <label>Con trỏ B <input type="range" min={0} max={lastIndex} value={Math.min(cursorIndex, lastIndex)} onChange={event => setCursorIndex(event.target.valueAsNumber)} /></label>
      <div className="spice-chart-deltas" aria-label="Chênh lệch A/B">{(comparison ? [selected, comparison] : [selected]).map(series => {
        const result = measureAnalogCursors(x.values.map((time, index) => ({ time, value: series.values[index] })), cursorA, Math.min(cursorIndex, lastIndex), spiceUnit(x.type), spiceUnit(series.type))
        return result && <output key={series.name}>{series.name} · {formatAxisDeltaSymbol(x.type)} {formatEngineering(result.deltaTime, result.timeUnit)} · {series.type === 'voltage' ? 'ΔV' : series.type === 'current' ? 'ΔI' : 'Δ'} {formatEngineering(result.deltaValue, result.valueUnit)}</output>
      })}</div>
      {compatible.length > 0 && <label>Kênh so sánh cùng đơn vị<select value={comparison?.name ?? ''} onChange={event => setComparisonName(event.target.value)}><option value="">Một kênh</option>{compatible.map(series => <option key={series.name} value={series.name}>{series.name}</option>)}</select></label>}
      <label>Thu phóng đồ thị<select value={zoom} onChange={event => setZoom(Number(event.target.value))}>{[1,2,4,8].map(value => <option key={value} value={value}>{value}×</option>)}</select></label>
      {zoom > 1 && <label>Vị trí cửa sổ<input type="range" min="0" max="1" step="0.01" value={position} onChange={event => setPosition(event.target.valueAsNumber)} /></label>}
    </fieldset>}
    {x && lastIndex > 0 && <label className="spice-probe-cursor"><span>Thời điểm đo</span><input type="range" min={0} max={lastIndex} value={Math.min(cursorIndex, lastIndex)} onChange={event => setCursorIndex(Number(event.target.value))} aria-label={`Chọn điểm dữ liệu theo ${x.name}`} /><output>{formatEngineering(cursorX, x.type === 'time' ? 's' : x.type === 'frequency' ? 'Hz' : '')}</output></label>}
    {selected && <p className="spice-probe-readout" role="status" aria-live="polite"><span>Probe</span><strong>{selected.name}</strong><span>=</span><strong>{formatEngineering(probeValue(result.series, selected.name.toLowerCase(), Math.min(cursorIndex, lastIndex)), selectedUnit)}</strong>{x && <span>tại {formatEngineering(cursorX, x.type === 'time' ? 's' : x.type === 'frequency' ? 'Hz' : '')}</span>}<span>· số mô phỏng từ ngspice, không phải phép đo thật.</span></p>}
    {x && candidates.length > 1 && <div className="spice-plot-series-picker"><label htmlFor="spice-plot-series">Tín hiệu trên đồ thị</label><select id="spice-plot-series" aria-label="Tín hiệu trên đồ thị" value={selected?.name ?? ''} onChange={event => setSelectedSeriesName(event.target.value)}>{candidates.map(series => <option key={series.name} value={series.name}>{series.name}{series.type !== 'notype' ? ` · ${series.type}` : ''}</option>)}</select></div>}
    {denseTopology && <p className="spice-dense-note">Sơ đồ dày: chọn nút/nhánh hoặc dùng Tab để xem số; bảng bên dưới có đủ kênh.</p>}
    {selected && <details className="tw-note spice-probe-method"><summary>Cách lấy số đo</summary><p>Dòng qua R/C/L/D được lấy từ nguồn 0 V nối tiếp do Mạch Mở chèn.</p></details>}
    {!x && <p className="spice-plot-note">Kết quả điểm làm việc/đường quét được trình bày dưới dạng bảng dữ liệu.</p>}
    <div className="spice-table-wrap" role="region" aria-label="Bảng mẫu kết quả mô phỏng" tabIndex={0}>
      <table><caption>Một số điểm lấy từ dữ liệu hiển thị</caption><thead><tr>{result.series.map(series => <th key={series.name} scope="col">{series.name}{series.type !== 'notype' ? ` · ${series.type}` : ''}</th>)}</tr></thead>
        <tbody>{indices.map(index => <tr key={index}>{result.series.map(series => <td key={series.name}>{compact(series.values[index] ?? Number.NaN)}</td>)}</tr>)}</tbody>
      </table>
    </div>
  </section>
}

export function SpiceWorkbenchPage() {
  const productRoute = useProductRoute()
  const location = useLocation()
  const navigate = useNavigate()
  const routeState = location.state as { calculatorSpice?: unknown } | null
  const initialHandoff = readCalculatorSpiceHandoff(routeState?.calculatorSpice, location.search)
  const params = new URLSearchParams(location.search)
  const workspaceSpiceId = params.get('workspaceSpice')
  const initialPractice = workspaceSpiceId ? undefined : findSpicePractice(params.get('lab'))
  const initialCaseIndex = guidedCaseIndex(initialPractice, params.get('case'))
  const initialVariant = initialPractice?.variants[initialCaseIndex]
  const initialWorkspaceHandoff = readWorkspaceSpiceHandoff(getBrowserStorage('sessionStorage'), workspaceSpiceId)
  const [handoff, setHandoff] = useState<CalculatorSpiceHandoff | undefined>(initialHandoff)
  const [workspaceHandoff, setWorkspaceHandoff] = useState<WorkspaceSpiceHandoff | undefined>(initialWorkspaceHandoff)
  const [netlist, setNetlist] = useState<string>(initialHandoff?.netlist ?? initialWorkspaceHandoff?.netlist ?? initialVariant?.netlist ?? examples[1].netlist)
  const [result, setResult] = useState<SpiceResult>()
  const [runState, setRunState] = useState<RunState>('idle')
  const [pane, setPane] = useState('netlist')
  const [runProgress, setRunProgress] = useState('')
  const [error, setError] = useState('')
  const [workspaceResultSaved, setWorkspaceResultSaved] = useState(false)
  const [workspaceResultMessage, setWorkspaceResultMessage] = useState('')
  const [selectedExample, setSelectedExample] = useState<string>(initialHandoff || initialWorkspaceHandoff ? 'custom' : initialPractice?.id ?? examples[1].id)
  const [practicePrediction, setPracticePrediction] = useState<number | null>(null)
  const practice = findSpicePractice(selectedExample)
  // One physical circuit can intentionally have multiple distinct lesson probes.
  // The case index is independent of circuit text, and is shareable in the URL.
  const [variantIndex, setVariantIndex] = useState(initialHandoff || initialWorkspaceHandoff ? -1 : initialCaseIndex)
  const internalRouteRef = useRef<string | undefined>(undefined)
  const [kicadFileName, setKicadFileName] = useState('')
  const [kicadSource, setKicadSource] = useState('')
  const [kicadExclusions, setKicadExclusions] = useState<string[]>([])
  const [kicadMessage, setKicadMessage] = useState('')
  const workerRef = useRef<Worker | null>(null)
  const timeoutRef = useRef<number | undefined>(undefined)
  const currentRunIdRef = useRef('')
  const workspaceReturnUrl = workspaceHandoff ? new URL(workspaceHandoff.returnTo, window.location.origin) : null
  if (workspaceReturnUrl) {
    workspaceReturnUrl.searchParams.delete('workspaceSpiceResult')
    if (workspaceResultSaved && workspaceSpiceId) workspaceReturnUrl.searchParams.set('workspaceSpiceResult', workspaceSpiceId)
  }
  const inspection: SpiceNetlistInspection = useMemo(() => inspectSpiceNetlist(netlist), [netlist])
  const kicadResult: KicadSpiceImportResult | undefined = useMemo(
    () => kicadSource ? compileKicadXmlNetlist(kicadSource, kicadExclusions) : undefined,
    [kicadSource, kicadExclusions],
  )
  const kicadReviewRefs = kicadResult ? [...new Set([
    ...kicadExclusions, ...(kicadResult.ok ? [] : kicadResult.unsupportedRefs ?? []),
  ])].sort((a, b) => a.localeCompare(b, 'en', { numeric: true })) : []
  const cancelWorker = useCallback(() => {
    currentRunIdRef.current = ''
    if (timeoutRef.current !== undefined) window.clearTimeout(timeoutRef.current)
    timeoutRef.current = undefined
    workerRef.current?.terminate()
    workerRef.current = null
  }, [])

  const resetSimulation = useCallback(() => {
    cancelWorker()
    setRunProgress('')
    setRunState('idle')
    setResult(undefined)
    setError('')
    setWorkspaceResultSaved(false)
    setWorkspaceResultMessage('')
    setPracticePrediction(null)
  }, [cancelWorker])

  useEffect(() => {
    const writtenHere = internalRouteRef.current
    internalRouteRef.current = undefined
    if (writtenHere !== undefined && writtenHere === location.pathname + location.search + location.hash) return
    const routeHandoff = readCalculatorSpiceHandoff((location.state as { calculatorSpice?: unknown } | null)?.calculatorSpice, location.search)
    const routeParams = new URLSearchParams(location.search)
    const id = routeParams.get('workspaceSpice')
    const workspaceRouteHandoff = readWorkspaceSpiceHandoff(getBrowserStorage('sessionStorage'), id)
    if (!routeHandoff && !workspaceRouteHandoff) {
      setHandoff(undefined)
      setWorkspaceHandoff(undefined)
      if (id) {
        resetSimulation()
        setError('Bản chuyển mạch từ workspace không còn hợp lệ hoặc đã hết hạn. Đang dùng ví dụ SPICE; quay lại workspace để tạo bản mới.')
        setRunState('error')
        setSelectedExample(examples[1].id)
        setVariantIndex(-1)
        setNetlist(examples[1].netlist)
      } else {
        const nextPractice = findSpicePractice(routeParams.get('lab'))
        if (nextPractice) {
          const index = guidedCaseIndex(nextPractice, routeParams.get('case'))
          resetSimulation()
          setSelectedExample(nextPractice.id)
          setVariantIndex(index)
          setNetlist(nextPractice.variants[index].netlist)
        }
      }
      return
    }
    resetSimulation()
    setHandoff(routeHandoff)
    setWorkspaceHandoff(workspaceRouteHandoff)
    setNetlist(routeHandoff?.netlist ?? workspaceRouteHandoff?.netlist ?? examples[1].netlist)
    setSelectedExample('custom')
    setVariantIndex(-1)
  }, [location.key, location.state, location.pathname, location.search, location.hash, resetSimulation])

  useEffect(() => cancelWorker, [cancelWorker])

  function stopSimulation() {
    cancelWorker()
    setRunProgress('')
    setRunState('idle')
    setError('Đã dừng mô phỏng.')
  }

  function updateWorkspaceAnalysis(result: WorkspaceSpiceAnalysisResult) {
    if (!result.ok) return
    resetSimulation()
    setNetlist(result.netlist)
  }

  function syncEditorRoute(guide?: { id: string; caseIndex: number }) {
    const searchParams = new URLSearchParams(location.search)
    const id = searchParams.get('workspaceSpice')
    const fromHandoff = Boolean(handoff || workspaceHandoff || searchParams.has('calculatorSpice') || id)
    if (workspaceHandoff && id) clearWorkspaceSpiceHandoff(getBrowserStorage('sessionStorage'), id)
    setHandoff(undefined)
    setWorkspaceHandoff(undefined)
    for (const key of ['calculatorSpice', 'workspaceSpice', 'lab', 'case']) searchParams.delete(key)
    if (guide) {
      searchParams.set('lab', guide.id)
      searchParams.set('case', String(guide.caseIndex + 1))
    }
    const query = searchParams.toString()
    const search = query ? '?' + query : ''
    if (search === location.search && !fromHandoff) return
    internalRouteRef.current = location.pathname + search + location.hash
    void navigate({ pathname: location.pathname, search, hash: location.hash }, { replace: true, state: fromHandoff ? null : location.state })
  }

  function changePracticeCase(index: number) {
    const variant = practice?.variants[index]
    if (!practice || !variant) return
    resetSimulation()
    setVariantIndex(index)
    setNetlist(variant.netlist)
    syncEditorRoute({ id: practice.id, caseIndex: index })
  }

  function runSimulation(prediction: number | null = null) {
    resetSimulation()
    if (inspection.errors.length) {
      setPane('netlist')
      setError(inspection.errors.join(' '))
      setRunState('error')
      setResult(undefined)
      return
    }
    const runId = createSimulationRunId()
    currentRunIdRef.current = runId
    setPracticePrediction(prediction)
    setResult(undefined)
    setError('')
    setWorkspaceResultSaved(false)
    setWorkspaceResultMessage('')
    setRunState('running')
    setRunProgress('Đang khởi chạy worker…')

    let worker: Worker
    try {
      worker = new Worker(new URL('../simulation/spice.worker.ts', import.meta.url), { type: 'module' })
    } catch {
      currentRunIdRef.current = ''
      setError('Trình duyệt không tạo được Web Worker cho SPICE.')
      setRunState('error')
      return
    }
    workerRef.current = worker
    timeoutRef.current = window.setTimeout(() => {
      if (!isCurrentSimulationRun(runId, currentRunIdRef.current)) return
      cancelWorker()
      setRunState('error')
      setError('Đã dừng vì solver vượt quá giới hạn 30 giây. Hãy giảm số linh kiện hoặc độ dài phân tích, rồi thử lại.')
    }, WORKER_TIMEOUT_MS)
    worker.onmessage = (event: MessageEvent<SpiceWorkerMessage>) => {
      if (!isCurrentSimulationRun(event.data.runId, currentRunIdRef.current)) return
      if (event.data.type === 'progress') {
        setRunProgress(event.data.message)
        return
      }
      cancelWorker()
      setRunProgress('')
      if (event.data.type === 'error') {
        setRunState('error')
        setError(event.data.message)
      } else {
        const guideVariant = practice?.variants[variantIndex]
        setResult({ ...event.data, netlist, guide: practice && guideVariant
          ? { id: practice.id, caseIndex: variantIndex, probe: (guideVariant.measure ?? practice.measure).signal } : undefined })
        setRunState('complete')
        if (prediction === null) setPane('results')
        if (workspaceHandoff?.workspaceFingerprint && workspaceSpiceId) {
          const fingerprint = workspaceHandoff.workspaceFingerprint
          const saved = storeWorkspaceSpiceObservation(getBrowserStorage('sessionStorage'), {
            handoffId: workspaceSpiceId,
            workspaceFingerprint: fingerprint,
            createdAt: Date.now(),
            analysis: event.data.analysis,
            dataType: event.data.dataType,
            numPoints: event.data.numPoints,
            displayedPoints: event.data.displayedPoints,
            series: event.data.series,
            warnings: event.data.warnings,
          })
          setWorkspaceResultSaved(saved)
          setWorkspaceResultMessage(saved
            ? 'Kết quả đã lưu trong phiên tab, gắn với đúng revision workspace và sẽ hết hạn sau 30 phút.'
            : 'Không thể chuyển kết quả sang workspace (hết quota hoặc dữ liệu vượt 1 MiB). Kết quả vẫn còn ở trang SPICE; bạn có thể tải CSV.')
        }
      }
    }
    worker.onerror = () => {
      if (!isCurrentSimulationRun(runId, currentRunIdRef.current)) return
      cancelWorker()
      setRunProgress('')
      setRunState('error')
      setError('Worker SPICE gặp lỗi khi nạp solver. Hãy tải lại trang rồi thử lại.')
    }
    worker.postMessage({ type: 'run', runId, netlist })
  }

  function selectExample(id: string) {
    const nextPractice = findSpicePractice(id)
    const nextNetlist = examples.find(item => item.id === id)?.netlist ?? nextPractice?.variants[0].netlist
    if (!nextNetlist && id !== 'custom') return
    resetSimulation()
    setSelectedExample(id)
    setVariantIndex(nextPractice ? 0 : -1)
    if (nextNetlist) setNetlist(nextNetlist)
    syncEditorRoute(nextPractice ? { id, caseIndex: 0 } : undefined)
  }

  async function readKicadFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0]
    event.currentTarget.value = ''
    if (!file) return
    if (file.size > 1_000_000) {
      setKicadSource('')
      setKicadFileName('')
      setKicadMessage('Tệp netlist vượt giới hạn 1 MB; chưa thay đổi netlist đang soạn.')
      return
    }
    try {
      const source = await file.text()
      setKicadSource(source)
      setKicadFileName(file.name)
      setKicadExclusions([])
      setKicadMessage('Đã đọc XML. Xem danh sách phần tử và giả định trước khi đưa phần tương đương vào editor.')
    } catch {
      setKicadSource('')
      setKicadFileName('')
      setKicadMessage('Không đọc được tệp; netlist đang soạn được giữ nguyên.')
    }
  }

  function applyKicadNetlist() {
    if (!kicadResult?.ok) return
    resetSimulation()
    syncEditorRoute()
    setNetlist(kicadResult.netlist)
    setSelectedExample('custom')
    setVariantIndex(-1)
    setKicadMessage('Đã đưa mạch tương đương từng phần vào editor. Đọc kỹ giả định và node nguồn trước khi chạy.')
  }

  function applyPcbKicadNetlist(importedNetlist: string) {
    resetSimulation()
    syncEditorRoute()
    setNetlist(importedNetlist)
    setSelectedExample('custom')
    setVariantIndex(-1)
  }

  function dismissWorkspaceResultTransfer() {
    setWorkspaceResultSaved(false)
    setWorkspaceResultMessage('Kết quả SPICE vẫn nằm ở trang này; đã tắt đường chuyển kết quả về workspace.')
  }

  function showResults() {
    setPane('results')
    requestAnimationFrame(() => document.getElementById('spice-results-heading')?.focus())
  }

  return <article className="spice-workbench-page technical-workbench mm-fit tw-workspace tw-spice">
    <header className="tw-title">
      <h1>Mô phỏng SPICE</h1><p>Ngspice WASM · xử lý netlist và số liệu cục bộ</p>
      {workspaceReturnUrl
        ? <Link to={productRoute(workspaceReturnUrl.pathname + workspaceReturnUrl.search + workspaceReturnUrl.hash)}>Quay lại workspace ↗</Link>
        : <Link to={productRoute('/build')}>Quay lại phòng thử <span aria-hidden="true">↗</span></Link>}
    </header>
    <div className="tw-tools" role="group" aria-label="Mẫu mạch và điều khiển SPICE">
        <label className="spice-example-label" htmlFor="spice-example">Bắt đầu từ ví dụ</label>
        <select id="spice-example" value={selectedExample} onChange={event => { selectExample(event.target.value); setPane('netlist') }}>
          {examples.map(example => <option key={example.id} value={example.id}>{example.name}</option>)}
          <optgroup label="Bài thực hành analog">
            {spicePractices.map(activity => <option key={activity.id} value={activity.id}>{activity.name}</option>)}
          </optgroup>
          <option value="custom">Netlist tùy chỉnh</option>
        </select>
        <div className="spice-run-actions"><button className="spice-run-button tw-main-action" type="button" onClick={() => runSimulation()} disabled={runState === 'running'}>Chạy SPICE</button>{runState === 'running' && <button type="button" onClick={stopSimulation}>Dừng solver</button>}<span role="status" aria-live="polite">{runState === 'running' ? runProgress : runState === 'complete' ? 'Mô phỏng hoàn tất.' : ''}</span></div>
    </div>
    <TechnicalPanes active={pane} onActive={setPane} panes={[
      { id: 'netlist', label: 'Netlist & bài đo', content: <div className="spice-editor-card">
        <div className="spice-card-heading"><div><p>NETLIST · NGSPICE</p><h2>Thiết lập mạch</h2></div><span>tối đa 16 kB</span></div>
        {handoff && selectedExample === 'custom' && <aside className="spice-calculator-handoff" aria-labelledby="spice-handoff-title"><div><strong id="spice-handoff-title">Netlist tương đương · {handoff.title}</strong><p>{handoff.assumption}</p><small>Đây là mạch tương đương theo giả định nêu trên; không chuyển dây canvas và không xác minh board thật.</small></div><Link to={productRoute(handoff.calculator === 'ldr-divider' ? handoff.returnTo ?? '/build?lesson=analog-ldr&guided=1' : '/tools/electronics-calculators')}>{handoff.calculator === 'ldr-divider' ? 'Quay lại bài LDR ↗' : 'Quay lại bộ tính ↗'}</Link></aside>}
        {workspaceHandoff && workspaceReturnUrl && selectedExample === 'custom' && <aside className="spice-calculator-handoff" aria-labelledby="workspace-spice-handoff-title"><div><strong id="workspace-spice-handoff-title">Mạch tương đương từ workspace · {workspaceHandoff.title}</strong><ul>{workspaceHandoff.assumptions.map((assumption, index) => <li key={`${index}-${assumption}`}>{assumption}</li>)}</ul>{workspaceHandoff.ignoredUnwiredParts.length > 0 && <p>Không đưa vào netlist vì chưa nối dây: {workspaceHandoff.ignoredUnwiredParts.length} linh kiện chưa nối dây; xem lại danh sách trong workspace.</p>}<small>Chỉ mô phỏng phần tử analog có model. Firmware, GPIO, board power circuitry và đường đồng PCB không được chuyển hoặc chạy trong SPICE.</small></div></aside>}
        {workspaceHandoff && selectedExample === 'custom' && <AnalysisPicker key={workspaceSpiceId ?? workspaceHandoff.createdAt} netlist={workspaceHandoff.netlist} onNetlistChange={updateWorkspaceAnalysis} />}
        {selectedExample === 'divider' && netlist === examples[0].netlist && <DividerPractice result={result} running={runState === 'running'} prediction={practicePrediction} run={runSimulation} showResults={showResults} />}
        {practice && variantIndex >= 0 && <SpiceGuidedPractice key={practice.id} practice={practice} variantIndex={variantIndex} prediction={practicePrediction}
          result={result} running={runState === 'running'} run={runSimulation} changeVariant={changePracticeCase} showResults={showResults} />}
        <label className="spice-netlist-label" htmlFor="spice-netlist">Netlist SPICE</label>
        <textarea id="spice-netlist" spellCheck={false} autoCapitalize="off" autoCorrect="off" value={netlist} aria-invalid={runState === 'error' && inspection.errors.length > 0 ? true : undefined} aria-describedby={runState === 'error' && inspection.errors.length ? 'spice-netlist-help spice-netlist-error' : 'spice-netlist-help'} onChange={event => { resetSimulation(); syncEditorRoute(); setNetlist(event.target.value); setSelectedExample('custom'); setVariantIndex(-1) }} />
        <NetlistFixes netlist={netlist} onApply={next => { resetSimulation(); syncEditorRoute(); setNetlist(next); setSelectedExample('custom'); setVariantIndex(-1) }} />
        <details className="tw-note" id="spice-netlist-help">
          <summary>Cú pháp được hỗ trợ</summary>
          <p>R, C, L, V, I, diode, BJT và MOSFET; phân tích .op, .tran, .ac, .dc. Diode/BJT/MOSFET cần khai báo .model. Lần đầu tải WASM khoảng 6,1 MB; có thể dừng solver bất cứ lúc nào.</p>
        </details>
        <AccuracyTable />
        {runState === 'error' && error && <p className="spice-error" id="spice-netlist-error" role="alert">{error}</p>}
        {runState === 'idle' && error && <p className="spice-stop-note" role="status">{error}</p>}
        <p className="spice-budget">{inspection.elementCount} linh kiện · giới hạn phân tích {inspection.maxAnalysisPoints.toLocaleString('vi-VN')} điểm · tự ngắt sau 30 giây.</p>
        {selectedExample === spiceLedReferenceR1.id && <details className="tw-note"><summary>Nguồn tham chiếu LED đỏ</summary><p>Đối chiếu một điểm DC tại 25 °C, không phải model hãng.</p><a href={spiceLedReferenceR1.sourceUrl} target="_blank" rel="noreferrer">Datasheet WP7113ID · Kingbright V.14A, trang 2</a></details>}
        {variantIndex < 0 && selectedExample !== 'divider' && <p className="spice-example-description">{examples.find(item => item.id === selectedExample)?.description ?? (handoff ? 'Netlist theo trị số vừa tính.' : workspaceHandoff ? 'Mạch tương đương từ workspace.' : 'Netlist tùy chỉnh.')}</p>}
        <details className="tw-note"><summary>Nhập netlist KiCad từ schematic hoặc PCB</summary>
        <section className="spice-kicad-import" aria-labelledby="spice-kicad-title">
          <div><p className="spice-kicad-kicker">TỪ SCHEMATIC CAD</p><h3 id="spice-kicad-title">Nhập netlist XML từ KiCad Eeschema</h3><p>Trình nhập chỉ ánh xạ R, C, L và nguồn V DC có trị số cố định; IC, MCU, diode, mạch tích hợp và phần tử khác cần bị loại trừ rõ ràng hoặc được tự dựng model trong netlist.</p></div>
          <label className="spice-kicad-file-label">Chọn netlist KiCad XML<input type="file" accept=".xml,application/xml,text/xml" onChange={event => void readKicadFile(event)} /></label>
          {kicadFileName && <p className="spice-kicad-filename">Tệp: <strong>{kicadFileName}</strong></p>}
          {kicadReviewRefs.length > 0 && <fieldset className="spice-kicad-exclusions"><legend>Chọn phần tử không mô phỏng</legend>{kicadReviewRefs.map(ref => <label key={ref}><input type="checkbox" checked={kicadExclusions.includes(ref)} onChange={event => {
            const checked = event.currentTarget.checked
            setKicadExclusions(current => checked ? [...new Set([...current, ref])] : current.filter(item => item !== ref))
            setKicadMessage('Đã đổi phần loại trừ. Netlist trong editor chưa thay đổi.')
          }} /> Loại {ref} khỏi mạch tương đương</label>)}</fieldset>}
          {kicadResult?.ok && <div className="spice-kicad-preview" role="status"><strong>Netlist từng phần sẵn sàng · {kicadResult.excludedRefs.length} phần tử bị loại</strong><ul>{kicadResult.assumptions.map((item, index) => <li key={`${index}-${item}`}>{item}</li>)}</ul></div>}
          {kicadResult && !kicadResult.ok && <p className="spice-kicad-error" role="alert">{kicadResult.issues.join(' ')}</p>}
          {kicadMessage && <p className="spice-kicad-status" role="status">{kicadMessage}</p>}
          <button className="spice-kicad-apply" type="button" disabled={!kicadResult?.ok} onClick={applyKicadNetlist}>Dùng netlist tương đương trong editor</button>
          <small>Không nhập project trực tiếp và không lấy đường đồng làm model điện. Xuất XML từ Eeschema trước; phần tử bị loại được xem như ranh giới hở. Luồng PCB bên dưới sẽ dùng IPC-D-356 cùng schematic XML để kiểm tra liên kết pad/net.</small>
        </section>
        <KicadPcbSpiceImport onApply={applyPcbKicadNetlist} />
        </details>
    <p className="spice-netlist-help">Mô phỏng mạch analog, không chạy firmware MCU hoặc xác minh phần cứng.</p>
    <details className="tw-note"><summary>Phạm vi và giới hạn</summary>
      <p>Ngspice dùng model đã khai báo; không tự chuyển board/breadboard thành netlist. Không hỗ trợ .include, .control, truy cập file hoặc mọi model/vendor. Kết quả phụ thuộc model, điều kiện đầu và hội tụ; đối chiếu datasheet và đo kiểm trước khi dùng phần cứng.</p>
    </details>
      </div> },
      { id: 'results', label: 'Kết quả & con trỏ đo', content:
      <div className="spice-output-card">
        {workspaceHandoff && workspaceResultMessage && <p className="spice-workspace-return-status" role="status">{workspaceResultMessage}{workspaceResultSaved && <button type="button" onClick={dismissWorkspaceResultTransfer}>Hủy chuyển kết quả</button>}</p>}

        {result ? <Results result={result} onDownload={() => downloadCsv(result)} /> : <div className="spice-empty-results" role="status"><span aria-hidden="true">∿</span><h2>{runState === 'running' ? 'Đang tính mạch' : 'Kết quả sẽ hiện ở đây'}</h2><p>Chạy một ví dụ để xem điểm làm việc hoặc đồ thị thời gian/tần số. Có thể dừng solver bất cứ lúc nào.</p></div>}
      </div>
      },
    ]}/>
  </article>
}
