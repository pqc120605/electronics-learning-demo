import { circuitEndpointId, type CircuitDocV2, type CircuitEndpointV2 } from './circuitDocV2'
import { createNetIndexV2, type CircuitNetV2 } from './circuitNetsV2'
import { addWire } from './circuitDocEdits'
import { footprintHoles, resolveCircuitPartGeometry } from './mountResolve'

const boardKey = (pin: string) => 'board-1:' + pin
export const LESSON_GND: CircuitEndpointV2 = { kind: 'pin', partId: 'board-1', pinId: 'gnd' }
export const LESSON_RETURN_HOLE: CircuitEndpointV2 = { kind: 'hole', holeId: 'bb1:T-:2' }
const hasCoordinates = (point?: readonly number[]) => !!point && point.length === 3 && point.every(Number.isFinite)

/** Only this known ESP32 educational fixture has these legacy role aliases. No PIN assignment or fallback geometry. */
export function lessonBoardPins(doc: CircuitDocV2) {
  const board = doc.parts.find(part => part.id === 'board-1' && part.type === 'board')
  if (doc.lessonId !== 'blink' || !board || board.boardProfile) return { aliases: new Map<string, string>(), unavailable: new Map<string, string>() }
  const pins = resolveCircuitPartGeometry(board, doc.lessonId)?.pinsMm
  const a = pins?.input, b = pins?.trig
  const aliases = new Map<string, string>()
  if (hasCoordinates(a) && hasCoordinates(b) && a!.every((value, i) => value === b![i])) aliases.set(boardKey('trig'), 'input')
  const unavailable = new Map<string, string>()
  if (!hasCoordinates(pins?.v5)) unavailable.set(boardKey('v5'), 'Chân 5V chưa có tọa độ xác minh cho mẫu này. Không dùng thay VIN. Bài LED dùng GPIO 23 và GND.')
  return { aliases, unavailable }
}

export function canonicalLessonEndpoint(doc: CircuitDocV2, endpoint: CircuitEndpointV2): CircuitEndpointV2 {
  if (endpoint.kind !== 'pin') return endpoint
  const pinId = lessonBoardPins(doc).aliases.get(circuitEndpointId(endpoint))
  return pinId ? { ...endpoint, pinId } : endpoint
}

export function lessonConnectionIssue(doc: CircuitDocV2, from: CircuitEndpointV2, to: CircuitEndpointV2) {
  const { unavailable } = lessonBoardPins(doc)
  const unsupported = unavailable.get(circuitEndpointId(from)) || unavailable.get(circuitEndpointId(to))
  if (unsupported) return unsupported
  const first = canonicalLessonEndpoint(doc, from)
  const second = canonicalLessonEndpoint(doc, to)
  return circuitEndpointId(first) === circuitEndpointId(second) ? 'Hai đầu dây đang ở cùng một điểm nối vật lý. Chọn điểm khác.' : ''
}

export type LessonLedInspection = {
  message: string
  kind: 'power-short' | 'short' | 'wiring' | 'ok'
  net?: CircuitNetV2
  missingReturn?: boolean
}

/** Check hard shorts before the exercise's expected path. Nets conduct via wires/holes, not through component bodies. */
export function inspectLessonLed(doc: CircuitDocV2): LessonLedInspection {
  // Normalize only the analysis copy, so any earlier draft using either legacy alias has the same topology.
  const aliases = lessonBoardPins(doc).aliases
  const resolve = (endpoint: CircuitEndpointV2): CircuitEndpointV2 => {
    const pinId = aliases.get(circuitEndpointId(endpoint))
    return endpoint.kind === 'pin' && pinId ? { ...endpoint, pinId } : endpoint
  }
  const index = createNetIndexV2(aliases.size ? {
    ...doc, wires: doc.wires.map(wire => ({ ...wire, from: resolve(wire.from), to: resolve(wire.to) })),
  } : doc)
  const ground = index.netOf(boardKey('gnd')), supply = index.netOf(boardKey('vcc')), five = index.netOf(boardKey('v5'))
  const powerShort = (label: string, net: CircuitNetV2) => ({ kind: 'power-short' as const, message: 'Nối tắt ' + label + '. Không cấp nguồn hoặc lắp thật. Tháo dây vừa nối rồi kiểm tra lại.', net })
  const short = (message: string, net: CircuitNetV2) => ({ kind: 'short' as const, message, net })
  const wiring = (message: string) => ({ kind: 'wiring' as const, message })
  if (supply && supply === ground) return powerShort('3V3 và GND', supply)
  if (five && five === ground) return powerShort('5V và GND', five)
  if (supply && supply === five) return powerShort('3V3 và 5V', supply)
  const out = index.netOf(boardKey('ledOut')), a = index.netOf('res-1:a'), b = index.netOf('res-1:b')
  const anode = index.netOf('led-1:anode'), cathode = index.netOf('led-1:cathode')
  if (out && out === ground) return short('GPIO 23 đang nối thẳng tới GND. Tháo dây nối tắt trước khi thử tiếp.', out)
  if (out && (out === supply || out === five)) return short('GPIO 23 đang nối thẳng vào nguồn. Tháo dây nối tắt trước khi thử tiếp.', out)
  if (a && a === b) return short('Hai đầu điện trở đang thông nhau. Tách hai đầu sang hai hàng khác nhau.', a)
  if (anode && anode === cathode) return short('Đường dây đang nối tắt LED. Tách chân dài và chân ngắn LED.', anode)
  const resistorOut = out && out === b ? a : b
  const hint = (partId: string, pinId: string) => {
    const part = doc.parts.find(p => p.id === partId)
    if (!part) return ''
    const index = resolveCircuitPartGeometry(part,doc.lessonId)?.legsMm.findIndex(leg => leg.pinId === pinId)
    const leg = index === undefined ? undefined : footprintHoles(part,undefined,doc.breadboards[0]?.spec)?.[index]
    return leg ? ' Kiểm tra cột ' + leg.column + ' (dải ' + (leg.row <= 'e' ? 'a–e' : 'f–j') + ').' : ''
  }
  if (out !== a && out !== b) return wiring('Thiếu đường từ GPIO 23 tới điện trở.' + hint('res-1','a'))
  if (!resistorOut || resistorOut !== anode) return wiring('Chưa nối đầu kia của điện trở với chân dài LED.' + hint('led-1','anode'))
  if (!cathode || cathode !== ground) return {
    ...wiring('Chân ngắn LED chưa có đường về GND.' + hint('led-1','cathode')),
    missingReturn: true,
  }
  if ([out, resistorOut, cathode].some(net => net && [...net.endpoints].some(key => key.startsWith('board-1:') && key !== boardKey('ledOut') && key !== boardKey('gnd')))) {
    return wiring('Có thêm chân board trên đường LED. Theo mẫu, chỉ nối GPIO 23 và GND.')
  }
  return { kind: 'ok', message: '' }
}

// Only show the shortcut and its highlighted target when the exact proposed
// wire restores the lesson path without a short or other wiring error.
export function canRepairLessonReturn(doc: CircuitDocV2): boolean {
  if (!inspectLessonLed(doc).missingReturn) return false
  const trial = addWire(doc, { id: 'return-check', from: LESSON_GND, to: LESSON_RETURN_HOLE, role: 'ground' })
  return trial.doc !== doc && !trial.issues.some(i => i.severity === 'error') && inspectLessonLed(trial.doc).kind === 'ok'
}
