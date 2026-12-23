import { componentRegistry } from '../data/componentRegistry'
import { getCatalogPart } from '../data/catalogParts'
import { getKitPartProfile } from '../data/kitPartProfiles'
import { createNetIndexV2 } from './circuitNetsV2'
import { boardPartPins } from './boardCircuitPins'
import { boardC49SeatOf, c49Contacts, c49Position } from './c49BoardMount'
import { circuitEndpointId } from './circuitDocV2'
import type { CircuitDocV2 } from './circuitDocV2'

export type SchematicSymbolKind = 'board' | 'resistor' | 'potentiometer' | 'led' | 'diode' | 'npn' | 'button' | 'kit-module' | 'unsupported'
  | 'capacitor' | 'spdt' | 'buzzer' | 'dc-source' | 'motor' | 'ntc'
  | 'inductor' | 'current-source' | 'sine-source'
export type SchematicTerminalV2 = { key: string; label: string; x: number; y: number }
export type SchematicPartV2 = { partId: string; type: string; label: string; value: string; x: number; y: number; width: number; height: number; rotation: number; symbolKind: SchematicSymbolKind; terminals: SchematicTerminalV2[] }
export type SchematicSegmentV2 = { from: [number, number]; to: [number, number] }
export type SchematicNetV2 = { key: string; endpoints: string[]; holes: string[]; wireIds: string[]; role: 'ground' | 'power' | 'signal' | null; segments: SchematicSegmentV2[]; junctions: Array<[number, number]>; crossings: Array<[number, number]>; marker: [number, number] | null }
export type SchematicDiagnosticV2 = { code: 'UNSUPPORTED_SYMBOL' | 'UNRESOLVED_ENDPOINT' | 'CONFLICTING_ROLES'; message: string; partId?: string }
export type SchematicLayoutV2 = { width: number; height: number; parts: SchematicPartV2[]; nets: SchematicNetV2[]; diagnostics: SchematicDiagnosticV2[] }

// Schematic is a projection of existing registry pins. A module presents its
// external interface only; no internal nets or physical pin order are inferred.
const SYMBOLS: Record<string, SchematicSymbolKind> = {
  board: 'board', resistor: 'resistor', potentiometer: 'potentiometer', led: 'led',
  diode: 'diode', button: 'button', ldr: 'kit-module', 'ir-sensor': 'kit-module',
  capacitor: 'capacitor', 'limit-switch': 'spdt', 'slide-switch': 'spdt', buzzer: 'buzzer',
  transistor: 'npn', thermistor: 'ntc', 'dc-motor': 'motor', battery: 'dc-source',
  ultrasonic: 'kit-module', oled: 'kit-module', servo: 'kit-module',
  'rgb-led': 'kit-module', mosfet: 'kit-module', relay: 'kit-module',
  'buck-converter': 'kit-module', 'boost-converter': 'kit-module',
  tb6612: 'kit-module', 'h-bridge': 'kit-module',
  'r3-inductor': 'inductor', 'r3-current': 'current-source',
  'r4-controller': 'kit-module', 'r5-controller': 'kit-module',
  'r5-load': 'kit-module', 'r5-sine': 'sine-source',
}

// Explicit grouping on the drawing, not a pin assignment. Do not assume
// contact names or polarity for an unknown model.
const MODULE_SIDES: Record<string, readonly string[]> = {
  relay: ['com', 'no', 'nc'], servo: ['signal'], 'ir-sensor': ['out'],
  'buck-converter': ['outPlus', 'outMinus'], 'boost-converter': ['outPlus', 'outMinus'],
  tb6612: ['a01', 'a02'], 'h-bridge': ['out1', 'out2'],
  'rgb-led': ['common'], mosfet: ['drain', 'source'],
  oled: ['sda', 'scl'], 'keypad-4x4': ['r1', 'r2', 'r3', 'r4'],
}

// Reused by the catalog so advertised symbols cannot drift from this renderer.
export function getSchematicSymbolKind(type: string): SchematicSymbolKind {
  if (!componentRegistry.some(definition => definition.id === type)) return 'unsupported'
  const variant = getCatalogPart(type), profile = getKitPartProfile(type)
  return SYMBOLS[type] ?? (variant?.catalogId === '1n4148' ? 'diode' : variant?.catalogId === '2n3904' ? 'npn' : profile || variant ? 'kit-module' : 'unsupported')
}

const fmtValue = (part: CircuitDocV2['parts'][number]) => part.value?.label ?? (part.value?.ohm !== undefined ? `${part.value.ohm} Ω` : part.value?.farad !== undefined ? `${part.value.farad} F` : '')
const sorted = (items: Set<string>) => [...items].sort((a, b) => a.localeCompare(b, 'en'))

/** Layout only: graph identity is authoritative; roles imply neither voltage/current nor ERC. */
export function layoutSchematicV2(doc: CircuitDocV2): SchematicLayoutV2 {
  const index = createNetIndexV2(doc, componentRegistry)
  const profiledBoards = doc.parts.filter(part => part.type === 'board' && part.boardProfile)
  const profileFor = (key: string) => profiledBoards.find(board => key.startsWith(board.id + ':'))
  const explicit = new Set(doc.wires.flatMap(wire => [circuitEndpointId(wire.from), circuitEndpointId(wire.to)]))
  const spec = doc.breadboards.find(board => board.id === 'bb1')?.spec
  const seated = new Set(profiledBoards.flatMap(board => {
    const seat = boardC49SeatOf(board, spec)
    return seat ? c49Contacts(c49Position(seat)).map(contact => board.id + ':' + contact.id) : []
  }))
  const visible = (key: string) => !profileFor(key) || explicit.has(key) || seated.has(key)
  const partById = new Map(doc.parts.map(part => [part.id, part]))
  const connectedNets = index.netsList().filter(net => {
    if (net.wireIds.size > 0) return true
    if (net.endpoints.size < 2) return false
    // An alias alone does not mean there is a user connection. A breadboard
    // strip shared by real components (including a seated board pad) still does.
    const realKeys = [...net.endpoints].filter(key => partById.get(key.slice(0, key.lastIndexOf(':')))?.type !== 'breadboard')
    const aliasOwner = realKeys[0] && profileFor(realKeys[0])
    return !aliasOwner || realKeys.some(key => profileFor(key) !== aliasOwner)
  })
  const diagnostics: SchematicDiagnosticV2[] = []
  const pinPositions = new Map<string, [number, number]>()
  const escapeDirections = new Map<string, number>()
  const nextY = new Map<number, number>()
  // A fixed per-symbol step used to stack a module on top of a tall IC.
  // Keep the small lesson symbols in their original lanes and reserve room
  // for headings, terminal names and values in the shared module column.
  const pots = doc.parts.filter(part => part.type === 'potentiometer').length
  let auxiliaryTop = 460 + Math.max(0, pots - 1) * 210
  const parts: SchematicPartV2[] = doc.parts.filter(p => p.type !== 'breadboard').map(part => {
    const definition = componentRegistry.find(item => item.id === part.type)
    const profile = getKitPartProfile(part.type)
    const variant = getCatalogPart(part.type)
    const symbolKind = getSchematicSymbolKind(part.type)
    if (symbolKind === 'unsupported') diagnostics.push({ code: 'UNSUPPORTED_SYMBOL', message: `${part.id} (${part.type}): chưa có symbol nguyên lý được hỗ trợ; khối này chỉ giữ nhãn linh kiện.`, partId: part.id })
    const auxiliary = !!variant || !['board', 'resistor', 'potentiometer', 'button', 'led', 'diode'].includes(symbolKind)
    const x = auxiliary ? 920 : part.type === 'board' ? 130 : symbolKind === 'potentiometer' ? 900
      : symbolKind === 'led' || symbolKind === 'diode' ? 680 : 440
    const firstY = symbolKind === 'potentiometer' || part.type === 'button' ? 320 : part.type === 'board' ? 230 : 140
    const preferredY = Math.max(firstY, nextY.get(x) ?? 0)
    if (!auxiliary) nextY.set(x, preferredY + 210)
    // The source-scoped board profile supplies actual pad labels. Prefer only
    // endpoints used by a wire or seated physically, rather than every alias.
    const symbolPins = part.type === 'board' ? boardPartPins(part)
      : variant?.catalogId === '1n4148' ? [...(definition?.pins ?? [])].reverse() : definition?.pins ?? []
    const pins = symbolPins.filter(pin => {
      const key = part.id + ':' + pin.id
      return part.type !== 'board' || (visible(key) && connectedNets.some(net => net.endpoints.has(key)))
    })
    const sides = MODULE_SIDES[part.type]
    const sideByPin = pins.map((pin, i) => sides ? sides.includes(pin.id) : i % 2 === 1)
    const rightCount = sideByPin.filter(Boolean).length
    const leftCount = pins.length - rightCount
    const height = part.type === 'board' ? Math.max(260, pins.length * 90 + 20)
      : symbolKind === 'kit-module' ? Math.max(108, Math.max(leftCount, rightCount) * 36 + 12) : 112
    const y = auxiliary ? auxiliaryTop + height / 2
      : part.type === 'board' ? Math.max(preferredY, height / 2 + 35) : preferredY
    if (auxiliary) auxiliaryTop = y + height / 2 + 100
    const width = part.type === 'board' ? 150 : symbolKind === 'kit-module' ? 178 : 112
    let rightIndex = 0, leftIndex = 0
    const terminals = pins.map((pin, i) => {
      const sideTerminal = symbolKind !== 'potentiometer' || pin.id === 'wiper'
      const right = part.type === 'board' || (symbolKind === 'potentiometer' ? pin.id !== 'gnd'
        : symbolKind === 'npn' ? !['b', 'base'].includes(pin.id)
        : symbolKind === 'spdt' ? !['com', 'common'].includes(pin.id) : sideByPin[i])
      const tx = sideTerminal ? x + (right ? 1 : -1) * width / 2 : x
      const ty = part.type === 'board' ? y - (pins.length - 1) * 45 + i * 90
        : symbolKind === 'potentiometer' ? y + (pin.id === 'wiper' ? 0 : pin.id === 'vcc' ? -50 : 50)
        : symbolKind === 'npn' ? y + (['c', 'collector'].includes(pin.id) ? -27 : ['e', 'emitter'].includes(pin.id) ? 27 : 0)
        : symbolKind === 'spdt' ? y + (!right ? 0 : ['no', 'a'].includes(pin.id) ? -24 : 24)
        : symbolKind === 'kit-module' ? y - ((right ? rightCount : leftCount) - 1) * 18 + (right ? rightIndex++ : leftIndex++) * 36
        : y + Math.floor(i / 2) * 36
      const key = `${part.id}:${pin.id}`
      pinPositions.set(key, [tx, ty])
      escapeDirections.set(key, right ? 1 : -1)
      return { key, label: variant ? `${variant.pins.find(item => item.id === pin.id)?.pad} · ${pin.label}` : pin.label, x: tx, y: ty }
    })
    return { partId: part.id, type: part.type, label: profile?.model ?? definition?.label ?? part.type, value: fmtValue(part), x, y, width, height, rotation: 0, symbolKind, terminals }
  })
  const contentBottom = Math.max(400, ...parts.map(p => p.y + p.height / 2 + 50))
  const nets: SchematicNetV2[] = connectedNets.map((net, netPosition) => {
    const endpoints = sorted(net.endpoints)
    const holes = sorted(net.holes)
    const wireIds = [...net.wireIds].sort()
    const roles = new Set(doc.wires.filter(w => net.wireIds.has(w.id) && w.role).map(w => w.role!))
    const role = roles.size === 1 ? [...roles][0] : null
    if (roles.size > 1) diagnostics.push({ code: 'CONFLICTING_ROLES', message: `Net ${net.key}: xung đột vai trò dây (${[...roles].sort().join(', ')}); không gán dấu nguồn/GND.` })
    const points = endpoints.filter(visible).flatMap(key => {
      const point = pinPositions.get(key)
      if (!point && !doc.parts.some(p => p.type === 'breadboard' && key.startsWith(`${p.id}:`))) diagnostics.push({ code: 'UNRESOLVED_ENDPOINT', message: `Net ${net.key}: chưa có vị trí symbol cho ${key}.` })
      return point ? [{ key, point }] : []
    })
    // Separate routing lanes; escapes leave symbol bodies before turning.
    const busY = role === 'ground' ? contentBottom + netPosition * 28 : 44 + netPosition * 26
    const taps = points.map(({ key, point }, i) => ({ point, x: point[0] + (escapeDirections.get(key) ?? 1) * (24 + netPosition * 12 + i * 8) }))
    const tapXs = [...new Set(taps.map(t => t.x))].sort((a, b) => a - b)
    const segments: SchematicSegmentV2[] = []
    const add = (from: [number, number], to: [number, number]) => {
      if (from[0] !== to[0] || from[1] !== to[1]) segments.push({ from, to })
    }
    taps.forEach(t => { add(t.point, [t.x, t.point[1]]); add([t.x, t.point[1]], [t.x, busY]) })
    // Split at taps so junction dots have three actual incident branches.
    tapXs.slice(1).forEach((x, i) => add([tapXs[i], busY], [x, busY]))
    const junctions: Array<[number, number]> = tapXs.slice(1, -1).map(x => [x, busY])
    const marker: [number, number] | null = taps.length && (role === 'ground' || role === 'power') ? [tapXs[0], busY] : null
    return { key: net.key, endpoints, holes, wireIds, role, segments, junctions, crossings: [], marker }
  })
  // A bridge belongs to the horizontal net, never an inferred electrical junction.
  for (const net of nets) for (const other of nets) {
    if (net === other) continue
    for (const h of net.segments.filter(s => s.from[1] === s.to[1])) for (const v of other.segments.filter(s => s.from[0] === s.to[0])) {
      const x = v.from[0], y = h.from[1]
      if (Math.min(h.from[0], h.to[0]) < x && x < Math.max(h.from[0], h.to[0]) && Math.min(v.from[1], v.to[1]) <= y && y <= Math.max(v.from[1], v.to[1])
        && !net.crossings.some(p => p[0] === x && p[1] === y)) net.crossings.push([x, y])
    }
  }
  // Reserve a clear sheet margin for the drawing frame and title block.
  return { width: Math.max(1080, ...parts.map(p => p.x + p.width / 2 + (p.symbolKind === 'kit-module' ? 220 : 110)), ...nets.flatMap(n => n.segments.flatMap(s => [s.from[0] + 320, s.to[0] + 320]))), height: Math.max(contentBottom + 155, ...nets.flatMap(n => n.segments.flatMap(s => [s.from[1] + 155, s.to[1] + 155]))), parts, nets, diagnostics }
}
