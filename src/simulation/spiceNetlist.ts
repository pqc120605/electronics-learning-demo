const MAX_NETLIST_CHARACTERS = 16_000
const MAX_NETLIST_LINES = 160
const MAX_LINE_CHARACTERS = 400
const MAX_ANALYSIS_POINTS = 20_000
export const MAX_SPICE_RESULT_POINTS = MAX_ANALYSIS_POINTS
const NUMBER = '[+-]?(?:\\d+(?:\\.\\d*)?|\\.\\d+)(?:e[+-]?\\d+)?(?:meg|[tgkmunpf])?[a-z]*'
const SPICE_NUMBER = new RegExp(`^${NUMBER}$`, 'i')
const MODEL_PARAMETERS: Readonly<Record<string, ReadonlySet<string>>> = {
  D: new Set(['IS', 'N', 'RS', 'TT', 'CJO', 'VJ', 'M', 'EG', 'BV', 'IBV', 'TNOM']),
  NPN: new Set(['IS', 'BF', 'NF', 'ISE', 'NE', 'BR', 'NR', 'ISC', 'NC', 'VAF', 'VAR', 'IKF', 'IKR', 'RC', 'RB', 'RE', 'CJE', 'VJE', 'MJE', 'TF', 'TR', 'CJC', 'VJC', 'MJC', 'XTB', 'EG']),
  PNP: new Set(['IS', 'BF', 'NF', 'ISE', 'NE', 'BR', 'NR', 'ISC', 'NC', 'VAF', 'VAR', 'IKF', 'IKR', 'RC', 'RB', 'RE', 'CJE', 'VJE', 'MJE', 'TF', 'TR', 'CJC', 'VJC', 'MJC', 'XTB', 'EG']),
  NMOS: new Set(['VTO', 'KP', 'LAMBDA', 'PHI', 'GAMMA', 'IS', 'JS', 'PB', 'CJ', 'CJSW', 'MJ', 'MJSW', 'TOX', 'NSUB', 'UO', 'THETA', 'ETA', 'KAPPA']),
  PMOS: new Set(['VTO', 'KP', 'LAMBDA', 'PHI', 'GAMMA', 'IS', 'JS', 'PB', 'CJ', 'CJSW', 'MJ', 'MJSW', 'TOX', 'NSUB', 'UO', 'THETA', 'ETA', 'KAPPA']),
}

function validSource(source: string): boolean {
  const value = `(${NUMBER})`
  if (new RegExp(`^DC\\s+${NUMBER}(?:\\s+AC\\s+${NUMBER}(?:\\s+${NUMBER})?)?$`, 'i').test(source)) return true
  if (new RegExp(`^AC\\s+${NUMBER}(?:\\s+${NUMBER})?$`, 'i').test(source)) return true
  const args = `${NUMBER}(?:\\s+${NUMBER})*`
  const pulse = new RegExp(`^PULSE\\s*\\(\\s*${args}\\s*\\)$`, 'i').exec(source)
  if (pulse) {
    const count = pulse[0].match(new RegExp(NUMBER, 'gi'))?.length ?? 0
    if (count >= 7 && count <= 8) return true
  }
  const sine = new RegExp(`^SIN\\s*\\(\\s*${args}\\s*\\)$`, 'i').exec(source)
  if (sine) {
    const count = sine[0].match(new RegExp(NUMBER, 'gi'))?.length ?? 0
    if (count >= 3 && count <= 6) return true
  }
  return new RegExp(`^EXP\\s*\\(\\s*${value}\\s+${value}\\s+${value}\\s+${value}\\s+${value}\\s+${value}\\s*\\)$`, 'i').test(source)
}

function validModel(line: string): boolean {
  const match = /^\.model\s+[A-Za-z][\w$.-]*\s+(D|NPN|PNP|NMOS|PMOS)\s*\(([^()]*)\)$/i.exec(line)
  const allowed = match && MODEL_PARAMETERS[match[1].toUpperCase()]
  if (!match || !allowed) return false
  const parameters = match[2].trim().split(/\s+/).filter(Boolean)
  let hasTnom = false
  return parameters.length > 0 && parameters.every((parameter) => {
    const pair = /^([A-Za-z][A-Za-z0-9]*)=([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?(?:meg|[tgkmunpf])?[a-z]*)$/i.exec(parameter)
    if (!pair || !allowed.has(pair[1].toUpperCase()) || !SPICE_NUMBER.test(pair[2])) return false
    if (pair[1].toUpperCase() === 'TNOM') {
      if (hasTnom) return false
      hasTnom = true
      // Match the bounded Celsius policy of .temp; do not accept SPICE suffixes.
      const celsius = Number(pair[2])
      return /^[+-]?\d+(?:\.\d+)?$/.test(pair[2]) && Number.isFinite(celsius) && celsius >= -40 && celsius <= 125
    }
    return true
  })
}

function intervalCount(distance: number, step: number): number {
  const ratio = Math.abs(distance) / Math.abs(step)
  const nearest = Math.round(ratio)
  const isNearInteger = Math.abs(ratio - nearest) <= Math.max(1, ratio) * Number.EPSILON * 16
  return isNearInteger ? nearest : Math.ceil(ratio)
}

const suffixScale: Readonly<Record<string, number>> = {
  t: 1e12,
  g: 1e9,
  meg: 1e6,
  k: 1e3,
  m: 1e-3,
  u: 1e-6,
  n: 1e-9,
  p: 1e-12,
  f: 1e-15,
}

/** Convert a common SPICE engineering value to SI; trailing unit letters are ignored. */
export function spiceNumberValue(source: string): number | undefined {
  const match = /^([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)(meg|[tgkmunpf])?[a-z]*$/i.exec(source.trim())
  if (!match) return undefined
  const value = Number(match[1])
  const scale = match[2] ? suffixScale[match[2].toLowerCase()] : 1
  const scaled = value * scale
  return Number.isFinite(scaled) ? scaled : undefined
}

export type SpiceNetlistInspection = {
  errors: string[]
  /** The solver may still print numbers, but they do not describe a complete circuit. */
  notices: string[]
  maxAnalysisPoints: number
  analysis: 'op' | 'tran' | 'ac' | 'dc' | undefined
  elementCount: number
}

/** ngspice may add adaptive transient points beyond the input estimate; guard the returned dataset too. */
export function assertSpiceResultPointBudget(numPoints: number): void {
  if (!Number.isInteger(numPoints) || numPoints < 1) {
    throw new Error('Ngspice không trả về số điểm kết quả hợp lệ.')
  }
  if (numPoints > MAX_SPICE_RESULT_POINTS) {
    throw new Error(`Ngspice tạo ${numPoints.toLocaleString('vi-VN')} điểm, vượt giới hạn ${MAX_SPICE_RESULT_POINTS.toLocaleString('vi-VN')}. Hãy giảm thời gian hoặc tăng bước phân tích.`)
  }
}

/** Keep the learner's Unicode title in the editor but send a safe ASCII title to ngspice. */
export function normalizeSpiceNetlistForEngine(source: string): string {
  const lines = source.replace(/\r\n?/g, '\n').split('\n')
  const title = (lines[0] ?? '')
    .replace(/[ΩΩ]/g, ' ohm ')
    .replace(/[µμ]/g, 'u')
    .replace(/[·•]/g, ' ')
    .replace(/[–—−]/g, '-')
    .replace(/°/g, ' deg ')
    .replace(/×/g, 'x')
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  lines[0] = title || 'MACH MO SPICE'
  return lines.join('\n')
}

type SpiceBranch = { name: string; kind: string; nodes: string[] }

function nodeSets() {
  const parent = new Map<string, string>()
  const find = (node: string): string => { const up = parent.get(node) ?? node; return up === node ? node : find(up) }
  return { find, join: (a: string, b: string) => { parent.set(find(a), find(b)) } }
}

/** Ideal voltage sources in a closed loop have no unique solution and stall the solver. */
function voltageLoop(branches: SpiceBranch[]): string | undefined {
  const { find, join } = nodeSets(), seen: string[] = []
  for (const { name, kind, nodes: [a, b] } of branches) {
    if (kind !== 'V') continue
    if (find(a) === find(b)) return seen.length
      ? `${name}: nguồn áp này tạo vòng kín chỉ gồm nguồn áp (${[...seen, name].join(', ')}), nên hai điện áp mâu thuẫn hoặc dòng không xác định. Bỏ một nguồn, hoặc thêm điện trở nối tiếp.`
      : `${name}: hai cực nguồn áp nối vào cùng một nút, tức là nguồn bị nối tắt.`
    join(a, b); seen.push(name)
  }
  return undefined
}

function connectionNotices(branches: SpiceBranch[]): string[] {
  if (!branches.length) return []
  const uses = new Map<string, number>(), dc = nodeSets()
  for (const { kind, nodes } of branches) {
    for (const node of nodes) uses.set(node, (uses.get(node) ?? 0) + 1)
    // Capacitors, current sources and MOSFET gates carry no DC reference.
    const path = kind === 'C' || kind === 'I' ? [] : kind === 'M' ? [nodes[0], nodes[2], nodes[3]] : nodes
    for (const node of path.slice(1)) dc.join(path[0], node)
  }
  if (!uses.has('0')) return ['Mạch chưa có nút 0 (GND). Mọi điện áp dưới đây không có mốc nên chưa dùng được. Nối một điểm của mạch vào nút 0.']
  const notices: string[] = [], open = [...uses].filter(([node, count]) => node !== '0' && count < 2).map(([node]) => node.toUpperCase())
  if (open.length) notices.push(`Nút ${open.join(', ')} chỉ có một đầu linh kiện, nên đoạn đó đang hở và không có dòng.`)
  const floating = [...uses.keys()].filter(node => dc.find(node) !== dc.find('0')).map(node => node.toUpperCase()).filter(node => !open.includes(node))
  if (floating.length) notices.push(`Nút ${floating.join(', ')} không có đường một chiều về nút 0, nên điện áp ở đó không xác định trong mạch thật.`)
  return notices
}

/** Conservative netlist gate for a local learning tool: no shell, file, include, or control directives. */
export function inspectSpiceNetlist(source: string): SpiceNetlistInspection {
  const errors: string[] = []
  if (source.length > MAX_NETLIST_CHARACTERS) errors.push(`Netlist tối đa ${MAX_NETLIST_CHARACTERS.toLocaleString('en-US')} ký tự.`)
  if (source.includes('\0')) errors.push('Netlist chứa ký tự không hợp lệ.')

  const lines = source.replace(/\r\n?/g, '\n').split('\n')
  if (lines.length > MAX_NETLIST_LINES) errors.push(`Netlist tối đa ${MAX_NETLIST_LINES} dòng.`)

  const meaningful = lines.map((line) => line.trim()).filter((line) => line && !line.startsWith('*'))
  if (meaningful.length < 2) errors.push('Thêm tiêu đề, linh kiện, một phép phân tích và dòng .end.')

  // Match the engine: consume the physical title before discarding body comments.
  const body = lines.slice(1).map(line => line.trim()).filter(line => line && !line.startsWith('*'))
  const branches: SpiceBranch[] = []
  const analyses: Array<{ kind: 'op' | 'tran' | 'ac' | 'dc'; maxPoints: number }> = []
  let elementCount = 0
  let boundedDc = false
  let boundedAudio = false
  let endCount = 0

  for (const [index, line] of body.entries()) {
    if (line.length > MAX_LINE_CHARACTERS) {
      errors.push(`Dòng ${index + 2} vượt quá ${MAX_LINE_CHARACTERS} ký tự.`)
      continue
    }
    if (!/^[\w.$+\-*/(),= \t]+$/.test(line)) {
      errors.push(`Dòng ${index + 2} có ký tự ngoài phạm vi netlist hỗ trợ.`)
      continue
    }

    const tokens = line.split(/\s+/)
    if (line.startsWith('.')) {
      const directive = tokens[0].slice(1).toLowerCase()
      if (directive === 'end') {
        endCount += 1
        if (tokens.length !== 1) errors.push('Dòng .end không nhận tham số.')
      } else if (directive === 'op') {
        analyses.push({ kind: 'op', maxPoints: 1 })
        if (tokens.length !== 1) errors.push('.op không nhận tham số.')
      } else if (directive === 'tran') {
        const step = spiceNumberValue(tokens[1] ?? '')
        const stop = spiceNumberValue(tokens[2] ?? '')
        const start = tokens[3] === undefined ? 0 : spiceNumberValue(tokens[3])
        const maximumStep = tokens[4] === undefined ? undefined : spiceNumberValue(tokens[4])
        if (!step || step < 0 || !stop || stop < 0 || start === undefined || start < 0 || stop <= start || (tokens[4] !== undefined && (!maximumStep || maximumStep < 0)) || tokens.length < 3 || tokens.length > 5) errors.push('.tran cần bước thời gian và thời điểm dừng hợp lệ.')
        else {
          const points = intervalCount(stop - start, step) + 1
          analyses.push({ kind: 'tran', maxPoints: points })
          if (points > MAX_ANALYSIS_POINTS) errors.push(`Phân tích quá lớn: tối đa ${MAX_ANALYSIS_POINTS.toLocaleString('en-US')} điểm thời gian.`)
        }
      } else if (directive === 'dc') {
        const start = spiceNumberValue(tokens[2] ?? '')
        const stop = spiceNumberValue(tokens[3] ?? '')
        const step = spiceNumberValue(tokens[4] ?? '')
        if (tokens.length !== 5 || start === undefined || stop === undefined || !step || !Number.isFinite(step) || intervalCount(stop - start, step) + 1 > MAX_ANALYSIS_POINTS) errors.push(`.dc cần nguồn, dải hợp lệ và tối đa ${MAX_ANALYSIS_POINTS.toLocaleString('en-US')} điểm.`)
        else analyses.push({ kind: 'dc', maxPoints: intervalCount(stop - start, step) + 1 })
      } else if (directive === 'ac') {
        const mode = (tokens[1] ?? '').toLowerCase()
        const pointsPer = Number(tokens[2])
        const start = spiceNumberValue(tokens[3] ?? '')
        const stop = spiceNumberValue(tokens[4] ?? '')
        const points = mode === 'lin' ? pointsPer : mode === 'oct' ? pointsPer * Math.log2((stop ?? 0) / (start ?? 1)) : pointsPer * Math.log10((stop ?? 0) / (start ?? 1))
        if (!['lin', 'oct', 'dec'].includes(mode) || !Number.isInteger(pointsPer) || pointsPer < 1 || !start || !stop || stop <= start || !Number.isFinite(points) || points > MAX_ANALYSIS_POINTS || tokens.length !== 5) errors.push(`.ac cần dải tần hợp lệ và tối đa ${MAX_ANALYSIS_POINTS.toLocaleString('en-US')} điểm.`)
        else analyses.push({ kind: 'ac', maxPoints: Math.ceil(points) })
      } else if (directive === 'temp') {
        const celsius = Number(tokens[1])
        if (tokens.length !== 2 || !/^[+-]?\d+(?:\.\d+)?$/.test(tokens[1]) || !Number.isFinite(celsius) || celsius < -40 || celsius > 125) errors.push('.temp cần một nhiệt độ từ −40 đến 125 °C.')
      } else if (directive === 'model') {
        if (!validModel(line)) errors.push('Model chỉ nhận các tham số số đã hỗ trợ cho diode, BJT hoặc MOSFET.')
      } else {
        errors.push(`Chưa hỗ trợ lệnh .${directive}. Lệnh đọc/ghi file và .control bị chặn.`)
      }
      continue
    }

    const name = tokens[0]
    const prefix = name[0]?.toUpperCase()

    if (prefix === 'B') {
      const amp = /^BMMAMP\d+\s+\w{1,32}\s+0\s+V=min\(max\(100000\*V\(\w{1,32},\w{1,32}\),0\),3\.3\)$/i
      const cmp = /^BMMCMP\d+\s+(\w{1,32})\s+0\s+I=V\(\1\)\*u\(V\(\w{1,32},\w{1,32}\)\)\/10$/i
      const input = /^BMMR3I(\d+)\s+\w{1,32}\s+0\s+I=max\(-I\(VMMR3S\1\),0\)$/i
      const shunt = /^BMMR3C\d+\s+\w{1,32}\s+0\s+I=min\(([\d.e+-]+),max\(0,100\*\(V\(\w{1,32}\)-([\d.e+-]+)\)\)\)$/i.exec(line)
      const power = /^BMMR3P(\d+)\s+\w{1,32}\s+0\s+I=max\(-I\(VMMR3S\1\),0\)\*V\(\w{1,32}\)\/([\d.e+-]+)$/i.exec(line)
      const bounded = (value: string, min: number, max: number) =>
        SPICE_NUMBER.test(value) && Number(value) >= min && Number(value) <= max
      const pg = /^BMMR3G\d+\s+(\w{1,32})\s+0\s+I=V\(\1\)\*u\(([\d.e+-]+)-V\(\w{1,32}\)\)\/10$/i.exec(line)
      const r3 = input.test(line) || pg && bounded(pg[2], 0.9, 5)
        || shunt && bounded(shunt[1], 0.001, 0.1) && bounded(shunt[2], 2, 3)
        || power && bounded(power[2], 1.4, 16)
      const lm386 = /^BMMR5L1\s+lmcore\s+0\s+V=0\.5\*V\(n\d{1,3}\)\+min\(max\((?:20|200)\*V\(n\d{1,3},(?:0|n\d{1,3})\),-2\.2\),2\.2\)$/i
      const ne5532Gain = /^BMMR5G([12])\s+nepole\1\s+0\s+I=-0\.001\*V\(n\d{1,3},n\d{1,3}\)$/i
      const ne5532Output = /^BMMR5O([12])\s+necore\1\s+0\s+V=min\(max\(V\(nepole\1\),V\(n\d{1,3}\)\+2\),V\(n\d{1,3}\)-2\)$/i
      if (amp.test(line) || cmp.test(line) || r3) { boundedDc = true; elementCount += 1 }
      else if (lm386.test(line) || ne5532Gain.test(line) || ne5532Output.test(line)) { boundedAudio = true; elementCount += 1 }
      else errors.push('Nguồn hành vi chỉ nhận các mẫu R2B, R3 và R5 đã định trước.')
      continue
    }
    const terminalCount = prefix === 'R' || prefix === 'C' || prefix === 'L' || prefix === 'D' ? 4
      : prefix === 'V' || prefix === 'I' ? 4
        : prefix === 'Q' ? 5
          : prefix === 'M' ? 6
            : 0
    if (!terminalCount || !/^[A-Za-z][\w$.-]*$/.test(name)) {
      errors.push(`Chưa hỗ trợ linh kiện ở dòng ${index + 2}; dùng R, C, L, V, I, D, Q hoặc M.`)
      continue
    }
    if (tokens.length < terminalCount) {
      const missing = tokens.length === terminalCount - 1
        ? ['D', 'Q', 'M'].includes(prefix!) ? 'thiếu tên model' : 'thiếu trị số'
        : 'thiếu nút kết nối'
      errors.push(`${name} (dòng ${index + 2}): ${missing}.`)
      continue
    }

    branches.push({ name, kind: prefix!, nodes: tokens.slice(1, terminalCount - 1).map(node => node.toLowerCase() === 'gnd' ? '0' : node.toLowerCase()) })
    if (['R', 'C', 'L'].includes(prefix!)) {
      const value = spiceNumberValue(tokens[3])
      if (tokens.length !== 4 || !value || value < 0) errors.push(`${name}: trị số cần là số SPICE dương hữu hạn.`)
    } else if (prefix === 'V' || prefix === 'I') {
      if (!validSource(tokens.slice(3).join(' '))) {
        const bare = tokens.length === 4 && SPICE_NUMBER.test(tokens[3])
        errors.push(bare ? `${name} (dòng ${index + 2}): ghi rõ loại nguồn, ví dụ “${tokens.slice(0, 3).join(' ')} DC ${tokens[3]}”.`
          : `${name} (dòng ${index + 2}): chỉ hỗ trợ nguồn DC, AC, PULSE, SIN hoặc EXP với trị số số học, ví dụ “${tokens.slice(0, 3).join(' ')} DC 5” hoặc “DC 0 AC 1”.`)
      }
    } else if (prefix === 'D') {
      if (tokens.length !== 4 || !/^[A-Za-z][\w$.-]*$/.test(tokens[3])) errors.push(`${name}: diode cần đúng hai nút và tên model.`)
    } else if (prefix === 'Q') {
      if (tokens.length !== 5 || !/^[A-Za-z][\w$.-]*$/.test(tokens[4])) errors.push(`${name}: BJT cần collector, base, emitter và tên model.`)
    } else if (prefix === 'M') {
      if (tokens.length !== 6 || !/^[A-Za-z][\w$.-]*$/.test(tokens[5])) errors.push(`${name}: MOSFET cần drain, gate, source, bulk và tên model.`)
    }
    elementCount += 1
  }

  if (endCount !== 1 || body.at(-1)?.toLowerCase() !== '.end') errors.push('Netlist cần đúng một dòng .end ở cuối.')
  if (analyses.length !== 1) errors.push('Chọn đúng một phép phân tích: .op, .tran, .ac hoặc .dc.')
  if (boundedDc && analyses.some(item => item.kind !== 'op')) errors.push('Model hành vi R2B/R3 dùng phân tích .op.')
  if (boundedAudio && !/^(?:\.tran) 5u 12m 0 5u$/im.test(source)) errors.push('Mô hình audio R5 dùng .tran 5u 12m 0 5u.')
  if (!elementCount) errors.push('Netlist cần ít nhất một linh kiện được hỗ trợ.')

  // SPICE always reads line 1 as a title, so a part typed there silently vanishes.
  const firstPart = lines[0].trim().match(/^(?=[RCLVI]\w*\d|[RCLVI]\w*\s+\S+\s+(?:0|gnd)\s)([RCLVI]\w*)\s+\S+\s+\S+\s+(?:DC\b|AC\b|PULSE\b|SIN\b|EXP\b|[-+.]?\d)/i)?.[1]
  if (firstPart) errors.push(`Dòng 1 luôn là tiêu đề nên ${firstPart.toUpperCase()} ở đó sẽ bị bỏ qua. Thêm một dòng tên mạch phía trên ${firstPart.toUpperCase()}.`)

  const loop = voltageLoop(branches)
  if (loop) errors.push(loop)
  return {
    notices: boundedDc || boundedAudio ? [] : connectionNotices(branches),
    errors: [...new Set(errors)],
    maxAnalysisPoints: analyses.reduce((maximum, item) => Math.max(maximum, item.maxPoints), 0),
    analysis: analyses.length === 1 ? analyses[0].kind : undefined,
    elementCount,
  }
}
