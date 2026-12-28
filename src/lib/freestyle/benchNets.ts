import { getComponentDefinition } from '../../data/componentRegistry'
import type { CircuitDocV2 } from '../circuitDocV2'
import type { CircuitNetIndexV2 } from '../circuitNetsV2'
import type { CircuitEvaluation } from './freestyleCircuit'

export type BenchNetPoint = { key: string; partId: string; label: string }
export type BenchNet = { key: string; name: string; kind: 'ground' | 'power' | 'signal' | 'other'; points: BenchNetPoint[]; wireIds: string[]; holes: number; level?: string }

const RAILS: Record<string, [string, BenchNet['kind']]> = { gnd: ['GND', 'ground'], vcc: ['Nguồn VCC', 'power'], v5: ['Nguồn 5 V', 'power'], negative: ['Cực âm nguồn', 'ground'], positive: ['Cực dương nguồn', 'power'] }

/** Every electrical net that joins something, read from the same index the simulator uses. */
export function listBenchNets(doc: CircuitDocV2, index: CircuitNetIndexV2, evaluation?: Pick<CircuitEvaluation, 'netLevels'>, boardPin?: (pinId: string) => string | undefined): BenchNet[] {
  const types = new Map(doc.parts.map(part => [part.id, part.type]))
  let unnamed = 0
  const seen = new Set<string>()
  const nets = index.netsList().flatMap(net => {
    if (seen.has(net.key)) return []
    seen.add(net.key)
    const points = [...net.endpoints].flatMap(key => {
      const split = key.indexOf(':'), partId = key.slice(0, split), pinId = key.slice(split + 1), type = types.get(partId)
      if (!type) return []
      const label = type === 'board' ? boardPin?.(pinId) ?? pinId : getComponentDefinition(type)?.pins.find(pin => pin.id === pinId)?.label ?? pinId
      return [{ key, partId, pinId, type, label: `${partId} · ${label}` }]
    })
    // A pin alone in its breadboard strip joins nothing yet.
    if (!net.wireIds.size && new Set(points.map(point => point.partId)).size < 2) return []
    const rail = points.filter(point => point.type === 'board' || point.type === 'battery').map(point => RAILS[point.pinId]).find(Boolean)
    const signal = points.find(point => point.type === 'board')
    const level = evaluation?.netLevels.get(net.key)
    return [{
      key: net.key, kind: rail?.[1] ?? (signal ? 'signal' as const : 'other' as const),
      name: rail?.[0] ?? (signal ? `Chân ${signal.label.split(' · ')[1]}` : ''),
      points: points.map(({ key, partId, label }) => ({ key, partId, label })).sort((a, b) => a.label.localeCompare(b.label, 'vi', { numeric: true })),
      wireIds: [...net.wireIds].sort((a, b) => a.localeCompare(b, 'vi', { numeric: true })), holes: net.holes.size,
      level: level && (level.level === 'float' ? 'thả nổi' : level.level === 'divider' ? 'giữa hai điện trở' : level.pwm !== undefined ? `PWM ${Math.round(level.pwm * 100)}%` : level.level === 'high' ? 'HIGH' : 'LOW'),
    } satisfies BenchNet]
  })
  const order = { ground: 0, power: 1, signal: 2, other: 3 }
  return nets.sort((a, b) => order[a.kind] - order[b.kind] || a.name.localeCompare(b.name, 'vi', { numeric: true }))
    .map(net => net.name ? net : { ...net, name: `Nút ${++unnamed}` })
}

export function searchBenchNets(nets: readonly BenchNet[], query: string): BenchNet[] {
  const words = query.trim().toLocaleLowerCase('vi').split(/\s+/).filter(Boolean)
  return nets.filter(net => {
    const text = [net.name, ...net.points.map(point => point.label), ...net.wireIds].join(' ').toLocaleLowerCase('vi')
    return words.every(word => text.includes(word))
  })
}

/** What the chosen point shows right now, and which model says so. */
export function describePoint(input: {
  net: string; evaluation: Pick<CircuitEvaluation, 'netLevels'>; readings: 'live' | 'previous' | 'none'; coupled?: boolean
}): { value: string; source: string } {
  if (input.readings === 'none') return { value: 'chưa có giá trị', source: 'Bấm Chạy để quan sát.' }
  const when = input.readings === 'previous' ? 'Lượt trước. ' : ''
  const level = input.evaluation.netLevels.get(input.net)
  const logic = `${when}Mức logic lý tưởng, không phải điện áp đo.`
  if (input.coupled || !level) return { value: 'chưa hỗ trợ', source: `${when}Mô hình đang chạy không đọc được điểm này.` }
  if (level.rail) return { value: level.rail === 'gnd' ? 'GND' : 'nguồn', source: `${when}Nối thẳng vào đường nguồn.` }
  if (level.pwm !== undefined) return { value: `PWM ${Math.round(level.pwm * 100)}%`, source: `${when}Tỉ lệ thời gian ở HIGH do code đặt.` }
  if (level.level === 'divider' || !level.strong && level.level !== 'float') return { value: level.level === 'divider' ? 'giữa hai điện trở' : `${level.level.toUpperCase()} qua điện trở`, source: `${when}Mô hình logic không tính điện áp này. Dùng SPICE.` }
  if (level.level === 'float') return { value: 'thả nổi', source: `${when}Không có gì giữ mức điểm này.` }
  return { value: level.level === 'high' ? 'HIGH' : 'LOW', source: logic }
}
