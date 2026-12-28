import { createNetIndexV2 } from '../circuitNetsV2'
import { checkSketch, compileSketch } from '../sketchInterpreter'
import { boardSignalPoints, evaluateFreestyleCircuit, type ControlState, type FreestyleWorkspace } from './freestyleCircuit'
import type { LivePinState } from '../avrLiveMachine'
import { getFreestyleBoard, sketchBoardFor } from './freestyleBoards'
import { circuitIssues } from './circuitIssues'

/** What a finished circuit must do. Plain data, so a teacher's lesson file can carry it.
 * No check names a part id, a pin or a wire: any circuit that behaves the same passes. */
export type LessonCheck =
  | { kind: 'led-blinks'; minPeriodMs: number; maxPeriodMs: number; minDuty?: number; maxDuty?: number }
  | { kind: 'led-steady'; on: boolean }
  | { kind: 'led-follows-button'; pressed: 'on' | 'off' }
  | { kind: 'led-follows-pot' }
  | { kind: 'led-current'; minMa: number; maxMa: number; forwardVolts: number }
  | { kind: 'no-wiring-errors' }
  | { kind: 'serial-contains'; text: string }

export type CheckResult = {
  check: LessonCheck
  /** undefined: there is not enough to decide. It is never counted as a pass or a fail. */
  passed: boolean | undefined
  group: 'Nối điện' | 'Hành vi' | 'Tín hiệu' | 'Định lượng'
  label: string
  observed: string
}
export type LessonGrade = { status: 'pass' | 'fail' | 'insufficient'; results: CheckResult[]; note?: string }

const STEP_MS = 5
type Sample = { ms: number; on: boolean; brightness: number }
export type BenchTrial = { samples: Sample[]; serial: string; problem?: string }

/** Runs the learner's circuit and code together, without the page, in simulated time. */
export function runBenchTrial(workspace: FreestyleWorkspace, controls: ControlState, durationMs: number): BenchTrial {
  const { boardId, doc, pinMap, code } = workspace
  const compiled = compileSketch(code, sketchBoardFor(boardId))
  if (!compiled.ok) return { samples: [], serial: '', problem: `Dòng ${compiled.error.line ?? '?'}: ${compiled.error.message}` }
  const { run } = compiled
  const netIndex = createNetIndexV2(doc), samples: Sample[] = []
  let pins: Record<number, LivePinState> | undefined, serial = ''
  // The circuit only changes when a pin does, so each distinct pin state is solved once.
  const solved = new Map<string, ReturnType<typeof evaluateFreestyleCircuit>>()
  const evaluate = () => {
    const key = JSON.stringify(pins ?? null)
    const saved = solved.get(key) ?? evaluateFreestyleCircuit(doc, pinMap, pins, controls, boardId, netIndex)
    solved.set(key, saved)
    return saved
  }
  for (let ms = 0; ms < durationMs; ms += STEP_MS) {
    const before = evaluate()
    run.setPeripherals(before.peripherals)
    for (const input of before.inputs) if (input.source !== 'hở mạch' || pins?.[input.pin]) {
      run.setDigitalInput(input.pin, input.digital)
      run.setAnalogInput(input.pin, input.analog)
    }
    const snapshot = run.advance(STEP_MS)
    serial = snapshot.serial
    if (snapshot.error) return { samples, serial, problem: `Dòng ${snapshot.error.line ?? '?'}: ${snapshot.error.message}` }
    pins = Object.fromEntries(Object.entries(snapshot.pins).flatMap(([pin, state]) => state.mode === 'unset' ? [] : [[Number(pin), { ...state, mode: state.mode }]]))
    const leds = evaluate().outputs.filter(output => output.kind === 'led')
    samples.push({ ms: snapshot.simulatedMilliseconds, on: leds.some(led => led.on), brightness: Math.max(0, ...leds.map(led => led.brightness)) })
  }
  return { samples, serial }
}

function rhythm(samples: readonly Sample[]) {
  const rises: number[] = [], falls: number[] = []
  samples.forEach((sample, index) => {
    if (!index || sample.on === samples[index - 1].on) return
    ;(sample.on ? rises : falls).push(sample.ms)
  })
  if (rises.length < 2) return undefined
  const period = (rises.at(-1)! - rises[0]) / (rises.length - 1)
  const whole = samples.filter(sample => sample.ms >= rises[0] && sample.ms < rises.at(-1)!)
  return { period, duty: whole.filter(sample => sample.on).length / whole.length }
}

const number = (value: number, digits = 0) => value.toLocaleString('vi-VN', { maximumFractionDigits: digits })

export function checkLabel(check: LessonCheck): string {
  switch (check.kind) {
    case 'led-blinks': return `LED nháy với chu kỳ ${number(check.minPeriodMs)} đến ${number(check.maxPeriodMs)} ms${check.minDuty === undefined ? '' : `, sáng ${number(check.minDuty * 100)} đến ${number((check.maxDuty ?? 1) * 100)}% thời gian`}`
    case 'led-steady': return check.on ? 'LED sáng liên tục' : 'LED tắt hẳn'
    case 'led-follows-button': return check.pressed === 'on' ? 'Nhấn nút thì LED sáng, thả nút thì LED tắt' : 'Nhấn nút thì LED tắt, thả nút thì LED sáng'
    case 'led-follows-pot': return 'Vặn biến trở lên thì LED sáng hơn'
    case 'led-current': return `Dòng LED ước tính từ ${number(check.minMa, 1)} đến ${number(check.maxMa, 1)} mA`
    case 'no-wiring-errors': return 'Mạch không còn lỗi nối dây'
    case 'serial-contains': return `Serial in ra “${check.text}”`
  }
}
const groupOf = (check: LessonCheck): CheckResult['group'] => check.kind === 'no-wiring-errors' ? 'Nối điện' : check.kind === 'led-current' ? 'Định lượng'
  : check.kind === 'led-blinks' || check.kind === 'serial-contains' ? 'Tín hiệu' : 'Hành vi'

export type LedCurrent = { milliamps: number; volts: number; ohms: number; ledId: string; resistorId: string }
/** Ideal estimate for a LED in series with one resistor from a board pin. undefined when the path is anything else. */
export function estimateLedCurrents(workspace: FreestyleWorkspace, forwardVolts: number): LedCurrent[] {
  const { doc, boardId } = workspace, index = createNetIndexV2(doc)
  const net = (key: string) => index.netOf(key)?.key ?? key
  const board = doc.parts.find(part => part.type === 'board')
  if (!board) return []
  const volts = getFreestyleBoard(boardId).logic.startsWith('5') ? 5 : 3.3
  const signalNets = new Set(boardSignalPoints(doc, workspace.pinMap, boardId, index).descriptors.map(point => net(`${board.id}:${point.id}`)))
  const ground = net(`${board.id}:gnd`)
  return doc.parts.filter(part => part.type === 'led').flatMap(led => {
    const resistors = doc.parts.filter(part => part.type === 'resistor').flatMap(part => {
      const [a, b] = [net(`${part.id}:a`), net(`${part.id}:b`)], anode = net(`${led.id}:anode`), cathode = net(`${led.id}:cathode`)
      const far = a === anode || a === cathode ? b : b === anode || b === cathode ? a : undefined
      if (far === undefined) return []
      const highSide = a === anode || b === anode
      const closed = highSide ? signalNets.has(far) && cathode === ground : far === ground && signalNets.has(anode)
      return closed ? [part] : []
    })
    if (resistors.length !== 1) return []
    const [resistor] = resistors
    const ohms = resistor.value?.ohm ?? 220
    return [{ milliamps: Math.max(0, (volts - forwardVolts) / ohms * 1000), volts, ohms, ledId: led.id, resistorId: resistor.id }]
  })
}

function judge(workspace: FreestyleWorkspace, check: LessonCheck, trial: (controls: ControlState, ms?: number) => BenchTrial): Pick<CheckResult, 'passed' | 'observed'> {
  const parts = (type: string) => workspace.doc.parts.filter(part => part.type === type)
  if (check.kind === 'no-wiring-errors') {
    const errors = circuitIssues(workspace).filter(issue => issue.severity === 'error')
    return { passed: !errors.length, observed: errors.length ? errors.map(issue => issue.title).join('; ') : 'Không thấy lỗi nối dây.' }
  }
  if (check.kind === 'serial-contains') {
    const result = trial({}, 3000)
    if (result.problem) return { passed: undefined, observed: result.problem }
    return { passed: result.serial.includes(check.text), observed: result.serial.trim() ? `Serial có “${result.serial.trim().split('\n')[0].slice(0, 60)}”…` : 'Serial chưa in gì.' }
  }
  if (!parts('led').length) return { passed: undefined, observed: 'Mạch chưa có LED nên chưa có gì để đo.' }
  if (check.kind === 'led-current') {
    const currents = estimateLedCurrents(workspace, check.forwardVolts)
    if (!currents.length) return { passed: undefined, observed: 'Chưa thấy LED nối tiếp đúng một điện trở giữa chân điều khiển và GND nên chưa tính được dòng.' }
    return { passed: currents.every(item => item.milliamps >= check.minMa && item.milliamps <= check.maxMa),
      observed: currents.map(item => `(${number(item.volts, 1)} V − ${number(check.forwardVolts, 1)} V) / ${number(item.ohms)} Ω = ${number(item.milliamps, 1)} mA`).join('; ') + `. Giả định LED sụt ${number(check.forwardVolts, 1)} V.` }
  }
  if (check.kind === 'led-follows-button') {
    const buttons = parts('button')
    if (!buttons.length) return { passed: undefined, observed: 'Mạch chưa có nút nhấn.' }
    const state = (pressed: boolean) => {
      const result = trial(Object.fromEntries(buttons.map(part => [part.id, pressed])), 400), tail = result.samples.slice(-20)
      return result.problem ? result.problem : tail.every(item => item.on) ? 'on' : tail.every(item => !item.on) ? 'off' : 'mixed'
    }
    const released = state(false), pressed = state(true)
    const known = ['on', 'off', 'mixed'], text = (value: string) => value === 'on' ? 'sáng' : value === 'off' ? 'tắt' : 'chập chờn'
    if (!known.includes(released) || !known.includes(pressed)) return { passed: undefined, observed: known.includes(released) ? pressed : released }
    return { passed: pressed === check.pressed && released === (check.pressed === 'on' ? 'off' : 'on'), observed: `Thả nút: LED ${text(released)}. Nhấn nút: LED ${text(pressed)}.` }
  }
  if (check.kind === 'led-follows-pot') {
    const pots = parts('potentiometer')
    if (!pots.length) return { passed: undefined, observed: 'Mạch chưa có biến trở.' }
    const levels = [0.1, 0.5, 0.9].map(ratio => trial(Object.fromEntries(pots.map(part => [part.id, ratio])), 600))
    const problem = levels.find(item => item.problem)?.problem
    if (problem) return { passed: undefined, observed: problem }
    const light = levels.map(item => item.samples.at(-1)?.brightness ?? 0)
    return { passed: light[0] < light[1] && light[1] < light[2], observed: `Biến trở 10%, 50%, 90%: LED ${light.map(value => `${number(value * 100)}%`).join(', ')}.` }
  }
  const duration = check.kind === 'led-blinks' ? Math.min(20_000, Math.max(3000, check.maxPeriodMs * 4)) : 3000
  const result = trial({}, duration)
  if (result.problem) return { passed: undefined, observed: result.problem }
  const lit = result.samples.filter(sample => sample.on).length / result.samples.length
  if (check.kind === 'led-steady') return { passed: check.on ? lit > 0.98 : lit === 0, observed: `LED sáng ${number(lit * 100)}% thời gian.` }
  const beat = rhythm(result.samples)
  if (!beat) return { passed: false, observed: lit === 0 ? 'LED không sáng lần nào.' : lit > 0.98 ? 'LED sáng liên tục.' : 'LED chưa lặp lại đủ hai chu kỳ.' }
  return {
    passed: beat.period >= check.minPeriodMs && beat.period <= check.maxPeriodMs && beat.duty >= (check.minDuty ?? 0) && beat.duty <= (check.maxDuty ?? 1),
    observed: `Chu kỳ ${number(beat.period)} ms, sáng ${number(beat.duty * 100)}% thời gian.`,
  }
}

/** Grades what the circuit does. Pressing Run is neither needed nor enough. */
export function gradeLesson(workspace: FreestyleWorkspace, checks: readonly LessonCheck[]): LessonGrade {
  if (!checks.length) return { status: 'insufficient', results: [], note: 'Bài này chưa có điều kiện chấm.' }
  if (!workspace.boardId || !workspace.doc.parts.length) return { status: 'insufficient', results: [], note: 'Bàn chưa có board và linh kiện.' }
  if (workspace.language !== 'cpp') return { status: 'insufficient', results: [], note: 'Phần chấm chỉ đọc được Arduino C++. Bài MicroPython cần tự đối chiếu.' }
  const problem = checkSketch(workspace.code)
  if (problem) return { status: 'insufficient', results: [], note: `Code chưa chạy được. Dòng ${problem.line}: ${problem.message}` }
  const memo = new Map<string, BenchTrial>()
  const trial = (controls: ControlState, ms = 3000) => {
    const key = JSON.stringify([controls, ms])
    const saved = memo.get(key) ?? runBenchTrial(workspace, controls, ms)
    memo.set(key, saved)
    return saved
  }
  const results = checks.map(check => ({ check, group: groupOf(check), label: checkLabel(check), ...judge(workspace, check, trial) }))
  return { status: results.some(item => item.passed === false) ? 'fail' : results.some(item => item.passed === undefined) ? 'insufficient' : 'pass', results }
}
