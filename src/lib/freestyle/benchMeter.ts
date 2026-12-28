import { componentRegistry } from '../../data/componentRegistry'
import type { CircuitDocV2 } from '../circuitDocV2'
import type { CircuitNetIndexV2 } from '../circuitNetsV2'
import type { CircuitEvaluation } from './freestyleCircuit'

export type MeterReading = {
  /** Same electrical net through wires, breadboard strips and board copper. */
  connected: boolean
  /** Ideal difference, red minus black. Undefined when the logic model cannot know it. */
  volts?: number
  /** The value is the average of a PWM signal. */
  average?: boolean
  detail: string
}

type NetVolts = { volts: number; average?: boolean } | undefined

/** Reads the drawn circuit like an ideal meter. It never guesses: a net behind
 * anything but plain resistors, or fed by a second supply without a shared ground, has no reading. */
export function readBenchMeter(input: {
  doc: CircuitDocV2
  netIndex: CircuitNetIndexV2
  evaluation: Pick<CircuitEvaluation, 'netLevels'>
  logicVolts: number
  red: string
  black: string
}): MeterReading {
  const { doc, netIndex, evaluation, logicVolts, red, black } = input
  const keyOf = (endpoint: string) => netIndex.netOf(endpoint)?.key ?? endpoint
  const redNet = keyOf(red), blackNet = keyOf(black)
  if (redNet === blackNet) return { connected: true, volts: 0, detail: 'Hai điểm nối thông với nhau qua dây hoặc breadboard.' }

  const board = doc.parts.find(part => part.type === 'board')
  if (!board) return { connected: false, detail: 'Không nối thông. Cần có board trên bàn để đọc điện áp theo GND của board.' }
  const ground = keyOf(`${board.id}:gnd`)
  const batteries = doc.parts.filter(part => part.type === 'battery')
  if (batteries.some(part => keyOf(`${part.id}:negative`) !== ground)) {
    return { connected: false, detail: 'Không nối thông. Có nguồn riêng chưa chung GND với board nên không xác định được điện áp giữa hai điểm.' }
  }

  const supplies = new Map<string, number>()
  supplies.set(keyOf(`${board.id}:v5`), 5)
  supplies.set(keyOf(`${board.id}:vcc`), logicVolts)
  supplies.set(ground, 0)
  const voltsOf = (net: string): NetVolts => {
    const supply = supplies.get(net)
    if (supply !== undefined) return { volts: supply }
    const level = evaluation.netLevels.get(net)
    if (!level?.strong) return undefined
    if (level.level === 'low') return { volts: 0 }
    if (level.level !== 'high') return undefined
    // A closed switch can pass 5 V, 3.3 V or a battery; the logic level does not say which.
    if (level.rail === 'vcc') return batteries.length || logicVolts !== 5 ? undefined : { volts: 5 }
    return level.pwm === undefined ? { volts: logicVolts } : { volts: logicVolts * level.pwm, average: true }
  }
  const solved = { used: false, boardPin: false }
  const read = (net: string): NetVolts => {
    const direct = voltsOf(net)
    if (direct) return direct
    const value = solveResistorNet(doc, keyOf, net, voltsOf)
    if (value) { solved.used = true; solved.boardPin ||= value.boardPin }
    return value
  }
  const redVolts = read(redNet), blackVolts = read(blackNet)
  if (!redVolts || !blackVolts) {
    const which = !redVolts && !blackVolts ? 'Cả hai điểm' : !redVolts ? 'Điểm đỏ' : 'Điểm đen'
    return { connected: false, detail: `Không nối thông. ${which} đang hở, đi qua điện trở hoặc chưa rõ nguồn, nên mô hình logic không tính được. Dùng SPICE cho mạch analog.` }
  }
  const average = redVolts.average || blackVolts.average
  return {
    connected: false, volts: Math.round((redVolts.volts - blackVolts.volts) * 100) / 100, ...(average ? { average: true } : {}),
    detail: solved.used ? `Tính theo mạng điện trở lý tưởng.${solved.boardPin ? ' Coi chân board nối vào đây không kéo dòng và không bật trở kéo bên trong.' : ''}` : average ? 'Giá trị trung bình của xung PWM, tính theo mức logic lý tưởng.' : 'Tính theo nguồn và mức logic lý tưởng, chưa có sụt áp.',
  }
}

/** Node voltage of a net joined to known nets only through resistors. Any other part on
 * the way (LED, sensor, capacitor…) makes the answer unknown, so it returns undefined. */
function solveResistorNet(doc: CircuitDocV2, keyOf: (endpoint: string) => string, start: string, known: (net: string) => NetVolts): (NonNullable<NetVolts> & { boardPin: boolean }) | undefined {
  const resistors = doc.parts.filter(part => part.type === 'resistor').map(part => ({ a: keyOf(`${part.id}:a`), b: keyOf(`${part.id}:b`), ohm: part.value?.ohm }))
  const nodes: string[] = [start], links: { from: number; to: string; ohm: number }[] = []
  for (let index = 0; index < nodes.length; index++) {
    for (const { a, b, ohm } of resistors) {
      if (a === b || (a !== nodes[index] && b !== nodes[index])) continue
      if (!ohm || ohm <= 0) return undefined
      const to = a === nodes[index] ? b : a
      links.push({ from: index, to, ohm })
      if (!known(to) && !nodes.includes(to)) nodes.push(to)
    }
  }
  if (!links.some(link => known(link.to))) return undefined
  const unknown = new Set(nodes)
  let boardPin = false
  for (const part of doc.parts) {
    if (part.type === 'resistor') continue
    const pins = part.type === 'board'
      ? doc.wires.flatMap(wire => [wire.from, wire.to]).flatMap(end => end.kind === 'pin' && end.partId === part.id ? [end.pinId] : [])
      : (componentRegistry.find(item => item.id === part.type)?.pins ?? []).map(pin => pin.id)
    if (!pins.some(pin => unknown.has(keyOf(`${part.id}:${pin}`)))) continue
    if (part.type !== 'board') return undefined
    boardPin = true
  }
  const matrix = nodes.map(() => new Array<number>(nodes.length + 1).fill(0))
  let average = false
  for (const { from, to, ohm } of links) {
    matrix[from][from] += 1 / ohm
    const fixed = known(to)
    if (fixed) { matrix[from][nodes.length] += fixed.volts / ohm; average ||= Boolean(fixed.average) }
    else matrix[from][nodes.indexOf(to)] -= 1 / ohm
  }
  for (let column = 0; column < nodes.length; column++) {
    const pivot = matrix.reduce((best, row, index) => index >= column && Math.abs(row[column]) > Math.abs(matrix[best][column]) ? index : best, column)
    if (Math.abs(matrix[pivot][column]) < 1e-15) return undefined
    ;[matrix[column], matrix[pivot]] = [matrix[pivot], matrix[column]]
    for (let row = 0; row < nodes.length; row++) {
      if (row === column) continue
      const factor = matrix[row][column] / matrix[column][column]
      for (let cell = column; cell <= nodes.length; cell++) matrix[row][cell] -= factor * matrix[column][cell]
    }
  }
  return { volts: matrix[0][nodes.length] / matrix[0][0], boardPin, ...(average ? { average } : {}) }
}
