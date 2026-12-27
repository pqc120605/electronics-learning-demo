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

/** Reads the drawn circuit like an ideal meter. It never guesses: a net fed through a
 * resistor, or by a second supply without a shared ground, has no reading. */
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
  const redVolts = voltsOf(redNet), blackVolts = voltsOf(blackNet)
  if (!redVolts || !blackVolts) {
    const which = !redVolts && !blackVolts ? 'Cả hai điểm' : !redVolts ? 'Điểm đỏ' : 'Điểm đen'
    return { connected: false, detail: `Không nối thông. ${which} đang hở, đi qua điện trở hoặc chưa rõ nguồn, nên mô hình logic không tính được. Dùng SPICE cho mạch analog.` }
  }
  const average = redVolts.average || blackVolts.average
  return {
    connected: false, volts: Math.round((redVolts.volts - blackVolts.volts) * 100) / 100, ...(average ? { average: true } : {}),
    detail: average ? 'Giá trị trung bình của xung PWM, tính theo mức logic lý tưởng.' : 'Tính theo nguồn và mức logic lý tưởng, chưa có sụt áp.',
  }
}
