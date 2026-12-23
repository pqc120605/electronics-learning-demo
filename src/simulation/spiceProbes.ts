/**
 * Probe dòng/áp cho SPICE workbench (2026-11-14, cải tiến #7).
 *
 * Dòng R/C/L/D được lấy từ ngspice. Khi dùng ammeter, nguồn 0 V mắc nối tiếp:
 *   R1 A B 1k  ->  R1 A __mmp_r1 1k  +  VMMP_R1 __mmp_r1 B DC 0
 * Với quá độ, lưu dòng nội bộ bằng .save để giữ nguyên hệ phương trình và bước
 * thời gian. Thêm nguồn 0 V có thể làm lệch kết quả số của mạch hồi tiếp phi tuyến.
 * DC/AC giữ ammeter 0 V. Dòng dương đi từ nút thứ nhất sang nút thứ hai.
 * Chỉ chạy sau khi netlist đã qua inspectSpiceNetlist.
 */

export type SpiceElementKind = 'R' | 'C' | 'L' | 'D' | 'V' | 'I' | 'Q' | 'M'

export type SpiceTopologyElement = {
  name: string
  kind: SpiceElementKind
  /** Nút theo thứ tự trong netlist, đã chuẩn hóa chữ thường như ngspice. */
  nodes: string[]
  value?: string
}

export type SpiceTopology = { elements: SpiceTopologyElement[]; nodes: string[] }

export type SpiceSeriesLike = { name: string; type: string; values: number[] }

const PROBE_NODE_PREFIX = '__mmp_'
const PROBE_SOURCE_PREFIX = 'vmmp_'
const TWO_TERMINAL_PROBED = new Set<SpiceElementKind>(['R', 'C', 'L', 'D'])
const TERMINALS: Record<SpiceElementKind, number> = { R: 2, C: 2, L: 2, D: 2, V: 2, I: 2, Q: 3, M: 4 }

function meaningfulLines(netlist: string): string[] {
  return netlist.replace(/\r\n?/g, '\n').split('\n')
}

export function parseSpiceTopology(netlist: string): SpiceTopology {
  const elements: SpiceTopologyElement[] = []
  // ngspice reserves the first physical line for the title, even if blank or '*'.
  const lines = meaningfulLines(netlist).slice(1).map(line => line.trim()).filter(line => line && !line.startsWith('*'))
  for (const line of lines) {
    if (line.startsWith('.')) continue
    const tokens = line.split(/\s+/)
    const kind = tokens[0][0]?.toUpperCase() as SpiceElementKind
    if (!(kind in TERMINALS)) continue
    const count = TERMINALS[kind]
    if (tokens.length < count + 1) continue
    elements.push({ name: tokens[0].toLowerCase(), kind, nodes: tokens.slice(1, count + 1).map(node => node.toLowerCase()), value: tokens.slice(count + 1).join(' ') || undefined })
  }
  const nodes = [...new Set(elements.flatMap(element => element.nodes))].sort((left, right) => left === '0' ? 1 : right === '0' ? -1 : left.localeCompare(right, 'en'))
  return { elements, nodes }
}

/** Lưu dòng quá độ nội bộ; DC/AC dùng ammeter 0 V. Không sửa netlist được lưu của người dùng. */
export function instrumentSpiceNetlist(netlist: string): { netlist: string; currentSeries: Record<string, string> } {
  const currentSeries: Record<string, string> = {}
  const lines = meaningfulLines(netlist)
  const transient = lines.slice(1).some(line => /^\s*\.tran\b/i.test(line))
  if (transient) {
    const vectors = parseSpiceTopology(netlist).elements.filter(element => TWO_TERMINAL_PROBED.has(element.kind)).flatMap(element => {
      // .save all already includes the inductor branch current.
      if (element.kind === 'L') {
        currentSeries[element.name] = 'i(' + element.name + ')'
        return []
      }
      const vector = '@' + element.name + '[' + (element.kind === 'D' ? 'id' : 'i') + ']'
      currentSeries[element.name] = 'i(' + vector + ')'
      return [vector]
    })
    const save = '.save all ' + vectors.join(' ')
    return { netlist: vectors.length ? lines.map(line => /^\s*\.end\s*$/i.test(line) ? save + '\n' + line : line).join('\n') : netlist, currentSeries }
  }
  const out: string[] = []
  for (const [index, raw] of lines.entries()) {
    const line = raw.trim()
    if (index === 0) { out.push(raw); continue }
    if (!line || line.startsWith('*') || line.startsWith('.')) { out.push(raw); continue }
    const tokens = line.split(/\s+/)
    const kind = tokens[0][0]?.toUpperCase() as SpiceElementKind
    if (!TWO_TERMINAL_PROBED.has(kind) || tokens.length < 4) { out.push(raw); continue }
    const name = tokens[0].toLowerCase()
    const probeNode = `${PROBE_NODE_PREFIX}${name}`
    const probeSource = `${PROBE_SOURCE_PREFIX}${name}`
    out.push([tokens[0], tokens[1], probeNode, ...tokens.slice(3)].join(' '))
    out.push(`${probeSource} ${probeNode} ${tokens[2]} DC 0`)
    currentSeries[name] = `i(${probeSource})`
  }
  return { netlist: out.join('\n'), currentSeries }
}

/** Chuẩn hóa dòng nội bộ/ammeter thành i(tên phần tử) và bỏ điện áp nút phụ. */
export function cleanProbeSeries<T extends SpiceSeriesLike>(series: T[]): T[] {
  return series
    .filter(item => !item.name.toLowerCase().startsWith(`v(${PROBE_NODE_PREFIX}`))
    .map(item => {
      const match = /^i\(vmmp_(.+)\)$/i.exec(item.name)
      const native = /^i\(@(.+)\[(?:i|id)\]\)$/i.exec(item.name)
      const element = match?.[1] ?? native?.[1]
      return element ? { ...item, name: `i(${element.toLowerCase()})`, type: 'current' } : item
    })
}

export function voltageSeriesName(node: string): string { return `v(${node.toLowerCase()})` }
export function currentSeriesName(element: string): string { return `i(${element.toLowerCase()})` }

/** Giá trị tại chỉ số mẫu; nút đất luôn 0 V theo định nghĩa SPICE. */
export function probeValue(series: readonly SpiceSeriesLike[], name: string, index: number): number | undefined {
  if (name === 'v(0)') return 0
  const found = series.find(item => item.name.toLowerCase() === name)
  const value = found?.values[Math.min(index, (found?.values.length ?? 1) - 1)]
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined
}

export { formatEngineering } from '../lib/engineeringFormat'
