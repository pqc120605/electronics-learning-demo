import { useEffect, useMemo, useRef, useState } from 'react'
import { keypadKeys } from '../../data/kitPartProfiles'
import { virtualRecipe, type LogicFrame } from '../../lib/freestyle/educationalRuntime'
import type { ControlState, PartOutput } from '../../lib/freestyle/freestyleCircuit'
import { freestyleSamples, type FreestyleSampleId } from '../../lib/freestyle/freestyleSampleLibrary'
import type { FirmwareChoice, RunCapability } from '../../lib/freestyle/runCapability'

function describe(output: PartOutput, i: number) {
  switch (output.kind) {
    case 'led': return 'LED ' + (i + 1) + (output.on ? ' sáng · ' + Math.round(output.brightness * 100) + '%' : ' tắt')
    case 'servo': return 'Servo · ' + (output.angle == null ? 'chưa có xung' : output.angle + '°')
    case 'segments': return 'Đoạn sáng · ' + (output.lit.join(', ') || 'không có')
    case 'motor': return 'Động cơ · ' + (output.direction > 0 ? 'quay thuận' : output.direction < 0 ? 'quay ngược' : 'dừng')
    case 'rgb': return 'RGB · ' + output.color.join(', ')
    case 'buzzer': return output.on ? 'Còi bật' : 'Còi tắt'
  }
}

function LogicExercise({ id }: { id: FreestyleSampleId }) {
  const recipe = useMemo(() => virtualRecipe(id), [id])
  const session = useRef<ReturnType<typeof recipe.begin> | null>(null)
  const [playing, setPlaying] = useState(true)
  const [frame, setFrame] = useState<LogicFrame>()
  const [error, setError] = useState('')
  const [controls, setControls] = useState<ControlState>({})
  const values = useRef<ControlState>({})
  function change(key: string, value: number | boolean) {
    values.current = { ...values.current, [key]: value }
    setControls(values.current)
  }
  function step(ms: number) {
    try {
      const next = session.current?.advance(ms, values.current)
      if (next) {
        setFrame(next)
        if (next.stopped) setPlaying(false)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không chạy được bài tập.')
      setPlaying(false)
    }
  }
  useEffect(() => {
    try {
      session.current = recipe.begin()
      step(50)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không khởi động được bài tập.')
      setPlaying(false)
    }
    return () => { session.current?.stop(); session.current = null }
  }, [recipe])
  useEffect(() => {
    if (!playing) return
    const timer = window.setInterval(() => step(50), 50)
    return () => window.clearInterval(timer)
  }, [playing])

  return <>
    {recipe.inputs.map(({ partId, kind, label }) => <label key={partId}>{label}
      {kind === 'slider' ? <input type="range" min={0} max={1} step={0.01} value={Number(controls[partId] ?? 0.5)} onChange={e => change(partId, e.target.valueAsNumber)} />
        : kind === 'keypad' ? <select value={typeof controls[partId] === 'number' ? String(controls[partId]) : ''} onChange={e => change(partId, e.target.value === '' ? false : Number(e.target.value))}>
          <option value="">Thả tất cả</option>{keypadKeys.map((key, index) => <option key={key} value={index}>{key}</option>)}
        </select> : <input type="checkbox" checked={controls[partId] === true} onChange={e => change(partId, e.target.checked)} />}
    </label>)}
    {recipe.sensors.map(({ key, label, min, max, initial, unit }) => <label key={key}>{label}
      <input type="range" min={min} max={max} value={Number(controls[key] ?? initial)} onChange={e => change(key, e.target.valueAsNumber)} />
      <span>{controls[key] ?? initial} {unit}</span>
    </label>)}
    <div className="mm-logic-monitor" data-logic-output="">
      <small>Thời gian ảo · {((frame?.time ?? 0) / 1000).toFixed(2)} s</small>
      {frame?.outputs.map((out, i) => <strong key={out.partId} data-on={out.kind === 'led' ? out.on : undefined}>{describe(out, i)}</strong>)}
      {frame?.serial && <pre>{frame.serial.trim().split('\n').slice(-4).join('\n')}</pre>}
    </div>
    {frame?.warnings.map(w => <p key={w}>{w}</p>)}
    {error && <p role="alert">{error}</p>}
    <div className="mm-lab-actions">
      <button type="button" disabled={!!error || frame?.stopped} onClick={() => setPlaying(!playing)}>{playing ? 'Tạm dừng' : 'Tiếp tục'}</button>
      <button type="button" disabled={playing || !!error || frame?.stopped} onClick={() => step(100)}>+100 ms</button>
    </div>
    <details><summary>Xem code mẫu · C++ rút gọn</summary><pre>{recipe.code}</pre></details>
  </>
}

type Props = {
  capability: RunCapability
  initialSample: FreestyleSampleId
  fixtures: FirmwareChoice[]
  onFixture: (id: string) => void
  onClose: () => void
}

export function RunOptions({ capability, initialSample, fixtures, onFixture, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [logic, setLogic] = useState(false)
  const [sampleId, setSampleId] = useState(initialSample)
  const [restart, setRestart] = useState(0)
  const [fixtureId, setFixtureId] = useState(fixtures[0]?.id)
  useEffect(() => {
    const element = dialog.current!
    element.showModal()
    return () => element.close()
  }, [])
  return <dialog ref={dialog} className="mm-sample-lab" aria-labelledby="mm-lab-title" onCancel={onClose}>
    <header><h2 id="mm-lab-title">{logic ? 'Bài logic độc lập' : 'Cách chạy mạch'}</h2>
      <button type="button" onClick={onClose}>Đóng</button>
    </header>
    {logic ? <>
      <p>Dùng kênh ảo và code mẫu, không chạy firmware hay dùng dây và code trên bàn.</p>
      <label>Bài thực hành<select value={sampleId} onChange={e => setSampleId(e.target.value as FreestyleSampleId)}>
        {freestyleSamples.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}
      </select></label>
      <LogicExercise key={sampleId + '-' + restart} id={sampleId} />
      <div className="mm-lab-actions">
        <button type="button" onClick={() => setRestart(n => n + 1)}>Chạy lại từ đầu</button>
        <button type="button" onClick={() => setLogic(false)}>Quay lại</button>
      </div>
    </> : <>
      <section><strong>{capability.label}</strong><p>{capability.detail}</p></section>
      {fixtures.length > 0 && <section>
        <label>Mạch firmware riêng{fixtures.length === 1 ? <strong>{fixtures[0].label}</strong> :
          <select value={fixtureId} onChange={e => setFixtureId(e.target.value)}>
            {fixtures.map(f => <option key={f.id} value={f.id}>{f.label}</option>)}
          </select>}
        </label>
        <p>Thay bàn hiện tại bằng mạch mẫu đúng board. Không nạp vào phần cứng.</p>
        <button type="button" onClick={() => onFixture(fixtureId)}>Sao lưu và mở mạch firmware</button>
      </section>}
      <section>
        <strong>Thử logic độc lập</strong>
        <p>Thử nút, cảm biến và tín hiệu bằng kênh ảo. Bàn hiện tại giữ nguyên.</p>
        <button type="button" onClick={() => setLogic(true)}>Mở bài logic ảo</button>
      </section>
    </>}
  </dialog>
}
