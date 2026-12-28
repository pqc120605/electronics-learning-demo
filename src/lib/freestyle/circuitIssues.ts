import type { CircuitDocV2 } from '../circuitDocV2'
import { createNetIndexV2, type CircuitNetIndexV2 } from '../circuitNetsV2'
import { componentRegistry } from '../../data/componentRegistry'
import { canWireBoardPin, getBenchBoardProfile } from '../boardCircuitPins'
import { boardSignalPoints, type CircuitEvaluation } from './freestyleCircuit'
import { pinCodeName, pinDisplayName, sketchBoardFor, type FreestyleLanguage, type PinMap } from './freestyleBoards'

/** error: the circuit cannot do what the code asks, or can damage a real board.
 * warn: it runs, but the result is likely not what the learner expects.
 * todo: the learner is still building. */
export type CircuitIssue = {
  id: string
  severity: 'error' | 'warn' | 'todo'
  title: string
  detail: string
  fix: string
  /** partId:pinId keys to highlight on the drawing. */
  endpoints: string[]
  /** 1-based line of the learner's code. */
  line?: number
  /** Facts read from the circuit or the code, with where each came from. Never an estimate. */
  evidence?: ReadonlyArray<{ label: string; value: string; source: 'mạch' | 'code' | 'bảng chân' }>
}

/** What the learner's code itself gets wrong, before or after pressing Run. */
export function sketchIssue(problem: { kind?: 'syntax' | 'unsupported'; line?: number; message: string } | undefined): CircuitIssue | undefined {
  if (!problem) return
  const unsupported = problem.kind === 'unsupported' || /chưa được (mô phỏng|hỗ trợ)/.test(problem.message)
  const at = problem.line ? `Dòng ${problem.line}: ` : ''
  return {
    id: `${unsupported ? 'code-unsupported' : problem.kind === 'syntax' ? 'code-syntax' : 'code-error'}:${problem.line ?? 0}`,
    severity: 'error', title: at + problem.message.replace(/\.$/, ''),
    detail: unsupported ? 'Trình mô phỏng trên web chỉ có một phần thư viện Arduino. Lệnh này có thể vẫn đúng trên board thật.'
      : problem.kind === 'syntax' ? 'Code chưa đúng cú pháp nên chương trình chưa chạy được. Số đo trên màn hình không thuộc về code này.'
      : 'Chương trình đã dừng ở lệnh này. Số đo sau thời điểm dừng không còn được cập nhật.',
    fix: unsupported ? 'Thay bằng một hàm được hỗ trợ, hoặc nạp code lên board thật để dùng thư viện này.'
      : 'Đọc dòng được đánh dấu và dòng ngay trước nó. Hay gặp: thiếu dấu ; hoặc thiếu dấu ngoặc đóng.',
    endpoints: [], ...(problem.line ? { line: problem.line } : {}),
    evidence: problem.line ? [{ label: 'Vị trí', value: `dòng ${problem.line}`, source: 'code' }] : undefined,
  }
}

// ---------- What the code asks of each pin ----------

type PinUse = { pin: number; name: string; builtinLed: boolean }
export type CodePins = {
  output: PinUse[]; input: PinUse[]; pullup: PinUse[]; written: PinUse[]; pwm: PinUse[]; read: PinUse[]; analog: PinUse[]
  /** Some pin comes from an array, a loop or a calculation, so absence proves nothing. */
  dynamic: boolean
}

const strip = (code: string, python: boolean) => (python
  ? code.replace(/("""|''')[\s\S]*?\1/g, ' ').replace(/"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'/g, '""').replace(/#.*$/gm, '')
  : code.replace(/"(?:\\.|[^"\\\n])*"/g, '""').replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\/\/.*$/gm, ''))

/** Reads literal pins and simple named constants. It does not run the sketch. */
export function readCodePins(code: string, boardId: string, language: FreestyleLanguage): CodePins {
  const python = language === 'micropython', source = strip(code, python), board = sketchBoardFor(boardId)
  const names = new Map<string, number>(board.pins.map(pin => [pinCodeName(boardId, pin), pin]))
  for (const [name, pin] of Object.entries({ ...board.analogAliases, ...board.nameAliases })) names.set(name, pin)
  if (board.ledBuiltin !== undefined) names.set('LED_BUILTIN', board.ledBuiltin)
  const constants = new Map<string, string>()
  if (python) for (const match of source.matchAll(/^[ \t]*([A-Za-z_]\w*)[ \t]*=[ \t]*(\d+)[ \t]*$/gm)) constants.set(match[1], match[2])
  else {
    for (const match of source.matchAll(/^[ \t]*#define[ \t]+([A-Za-z_]\w*)[ \t]+([A-Za-z_0-9]+)[ \t]*$/gm)) constants.set(match[1], match[2])
    for (const match of source.matchAll(/\b(?:u?int(?:8|16|32)?_t|unsigned|int|byte|char|short|long|auto)\s+([^;()[\]{}]+);/g))
      for (const item of match[1].split(',')) {
        const parts = /^\s*([A-Za-z_]\w*)\s*=\s*([A-Za-z_0-9]+)\s*$/.exec(item)
        if (parts) constants.set(parts[1], parts[2])
      }
  }
  const result: CodePins = { output: [], input: [], pullup: [], written: [], pwm: [], read: [], analog: [], dynamic: false }
  const add = (list: PinUse[], raw: string) => {
    const label = raw.trim()
    let token = label
    for (let hop = 0; hop < 4 && constants.has(token); hop++) token = constants.get(token)!
    const pin = names.get(token) ?? (/^\d+$/.test(token) ? Number(token) : undefined)
    if (pin === undefined) result.dynamic = true
    else if (!list.some(item => item.pin === pin)) list.push({ pin, name: label, builtinLed: token === 'LED_BUILTIN' })
  }
  const calls = (pattern: RegExp, visit: (args: string[]) => void) => {
    for (const match of source.matchAll(pattern)) visit(match.slice(1))
  }
  if (python) {
    calls(/\bPin\(\s*(\w+)\s*(?:,\s*Pin\.(OUT|IN))?\s*(?:,\s*(Pin\.PULL_UP|Pin\.PULL_DOWN))?/g, ([pin, mode, pull]) => {
      if (mode === 'OUT') { add(result.output, pin); add(result.written, pin) }
      if (mode === 'IN') { add(pull ? result.pullup : result.input, pin); add(result.read, pin) }
    })
    calls(/\bPWM\(\s*Pin\(\s*(\w+)/g, ([pin]) => { add(result.output, pin); add(result.pwm, pin) })
    calls(/\bADC\(\s*(?:Pin\(\s*)?(\w+)/g, ([pin]) => add(result.analog, pin))
    if (/\bfor\b[^\n]*\bPin\b|\bPin\([^)]*\)\s*for\b|\bdht\./.test(source)) result.dynamic = true
    return result
  }
  calls(/\bpinMode\s*\(\s*([^,()]+)\s*,\s*(\w+)\s*\)/g, ([pin, mode]) => {
    if (mode === 'OUTPUT') add(result.output, pin)
    else if (mode === 'INPUT_PULLUP' || mode === 'INPUT_PULLDOWN') add(result.pullup, pin)
    else if (mode === 'INPUT') add(result.input, pin)
  })
  calls(/\bdigitalWrite\s*\(\s*([^,()]+)\s*,/g, ([pin]) => add(result.written, pin))
  calls(/\b(?:analogWrite|ledcAttach|tone)\s*\(\s*([^,()]+)\s*[,)]/g, ([pin]) => add(result.pwm, pin))
  calls(/\b(?:digitalRead|pulseIn)\s*\(\s*([^,()]+)\s*[,)]/g, ([pin]) => add(result.read, pin))
  calls(/\banalogRead\s*\(\s*([^,()]+)\s*\)/g, ([pin]) => add(result.analog, pin))
  // Libraries take pins in constructors or attach(), which this reader does not follow.
  if (/#include|\.attach\s*\(/.test(source)) result.dynamic = true
  return result
}

// ---------- Wiring checks ----------

const passiveLinks: Record<string, ReadonlyArray<readonly [string, string]>> = {
  resistor: [['a', 'b']], ldr: [['a', 'b']], thermistor: [['a', 'b']], button: [['contactA', 'contactB']],
  potentiometer: [['vcc', 'wiper'], ['wiper', 'gnd']], 'limit-switch': [['com', 'no'], ['com', 'nc']],
  'slide-switch': [['common', 'a'], ['common', 'b']], transistor: [['collector', 'emitter']], mosfet: [['drain', 'source']],
  relay: [['com', 'no'], ['com', 'nc']], 'dc-motor': [['positive', 'negative']], buzzer: [['signal', 'gnd']], battery: [], board: [], breadboard: [],
}
const twoEnded: Record<string, { name: string; pins: readonly [string, string] }> = {
  resistor: { name: 'điện trở', pins: ['a', 'b'] }, button: { name: 'nút nhấn', pins: ['contactA', 'contactB'] },
  ldr: { name: 'quang trở', pins: ['a', 'b'] }, thermistor: { name: 'nhiệt điện trở', pins: ['a', 'b'] },
  'dc-motor': { name: 'động cơ', pins: ['positive', 'negative'] }, buzzer: { name: 'buzzer', pins: ['signal', 'gnd'] },
}
const switches = new Set(['button', 'slide-switch', 'limit-switch'])

/** Small union-find over net keys. */
function groups() {
  const parent = new Map<string, string>()
  const find = (id: string): string => { const up = parent.get(id) ?? id; return up === id ? id : find(up) }
  return { find, join: (a: string, b: string) => { parent.set(find(a), find(b)) } }
}

export function circuitIssues(input: {
  doc: CircuitDocV2; boardId: string; pinMap: PinMap; code: string; language: FreestyleLanguage
  /** False for circuits that do not run the learner's own code. */
  ownCode?: boolean
  evaluation?: Pick<CircuitEvaluation, 'warnings'>
  netIndex?: CircuitNetIndexV2
}): CircuitIssue[] {
  const { doc, boardId, pinMap } = input, index = input.netIndex ?? createNetIndexV2(doc)
  const issues: CircuitIssue[] = []
  const push = (issue: CircuitIssue) => { if (!issues.some(item => item.id === issue.id)) issues.push(issue) }
  const key = (partId: string, pinId: string) => `${partId}:${pinId}`
  const net = (partId: string, pinId: string) => index.netOf(key(partId, pinId))?.key ?? key(partId, pinId)
  const pinsOf = (partId: string) => index.netsList().flatMap(item => [...item.endpoints].filter(end => end.startsWith(partId + ':'))
    .map(end => ({ pin: end.slice(partId.length + 1), net: item.key })))
  const board = doc.parts.find(part => part.type === 'board')
  const points = board && boardId ? boardSignalPoints(doc, pinMap, boardId, index).descriptors : []
  const pinName = (pin: number) => pinDisplayName(boardId, pin)

  const profilePins = board?.boardProfile ? getBenchBoardProfile(board.boardProfile.boardId, board.boardProfile)?.pins.filter(canWireBoardPin) ?? [] : []
  const boardNets = (roles: string[], role: 'ground' | 'power') => new Set(board ? [...roles, ...profilePins.filter(pin => pin.role === role).map(pin => pin.id)].map(id => net(board.id, id)) : [])
  const batteries = doc.parts.filter(part => part.type === 'battery')
  const boardGround = boardNets(['gnd'], 'ground'), boardPower = boardNets(['vcc', 'v5'], 'power')
  const ground = new Set([...boardGround, ...batteries.map(part => net(part.id, 'negative'))])
  const power = new Set([...boardPower, ...batteries.map(part => net(part.id, 'positive'))])
  const signals = new Map<string, number[]>()
  for (const point of points) {
    const at = net(board!.id, point.id)
    signals.set(at, [...signals.get(at) ?? [], point.pin])
  }

  type Link = { a: string; b: string; part: string; type: string }
  const links: Link[] = doc.parts.flatMap(part => (passiveLinks[part.type] ?? []).map(([a, b]) => ({ a: net(part.id, a), b: net(part.id, b), part: part.id, type: part.type })))
  // A pin of a part this check does not model may drive its net; stay silent there.
  const unknown = new Set(doc.parts.filter(part => !passiveLinks[part.type] && !['led', 'diode', 'rgb-led'].includes(part.type)).flatMap(part => pinsOf(part.id).map(item => item.net)))
  const diodes = doc.parts.filter(part => part.type === 'led' || part.type === 'diode')

  /** What a net can reach through resistors, switches and forward diodes, stopping at any source. */
  const reach = (start: string, except: string, towards: 'supply' | 'return') => {
    const ends = { power: false, ground: false, pins: new Set<number>(), unknown: false }, seen = new Set([start]), queue = [start]
    for (let i = 0; i < queue.length; i++) {
      const at = queue[i], pins = signals.get(at)
      if (power.has(at)) ends.power = true
      if (ground.has(at)) ends.ground = true
      for (const pin of pins ?? []) ends.pins.add(pin)
      if (power.has(at) || ground.has(at) || pins) continue
      if (unknown.has(at)) ends.unknown = true
      const next = links.filter(link => link.part !== except && (link.a === at || link.b === at)).map(link => link.a === at ? link.b : link.a)
      for (const diode of diodes) if (diode.id !== except) {
        const anode = net(diode.id, 'anode'), cathode = net(diode.id, 'cathode')
        if (towards === 'supply' && cathode === at) next.push(anode)
        if (towards === 'return' && anode === at) next.push(cathode)
      }
      for (const item of next) if (!seen.has(item)) { seen.add(item); queue.push(item) }
    }
    return ends
  }

  for (const led of doc.parts.filter(part => part.type === 'led')) {
    const anode = net(led.id, 'anode'), cathode = net(led.id, 'cathode'), both = [key(led.id, 'anode'), key(led.id, 'cathode')]
    if (anode === cathode) {
      push({ id: 'led-bridged:' + led.id, severity: 'error', title: `${led.id}: hai chân LED đang nối với nhau`, detail: 'Hai chân nằm cùng một hàng lỗ hoặc cùng một dây, nên dòng điện đi vòng qua LED.', fix: 'Dời LED để hai chân nằm ở hai hàng khác nhau.', endpoints: both })
      continue
    }
    const up = reach(anode, led.id, 'supply'), down = reach(cathode, led.id, 'return')
    if (up.unknown || down.unknown) continue
    const canSource = up.power || up.pins.size > 0, canSink = down.ground || down.pins.size > 0
    if (canSource && canSink) continue
    if (!canSource && up.ground && (down.power || down.pins.size > 0)) {
      push({ id: 'led-reversed:' + led.id, severity: 'error', title: `${led.id}: LED đang cắm ngược cực`, detail: 'Cực dương (anode, chân dài) đang nối về GND, còn cực âm (cathode, chân ngắn) nối về phía cấp điện. LED chỉ sáng khi dòng đi từ anode sang cathode.', fix: 'Đổi chỗ hai dây đang cắm vào hai chân LED. Nút Xoay trên bàn kéo dây theo chân nên không đổi được cực.', endpoints: both })
      continue
    }
    // Nothing reached yet on either side: still building, not a mistake.
    const empty = !up.power && !up.ground && !up.pins.size && !down.power && !down.ground && !down.pins.size
    const severity = empty ? 'todo' : 'error'
    if (!canSource) push({ id: 'led-no-source:' + led.id, severity, title: `${led.id}: cực dương chưa có đường cấp điện`, detail: up.ground ? 'Cực dương chỉ nối về GND, không tới chân tín hiệu hay nguồn nào.' : 'Từ cực dương không đi được tới chân tín hiệu hay nguồn nào.', fix: 'Nối cực dương qua điện trở tới chân tín hiệu của board. Kiểm tra dây có cắm đúng hàng lỗ của điện trở không.', endpoints: [both[0]] })
    if (!canSink) push({ id: 'led-no-return:' + led.id, severity, title: `${led.id}: cực âm chưa về GND`, detail: down.power ? 'Cực âm đang nối vào nguồn dương nên không có dòng qua LED.' : 'Từ cực âm không đi được về GND, nên mạch đang hở.', fix: 'Nối cực âm về một lỗ GND. Nếu dùng thanh nguồn, chọn đúng thanh “−” đã nối với GND của board.', endpoints: [both[1]] })
  }

  for (const part of doc.parts) {
    const shape = twoEnded[part.type]
    if (!shape) continue
    const [a, b] = shape.pins
    const lone = [a, b].filter(pin => (index.netOf(key(part.id, pin))?.endpoints.size ?? 0) < 2 && !ground.has(net(part.id, pin)) && !power.has(net(part.id, pin)))
    if (net(part.id, a) === net(part.id, b)) push({ id: 'bridged:' + part.id, severity: 'error', title: `${part.id}: hai đầu ${shape.name} đang nối với nhau`, detail: 'Hai đầu nằm cùng một nút điện nên linh kiện không có tác dụng trong mạch.', fix: 'Dời một đầu sang hàng lỗ khác.', endpoints: [key(part.id, a), key(part.id, b)] })
    else if (lone.length) push({ id: 'open:' + part.id, severity: 'todo', title: `${part.id}: còn ${lone.length} đầu ${shape.name} chưa nối`, detail: 'Đầu này chưa chạm linh kiện hay dây nào khác.', fix: 'Nối dây vào cùng hàng lỗ với đầu đang hở.', endpoints: lone.map(pin => key(part.id, pin)) })
  }

  for (const part of doc.parts) {
    const { ohm, farad } = part.value ?? {}
    const [value, name] = ohm !== undefined ? [ohm, 'điện trở'] : farad !== undefined ? [farad, 'điện dung'] : []
    if (value !== undefined && !(value > 0)) push({ id: 'invalid-value:' + part.id, severity: 'error', title: `${part.id}: giá trị ${name} không hợp lệ`,
      detail: 'Giá trị phải lớn hơn 0 thì mô hình mới tính được.', fix: `Chọn ${part.id} rồi nhập lại giá trị ${name}.`,
      endpoints: pinsOf(part.id).slice(0, 2).map(item => key(part.id, item.pin)), evidence: [{ label: `Giá trị ${name}`, value: String(value), source: 'mạch' }] })
    if (part.type === 'board' || part.type === 'battery' || part.type === 'breadboard' || twoEnded[part.type]) continue
    // A module whose supply pin touches nothing at all cannot be powered. Anything less certain stays silent.
    const pins = componentRegistry.find(item => item.id === part.type)?.pins ?? []
    const touches = (pinId: string) => (index.netOf(key(part.id, pinId))?.endpoints.size ?? 0) > 1
    const supply = pins.filter(pin => /^(vcc|vdd|vin|v5|5v|3v3)$/i.test(pin.id)), earth = pins.filter(pin => /^(gnd|vss)$/i.test(pin.id))
    if (!supply.length || !earth.length || !pins.some(pin => touches(pin.id))) continue
    const lone = [...supply.some(pin => touches(pin.id)) ? [] : [supply[0]], ...earth.some(pin => touches(pin.id)) ? [] : [earth[0]]]
    if (lone.length) push({ id: 'unpowered:' + part.id, severity: 'error', title: `${part.id}: chưa được cấp nguồn`,
      detail: `Chân ${lone.map(pin => pin.label).join(' và ')} chưa nối vào đâu, nên module không hoạt động dù dây tín hiệu đã đúng.`,
      fix: `Nối ${lone.map(pin => pin === earth[0] ? `${pin.label} với GND` : `${pin.label} với chân nguồn đúng điện áp`).join('; ')}.`, endpoints: lone.map(pin => key(part.id, pin.id)) })
  }

  // A supply that shares parts with the board also has to share its ground.
  if (board && batteries.length) {
    const island = groups(), wired = groups()
    for (const link of links) if (switches.has(link.type)) wired.join(link.a, link.b)
    for (const part of doc.parts) if (part.type !== 'board' && part.type !== 'battery') {
      const pins = pinsOf(part.id), contact = (item: { pin: string }) => part.type === 'relay' && ['com', 'no', 'nc'].includes(item.pin)
      // Relay contacts are isolated from the coil side.
      for (const side of [pins.filter(contact), pins.filter(item => !contact(item))]) for (const item of side.slice(1)) island.join(side[0].net, item.net)
    }
    const boardIslands = new Set([...signals.keys(), ...boardGround, ...boardPower].map(island.find)), grounds = new Set([...boardGround].map(wired.find))
    for (const part of batteries) {
      const positive = net(part.id, 'positive'), negative = net(part.id, 'negative')
      if (!boardIslands.has(island.find(positive)) && !boardIslands.has(island.find(negative))) continue
      if (grounds.has(wired.find(negative))) continue
      push({ id: 'no-common-ground:' + part.id, severity: 'error', title: `${part.id}: nguồn ngoài chưa chung GND với board`, detail: 'Board và nguồn này cùng nối vào một linh kiện nhưng cực âm chưa nối với nhau, nên tín hiệu từ board không có mốc để so.', fix: 'Nối cực âm của nguồn với một chân GND của board.', endpoints: [key(part.id, 'negative'), key(board.id, 'gnd')] })
    }
  }

  if (board && boardId && input.ownCode !== false) {
    const code = readCodePins(input.code, boardId, input.language), profile = sketchBoardFor(boardId)
    const pointsOf = (pin: number) => points.filter(point => point.pin === pin)
    const endOf = (pin: number) => pointsOf(pin).slice(0, 1).map(point => key(board.id, point.id))
    const wiredPins = [...new Set(points.filter(point => {
      const item = index.netOf(key(board.id, point.id))
      return item && (item.wireIds.size > 0 || [...item.endpoints].some(end => !end.startsWith(board.id + ':')))
    }).map(point => point.pin))]
    const unique = (list: PinUse[]) => list.filter((use, i) => list.findIndex(item => item.pin === use.pin) === i)
    const drives = unique([...code.written, ...code.pwm, ...code.output]), reads = unique([...code.read, ...code.analog])
    const used = new Set([...drives, ...reads, ...code.input, ...code.pullup].map(use => use.pin))
    const idle = wiredPins.filter(pin => !used.has(pin))
    if (doc.wires.length) for (const use of unique([...drives, ...reads])) {
      if (use.builtinLed || wiredPins.includes(use.pin)) continue
      const other = !code.dynamic && idle.length === 1 ? idle[0] : undefined
      push(other === undefined
        ? { id: 'code-pin-unwired:' + use.pin, severity: 'warn', title: `Code dùng ${pinName(use.pin)} nhưng chân này chưa nối dây`, detail: 'Code và mạch phải nói về cùng một chân thì linh kiện mới phản hồi.', fix: `Nối linh kiện vào ${pinName(use.pin)}, hoặc sửa số chân trong code.`, endpoints: endOf(use.pin) }
        : { id: 'code-pin-unwired:' + use.pin, severity: 'error', title: `Code dùng ${pinName(use.pin)}, còn dây đang ở ${pinName(other)}`, detail: 'Code và mạch phải nói về cùng một chân thì linh kiện mới phản hồi.', fix: `Dời dây sang ${pinName(use.pin)}, hoặc đổi số chân trong code thành ${pinCodeName(boardId, other)}.`, endpoints: [...endOf(use.pin), ...endOf(other)] })
    }
    if (input.language === 'cpp' && !code.dynamic) for (const use of code.written) if (!code.output.some(item => item.pin === use.pin))
      push({ id: 'no-pinmode:' + use.pin, severity: 'error', title: `${pinName(use.pin)} chưa được đặt là OUTPUT`, detail: 'digitalWrite trên chân chưa đặt OUTPUT không đủ dòng để điều khiển LED hay module.', fix: `Thêm pinMode(${use.name}, OUTPUT); vào setup().`, endpoints: endOf(use.pin) })
    // On AVR boards analogRead(0) means channel A0, so small numbers are valid.
    for (const use of code.analog) if (profile.adcPins.length && !profile.adcPins.includes(use.pin) && !(boardId.startsWith('arduino-') && use.pin < profile.adcPins.length))
      push({ id: 'not-adc:' + use.pin, severity: 'error', title: `${pinName(use.pin)} không đọc được điện áp analog`, detail: 'Theo bảng chân của Mạch Mở, chân này không có bộ đổi ADC nên chỉ phân biệt mức cao và thấp.', fix: `Dời dây cảm biến sang một chân có ADC, ví dụ ${profile.adcPins.slice(0, 3).map(pinName).join(', ')}, rồi sửa số chân trong code.`, endpoints: endOf(use.pin) })

    for (const use of [...code.written, ...code.pwm, ...code.output]) if (boardId === 'esp32-devkit' && use.pin >= 34)
      push({ id: 'input-only:' + use.pin, severity: 'error', title: `${pinName(use.pin)} chỉ nhận tín hiệu vào`, detail: 'Trên ESP32, GPIO 34 đến 39 không có mạch xuất nên không bật được LED hay module.', fix: 'Dời dây sang một chân xuất được, ví dụ GPIO 23, rồi sửa số chân trong code.', endpoints: endOf(use.pin), evidence: [{ label: 'Chân trong code', value: pinName(use.pin), source: 'code' }] })
    if (['arduino-uno-r3', 'arduino-nano'].includes(boardId)) for (const use of code.pwm) if (!/\btone\s*\(/.test(input.code) && ![3, 5, 6, 9, 10, 11].includes(use.pin))
      push({ id: 'not-pwm:' + use.pin, severity: 'warn', title: `${pinName(use.pin)} không có PWM phần cứng`, detail: 'Trên board thật, analogWrite ở chân này chỉ cho hai mức tắt và sáng. Mô phỏng rút gọn vẫn vẽ độ sáng trung gian.', fix: 'Dời dây sang D3, D5, D6, D9, D10 hoặc D11 rồi sửa số chân trong code.', endpoints: endOf(use.pin), evidence: [{ label: 'Chân có PWM', value: 'D3, D5, D6, D9, D10, D11', source: 'bảng chân' }] })

    const outputs = new Set(drives.map(use => use.pin))
    for (const [at, pins] of signals) {
      const driving = [...new Set(pins.filter(pin => outputs.has(pin)))]
      if (!driving.length) continue
      const ends = driving.flatMap(endOf), name = driving.map(pinName).join(' và ')
      if (driving.length > 1) push({ id: 'outputs-joined:' + at, severity: 'error', title: `${name} đang nối thẳng với nhau`, detail: 'Hai chân cùng xuất tín hiệu. Khi một chân cao và chân kia thấp, dòng đi thẳng giữa hai chân và có thể hỏng board thật.', fix: 'Tháo dây nối hai chân, hoặc chỉ để một chân là OUTPUT.', endpoints: ends })
      const rail = ground.has(at) ? 'GND' : power.has(at) ? 'nguồn' : undefined
      if (rail) {
        push({ id: 'output-short:' + at, severity: 'error', title: `Nối tắt: ${name} nối thẳng vào ${rail}`, detail: `Code đặt chân này là OUTPUT. Khi mức ra khác với ${rail}, dòng lớn đi thẳng qua chân và có thể hỏng board thật.`, fix: `Tháo dây nối ${name} với ${rail}. Tải như LED phải đi qua điện trở.`, endpoints: ends })
        continue
      }
      const pressed = links.find(link => {
        if (link.type !== 'button' || link.a === link.b || (link.a !== at && link.b !== at)) return false
        const far = link.a === at ? link.b : link.a
        return ground.has(far) || power.has(far)
      })
      if (pressed) push({ id: 'output-button:' + at, severity: 'error', title: `${name} vừa điều khiển đầu ra vừa nối với ${pressed.part}`, detail: 'Khi nhấn nút, chân OUTPUT bị nối thẳng vào nguồn hoặc GND. Nút và đầu ra cần hai chân khác nhau.', fix: 'Dời nút sang một chân khác, đặt chân đó là INPUT_PULLUP và đọc bằng digitalRead.', endpoints: [...ends, key(pressed.part, 'contactA'), key(pressed.part, 'contactB')] })
    }

    for (const use of code.read) if (code.input.some(item => item.pin === use.pin)) for (const point of pointsOf(use.pin)) {
      const at = net(board.id, point.id)
      if (!links.some(link => link.type === 'button' && (link.a === at || link.b === at))) continue
      const queue = [at]
      for (let i = 0; i < queue.length; i++) for (const link of links) {
        if (link.type === 'button' || (link.a !== queue[i] && link.b !== queue[i])) continue
        const next = link.a === queue[i] ? link.b : link.a
        if (!queue.includes(next)) queue.push(next)
      }
      if (!queue.some(item => ground.has(item) || power.has(item) || unknown.has(item)))
        push({ id: 'floating-input:' + use.pin, severity: 'warn', title: `${pinName(use.pin)} bị thả nổi khi chưa nhấn nút`, detail: 'Không có điện trở kéo lên hay kéo xuống, nên giá trị đọc trên board thật có thể nhảy lung tung.', fix: `Đổi thành pinMode(${use.name}, INPUT_PULLUP); và nối nút xuống GND.`, endpoints: [key(board.id, point.id)] })
    }
  }

  const boardEnd = (roles: string[]) => board ? roles.filter(role => index.netOf(key(board.id, role))).map(role => key(board.id, role)) : []
  for (const warning of input.evaluation?.warnings ?? []) {
    const led = doc.parts.find(part => part.type === 'led' && warning.startsWith(part.id + ':'))
    const owner = doc.parts.find(part => warning.startsWith(part.id + ':'))
    const fix = /Nối tắt nguồn/i.test(warning) ? 'Tháo sợi dây nối thẳng nguồn với GND. Tải như LED phải nằm giữa hai điểm này và có điện trở.'
      : /thiếu điện trở/i.test(warning) ? 'Đặt điện trở 220 đến 330 Ω nối tiếp với LED.'
      : /chưa được mô phỏng/i.test(warning) ? 'Dùng linh kiện có mô hình, hoặc giữ phần này để xem sơ đồ và lắp thật.'
      : /DHT22/.test(warning) ? 'Nối VCC, GND và điện trở 10 kΩ từ DATA lên VCC.'
      : /HC-SR04/.test(warning) ? 'Nối VCC với 5 V, GND chung và kiểm tra hai dây TRIG, ECHO.'
      : /cầu chia áp/i.test(warning) ? 'Thêm điện trở 10 kΩ từ chân đọc xuống GND, đầu kia của cảm biến lên nguồn.'
      : 'Đọc phần giải thích rồi sửa đúng đường nối được nhắc tới.'
    const fallback = /Nối tắt nguồn/i.test(warning) ? boardEnd(['vcc', 'gnd']) : owner && !led ? pinsOf(owner.id).slice(0, 1).map(item => key(owner.id, item.pin)) : []
    push({ id: 'model:' + warning, severity: /nối tắt|thiếu điện trở/i.test(warning) ? 'error' : 'warn', title: warning.split(/(?<=\.)\s/)[0].replace(/\.$/, ''), detail: warning, fix, endpoints: led ? [key(led.id, 'anode'), key(led.id, 'cathode')] : fallback })
  }
  const rank = { error: 0, warn: 1, todo: 2 }
  return issues.sort((a, b) => rank[a.severity] - rank[b.severity])
}
