import { TechnicalPanes } from './TechnicalPanes'
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { findMotionModel, motionModels, type Fault, type MotionModel } from '../data/motionSignalModels'
import { partsGallery } from '../data/partsGallery'
import { matchesCatalogSearch } from '../lib/catalogSearch'
import { encodeFreestyleShare } from '../lib/freestyle/freestyleShare'
import { useProductRoute } from '../lib/useProductRoute'
import { compareTrial, formatSpiceDelta, labBoards, observe, replayPotFromSpice, type LabBoard, type Observation, type Settings, type SpiceTrial } from '../simulation/motionSignalLab'
import type { SpiceSeriesLike } from '../simulation/spiceProbes'
import { conceptParts } from '../lib/catalogEvidence'
import { initialLabSession, motionSessionKey, readMotionSession, saveMotionSession } from '../lib/motionLabSession'
import './MotionSignalLab.css'

const KinematicInspector = lazy(() => import('./KinematicInspector'))

// Rounding first keeps a tiny negative angle from printing as “-0”.
const number = (n: number | string) => typeof n === 'string' ? n : (Math.round(n * 1000) / 1000 + 0).toLocaleString('vi-VN', { maximumFractionDigits: 3 })
const boardName = (id: string) => id === 'arduino-uno-r3' ? 'Arduino Uno R3' : 'ESP32 DevKit V1'
const ink = '#181917', accent = '#ffe372'
const rad = (angle: number) => angle * Math.PI / 180

function Wheel({ x, y, r, teeth = 0, angle, offset = 0, secondary = false }: { x: number; y: number; r: number; angle: number; offset?: number; teeth?: number; secondary?: boolean }) {
  // Educational tooth markers centred about the pitch circle, not a manufacturable tooth profile.
  const points = Array.from({ length: 4 * teeth }, (_, i) => {
    const t = 2 * Math.PI * (i - 0.5) / (4 * teeth) + rad(offset)
    const length = r + (i % 4 < 2 ? 1 : -1) * r / teeth
    return length * Math.cos(t) + ',' + length * Math.sin(t)
  }).join(' ')
  return <g transform={'translate(' + x + ' ' + y + ') rotate(' + angle + ')'}>
    {teeth ? <polygon points={points} fill={secondary ? '#fff' : accent} strokeWidth="1.6" /> : <circle r={r} fill={secondary ? '#fff' : accent}/>}
    <circle r={r * 0.76} strokeDasharray="3 5" strokeWidth="1" />
    <line x2={r * 0.86} strokeWidth="4" />
    <circle r={Math.min(7, r * 0.25)} fill="#fff"/>
  </g>
}

function PhysicalView({ model, v, d }: { model: MotionModel; v: Settings; d: Settings }) {
  const id = model.id
  if (id === 'gear' || id === 'belt') {
    const gear = id === 'gear'
    const scale = 84 / Math.max(d.d1, d.d2)
    const a = d.d1 * scale, b = d.d2 * scale
    const x = gear ? 260 - b : 130, y = gear ? 260 + a : 390
    const cos = (a - b) / (y - x), sin = Math.sqrt(1 - cos * cos)
    return <>
      {!gear && [1, -1].map(side => <line key={side} x1={x + a * cos} y1={108 + side * a * sin} x2={y + b * cos} y2={108 + side * b * sin} strokeWidth="5"/>)}
      <Wheel x={x} y={108} r={a} angle={v.angle} teeth={gear ? v.z1 : 0}/>
      <Wheel x={y} y={108} r={b} angle={d.angle} offset={gear && v.z2 % 2 === 0 ? 180 / v.z2 : 0} teeth={gear ? v.z2 : 0} secondary/>
      <text x={x} y="215">{number(v.angle)}°</text><text x={y} y="215">{number(d.angle)}°</text>
    </>
  }
  if (id === 'rack') {
    const r = 62, pitch = 2 * Math.PI * r / v.z1
    const offset = 260 + ((d.x / d.lead * v.z1 + v.z1 / 4) % 1 + .25) * pitch
    return <>
      <rect x="12" y="27" width="496" height="31" rx="3" fill="#fff"/>
      <path d={Array.from({ length: 56 }, (_, i) => 'M' + ((i - 28) * pitch + offset) + ' 57v5h' + (pitch / 2) + 'v-5').join(' ')} />
      <path d={'M' + (35 + 435 * v.angle / 720) + ' 30v24'} strokeWidth="7"/>
      <Wheel x={260} y={123} r={r} angle={v.angle} teeth={v.z1}/>
      <text x="260" y="214">x = {number(d.x)} mm →</text>
    </>
  }
  if (id === 'screw') {
    const x = 135 + 13 * d.x
    return <>
      <Wheel x={55} y={110} r={38} angle={v.angle}/>
      <path d="M100 88H507V132H100ZM100 155H507" fill="#fff" />
      <svg x="102" y="90" width="403" height="40">
        {Array.from({ length: 34 }, (_, i) => (i - 2 + v.angle % 360 / 360) * 13 * v.lead).map(q =>
          <path key={q} d={'M' + q + ' 0l12 40'}/>)}
      </svg>
      <rect x={x - 26} y="65" width="52" height="90" rx="5" fill={accent}/><line x1={x} y1="65" x2={x} y2="155" strokeDasharray="4 4"/>
      <text x="260" y="199">x = {number(d.x)} mm →</text>
    </>
  }
  if (id === 'crank' || id === 'servo-pulse') {
    if (d.angle === undefined) return <text x="260" y="110">SIG hở · chưa xác định vị trí</text>
    const scale = 91 / v.radius > 370 / (v.rod + v.radius) ? 370 / (v.rod + v.radius) : 91 / v.radius
    const r = scale * v.radius
    const x = 111 + r * Math.cos(rad(d.angle)), y = 106 + r * Math.sin(rad(d.angle)), stop = 111 + scale * d.x
    return <>
      <path d="M120 84H510 M120 128H510" strokeWidth="2" strokeDasharray="6 4"/>
      <Wheel x={111} y={106} r={r} angle={d.angle}/>
      <rect x={stop - 22} y="86" width="44" height="40" rx="4" fill={accent}/>
      <line x1={x} x2={stop} y1={y} y2="106" strokeWidth="12" strokeLinecap="round"/>
      <circle cx={x} cy={y} r="6" fill="#fff"/><circle cx={stop} cy="106" r="6" fill="#fff"/>
      <text x="348" y="200">x = {number(d.x)} mm</text>
    </>
  }
  if (id === 'lever') {
    const a = 260 - v.arm1 * 1.8, b = 260 + v.arm2 * 1.8
    return <>
      <rect x={a} y="111" width={b - a} height="17" fill={accent}/>
      <path d="M260 128l-24 36h48ZM165 165H355"/>
      {[[a, v.force], [b, d.load]].map(([x, f]) => <g key={x}><path d={'M' + x + ' 52v52l-7 -10m7 10l7 -10'} strokeWidth="3"/><text x={x} y="41">{number(f)} N</text></g>)}
      <text x="260" y="203">Điểm tựa</text>
    </>
  }
  if (id === 'encoder') return <>
    <Wheel x={101} y={107} r={72} angle={v.angle} teeth={v.ppr}/>
    {['A', 'B'].map((name, index) => <g key={name}>
      <text x={212} y={78 + index * 70}>{name}</text>
      <path d={'M240 ' + (89 + index * 70) + (index ? 'h60' : 'h30') + 'v-38h60v38h60v-38h60v38h' + (index ? '0' : '30')} strokeWidth="3"/>
    </g>)}
    <line x1={255 + d.mode * 30} x2={255 + d.mode * 30} y1="34" y2="175" stroke="#a43f17" strokeWidth="3"/>
    <text x="360" y="203">Pha A / B · chiều dương</text>
  </>
  if (model.spice === 'tran') {
    const x = 65 + v.tau * 81
    return <>
      <path d="M65 23V175H475M65 35H470M146 35V175" strokeDasharray="4 4" strokeWidth="1"/>
      <path strokeWidth="4" d={Array.from({ length: 101 }, (_, i) => (i ? 'L' : 'M') + (65 + 4.05 * i) + ' ' + (35 + 140 * Math.exp(-i / 20))).join(' ')}/>
      <path d={'M' + x + ' 175V35'} stroke="#945600" strokeWidth="2"/>
      <circle cx={x} cy={175 - 140 * d.y / d.asymptote} r="7" fill={accent}/>
      <text x="33" y="41">{d.asymptote} {id === 'rc-charge' ? 'V' : 'mA'}</text>
      <text x="65" y="200">0</text><text x="146" y="200">1τ</text><text x="470" y="200">5τ</text>
    </>
  }
  if (id === 'divider') return <>
    {[['Không tải', d.open], ['Có tải', d.out]].map(([title, value], i) => <g transform={'translate(0 ' + i * 75 + ')'} key={title}>
      <text x="91" y="76">{title}</text>
      <rect x="163" y="51" width="300" height="34" fill="#fff"/>
      <rect x="163" y="51" width={Number(value) * 60} height="34" fill={accent}/>
    </g>)}
    <text x="164" y="193">0 V</text><text x="463" y="193">5 V</text>
  </>
  if (id === 'ultrasonic') return <>
    <rect x="32" y="38" width="72" height="132" rx="8" fill={accent}/>
    {[75, 131].map(cy => <circle key={cy} cx="68" cy={cy} r="23" fill="#fff"/>)}
    <line x1={145 + v.distance * 0.82} x2={145 + v.distance * 0.82} y1="25" y2="177" strokeWidth="9"/>
    <path d={'M116 75H' + (132 + v.distance * 0.82) + 'l-8 -7m8 7l-8 7'} />
    {d.cm !== undefined && <path d={'M' + (132 + v.distance * 0.82) + ' 131H116l8 -7m-8 7l8 7'} strokeDasharray="6 3"/>}
    <text x="260" y="208">{d.cm === undefined ? 'Không có ECHO' : number(d.cm) + ' cm'}</text>
  </>
  if (id === 'motor') return <>
    <path d="M35 152H61V64H281V152H391" strokeWidth="3"/>
    <line x1={61 + v.clock * 0.11} x2={61 + v.clock * 0.11} y1="42" y2="171" stroke="#ae431d" strokeWidth="3"/>
    <circle cx="452" cy="111" r="38" fill={d.on ? accent : '#fff'}/><text x="452" y="117">M</text>
    <text x="223" y="205">Lệnh lý tưởng · 0 đến 3 s</text>
  </>
  if (d.duty === undefined) return <text x="260" y="112">ADC hở · không có mẫu hợp lệ</text>
  return <>
    <rect x="37" y="52" width="335" height="110" rx="5" fill="#fff"/>
    <path d="M37 107H372" strokeDasharray="4 4" strokeWidth="1"/>
    <path strokeWidth="4" d={d.duty === 0 ? 'M44 144H364' : d.duty === 1 ? 'M44 70H364' : 'M44 144v-74h' + d.duty * 160 + 'V144H204v-74h' + d.duty * 160 + 'V144H364'}/>
    <circle cx="447" cy="107" r="41" fill={d.on ? '#ee653f' : '#e1e3de'} fillOpacity={d.on ? Math.min(1, 0.24 + d.current / 17) : 1}/>
    <text x="447" y="113">{d.on ? 'Bật' : 'Tắt'}</text>
    <text x="203" y="193">{id === 'pot-dimmer' ? number(d.duty * 100) + '% · 2 chu kỳ lý tưởng' : d.duty ? 'GPIO · HIGH' : 'GPIO · LOW'}</text>
  </>
}

type SpiceReply = { type: 'result' | 'error' | 'progress'; runId: string; message?: string; series?: SpiceSeriesLike[]; warnings?: string[] }

function SolverCheck({ model, trial, values, board, fault, nominalAdc, shownTau }: {
  model: MotionModel; trial: SpiceTrial; values: Settings; board: LabBoard; fault?: Fault; nominalAdc?: number; shownTau?: number
}) {
  const transient = trial.variant !== undefined
  const point = transient ? 'tại 1τ' : 'DC'
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const stop = useRef<() => void>(() => undefined)
  useEffect(() => () => stop.current(), [])

  function run() {
    stop.current()
    let worker: Worker
    try { worker = new Worker(new URL('../simulation/spice.worker.ts', import.meta.url), { type: 'module' }) }
    catch { setMessage('Không mở được bộ giải trên thiết bị này. Chưa có số liệu SPICE.'); return }
    setBusy(true)
    setMessage('Đang chạy ngspice trong trình duyệt…')
    let active = true
    const runId = model.id + '-' + Date.now()
    const finish = (text: string) => {
      if (!active) return
      stop.current()
      setBusy(false)
      setMessage(text)
    }
    const timeout = window.setTimeout(() => finish('Quá thời gian chờ. Chưa có số liệu SPICE.'), 30000)
    stop.current = () => { active = false; window.clearTimeout(timeout); worker.terminate() }
    worker.onerror = () => finish('Không tải được bộ giải. Chưa có số liệu SPICE.')
    worker.onmessage = ({ data }: MessageEvent<SpiceReply>) => {
      if (data.runId !== runId || data.type === 'progress' || !active) return
      if (data.type === 'error' || !data.series) { finish(data.message ?? 'Không có dữ liệu SPICE.'); return }
      try {
        const { measured, delta, passed } = compareTrial(model.id, trial, data.series)
        let detail = ''
        if (model.id === 'pot-dimmer' && passed && nominalAdc !== undefined) {
          const replay = replayPotFromSpice(values, board, fault, measured, nominalAdc)
          detail = ' Đưa điện áp SPICE vào sketch rút gọn: ADC ' + replay.adc + ' → PWM ' + replay.pwm + '/255 → I LED ước tính ' + number(replay.current) + ' mA.'
          if (replay.adcDifference) {
            detail += ' Điện áp đạt dung sai, nhưng mã ADC lệch ' + Math.abs(replay.adcDifference) + ' bước (' + nominalAdc + ' → ' + replay.adc + '). Hai điện áp nằm ở các mức lượng tử khác nhau.'
          }
        }
        finish('ngspice ' + point + ': ' + number(measured) + ' ' + trial.unit + ' · ' + (passed ? 'Trong dung sai' : 'Ngoài dung sai') +
          ' (sai lệch ' + formatSpiceDelta(delta) + ' ' + trial.unit + ').' + detail +
          (data.warnings?.length ? ' Thông báo: ' + data.warnings.join(' ') : ''))
      } catch (error) { finish(error instanceof Error ? error.message : 'Không đủ dữ liệu để so sánh.') }
    }
    worker.postMessage({ type: 'run', runId, netlist: trial.netlist })
  }

  return <section className="ms-trial">
    <h3>Đối chiếu với ngspice</h3>
    <p>{trial.probe} · {point}: mục tiêu {number(trial.reference)} ± {number(trial.tolerance)} {trial.unit} theo mô hình lý tưởng.</p>
    {transient && shownTau !== undefined && <p>Đồ thị đang xem công thức tại {number(shownTau)}τ. Bộ giải luôn lấy số tại 1τ, không theo thanh trượt thời gian.</p>}
    <button type="button" onClick={run} disabled={busy}>{transient ? 'Chạy ngspice tại 1τ' : 'Chạy ngspice DC'}</button>
    {model.id === 'pot-dimmer' && <p>ADC lý tưởng · không thực thi firmware.</p>}
    <p role="status">{message}</p>
    <details><summary>Netlist dùng để đối chiếu</summary>
      {model.id === 'pot-dimmer' && <p>Ngspice giải cầu chia áp DC, đưa điện áp vào sketch C++ rút gọn. ADC làm tròn lên ở nửa bước; dòng LED là ước tính từ duty.</p>}
      <pre tabIndex={0}>{trial.netlist}</pre>
    </details>
  </section>
}

function BoardCopy({ workspace, preserve }: { workspace: NonNullable<Observation['workspace']>; preserve: () => void }) {
  const route = useProductRoute()
  const navigate = useNavigate()
  const [status, setStatus] = useState('')
  const current = useRef(0)
  useEffect(() => () => { current.current++ }, [])
  async function open() {
    const token = ++current.current
    setStatus('Đang chuẩn bị bản xem…')
    preserve()
    try {
      const hash = await encodeFreestyleShare(workspace)
      if (token === current.current) void navigate(route('/build/freestyle') + hash)
    } catch (e) { if (token === current.current) setStatus(e instanceof Error ? e.message : 'Không tạo được bản sao trên máy này.') }
  }
  return <>
    <button type="button" className="ms-strong" onClick={open}>Mở bản xem mạch 2D / 3D / sơ đồ ↗</button>
    {status && <p role="status">{status}</p>}
    <p>Chỉ đọc · {workspace.doc.wires.length} dây · không ghi đè bản nháp. Dùng <b>Quay lại</b> để tiếp tục thí nghiệm.</p>
    <details><summary>Bản xem mang theo gì?</summary><p>Bản xem mang theo board, dây và code hiện tại. Điều khiển cảm biến ở bàn lắp mạch dùng giá trị mặc định, không phải phần tiếp theo của thí nghiệm. Quay lại sẽ giữ thông số, dây đang rút và góc xem của tab này.</p></details>
  </>
}

const domains = ['Điện tử', 'Cơ điện', 'Cơ khí'] as const
const kind = (model: MotionModel) => model.sample ? 'Sketch C++ rút gọn + net V2' : model.evidence === 'analytic' ? 'Công thức lý tưởng' : model.id === 'lever' ? 'Tĩnh học lý tưởng' : 'Động học lý tưởng'

const faultName = (model: MotionModel, id: Fault) => id === 'echo' ? 'Hở ECHO'
  : id === 'input' ? model.id === 'button-led' ? 'Hở dây nút' : 'Hở ADC'
  : model.id === 'servo-pulse' ? 'Hở SIG' : model.id === 'motor' ? 'Hở dây điều khiển' : 'Hở LED'

function Experiment({ model, board, scope, pane, setPane, onBoard }: { model: MotionModel; board: LabBoard; scope: 'app' | 'public'; pane: string; setPane: (pane: string) => void; onBoard: (board: LabBoard) => void }) {
  const route = useProductRoute()
  const storageKey = motionSessionKey(scope, model, board)
  const [stored] = useState(() => readMotionSession(storageKey, model) ?? initialLabSession(model))
  const [settings, setSettings] = useState(stored.settings)
  const [fault, setFault] = useState(stored.fault)
  const [sweep, setSweep] = useState(false)
  const [solid, setSolid] = useState(stored.solid)
  const [inspection, setInspection] = useState(stored.inspection)
  const currentState = useMemo(() => ({ settings, fault, solid, inspection }), [settings, fault, solid, inspection])
  useEffect(() => { saveMotionSession(storageKey, currentState) }, [storageKey, currentState])
  const canInspect = model.evidence === 'kinematic' || model.id === 'servo-pulse'
  const relatedParts = conceptParts(model)
  const first = model.controls[0]
  useEffect(() => {
    if (!sweep) return
    let tick = 0
    const steps = Math.round((first.max - first.min) / first.step)
    const frames = Math.min(steps, 90)
    const interval = window.setInterval(() => {
      const delta = Math.round(++tick * steps / frames)
      setSettings(prev => ({ ...prev, [first.key]: Number((first.min + delta * first.step).toFixed(5)) }))
      if (tick >= frames) { window.clearInterval(interval); setSweep(false) }
    }, Math.max(60, 4200 / frames))
    return () => window.clearInterval(interval)
  }, [sweep, first])

  const result = useMemo(() => {
    try { return observe(model.id, settings, board, fault) }
    catch (e) { return e instanceof Error ? e.message : 'Không tính được mô hình.' }
  }, [model, settings, board, fault])
  const key = JSON.stringify([board, settings, fault])
  function reset() {
    setSweep(false)
    const defaults = initialLabSession(model)
    setSettings(defaults.settings)
    setFault(defaults.fault)
    setSolid(defaults.solid)
    setInspection(defaults.inspection)
  }

  const diagram = typeof result !== 'string' && <svg viewBox="0 0 520 230" role="img" aria-label={model.title + '. ' + result.readings.map(([l, n, unit]) => l + ': ' + number(n) + ' ' + unit).join('; ')} stroke={ink} strokeWidth="2" fill="none" strokeLinejoin="round">
    <PhysicalView model={model} v={settings} d={result.data}/>
  </svg>

  return <div className="ms-bench">
      <header className="ms-bay-head">
        <div><small>{model.domain} / {model.revision}</small><h2>{model.title}</h2></div>
        {sweep && <button type="button" onClick={() => setSweep(false)}>Dừng quét</button>}
        <button type="button" onClick={reset}>Đặt lại thí nghiệm</button>
      </header>
    <TechnicalPanes active={pane} onActive={setPane} panes={[
      { id: 'params', label: 'Thông số', content:
      <div className="ms-adjust">
        {typeof result !== 'string' && <div className="tw-mobile-summary" aria-label="Chỉ số đang thay đổi">
          {result.readings.slice(0, 4).map(([label, value, unit]) => <span key={label}>{label}: <b>{number(value)} {unit}</b></span>)}
        </div>}
        {model.sample && <label className="ms-board">Board dùng để chạy
          <select value={board} onChange={e => {
            const next = labBoards.find(id => id === e.currentTarget.value)
            if (!next || next === board) return
            setSweep(false)
            saveMotionSession(storageKey, currentState)
            const target = motionSessionKey(scope, model, next)
            // A previously unvisited board starts with the same inputs for easy comparison.
            if (!readMotionSession(target, model)) saveMotionSession(target, currentState)
            onBoard(next)
          }}>
            {labBoards.map(id => <option key={id} value={id}>{boardName(id)}</option>)}
          </select>
        </label>}
        {model.controls.map(c => <label className="ms-knob" key={c.key}>
          <span>{c.name}</span><strong>{number(settings[c.key])} {c.unit}</strong>
          <input type="range" min={c.min} max={c.max} step={c.step} value={settings[c.key]} aria-label={c.name}
            aria-valuetext={number(settings[c.key]) + ' ' + c.unit} onChange={e => {
              const value = Number(e.currentTarget.value)
              setSweep(false)
              setSettings(prev => ({ ...prev, [c.key]: value }))
            }}/>
        </label>)}
        <div className="ms-actions">
          {!sweep && first.max - first.min > first.step && <button type="button" aria-pressed={sweep} onClick={() => {
            if (!sweep) setSettings(prev => ({ ...prev, [first.key]: first.min }))
            setSweep(!sweep)
          }}>Quét một lượt</button>}
        </div>
        {model.faults && <fieldset className="ms-fault-choice">
          <legend>Thử hở dây (chọn một)</legend>
          <p>Chọn lỗi khác sẽ nối lại dây trước. Chọn Bình thường để nối lại tất cả.</p>
          <div>
            <label><input type="radio" name={'motion-' + model.id} checked={fault === undefined} onChange={() => { setSweep(false); setFault(undefined) }}/>Bình thường</label>
            {Object.keys(model.faults).map(value => {
              const id = value as Fault
              return <label key={id}><input type="radio" name={'motion-' + model.id} checked={fault === id}
                onChange={() => { setSweep(false); setFault(id) }}/>{faultName(model, id)}</label>
            })}
          </div>
        </fieldset>}
      </div>
      },
      { id: 'scene', label: 'Mô hình & số đo', content: <section className="ms-bay">
      {typeof result === 'string' ? <p role="alert">{result}</p> : <>
        <dl className="ms-meters">{result.readings.map(([label, value, unit]) => <div key={label}>
          <dt>{label}</dt><dd>{number(value)} <small>{unit}</small></dd>
        </div>)}</dl>
        {canInspect && <div className="ms-kin-switch" role="group" aria-label="Góc xem cơ cấu">
          <button type="button" aria-pressed={!solid} onClick={() => setSolid(false)}>Sơ đồ 2D</button>
          <button type="button" aria-pressed={solid} onClick={() => setSolid(true)}>Khám phá 3D</button>
        </div>}
        <div className="ms-plot">
          {canInspect && solid ? <Suspense fallback={<p role="status">Đang dựng hình 3D…</p>}>
            <KinematicInspector model={model} values={settings} data={result.data} fallback={diagram}
              inspection={inspection} onInspection={setInspection}/>
          </Suspense> : diagram}
          <div className="ms-steps">{result.flow.map((part, i) => <span key={i}>{i > 0 && <b aria-hidden="true">→ </b>}{part}</span>)}</div>
          <small>{kind(model)}{model.id === 'pot-dimmer' ? ' · xung dựng từ duty, không đo cạnh timer' : ' · hình minh họa theo tham số'}</small>
        </div>
      </>}
      </section> },
      { id: 'evidence', label: 'Kiểm tra & nguồn', content:
    <aside className="ms-notes" aria-label="Hướng dẫn và giới hạn">
      {typeof result !== 'string' && !sweep && result.trial &&
        <SolverCheck key={key} model={model} values={settings} fault={fault} board={board} trial={result.trial}
          nominalAdc={result.data.adc} shownTau={settings.tau}/>}
      <section>
        <h3>Thử và quan sát</h3>
        <p>{model.prompt}</p>
        {typeof result !== 'string' && fault && <div className="ms-note ms-fault" role="status"><b>Đã ngắt dây · </b>{result.advice}</div>}
        {model.id === 'ultrasonic' && <p className="ms-safety">ECHO 5 V cần hạ mức theo board.</p>}
        {model.id === 'motor' && <p className="ms-safety">Không cấp nguồn động cơ từ GPIO.</p>}
        <details><summary>Cách đọc và công thức</summary>
          {typeof result !== 'string' && !fault && <p>{result.advice}</p>}
          <p className="ms-equation">{model.formula}</p>
          <p>{model.limit}</p>
        </details>
        {typeof result !== 'string' && result.workspace && <>
          <details><summary>Code và Serial · {result.workspace.doc.wires.length} dây</summary>
            <p>Chạy lại sketch mẫu khi bạn đổi thông số. Không nạp hay biên dịch firmware.</p>
            <pre tabIndex={0}>{result.workspace.code}</pre>
            <b>Serial</b><pre tabIndex={0}>{result.trace || 'Không có dữ liệu'}</pre>
          </details>
          {!sweep && <BoardCopy key={key} workspace={result.workspace} preserve={() => saveMotionSession(storageKey, currentState)}/>}
        </>}
      </section>
      {model.id === 'pot-dimmer' && (settings.percent === 0 || settings.percent === 100) &&
        <p>Chọn 1–99% để đối chiếu SPICE mà không tạo nhánh 0 Ω.</p>}
      <section>
        <h3>Tài liệu</h3>
        <p>Không phải kết quả đo trên phần cứng.</p>
        <details><summary>Nguồn và xuất xứ mô hình</summary>
          <p>{model.origin}</p>
          <small>Hình và công thức triển khai nội bộ; tài liệu liên kết thuộc tác giả gốc, không kèm quyền sao chép.</small>
          <a href={model.source[1]} target="_blank" rel="noreferrer">{model.source[0]} ↗</a>
          {board === 'esp32-devkit' && (model.id === 'pot-dimmer' || model.id === 'night-light') &&
            <a href="https://docs.espressif.com/projects/arduino-esp32/en/latest/api/adc.html" target="_blank" rel="noreferrer">Espressif · dải ADC theo suy hao ↗</a>}
        </details>
        <details><summary>Cổng chức năng và đơn vị</summary>
          {model.ports.map(([id, name, unit, direction]) => <p key={id}><b>{direction === 'in' ? 'Vào' : 'Ra'} · {id}</b> · {name} ({unit})</p>)}
          <p>Đây là các đại lượng trong mô hình, không phải bản vẽ chế tạo hay sơ đồ đấu dây.</p>
        </details>
        {model.spice === 'tran' && <Link to={route('/tools/spice?lab=' + model.id)}>Mở bài SPICE để đo dạng sóng ↗</Link>}
        {model.sample && <Link to={route('/boards?board=' + board + '&view=pins')}>Tra chân {boardName(board)} ↗</Link>}
        {relatedParts.length > 0 && <div className="ms-parts"><b>Linh kiện liên quan</b>
          {relatedParts.map(id => <Link key={id} to={route('/components?component=' + id)}>{partsGallery.find(item => item.part.id === id)?.part.name ?? id} ↗</Link>)}
        </div>}
      </section>
    </aside>
      },
    ]}/>
  </div>
}

export default function MotionSignalLab() {
  const [query, setQuery] = useSearchParams()
  const route = useProductRoute()
  const scope = useLocation().pathname.startsWith('/app/') ? 'app' : 'public'
  const [search, setSearch] = useState('')
  const [pane, setPane] = useState('scene')
  const model = findMotionModel(query.get('model') ?? 'pot-dimmer')
  const board = labBoards.find(id => id === (query.get('board') ?? 'arduino-uno-r3'))
  const update = (key: string, id: string) => {
    const next = new URLSearchParams(query)
    next.set(key, id)
    if (key === 'model') setPane('scene')
    setQuery(next, { replace: true })
  }
  const matches = motionModels.filter(m => matchesCatalogSearch([m.id, m.title, m.domain, m.formula, ...conceptParts(m)].join(' '), search))
  return <div className="ms-lab technical-workbench mm-fit tw-workspace tw-motion">
    <header className="ms-head tw-title">
      <div><small>Mạch Mở / {motionModels.length} mô hình tương tác</small><h1>Mô hình &amp; tín hiệu</h1></div>
      <Link to={route('/components')}>Kho linh kiện ↗</Link>
    </header>
    {(!model || !board) ? <div role="alert">Liên kết chứa mô hình hoặc board chưa hỗ trợ. <Link to={route('/components?lab=motion')}>Chọn lại từ kho</Link></div> : <>
      <div className="ms-chooser">
        <label>Chọn mô hình
          <select value={model.id} onChange={e => update('model', e.target.value)}>
            {domains.map(domain => <optgroup key={domain} label={domain}>{motionModels.filter(m => m.domain === domain).map(m =>
              <option value={m.id} key={m.id}>{m.title}</option>)}</optgroup>)}
          </select>
        </label>
        <details><summary>Tìm trong kho</summary>
          <div className="tw-search-pop"><input type="search" aria-label="Tìm mô hình" placeholder="Ví dụ: thanh răng, ADC…" value={search} onChange={e => setSearch(e.target.value)}/>
          {matches.length === 0 && <p>Không thấy mô hình phù hợp. Hãy thử từ khóa ngắn hơn.</p>}
          <div>{matches.map(m => <button type="button" key={m.id} aria-pressed={m.id === model.id} onClick={e => {
            const panel = e.currentTarget.closest('details')
            if (panel) { panel.open = false; panel.querySelector('summary')?.focus() }
            update('model', m.id)
          }}>{m.title}</button>)}</div></div>
        </details>
      </div>
      <Experiment model={model} key={motionSessionKey(scope, model, board)} board={board} scope={scope} pane={pane} setPane={setPane} onBoard={id => update('board', id)}/>
    </>}
  </div>
}
