import { findMotionModel, type Fault, type MotionModel, type ModelId } from '../data/motionSignalModels'
import { calculateLdrDivider } from '../lib/analogDivider'
import { createNetIndexV2 } from '../lib/circuitNetsV2'
import { compileSketch, sketchBoards } from '../lib/sketchInterpreter'
import type { LivePinState } from '../lib/avrLiveMachine'
import {
  defaultFreestyleWorkspace, evaluateFreestyleCircuit, getMotorProtection, pinDisplayName,
  type FreestyleWorkspace, type ControlState,
} from '../lib/freestyle/freestyleCircuit'
import { findSpicePractice, practiceValue } from './spicePractice'
import { probeValue, type SpiceSeriesLike } from './spiceProbes'

export const labBoards = ['arduino-uno-r3', 'esp32-devkit'] as const
export type LabBoard = typeof labBoards[number]
export type Settings = Record<string, number>
export type Reading = [label: string, value: number | string, unit: string]
export type SpiceTrial = { netlist: string; reference: number; tolerance: number; unit: string; probe: string; variant?: number }
export type Observation = {
  readings: Reading[]
  data: Settings
  flow: string[]
  advice: string
  trace?: string
  workspace?: FreestyleWorkspace
  trial?: SpiceTrial
}

export function modelDefaults(model: MotionModel): Settings {
  return Object.fromEntries(model.controls.map(c => [c.key, c.initial]))
}

export function validateModelSettings(model: MotionModel, values: Settings): Settings {
  if (!values || Object.keys(values).some(key => !model.controls.some(c => c.key === key))) throw Error('Tham số không thuộc mô hình.')
  const complete = { ...modelDefaults(model), ...values }
  for (const c of model.controls) {
    const x = complete[c.key]
    const n = (x - c.min) / c.step
    if (!Number.isFinite(x) || x < c.min || x > c.max || Math.abs(n - Math.round(n)) > 1e-7) {
      throw Error(c.name + ': ngoài dải hoặc sai bước.')
    }
  }
  return complete
}

const rad = (deg: number) => deg * Math.PI / 180
export function sliderPosition(angle: number, r: number, l: number) {
  if (![angle, r, l].every(Number.isFinite) || r <= 0 || l <= r) throw Error('Cần chiều dài thanh truyền lớn hơn bán kính quay.')
  const phi = rad(angle)
  return r * Math.cos(phi) + Math.sqrt(l ** 2 - (r * Math.sin(phi)) ** 2)
}

function mechanisms(id: ModelId, v: Settings): Observation {
  const a = v.angle
  if (id === 'gear' || id === 'belt') {
    const gear = id === 'gear'
    const d1 = gear ? v.module * v.z1 : v.d1
    const d2 = gear ? v.module * v.z2 : v.d2
    const ratio = (gear ? -1 : 1) * d1 / d2
    const angle = a * ratio
    const length = rad(a) * d1 / 2
    return {
      readings: [['Góc ra', angle, '°'], ['Góc ra / góc vào', ratio, 'lần'], gear ? ['Khoảng cách tâm', (d1 + d2) / 2, 'mm'] : ['Đai đã đi', length, 'mm']],
      data: { d1, d2, angle, ratio, length }, flow: ['Trục dẫn', gear ? 'Ăn khớp ngoài' : 'Đai hở', gear ? 'Đảo chiều' : 'Cùng chiều'],
      advice: 'Giữ góc vào. Tăng đường kính bị dẫn thì độ lớn góc ra giảm. Góc tính từ mốc ban đầu, không gói trong 360°.',
    }
  }
  if (id === 'screw' || id === 'rack') {
    const lead = id === 'screw' ? v.lead : Math.PI * v.module * v.z1
    const x = lead * a / 360
    return {
      readings: [['Quãng dịch', x, 'mm'], ['Số vòng', a / 360, 'vòng'], ['Mỗi vòng', lead, 'mm']],
      data: { x, lead }, flow: ['Góc quay', id === 'screw' ? 'Vít me' : 'Vòng chia', 'Tịnh tiến'],
      advice: 'So sánh 360° và 720°: cùng cấu hình, số vòng tăng gấp đôi thì quãng dịch cũng tăng gấp đôi.',
    }
  }
  if (id === 'crank') {
    const x = sliderPosition(a, v.radius, v.rod)
    return {
      readings: [['Tọa độ x', x, 'mm'], ['Hành trình', 2 * v.radius, 'mm'], ['Từ điểm trái', x - v.rod + v.radius, 'mm']],
      data: { angle: a, x }, flow: ['Tay quay', 'Thanh truyền', 'Con trượt'],
      advice: 'Tọa độ x đo từ tâm trục. Ở 90°, thanh truyền nghiêng nên hình chiếu của nó ngắn hơn chiều dài thật.',
    }
  }
  if (id === 'lever') {
    const load = v.force * v.arm1 / v.arm2
    return {
      readings: [['Tải cân bằng', load, 'N'], ['Mômen mỗi bên', v.force * v.arm1 / 1000, 'N·m'], ['Lợi về lực', v.arm1 / v.arm2, 'lần']],
      data: { load }, flow: ['Lực vào', 'Điểm tựa', 'Tải cân bằng'],
      advice: 'Đặt lực cùng vuông góc với đòn. Lực lớn hơn nằm ở phía cánh tay đòn ngắn hơn.',
    }
  }
  if (id === 'encoder') {
    const count = Math.floor(a * 4 * v.ppr / 360)
    const mode = (count % 4 + 4) % 4
    const A = Number(mode === 1 || mode === 2)
    const B = Number(mode === 2 || mode === 3)
    return {
      readings: [['Bộ đếm ×4', count, 'cạnh'], ['A / B', A + ' / ' + B, ''], ['Độ phân giải', 90 / v.ppr, '°/cạnh']],
      data: { count, A, B, mode }, flow: ['Trục', 'A và B lệch pha', 'Đếm cả hai cạnh'],
      advice: 'Đổi dấu góc để xem hướng đếm. Đây là trạng thái theo vị trí, không phải tín hiệu thu từ motor.',
    }
  }
  throw Error('Mô hình cơ chưa được hỗ trợ.')
}

function analog(id: ModelId, v: Settings): Observation {
  if (id === 'divider') {
    const eq = v.load * v.bottom / (v.load + v.bottom)
    const open = 5 * v.bottom / (v.top + v.bottom)
    const out = 5 * eq / (v.top + eq)
    return {
      readings: [['Có tải', out, 'V'], ['Không tải', open, 'V'], ['Sụt áp do tải', 100 * (1 - out / open), '%']],
      data: { eq, open, out }, flow: ['5 V', 'R trên', 'R dưới ∥ tải'],
      trial: {
        netlist: ['Loaded divider', 'V1 IN 0 DC 5', 'R1 IN OUT ' + v.top * 1000, 'R2 OUT 0 ' + v.bottom * 1000, 'R3 OUT 0 ' + v.load * 1000, '.op', '.end'].join('\n'),
        reference: out, tolerance: 0.001, unit: 'V', probe: 'v(out)',
      },
      advice: 'Đặt tải bằng điện trở dưới: hai nhánh song song làm điện trở tương đương giảm một nửa.',
    }
  }
  const practice = findSpicePractice(id)
  const rc = id === 'rc-charge'
  const variant = (rc ? v.cap === 10 : v.ind === 100) ? 0 : 1
  const ref = practice?.variants[variant]
  const tau = rc ? v.cap : v.ind / 100
  if (!practice || !ref?.sampleTime || Math.abs(1000 * ref.sampleTime - tau) > 1e-8) throw Error('Mẫu SPICE không khớp hằng số thời gian.')
  const asymptote = rc ? 5 : 50
  const y = asymptote * (1 - Math.exp(-v.tau))
  const label = rc ? 'Điện áp tụ' : 'Dòng cuộn cảm'
  const { signal, unit } = practice.measure
  return {
    readings: [[label, y, unit], ['Thời gian', v.tau * tau, 'ms'], ['Hằng số τ', tau, 'ms']],
    data: { y, tau, asymptote }, flow: ['Bước 0 → 5 V', rc ? 'R và C' : 'R và L', label],
    trial: { netlist: ref.netlist, reference: asymptote * (1 - Math.exp(-1)), tolerance: rc ? 0.01 : 0.1, unit, probe: signal, variant },
    advice: 'Sau 1τ, đầu ra đạt khoảng 63,2% giá trị cuối. Sau 5τ, đạt gần 99,3%. Phép đối chiếu SPICE luôn lấy tại 1τ.',
  }
}

// Build only from IDs in the local catalog. Never use the freestyle factory's unknown-board fallback.
function workingCopy(model: MotionModel, v: Settings, board: LabBoard, fault?: Fault) {
  if (!model.sample) throw Error('Không có mạch mẫu cho cơ cấu này.')
  const workspace = defaultFreestyleWorkspace(board, model.sample)
  const doc = workspace.doc
  if (v.ohm !== undefined) {
    const ledSeries = doc.parts.filter(p => p.type === 'resistor' && p.value?.ohm === undefined)
    if (ledSeries.length !== 1) throw Error('Không xác định duy nhất điện trở LED.')
    doc.parts = doc.parts.map(p => p === ledSeries[0] ? { ...p, value: { ...p.value, ohm: v.ohm } } : p)
  }
  if (model.id === 'pot-dimmer') {
    if (!workspace.code.includes(', 0, 255)')) throw Error('Mẫu PWM đã đổi, cần đối chiếu lại.')
    workspace.code = workspace.code.replace(', 0, 255)', ', 0, ' + v.ceiling + ')')
  }
  if (model.id === 'servo-pulse') {
    if (!workspace.code.includes('delayMicroseconds(1500)') || !workspace.code.includes('delayMicroseconds(18500)')) throw Error('Mẫu xung đã đổi.')
    workspace.code = workspace.code.replace('(1500)', '(' + v.pulse + ')').replace('(18500)', '(' + (20000 - v.pulse) + ')')
  }
  if (fault) {
    const prior = doc.wires.length
    doc.wires = doc.wires.filter(w => ![w.from, w.to].some(e => e.kind === 'pin' && e.partId === 'board' && e.pinId === fault))
    if (prior === doc.wires.length) throw Error('Không tìm thấy dây theo ID chân của mạch mẫu.')
    const count = createNetIndexV2(doc).netsList().filter(n => n.endpoints.size > 1 || n.wireIds.size > 0).length
    doc.expect = { ...doc.expect, wireCount: doc.wires.length, netCount: count }
  }
  return workspace
}

/**
 * ADC lý tưởng: đúng nửa bước làm tròn lên. Chỉ chuẩn hóa sai số IEEE-754 trong
 * 1 ULP của toàn thang điện áp (không phải dung sai của bộ giải SPICE).
 */
export function idealAdcCode(volts: number, reference: number, bits: number): number {
  if (!Number.isFinite(volts) || !Number.isFinite(reference) || reference <= 0 || volts < 0 || volts > reference ||
      !Number.isInteger(bits) || bits < 1 || bits > 24) throw Error('Điện áp hoặc độ phân giải ADC không hợp lệ.')
  const max = 2 ** bits - 1
  const scaled = volts / reference * max
  const floor = Math.floor(scaled)
  const halfVolts = (floor + .5) / max * reference
  const ulp = 2 ** (Math.floor(Math.log2(reference)) - 52)
  return floor < max && Math.abs(volts - halfVolts) <= ulp ? floor + 1 : Math.round(scaled)
}

export function formatSpiceDelta(delta: number): string {
  if (delta === 0) return '0'
  if (delta >= .001) return delta.toLocaleString('vi-VN', { maximumSignificantDigits: 4 })
  const [coefficient, exponent] = delta.toExponential(3).split('e')
  const superscript = Array.from(String(Number(exponent)), digit => digit === '-' ? '⁻' : '⁰¹²³⁴⁵⁶⁷⁸⁹'[Number(digit)]).join('')
  return Number(coefficient).toLocaleString('vi-VN', { maximumSignificantDigits: 4 }) + ' × 10' + superscript
}

function sketch(model: MotionModel, v: Settings, board: LabBoard, fault?: Fault, solvedTap?: number): Observation {
  const profile = sketchBoards.find(p => p.id === board)
  if (!profile) throw Error('Thiếu hồ sơ trình thông dịch.')
  const workspace = workingCopy(model, v, board, fault)
  const { doc, pinMap } = workspace
  const gpio = (role: keyof typeof pinMap) => pinDisplayName(board, pinMap[role])
  const vin = board === 'esp32-devkit' ? 3.3 : 5
  const controls: ControlState = {}
  const pot = model.id === 'pot-dimmer'
  const light = model.id === 'night-light'
  const button = model.id === 'button-led'
  const sensor = doc.parts.find(p => p.type === (pot ? 'potentiometer' : light ? 'ldr' : button ? 'button' : 'ultrasonic'))
  const ldr = light ? calculateLdrDivider(v.light, { supplyVolts: vin }) : undefined
  if (solvedTap !== undefined && (!pot || !Number.isFinite(solvedTap) || solvedTap < 0 || solvedTap > vin)) throw Error('Điện áp ADC không hợp lệ.')
  if (sensor) {
    if (pot) controls[sensor.id] = solvedTap === undefined ? v.percent / 100 : solvedTap / vin
    if (ldr) controls[sensor.id] = ldr.normalizedPercent / 100
    if (button) controls[sensor.id] = Boolean(v.pressed)
    if (model.id === 'ultrasonic') controls[sensor.id + ':distance'] = v.distance
  }
  const setup: Record<number, LivePinState> = button ? { [pinMap.input]: { mode: 'input_pullup', level: true } } : {}
  const initial = evaluateFreestyleCircuit(doc, pinMap, setup, controls, board)
  const drive = initial.inputs.find(i => i.pin === pinMap.input)
  if (pot || light) {
    if (!sensor || !drive || drive.source !== sensor.id) return {
      workspace, readings: [['ADC', 'Không xác định', ''], ['LED', 'Chưa tính', '']], data: {},
      flow: ['Chia áp', gpio('input') + ' hở', 'Dừng tính'],
      advice: 'Không gán 0 cho chân ADC đang thả nổi. Nối lại đường từ điểm chia áp tới ' + gpio('input') + ' rồi chạy lại.',
    }
  }
  const compiled = compileSketch(workspace.code, profile)
  if (!compiled.ok) throw Error('Dòng ' + compiled.error.line + ': ' + compiled.error.message)
  const runner = compiled.run
  const tap = pot && drive ? solvedTap ?? vin * drive.analog : undefined
  if ((pot || light) && drive) {
    // Keep the raw voltage for the readout. Feed the ideal ADC code to the sketch
    // via its normalized adapter so that its analogRead, Serial and PWM share one code.
    runner.setAnalogInput(pinMap.input, tap === undefined ? drive.analog : idealAdcCode(tap, vin, profile.adcBits) / (2 ** profile.adcBits - 1))
  }
  if (button && drive) runner.setDigitalInput(pinMap.input, drive.digital)
  runner.setPeripherals(initial.peripherals)
  const frame = runner.advance(v.clock ?? 55)
  runner.stop()
  if (frame.error) throw Error(frame.error.message)
  const pins: Record<number, LivePinState> = {}
  for (const [key, state] of Object.entries(frame.pins)) {
    if (state.mode !== 'unset') pins[Number(key)] = { ...state, mode: state.mode }
  }
  const result = evaluateFreestyleCircuit(doc, pinMap, pins, controls, board)
  const signal = pins[pinMap.ledOut]
  const trace = frame.serial.trim()
  const outPin = gpio('ledOut')
  const base = { workspace, trace }
  if (model.id === 'ultrasonic') {
    const sonar = initial.peripherals.find(p => p.kind === 'ultrasonic')
    const cm = trace && Number.isFinite(Number(trace)) ? Number(trace) : undefined
    return {
      ...base, readings: [['ECHO quy ước', sonar ? Math.round(sonar.distanceCm * 58) : 'Không có', sonar ? 'µs' : ''], ['Serial', cm ?? 'Không có', cm === undefined ? '' : 'cm']],
      data: cm === undefined ? {} : { cm }, flow: [gpio('trig'), 'Vật cản', gpio('echo'), 'Serial'],
      advice: cm === undefined ? 'Không nhận được ECHO. Kiểm tra ' + gpio('echo') + ', nguồn 5 V, GND chung và mạch hạ mức cho board 3,3 V.' : 'Độ rộng xung theo mô hình cảm biến, không phải cạnh thu trên phần cứng.',
    }
  }
  if (!signal || signal.mode !== 'output') throw Error('Không có đầu ra từ sketch; không suy đoán trạng thái tải.')
  if (model.id === 'servo-pulse') {
    const angle = result.outputs.find(item => item.kind === 'servo')?.angle
    const rises = frame.events[pinMap.ledOut]?.filter(e => e.level) ?? []
    if (signal.servoPulseUs === undefined || rises.length < 2) throw Error('Chưa đo đủ hai cạnh xung servo.')
    const period = rises[1].simulatedMilliseconds - rises[0].simulatedMilliseconds
    const data: Settings = { pulse: signal.servoPulseUs, period }
    if (angle !== undefined) {
      data.angle = angle
      data.x = sliderPosition(angle, v.radius, v.rod)
    }
    return {
      ...base, data, readings: [['HIGH thực thi', data.pulse, 'µs'], ['Góc lệnh', angle ?? 'Chưa biết', angle === undefined ? '' : '°'], ['Tọa độ x', data.x ?? 'Chưa biết', angle === undefined ? '' : 'mm']],
      flow: [outPin, 'Xung servo', 'Góc lệnh', 'Tịnh tiến'],
      advice: angle === undefined ? 'Chân board vẫn có xung. Kiểm tra dây từ ' + outPin + ' tới SIG và nguồn riêng của servo.' : 'Độ rộng đo trên thời gian ảo của sketch có cả chi phí lệnh. Kiểm tra giới hạn hãng trước khi dùng servo thật.',
    }
  }
  if (model.id === 'motor') {
    const motor = result.outputs.find(item => item.kind === 'motor')
    if (!motor) throw Error('Thiếu tải động cơ.')
    const protection = getMotorProtection(doc)
    return {
      ...base, data: { high: Number(signal.level), on: Number(motor.direction !== 0) },
      readings: [[outPin, signal.level ? 'HIGH' : 'LOW', ''], ['Tải giả lập', motor.direction ? 'Đóng' : 'Ngắt', ''], ['Diode hồi tiếp', protection.flyback ? 'Có' : 'Thiếu', '']],
      flow: [outPin, 'Transistor', 'Động cơ'],
      advice: fault ? 'Serial chỉ phản ánh lệnh. Kiểm tra dây từ ' + outPin + ' qua điện trở điều khiển transistor.' : 'Theo dõi trạng thái tải, không suy ra tốc độ từ lệnh HIGH. Kiểm tra nguồn riêng, GND chung và diode hồi tiếp.',
    }
  }
  const led = result.outputs.find(item => item.kind === 'led')
  if (!led || led.missingResistor) throw Error('Thiếu LED hoặc điện trở nối tiếp. Không tính dòng.')
  const duty = signal.pwm ?? Number(signal.level)
  const current = led.on ? 1000 * Math.max(vin - 2, 0) * duty / v.ohm : 0
  const data: Settings = { duty, current, on: Number(led.on), vin }
  const readings: Reading[] = []
  const flow = [gpio('input'), outPin, 'LED']
  let trial: SpiceTrial | undefined
  if (button) {
    const high = drive?.digital ?? true
    data.button = Number(high)
    readings.push([gpio('input'), high ? 'HIGH' : 'LOW', ''], [outPin, signal.level ? 'HIGH' : 'LOW', ''])
    flow.unshift('Nút')
  } else {
    const serial = trace.match(/^(?:ADC )?(\d+)$/)
    if (!serial || !drive || !frame.analogReads.includes(pinMap.input)) throw Error('Không có số ADC từ sketch.')
    data.adc = Number(serial[1])
    data.volts = tap ?? drive.analog * vin
    data.pwm = Math.round(duty * 255)
    readings.push([gpio('input'), data.volts, 'V'], ['ADC ' + profile.adcBits + ' bit', data.adc, ''])
    if (pot) {
      if (signal.pwm === undefined) throw Error('Sketch không phát PWM.')
      readings.push(['PWM ' + outPin, data.pwm, '/255'])
      if (v.percent > 0 && v.percent < 100) trial = {
        netlist: ['Ideal pot', 'V1 IN 0 DC ' + vin, 'R1 IN OUT ' + (100 - v.percent) * 100, 'R2 OUT 0 ' + v.percent * 100, '.op', '.end'].join('\n'),
        reference: vin * v.percent / 100, tolerance: 0.001, unit: 'V', probe: 'v(out)',
      }
    } else readings.push(['LDR', (ldr?.ldrResistanceOhms ?? 0) / 1000, 'kΩ'])
    flow.unshift(pot ? 'Biến trở' : 'LDR')
  }
  readings.push(['I LED ước tính', current, 'mA'])
  const advice = fault === 'ledOut' ? 'Sketch vẫn chạy nhưng đường tới LED bị hở. Nối lại ' + outPin + ' qua điện trở tới chân dài LED.'
    : fault === 'input' ? 'Nút không còn kéo chân xuống GND. Điện trở kéo lên giữ ' + gpio('input') + ' ở HIGH.'
      : pot ? 'Dòng LED là trung bình theo duty. Thử rút dây LED để phân biệt giá trị trong code và trạng thái tải.'
        : light ? 'Ánh sáng tăng làm điện trở LDR giảm, điện áp ADC tăng. Bàn tự do dùng tỉ lệ điện áp chuẩn hóa.'
          : 'Chân kéo lên là HIGH khi thả. Nhấn nút kéo nó xuống LOW để sketch bật LED.'
  return { ...base, readings, data, flow, advice, trial }
}

export function observe(id: string, inputs: Settings = {}, board: string = 'arduino-uno-r3', fault?: Fault, solvedTap?: number): Observation {
  const model = findMotionModel(id)
  if (!model || (board !== 'arduino-uno-r3' && board !== 'esp32-devkit')) throw Error('Chưa hỗ trợ mô hình hoặc board này.')
  if (fault !== undefined && (!model.faults || !Object.hasOwn(model.faults, fault))) throw Error('Lỗi thử không thuộc mô hình này.')
  if (solvedTap !== undefined && (id !== 'pot-dimmer' || fault === 'input')) throw Error('Không thể cấp mẫu điện áp vào ngõ ADC này.')
  const v = validateModelSettings(model, inputs)
  const result = model.sample ? sketch(model, v, board, fault, solvedTap)
    : model.evidence === 'analytic' ? analog(model.id, v) : mechanisms(model.id, v)
  if (Object.values(result.data).some(value => !Number.isFinite(value))) throw Error('Kết quả không hữu hạn.')
  return result
}

/** Keep ADC agreement separate: even a passing analog tolerance can straddle a genuine code transition. */
export function replayPotFromSpice(values: Settings, board: LabBoard, fault: Fault | undefined, measured: number, nominalAdc: number) {
  const { data } = observe('pot-dimmer', values, board, fault, measured)
  return { adc: data.adc, pwm: data.pwm, volts: data.volts, current: data.current, adcDifference: data.adc - nominalAdc }
}

/** Fixed, scoped checks only. No implicit solver fallback or arbitrary user netlist. */
export function compareTrial(id: string, trial: SpiceTrial, series: readonly SpiceSeriesLike[]) {
  const practice = findSpicePractice(id)
  const variant = trial.variant === undefined ? undefined : practice?.variants[trial.variant]
  const measured = variant && practice ? practiceValue(practice, variant, series) : probeValue(series, trial.probe, 0)
  if (measured === undefined || !Number.isFinite(measured)) throw Error('Thiếu dữ liệu tại điểm đối chiếu.')
  const delta = Math.abs(measured - trial.reference)
  return { measured, delta, passed: delta <= trial.tolerance }
}
