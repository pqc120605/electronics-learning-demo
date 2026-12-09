import type { CircuitDocV2 } from '../circuitDocV2'
import type { CircuitNetIndexV2 } from '../circuitNetsV2'
import { canWireBoardPin, getBenchBoardProfile } from '../boardCircuitPins'

type Connection = { a: string; b: string; strong: boolean }

/** Bounded connection checks, not ERC or a current/voltage/thermal calculation.
 * Nets already include wires, breadboard strips, footprints and board aliases.
 * Only the evaluator's closed strong paths conduct here; resistors do not.
 */
export function freestyleDiagnostics(doc: CircuitDocV2, index: CircuitNetIndexV2, edges: readonly Connection[], outputRoles: readonly string[]) {
  const net = (part: string, pin: string) => index.netOf(`${part}:${pin}`)?.key ?? `${part}:${pin}`
  const adjacency = new Map<string, Set<string>>()
  for (const edge of edges) if (edge.strong) {
    for (const [from, to] of [[edge.a, edge.b], [edge.b, edge.a]]) {
      const neighbors = adjacency.get(from) ?? new Set<string>()
      neighbors.add(to); adjacency.set(from, neighbors)
    }
  }
  const connected = (from: string, to: string) => {
    const seen = new Set([from]), queue = [from]
    for (let i = 0; i < queue.length; i++) {
      if (queue[i] === to) return true
      for (const neighbor of adjacency.get(queue[i]) ?? []) if (!seen.has(neighbor)) {
        seen.add(neighbor); queue.push(neighbor)
      }
    }
    return false
  }
  const supplies = doc.parts.flatMap(part => {
    if (part.type === 'battery') return [{ label: part.id, positive: net(part.id, 'positive'), ground: net(part.id, 'negative') }]
    if (part.type !== 'board') return []
    const physical = part.boardProfile ? getBenchBoardProfile(part.boardProfile.boardId)?.pins.filter(canWireBoardPin) ?? [] : []
    const grounds = [...new Set(['gnd', ...physical.filter(pin => pin.role === 'ground').map(pin => pin.id)].map(pin => net(part.id, pin)))]
    const powers = [{ id: 'vcc', label: 'VCC / 3V3' }, { id: 'v5', label: '5V / VIN' }, ...physical.filter(pin => pin.role === 'power')]
    const uniquePowers = new Map(powers.map(pin => [net(part.id, pin.id), pin.label]))
    return [...uniquePowers].flatMap(([positive, label]) => grounds.map(ground => ({ label: `${part.id} · ${label}`, positive, ground })))
  })
  const warnings = supplies.filter(supply => connected(supply.positive, supply.ground))
    .map(supply => `Nối tắt nguồn ${supply.label} với GND qua dây hoặc tiếp điểm đóng. Ngắt nguồn thật và sửa đường nối trước khi lắp; kiểm tra này không tính dòng điện hay nhiệt.`)
  const outputs = doc.parts.filter(part => part.type === 'board').flatMap(part => outputRoles.map(role => net(part.id, role)))
  const highCandidates = [...supplies.map(supply => supply.positive), ...outputs]
  const lowCandidates = [...supplies.map(supply => supply.ground), ...outputs]
  const missingResistors = new Set<string>()
  for (const led of doc.parts.filter(part => part.type === 'led')) {
    const anode = net(led.id, 'anode'), cathode = net(led.id, 'cathode')
    if (!connected(anode, cathode) && highCandidates.some(source => connected(source, anode)) && lowCandidates.some(sink => connected(sink, cathode))) {
      missingResistors.add(led.id)
      warnings.push(`${led.id}: LED có đường nối trực tiếp tới nguồn/GPIO và đường về, thiếu điện trở hạn dòng — mạch thật có thể hỏng LED hoặc chân GPIO.`)
    }
  }
  return { warnings, missingResistors }
}
