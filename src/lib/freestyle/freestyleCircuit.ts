import {hasR6Auxiliary,XIAO_C3_R6,XIAO_C3_R6_SHA} from '../xiaoC3AuxRevision'
import {ARDUINO_R8,ARDUINO_R8_SHA,r8Target,r8ContactScope,hasR8Contacts} from '../arduinoFlatContactsR8'
import type {ArduinoR8Upgrade} from './arduinoR8Upgrade'
import {ARDUINO_R11,ARDUINO_R11_SHA,unoR11,r11ContactScope,hasR11Contacts} from '../unoAnnularContactsR11'
import type {ArduinoR11Upgrade} from './arduinoR11Upgrade'
import type {XiaoC3AuxUpgrade} from './xiaoC3AuxUpgrade'
import { componentRegistry } from '../../data/componentRegistry'
import { keypadContact } from '../../data/kitPartProfiles'
import { createNetIndexV2, type CircuitNetIndexV2 } from '../circuitNetsV2'
import { C49_SPEC, c49Position, createC49Seat, getC49Fit, getC49R2Profile, isC49Seat } from '../c49BoardMount'
import { getCatalogPart } from '../../data/catalogParts'
import { getR4PartByType } from '../../data/catalogR4Parts'
import { canMount, footprintHoles, occupancy, resolvePartGeometry } from '../mountResolve'
import { reseatBreadboardParts, translateBreadboardParts } from '../breadboardMove'
import { LEGACY_BREADBOARD, type BreadboardSpec } from '../../data/catalogR2cBoards'
import { breadboardCounts, formatHole, holeNet, parseHole, type GridHole } from '../breadboardGrid'
import { sketchBoards } from '../sketchInterpreter'
import { validateCircuitDoc, type CircuitDocV2, type CircuitEndpointV2, type CircuitPartV2 } from '../circuitDocV2'
import type { LivePinState } from '../avrLiveMachine'
import { readWireLayout, type FreestyleWireLayout } from './freestyleWireLayout'
import { freestyleSamples, sampleLanguage, type FreestyleSampleId } from './freestyleSampleLibrary'
import { getA9Board } from './a9Stm32Profiles'
import { sketchBoardFor, pinCodeName, SIGNAL_PINS, freestyleBoards, getFreestyleBoard, type FreestyleLanguage, type PinMap, type SignalPin } from './freestyleBoards'
import { boardProfileIssue, getBenchBoardProfile, withBoardPinProfile, installFreshXiaoC3Profile, c49RoleBindingIssue } from '../boardCircuitPins'
import { freestylePresentation, freshSampleRoleAnchors } from './freestylePresentation'
import { matchesTemplate, templateAnchors, templateBlocked, templateFor } from './freestyleTemplateContacts'
import { getA3Board } from './a3EspProfiles'
import { getA11Board } from './a11EspRuntime'
import { getA12Board } from './a12Profiles'
import { freestyleDiagnostics } from './freestyleDiagnostics'
import { XIAO_C3, XIAO_C3_R5, XIAO_C3_R5_SHA, xiaoC3DocIssue } from '../xiaoC3PinRevision'
import type { XiaoC3Upgrade } from './xiaoC3MappingUpgrade'
import {XIAO_S3,XIAO_S3_R13,XIAO_S3_R13_SHA,r13Mapping,xiaoS3DocIssue} from '../xiaoS3PinRevision'
import type {XiaoS3Upgrade} from './xiaoS3MappingUpgrade'
import {j5WireContactFacesIssue,reconcileJ5WireContactFaces} from './j5WireContactFaces'
import {getJ5R21Target,hasJ5R21,j5R21Revision,j5R21ApprovalSha256} from '../j5MeasurementContactsR21'
import {boardContactRecoveryIssue,boardContactRuntimeIssue,hasNanoEveryR26,nanoEveryR26Revision,nanoEveryR26ApprovalSha256,nanoEveryUsbRuntimeIssue,nanoEveryR26Scope,nanoEveryR26Target} from '../nanoEveryUsbTestpointsR26'
import { testPadScopeForBoard } from '../arduinoTestPadSurfacesR38'
import type {NanoEveryR26Upgrade} from './nanoEveryR26Upgrade'
import type {J5R21Upgrade} from './j5R21Upgrade'
export { freestyleSamples, type FreestyleSampleId } from './freestyleSampleLibrary'
export { sketchBoardFor, pinDisplayName, pinCodeName, SIGNAL_PINS, SIGNAL_PIN_LABELS, freestyleBoards, getFreestyleBoard } from './freestyleBoards'
export type { FreestyleBoard, FreestyleEngine, FreestyleLanguage, PinMap, SignalPin } from './freestyleBoards'

/**
 * Bàn lắp mạch tự do (2026-11-14): board tự chọn, linh kiện tự đặt, dây tự nối, code tự viết.
 * Tài liệu mạch là CircuitDocV2 với lessonId "freestyle". Board dùng part "board" sẵn có; các chân tín hiệu
 * trừu tượng của part đó (ledOut, input, trig, echo, seg0–seg6) được gán số chân thật bằng `pinMap`.
 * Đánh giá mạch dưới đây là mô hình logic giáo dục (mức HIGH/LOW, có/không điện trở), KHÔNG phải mô phỏng điện.
 */

export function availablePins(boardId: string, signal?: SignalPin): number[] {
  if (getFreestyleBoard(boardId).inspectionOnly) return []
  const profile = getA3Board(boardId)
  if (profile) return signal === 'input' ? [profile.button.gpio] : signal === 'ledOut' ? [profile.led.gpio] : signal ? [] : [profile.button.gpio, profile.led.gpio]
  const fixedBoard = getA12Board(boardId) ?? (boardId === 'esp32-devkitm-1' ? getA11Board(boardId) : undefined)
  if (fixedBoard) {
    if (!signal) return [fixedBoard.button.gpio, fixedBoard.led.gpio]
    return signal === 'input' ? [fixedBoard.button.gpio] : signal === 'ledOut' ? [fixedBoard.led.gpio] : []
  }
  if (boardId === 'esp32-c3-devkitm-1') return signal === 'input' ? [4] : signal === 'ledOut' ? [10] : signal ? [] : [4, 10]
  // Without its own sketch profile the board would borrow another board's pin list. Offer only its verified pads.
  if (!sketchBoards.some(board => board.id === boardId)) {
    const { ledOut, input } = getFreestyleBoard(boardId).defaultPins
    return (signal === 'ledOut' ? [ledOut] : signal === 'input' ? [input] : signal ? [] : [input, ledOut]).filter(pin => pin >= 0)
  }
  return sketchBoardFor(boardId).pins.filter(pin => boardId !== 'esp32-devkit'
    || !signal || signal === 'input' || signal === 'echo'
    || (pin < 34 && pin !== 0 && pin !== 1 && pin !== 3))
}

// ---------------- Tài liệu mạch ----------------

export function createEmptyFreestyleDoc(): CircuitDocV2 {
  return {
    schema: 2,
    lessonId: 'freestyle',
    breadboards: [{ id: 'bb1', spec: '400-30', railSplit: false }],
    parts: [{ id: 'board', type: 'board', mount: { kind: 'bench', lane: 'left', order: 0 } }],
    wires: [],
    expect: { partCount: 1, wireCount: 0, netCount: 0 },
  }
}

function withExpect(doc: CircuitDocV2): CircuitDocV2 {
  const netCount = createNetIndexV2(doc).netsList().filter(net => net.endpoints.size > 1 || net.wireIds.size > 0).length
  return { ...doc, expect: { ...doc.expect, partCount: doc.parts.length, wireCount: doc.wires.length, netCount } }
}

/** Change the active map only when no existing connections or footprints depend on it. */
export function canChangeFreestyleBreadboard(doc: CircuitDocV2): boolean {
  return !doc.parts.some(part => part.type === 'breadboard' || part.mount.kind === 'breadboard' || part.boardSeat) &&
    !doc.wires.some(wire => wire.from.kind === 'hole' || wire.to.kind === 'hole')
}

export function withFreestyleBreadboard(doc: CircuitDocV2, spec: BreadboardSpec): CircuitDocV2 {
  if (doc.breadboards[0]?.spec === spec || !canChangeFreestyleBreadboard(doc)) return doc
  return withExpect({ ...doc, breadboards: [{ id:'bb1',spec,railSplit:false }] })
}

export function nextId(doc: CircuitDocV2, base: string): string {
  const used = new Set([...doc.parts.map(part => part.id), ...doc.wires.map(wire => wire.id)])
  for (let index = 1; ; index += 1) if (!used.has(`${base}${index}`)) return `${base}${index}`
}

export function isBreadboardPart(type: string): boolean {
  return resolvePartGeometry(type, 'freestyle')?.mount === 'breadboard'
}

/** Linh kiện đặt được lên bàn: có trong registry, không phải board/breadboard. */
export const placeableParts = componentRegistry.filter(part => part.id !== 'board' && part.id !== 'breadboard')

/** Đặt linh kiện ở lỗ chỉ định (nếu có) hoặc tự tìm vị trí trống đầu tiên hợp lệ. */
export function placePart(doc: CircuitDocV2, type: string, at?: { col: number; row: number }): { doc: CircuitDocV2; partId?: string; error?: string; separate?: boolean } {
  if (!componentRegistry.some(part => part.id === type)) return { doc, error: `Không có linh kiện “${type}”.` }
  if (isBreadboardPart(type) && !doc.breadboards.length) return { doc, error: 'Thêm breadboard trước để cắm linh kiện này.' }
  const id = nextId(doc, type.replace(/[^a-z0-9]/gi, '').slice(0, 10) || 'part')
  const placeOnBench = (separate = false) => {
    const order = doc.parts.reduce((next, part) => part.mount.kind === 'bench' && part.mount.lane === 'right' ? Math.max(next, part.mount.order + 1) : next, 0)
    const part: CircuitPartV2 = { id, type, mount: { kind: 'bench', lane: 'right', order } }
    const result = canMount(part, part.mount, doc)
    if (!result.ok) return { doc, error: result.reason }
    return { doc: withExpect({ ...doc, parts: [...doc.parts, part] }), partId: id, separate }
  }
  if (!isBreadboardPart(type)) return placeOnBench()
  const spec = doc.breadboards[0]?.spec
  const candidates: Array<{ col: number; row: number; rotation: 0 | 90 | 180 | 270 }> = []
  const exactVariant = getCatalogPart(type)
  const dropRotations = exactVariant ? [0, 90, 180, 270] as const : [0, 90] as const
  if (at) for (const rotation of dropRotations) candidates.push({ col: at.col, row: at.row, rotation })
  else {
    const rows = [2, 7, 0, 5, 1, 3, 4, 6, 8, 9]
    const columns = Array.from({ length: breadboardCounts(spec).columns }, (_, index) => index + 1)
    // Keep the familiar center-first layout and search the rest before reporting no fit.
    const columnOrder = [...columns.slice(2, -2), ...columns.slice(0, 2), ...columns.slice(-2)]
    for (const rotation of [0, 90, 180, 270] as const) {
      for (const row of rows) for (const col of columnOrder) candidates.push({ col, row, rotation })
    }
  }
  for (const candidate of candidates) {
    const part: CircuitPartV2 = { id, type, mount: { kind: 'breadboard', board: 'bb1', ...candidate } }
    const result = canMount(part, part.mount, doc)
    if (result.ok && (at || (!touchesUsedStrip(doc, part) && !overlapsMountedFootprint(doc, part)))) {
      return { doc: withExpect({ ...doc, parts: [...doc.parts, part] }), partId: id }
    }
    if (at && !result.ok && candidate.rotation === dropRotations.at(-1)) return { doc, error: result.reason }
  }
  if (!at && doc.lessonId === 'freestyle') return placeOnBench(true)
  return { doc, error: at ? 'Không cắm được ở lỗ này.' : 'Chưa tìm được chỗ cắm riêng cho linh kiện này. Thử dời một linh kiện hoặc kéo linh kiện đến vị trí muốn cắm.' }
}

/** Tránh tự động đặt linh kiện chung dải 5 lỗ với linh kiện khác (dễ chập ngoài ý muốn). */
function touchesUsedStrip(doc: CircuitDocV2, part: CircuitPartV2): boolean {
  const board = doc.breadboards[0]
  const partStrips = doc.parts.flatMap(other => (footprintHoles(other, componentRegistry, board?.spec) ?? []).map(hole => holeNet(hole, board)))
  const wireStrips = doc.wires.flatMap(wire => [wire.from, wire.to].flatMap(endpoint => {
    const hole = endpoint.kind === 'hole' ? parseHole(endpoint.holeId, board?.spec) : undefined
    return hole ? [holeNet(hole, board)] : []
  }))
  const used = new Set([...partStrips, ...wireStrips])
  return (footprintHoles(part, componentRegistry, board?.spec) ?? []).some(hole => used.has(holeNet(hole, board)))
}

function footprintBounds(part: CircuitPartV2, spec?: BreadboardSpec) {
  const holes = footprintHoles(part, componentRegistry, spec)
  if (!holes?.length) return
  const columns = holes.map(hole => hole.column)
  const rows = holes.map(hole => hole.row)
  return {
    minColumn: Math.min(...columns), maxColumn: Math.max(...columns),
    minRow: rows.reduce((a, b) => a < b ? a : b),
    maxRow: rows.reduce((a, b) => a > b ? a : b),
  }
}

/** Leave the space between a mounted part's legs clear when automatically placing a new part. */
function overlapsMountedFootprint(doc: CircuitDocV2, part: CircuitPartV2): boolean {
  const spec = doc.breadboards[0]?.spec
  const candidate = footprintBounds(part, spec)
  if (!candidate) return false
  return doc.parts.some(other => {
    const current = footprintBounds(other, spec)
    return current !== undefined
      && candidate.minColumn <= current.maxColumn && current.minColumn <= candidate.maxColumn
      && candidate.minRow <= current.maxRow && current.minRow <= candidate.maxRow
  })
}

export function movePart(doc: CircuitDocV2, partId: string, at: { col: number; row: number }): { doc: CircuitDocV2; error?: string } {
  const part = doc.parts.find(item => item.id === partId)
  if (!part || part.mount.kind !== 'breadboard') return { doc, error: 'Chỉ di chuyển được linh kiện cắm breadboard.' }
  return translateBreadboardParts(doc,[partId],at.col - part.mount.col,at.row - part.mount.row)
}

export function rotatePart(doc: CircuitDocV2, partId: string): { doc: CircuitDocV2; error?: string } {
  const part = doc.parts.find(item => item.id === partId)
  if (!part || part.mount.kind !== 'breadboard') return { doc, error: 'Chỉ xoay được linh kiện cắm breadboard.' }
  return reseatBreadboardParts(doc, [rotatedBreadboardPart(doc,part)])
}

export function rotatedBreadboardPart(doc: CircuitDocV2, part: CircuitPartV2): CircuitPartV2 {
  if (part.mount.kind !== 'breadboard') return part
  const rotation = ((part.mount.rotation + 180) % 360) as 0 | 90 | 180 | 270
  const spec = doc.breadboards[0]?.spec
  const mount = { ...part.mount, rotation }
  if (spec && spec !== LEGACY_BREADBOARD && getCatalogPart(part.type)?.packageKey.startsWith('dip')) {
    const bounds = footprintBounds(part, spec)
    if (bounds) {
      mount.col = bounds.minColumn + bounds.maxColumn - part.mount.col
      mount.row = part.mount.row === 4 ? 5 : 4
    }
  }
  return { ...part, mount }
}

export function removePartAndWires(doc: CircuitDocV2, partId: string): CircuitDocV2 {
  if (partId === 'board') return doc
  return withExpect({
    ...doc,
    parts: doc.parts.filter(part => part.id !== partId),
    wires: doc.wires.filter(wire => !(wire.from.kind === 'pin' && wire.from.partId === partId) && !(wire.to.kind === 'pin' && wire.to.partId === partId)),
  })
}

export function addFreestyleWire(doc: CircuitDocV2, from: CircuitEndpointV2, to: CircuitEndpointV2, role: 'power' | 'ground' | 'signal' = 'signal'): CircuitDocV2 {
  if (xiaoC3DocIssue(doc)||xiaoS3DocIssue(doc)) return doc
  const board = doc.breadboards[0]
  if ([from,to].some(endpoint => endpoint.kind === 'hole' && (!board || !parseHole(endpoint.holeId,board.spec)))) return doc
  return withExpect({ ...doc, wires: [...doc.wires, { id: nextId(doc, 'w'), from, to, role }] })
}

/** Lỗ trống khác cùng dải 5 lỗ với chân linh kiện (để cắm dây như trên breadboard thật). */
function stripHoleFor(doc: CircuitDocV2, partId: string, pinId: string): CircuitEndpointV2 {
  const part = doc.parts.find(item => item.id === partId)
  const spec = doc.breadboards[0]?.spec
  const holes = part ? footprintHoles(part, componentRegistry, spec) : null
  const legs = part ? resolvePartGeometry(part.type, 'freestyle')?.legsMm ?? [] : []
  const index = legs.findIndex(leg => leg.pinId === pinId)
  const hole = holes?.[index] as GridHole | undefined
  if (!hole) return { kind: 'pin', partId, pinId }
  const used = occupancy(doc, 'freestyle')
  const rows = 'abcde'.includes(hole.row) ? 'abcde' : 'fghij'
  for (const row of [...rows].reverse()) {
    const id = formatHole({ ...hole, row }, spec)
    if (id && !used[id]?.legs.length && !used[id]?.wireEndpoints.length) return { kind: 'hole', holeId: id }
  }
  return { kind: 'pin', partId, pinId }
}

type Spec = { part: string; pin: string } | { rail: 'T+' | 'T-' | 'B+' | 'B-' }
function endpointFor(doc: CircuitDocV2, spec: Spec): CircuitEndpointV2 {
  if ('rail' in spec) {
    const used = occupancy(doc, 'freestyle')
    for (let hole = 1; hole <= 25; hole += 1) { const id = `bb1:${spec.rail}:${hole}`; if (!used[id]?.wireEndpoints.length) return { kind: 'hole', holeId: id } }
    return { kind: 'hole', holeId: `bb1:${spec.rail}:1` }
  }
  return stripHoleFor(doc, spec.part, spec.pin)
}
function link(doc: CircuitDocV2, a: Spec, b: Spec, role: 'power' | 'ground' | 'signal' = 'signal'): CircuitDocV2 {
  const from = endpointFor(doc, a)
  const reserved = addFreestyleWire(doc, from, from, role) // giữ chỗ để lỗ đích không trùng lỗ nguồn
  const to = endpointFor(reserved, b)
  return addFreestyleWire(doc, from, to, role)
}
function place(doc: CircuitDocV2, type: string, col: number, row: number): { doc: CircuitDocV2; id: string } {
  const result = placePart(doc, type, { col, row })
  if (!result.partId) throw new Error(`Mạch mẫu không đặt được ${type}: ${result.error}`)
  return { doc: result.doc, id: result.partId }
}

// ---------------- Mạch mẫu ----------------

export function buildSampleCircuit(sampleId: FreestyleSampleId, boardId: string): { doc: CircuitDocV2; pinMap: PinMap } {
  const board = getFreestyleBoard(boardId)
  const pinMap: PinMap = { ...board.defaultPins }
  // Approved ESP32-DEVKIT-V1-MAU-HOC-R1. GPIO34 remains available for ADC.
  if (board.id === 'esp32-devkit' && (sampleId === 'button-led' || sampleId === 'keypad-five' || sampleId === 'dht-demo')) {
    pinMap.input = 19
  }
  if (sampleId === 'pot-dimmer' || sampleId === 'night-light') Object.assign(pinMap, analogDimmerPins(boardId))
  return { doc: installFreshC3Profile(sampleTopology(sampleId, board.logic === '5 V'), board.id, pinMap), pinMap }
}

/** Topology recipe only. Callers add board identity and signed contacts separately.
 * The standalone logic exercise uses the independent ideal supply + divider branch. */
export function sampleTopology(sampleId: FreestyleSampleId, fiveVolt: boolean): CircuitDocV2 {
  let doc = createEmptyFreestyleDoc()
  doc = link(doc, { part: 'board', pin: 'gnd' }, { rail: 'B-' }, 'ground')
  const connect = (from: Spec, to: Spec, role?: 'power' | 'ground' | 'signal') => { doc = link(doc, from, to, role) }
  const at = (type: string, col: number, row = 2) => {
    const result = place(doc, type, col, row)
    doc = result.doc
    return result.id
  }
  const bench = (type: string) => {
    const result = placePart(doc, type)
    if (!result.partId) throw new Error(`Không đặt được ${type} trong mạch mẫu.`)
    doc = result.doc
    return result.partId
  }
  const resistor = (col: number, row: number, ohm: number) => {
    const id = at('resistor', col, row)
    doc = { ...doc, parts: doc.parts.map(part => part.id === id ? { ...part, value: { ohm } } : part) }
    return id
  }
  const led = (resistorCol: number, ledCol: number, source: Spec = { part: 'board', pin: 'ledOut' }, row = 2) => {
    const r = at('resistor', resistorCol, row), l = at('led', ledCol, row)
    connect(source, { part: r, pin: 'a' })
    connect({ part: r, pin: 'b' }, { part: l, pin: 'anode' })
    connect({ part: l, pin: 'cathode' }, { rail: 'B-' }, 'ground')
  }
  if (sampleId === 'blink') led(4, 12)
  if (sampleId === 'button-led') {
    led(4, 12)
    const b = placePart(doc, 'button'); doc = b.doc
    doc = link(doc, { part: 'board', pin: 'input' }, { part: b.partId!, pin: 'contactA' })
    doc = link(doc, { part: b.partId!, pin: 'contactB' }, { rail: 'B-' }, 'ground')
  }
  if (sampleId === 'pot-dimmer') {
    led(4, 12)
    const p = place(doc, 'potentiometer', 20, 2); doc = p.doc
    doc = link(doc, { part: 'board', pin: 'vcc' }, { rail: 'B+' }, 'power')
    doc = link(doc, { part: p.id, pin: 'vcc' }, { rail: 'B+' }, 'power')
    doc = link(doc, { part: p.id, pin: 'gnd' }, { rail: 'B-' }, 'ground')
    doc = link(doc, { part: p.id, pin: 'wiper' }, { part: 'board', pin: 'input' })
  }
  if (sampleId === 'motor') {
    const r = place(doc, 'resistor', 4, 2); doc = r.doc
    const q = place(doc, 'transistor', 12, 2); doc = q.doc
    const m = placePart(doc, 'dc-motor'); doc = m.doc
    const supply = placePart(doc, 'battery'); doc = supply.doc
    const flyback = place(doc, 'diode', 20, 2); doc = flyback.doc
    doc = link(doc, { part: 'board', pin: 'ledOut' }, { part: r.id, pin: 'a' })
    doc = link(doc, { part: r.id, pin: 'b' }, { part: q.id, pin: 'base' })
    doc = link(doc, { part: q.id, pin: 'emitter' }, { rail: 'B-' }, 'ground')
    doc = link(doc, { part: q.id, pin: 'collector' }, { part: m.partId!, pin: 'negative' })
    // An independent ideal load supply is explicit; missing board artwork must
    // never decide where a motor gets its power. No real voltage/current rating
    // is inferred by this educational state model.
    doc = link(doc, { part: supply.partId!, pin: 'positive' }, { part: m.partId!, pin: 'positive' }, 'power')
    doc = link(doc, { part: supply.partId!, pin: 'negative' }, { rail: 'B-' }, 'ground')
    doc = link(doc, { part: flyback.id, pin: 'cathode' }, { part: m.partId!, pin: 'positive' }, 'power')
    doc = link(doc, { part: flyback.id, pin: 'anode' }, { part: m.partId!, pin: 'negative' })
  }
  if (sampleId === 'dual-led') {
    led(4, 12)
    led(19, 26, { part: 'board', pin: 'trig' }, 7)
  }
  if (sampleId === 'keypad-five') {
    led(4, 12)
    const keypad = bench('keypad-4x4')
    connect({ rail: 'B-' }, { part: keypad, pin: 'r2' }, 'ground')
    connect({ part: keypad, pin: 'c2' }, { part: 'board', pin: 'input' })
  }
  if (sampleId === 'night-light') {
    led(4, 12)
    const ldr = at('ldr', 19), pull = resistor(22, 7, 10_000)
    connect({ part: 'board', pin: 'vcc' }, { part: ldr, pin: 'a' }, 'power')
    connect({ part: ldr, pin: 'b' }, { part: pull, pin: 'a' })
    connect({ part: pull, pin: 'a' }, { part: 'board', pin: 'input' })
    connect({ part: pull, pin: 'b' }, { rail: 'B-' }, 'ground')
  }
  if (sampleId === 'dht-demo') {
    const dht = bench('dht22-bare'), pull = resistor(9, 2, 4700)
    connect({ part: 'board', pin: 'vcc' }, { rail: 'B+' }, 'power')
    connect({ rail: 'B+' }, { part: dht, pin: 'vcc' }, 'power')
    connect({ rail: 'B+' }, { part: pull, pin: 'a' }, 'power')
    connect({ part: dht, pin: 'gnd' }, { rail: 'B-' }, 'ground')
    connect({ part: dht, pin: 'data' }, { part: pull, pin: 'b' })
    connect({ part: pull, pin: 'b' }, { part: 'board', pin: 'input' })
  }
  if (sampleId === 'ultrasonic') {
    const sonar = at('ultrasonic', 7)
    if (fiveVolt) connect({ part: 'board', pin: 'vcc' }, { part: sonar, pin: 'vcc' }, 'power')
    else {
      const supply = bench('battery')
      doc = { ...doc, parts: doc.parts.map(part => part.id === supply ? { ...part, value: { label: 'Nguồn 5 V lý tưởng' } } : part) }
      connect({ part: supply, pin: 'negative' }, { rail: 'B-' }, 'ground')
      connect({ part: supply, pin: 'positive' }, { part: sonar, pin: 'vcc' }, 'power')
    }
    connect({ rail: 'B-' }, { part: sonar, pin: 'gnd' }, 'ground')
    connect({ part: 'board', pin: 'trig' }, { part: sonar, pin: 'trig' })
    if (fiveVolt) connect({ part: sonar, pin: 'echo' }, { part: 'board', pin: 'echo' })
    else {
      const top = resistor(16, 7, 2200), bottom = resistor(23, 7, 3300)
      connect({ part: sonar, pin: 'echo' }, { part: top, pin: 'a' })
      connect({ part: top, pin: 'b' }, { part: bottom, pin: 'a' })
      connect({ part: bottom, pin: 'a' }, { part: 'board', pin: 'echo' })
      connect({ part: bottom, pin: 'b' }, { rail: 'B-' }, 'ground')
    }
  }
  if (sampleId === 'seg-display') {
    const display = at('seven-segment', 12, 7)
    connect({ part: display, pin: 'com1' }, { rail: 'B-' }, 'ground')
    connect({ part: display, pin: 'com2' }, { rail: 'B-' }, 'ground')
    for (const [i, segment] of ['a', 'b', 'c'].entries()) {
      const r = resistor([3, 19, 25][i], 8, 330)
      connect({ part: 'board', pin: `seg${i}` }, { part: r, pin: 'a' })
      connect({ part: r, pin: 'b' }, { part: display, pin: segment })
    }
  }
  if (sampleId === 'servo-pulse' || sampleId === 'relay-led') {
    const supply = bench('battery')
    const output = bench(sampleId === 'servo-pulse' ? 'servo' : 'relay')
    connect({ part: supply, pin: 'negative' }, { rail: 'B-' }, 'ground')
    connect({ part: output, pin: 'gnd' }, { rail: 'B-' }, 'ground')
    connect({ part: supply, pin: 'positive' }, { part: output, pin: 'vcc' }, 'power')
    connect({ part: 'board', pin: 'ledOut' }, { part: output, pin: sampleId === 'servo-pulse' ? 'signal' : 'in' })
    if (sampleId === 'relay-led') {
      connect({ part: supply, pin: 'positive' }, { part: output, pin: 'com' }, 'power')
      led(4, 12, { part: output, pin: 'no' })
    }
  }
  return withExpect(doc)
}

function installFreshC3Profile(doc:CircuitDocV2,boardId:string,pinMap:PinMap) {
  if(boardId===XIAO_S3){
    const base=getBenchBoardProfile(XIAO_S3)!
    const marked={...doc,parts:doc.parts.map(part=>part.type==='board'?{...part,boardProfile:{version:1 as const,boardId:XIAO_S3,revision:base.revision,aliases:{},...r13Mapping}}:part)}
    return withBoardPinProfile(marked,XIAO_S3,freestylePresentation(XIAO_S3,pinMap,marked).pinAnchors,r13Mapping)
  }
  return boardId === XIAO_C3 ? installFreshXiaoC3Profile(doc,pinMap) : doc
}

/** Topology disclosure only: never infers electrical ratings or rewrites drafts. */
export function getMotorProtection(doc: CircuitDocV2, netIndex?: CircuitNetIndexV2): { independentSupply: boolean; commonGround: boolean; flyback: boolean } {
  const motors = doc.parts.filter(part => part.type === 'dc-motor')
  if (motors.length !== 1) return { independentSupply: false, commonGround: false, flyback: false }
  const motor = motors[0], board = doc.parts.find(part => part.type === 'board')
  const index = netIndex ?? createNetIndexV2(doc)
  const sameNet = (a: string, b: string) => {
    const key = index.netOf(a)?.key
    return Boolean(key && key === index.netOf(b)?.key)
  }
  const positive = `${motor.id}:positive`, negative = `${motor.id}:negative`
  const supply = doc.parts.find(part => part.type === 'battery' && sameNet(`${part.id}:positive`, positive)
    && (!board || !['vcc', 'v5'].some(pin => sameNet(`${board.id}:${pin}`, positive))))
  return {
    independentSupply: Boolean(supply),
    commonGround: Boolean(supply && board && sameNet(`${supply.id}:negative`, `${board.id}:gnd`)),
    flyback: !sameNet(positive, negative) && doc.parts.some(part => part.type === 'diode' && sameNet(`${part.id}:anode`, negative) && sameNet(`${part.id}:cathode`, positive)),
  }
}

/** Chân có PWM + ADC cho mẫu biến trở. */
function analogDimmerPins(boardId: string): Partial<PinMap> {
  switch (boardId) {
    case 'arduino-uno-r3': case 'arduino-nano': return { ledOut: 9, input: 14 }
    case 'stm32-nucleo-f401re': return { ledOut: 9, input: 16 }
    case 'arduino-mega-2560': return { ledOut: 9, input: 54 }
    case 'raspberry-pi-pico': return { ledOut: 15, input: 26 }
    case 'esp32-devkit': return { ledOut: 23, input: 34 }
    case 'esp32-s3-devkitc-1': return { ledOut: 4, input: 5 }
    case 'stm32-blue-pill-f103': return { ledOut: 8, input: 0 }
    default: return {}
  }
}

export function sampleCode(sampleId: FreestyleSampleId, boardId: string, language: FreestyleLanguage, pinMap: PinMap): string {
  const template = language === 'cpp' ? templateFor(boardId, sampleId) : undefined
  const boardPin = (pin: SignalPin) => {
    const role = template?.roles.find(role => role === pin)
    return template && role && matchesTemplate(template, pinMap)
      ? template.source.roles[role].sourceToken : pinCodeName(boardId, pinMap[pin])
  }
  const out = language === 'micropython' ? String(pinMap.ledOut) : boardPin('ledOut')
  const input = language === 'micropython' ? String(pinMap.input) : pinCodeName(boardId, pinMap.input)
  const adcMax = sketchBoardFor(boardId).adcBits === 12 ? 4095 : 1023
  if (language === 'micropython') {
    switch (sampleId) {
      case 'blink': return `from machine import Pin\nimport time\n\nled = Pin(${out}, Pin.OUT)\nprint("Bat dau nhay LED")\nwhile True:\n    led.value(1)\n    print("LED: BAT")\n    time.sleep(0.5)\n    led.value(0)\n    print("LED: TAT")\n    time.sleep(0.5)\n`
      case 'button-led': return `from machine import Pin\nimport time\n\nled = Pin(${out}, Pin.OUT)\nnut = Pin(${input}, Pin.IN, Pin.PULL_UP)\ntruoc = 1\nwhile True:\n    v = nut.value()\n    led.value(1 if v == 0 else 0)\n    if v != truoc:\n        print("Nhan" if v == 0 else "Nha")\n        truoc = v\n    time.sleep_ms(20)\n`
      case 'pot-dimmer': return `from machine import Pin, PWM, ADC\nimport time\n\nled = PWM(Pin(${out}))\nled.freq(1000)\nbien_tro = ADC(${input})\nwhile True:\n    gia_tri = bien_tro.read_u16()\n    led.duty_u16(gia_tri)\n    print("ADC", gia_tri >> 4)\n    time.sleep(0.2)\n`
      case 'motor': return `from machine import Pin\nimport time\n\nmotor = Pin(${out}, Pin.OUT)\nwhile True:\n    motor.value(1)\n    print("Motor: CHAY")\n    time.sleep(2)\n    motor.value(0)\n    print("Motor: DUNG")\n    time.sleep(1)\n`
      case 'dual-led': return `from machine import Pin\nimport time\n\na = Pin(${out}, Pin.OUT)\nb = Pin(${pinMap.trig}, Pin.OUT)\nwhile True:\n    a.on()\n    b.off()\n    time.sleep_ms(300)\n    a.off()\n    b.on()\n    time.sleep_ms(600)\n`
      case 'keypad-five': return `from machine import Pin\nimport time\n\ncol2 = Pin(${input}, Pin.IN, Pin.PULL_UP)\nled = Pin(${out}, Pin.OUT)\nwhile True:\n    led.value(1 if col2.value() == 0 else 0)\n    time.sleep_ms(20)\n`
      case 'night-light': return `from machine import ADC, Pin\nimport time\n\nldr = ADC(Pin(${input}))\nled = Pin(${out}, Pin.OUT)\nwhile True:\n    sample = ldr.read_u16()\n    led.value(1 if sample < 22937 else 0)\n    print(sample)\n    time.sleep_ms(100)\n`
      case 'dht-demo': return `from machine import Pin\nimport dht\nimport time\n\nsensor = dht.DHT22(Pin(${input}))\nwhile True:\n    try:\n        sensor.measure()\n        print(sensor.temperature(), "C", sensor.humidity(), "%RH")\n    except OSError:\n        print("Khong doc duoc DHT22")\n    time.sleep_ms(2500)\n`
      case 'ultrasonic': return `from machine import Pin, time_pulse_us\nimport time\n\ntrig = Pin(${pinMap.trig}, Pin.OUT, value=0)\necho_pin = Pin(${pinMap.echo}, Pin.IN)\nwhile True:\n    trig.on()\n    time.sleep_us(10)\n    trig.off()\n    echo = time_pulse_us(echo_pin, 1, 30000)\n    if echo > 0:\n        print(echo / 58)\n    time.sleep_ms(100)\n`
      case 'seg-display': return `from machine import Pin\nimport time\n\nsegments = [Pin(gpio, Pin.OUT, value=1) for gpio in (${pinMap.seg0}, ${pinMap.seg1}, ${pinMap.seg2})]\nwhile True:\n    time.sleep_ms(1000)\n`
      case 'servo-pulse': return `from machine import Pin, PWM\nimport time\n\nservo = PWM(Pin(${out}), freq=50)\nservo.duty_ns(1500000)\nwhile True:\n    time.sleep_ms(1000)\n`
      case 'relay-led': return `from machine import Pin\nimport time\n\nrelay = Pin(${out}, Pin.OUT, value=0)\nwhile True:\n    relay.on()\n    time.sleep_ms(1200)\n    relay.off()\n    time.sleep_ms(800)\n`
    }
  }
  return sampleCppProgram(sampleId, boardPin, adcMax, boardId.startsWith('esp32') ? 115200 : 9600)
}

/** Pure C++ recipe; the isolated exercise passes only symbolic channel names. */
export function sampleCppProgram(sampleId: FreestyleSampleId, boardPin: (signal: SignalPin) => string, adcMax: number, serial: number): string {
  const out = boardPin('ledOut'), input = boardPin('input')
  switch (sampleId) {
    case 'blink': return `const int LED = ${out};   // chân GPIO LED trên bàn lắp mạch\n\nvoid setup() {\n  pinMode(LED, OUTPUT);\n  Serial.begin(${serial});\n  Serial.println("Bat dau nhay LED");\n}\n\nvoid loop() {\n  digitalWrite(LED, HIGH);\n  Serial.println("LED: BAT");\n  delay(500);\n  digitalWrite(LED, LOW);\n  Serial.println("LED: TAT");\n  delay(500);\n}\n`
    case 'button-led': return `const int LED = ${out};\nconst int NUT = ${input};   // nút nối xuống GND\nint truoc = HIGH;\n\nvoid setup() {\n  pinMode(LED, OUTPUT);\n  pinMode(NUT, INPUT_PULLUP);\n  Serial.begin(${serial});\n}\n\nvoid loop() {\n  int trangThai = digitalRead(NUT);\n  digitalWrite(LED, trangThai == LOW ? HIGH : LOW);\n  if (trangThai != truoc) {\n    Serial.println(trangThai == LOW ? "Nhan" : "Nha");\n    truoc = trangThai;\n  }\n  delay(20);\n}\n`
    case 'pot-dimmer': return `const int LED = ${out};      // chân có PWM\nconst int BIEN_TRO = ${input};\n\nvoid setup() {\n  pinMode(LED, OUTPUT);\n  Serial.begin(${serial});\n}\n\nvoid loop() {\n  int giaTri = analogRead(BIEN_TRO);          // 0..${adcMax}\n  analogWrite(LED, map(giaTri, 0, ${adcMax}, 0, 255));\n  Serial.print("ADC ");\n  Serial.println(giaTri);\n  delay(200);\n}\n`
    case 'motor': return `const int MOTOR = ${out};   // qua điện trở vào cực B của transistor\n\nvoid setup() {\n  pinMode(MOTOR, OUTPUT);\n  Serial.begin(${serial});\n}\n\nvoid loop() {\n  digitalWrite(MOTOR, HIGH);\n  Serial.println("Motor: CHAY");\n  delay(2000);\n  digitalWrite(MOTOR, LOW);\n  Serial.println("Motor: DUNG");\n  delay(1000);\n}\n`
    case 'dual-led': return `const int A = ${out};\nconst int B = ${boardPin('trig')};\nvoid setup() { pinMode(A, OUTPUT); pinMode(B, OUTPUT); }\nvoid loop() {\n  digitalWrite(A, HIGH); digitalWrite(B, LOW); delay(300);\n  digitalWrite(A, LOW); digitalWrite(B, HIGH); delay(600);\n}\n`
    case 'keypad-five': return `const int COL2 = ${input};\nconst int LED = ${out};\nvoid setup() { pinMode(COL2, INPUT_PULLUP); pinMode(LED, OUTPUT); }\nvoid loop() {\n  digitalWrite(LED, digitalRead(COL2) == LOW ? HIGH : LOW);\n  delay(20);\n}\n`
    case 'night-light': return `const int LDR = ${input};\nconst int LED = ${out};\nvoid setup() { pinMode(LED, OUTPUT); Serial.begin(${serial}); }\nvoid loop() {\n  int sample = analogRead(LDR);\n  digitalWrite(LED, sample < ${Math.round(adcMax * 0.35)} ? HIGH : LOW);\n  Serial.println(sample);\n  delay(100);\n}\n`
    case 'dht-demo': return `// Vi du doc cam bien that can Arduino DHT sensor library (Adafruit).\n#include <DHT.h>\nDHT sensor(${input}, DHT22);\nvoid setup() { Serial.begin(${serial}); sensor.begin(); }\nvoid loop() {\n  Serial.print(sensor.readTemperature());\n  Serial.print(" C, ");\n  Serial.print(sensor.readHumidity());\n  Serial.println(" %RH");\n  delay(2500);\n}\n`
    case 'ultrasonic': return `const int TRIG = ${boardPin('trig')};\nconst int ECHO = ${boardPin('echo')};\nvoid setup() { pinMode(TRIG, OUTPUT); pinMode(ECHO, INPUT); Serial.begin(${serial}); }\nvoid loop() {\n  digitalWrite(TRIG, LOW); delayMicroseconds(2);\n  digitalWrite(TRIG, HIGH); delayMicroseconds(10); digitalWrite(TRIG, LOW);\n  unsigned long echo = pulseIn(ECHO, HIGH, 30000);\n  if (echo > 0) Serial.println(echo / 58.0);\n  delay(100);\n}\n`
    case 'seg-display': return `const int A = ${boardPin('seg0')}, B = ${boardPin('seg1')}, C = ${boardPin('seg2')};\nvoid setup() {\n  pinMode(A, OUTPUT); pinMode(B, OUTPUT); pinMode(C, OUTPUT);\n  digitalWrite(A, HIGH); digitalWrite(B, HIGH); digitalWrite(C, HIGH);\n}\nvoid loop() { delay(1000); }\n`
    case 'servo-pulse': return `const int SERVO = ${out};\nvoid setup() { pinMode(SERVO, OUTPUT); }\nvoid loop() {\n  digitalWrite(SERVO, HIGH); delayMicroseconds(1500);\n  digitalWrite(SERVO, LOW); delayMicroseconds(18500);\n}\n`
    case 'relay-led': return `const int RELAY = ${out};\nvoid setup() { pinMode(RELAY, OUTPUT); }\nvoid loop() {\n  digitalWrite(RELAY, HIGH); delay(1200);\n  digitalWrite(RELAY, LOW); delay(800);\n}\n`
  }
}

// ---------------- Đánh giá mạch (mô hình logic) ----------------

export type ControlState = Record<string, number | boolean>
export const peripheralTypes = new Set(['dht22-bare', 'ultrasonic', 'servo'])
export const peripheralControls = {
  temperature: { label: 'Nhiệt độ môi trường', min: -40, max: 80, initial: 24, unit: '°C' },
  humidity: { label: 'Độ ẩm môi trường', min: 0, max: 100, initial: 55, unit: '%RH' },
  distance: { label: 'Khoảng cách vật cản', min: 2, max: 400, initial: 100, unit: 'cm' },
} as const
export function peripheralValue(state: ControlState, partId: string, field: keyof typeof peripheralControls) {
  const { min, max, initial } = peripheralControls[field]
  const value = state[`${partId}:${field}`]
  return typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : initial
}
export type NetLevel = { level: 'high' | 'low' | 'float' | 'divider'; strong: boolean; pwm?: number; rail?: 'vcc' | 'gnd' }
export type PartOutput =
  | { partId: string; kind: 'led'; on: boolean; brightness: number; missingResistor: boolean }
  | { partId: string; kind: 'rgb'; color: [number, number, number] }
  | { partId: string; kind: 'buzzer'; on: boolean; pwm?: number }
  | { partId: string; kind: 'motor'; direction: -1 | 0 | 1; speed: number }
  | { partId: string; kind: 'servo'; angle?: number }
  | { partId: string; kind: 'segments'; lit: string[] }
export type InputDrive = { pin: number; digital: boolean; analog: number; source: string }
export type CircuitEvaluation = {
  outputs: PartOutput[]
  inputs: InputDrive[]
  netLevels: Map<string, NetLevel>
  litPartIds: Set<string>
  activeWireIds: Set<string>
  warnings: string[]
  topologyWarnings: string[]
  peripherals: import('../sketchInterpreter').SketchPeripheral[]
}

type Edge = { a: string; b: string; strong: boolean; partId?: string }
type Source = { net: string; high: boolean; pwm?: number; rail?: 'vcc' | 'gnd'; owner: string }

/** Linh kiện cảm biến/điều khiển cần thanh trượt hoặc nút trên bàn. */
export type ControlSpec = { partId: string; kind: 'press' | 'toggle' | 'slider' | 'keypad'; label: string }
const partControls: Partial<Record<CircuitDocV2['parts'][number]['type'], Omit<ControlSpec, 'partId'>>> = {
  button: { kind: 'press', label: 'Giữ nút nhấn' },
  'keypad-4x4': { kind: 'keypad', label: 'Phím bàn phím 4×4' },
  'limit-switch': { kind: 'press', label: 'Ấn công tắc hành trình' },
  'slide-switch': { kind: 'toggle', label: 'Gạt công tắc sang A' },
  'ir-sensor': { kind: 'toggle', label: 'Có vật cản trước cảm biến hồng ngoại' },
  potentiometer: { kind: 'slider', label: 'Vặn biến trở' },
  ldr: { kind: 'slider', label: 'Ánh sáng chiếu vào quang trở' },
  thermistor: { kind: 'slider', label: 'Nhiệt độ của nhiệt điện trở' },
}

export function controlsFor(doc: CircuitDocV2): ControlSpec[] {
  const totals = new Map<string, number>()
  const order = new Map<string, number>()
  for (const part of doc.parts) totals.set(part.type, (totals.get(part.type) ?? 0) + 1)
  return doc.parts.flatMap(part => {
    const control = partControls[part.type]
    if (!control) return []
    const position = (order.get(part.type) ?? 0) + 1
    order.set(part.type, position)
    return [{ ...control, partId: part.id, label: totals.get(part.type) === 1 ? control.label : control.label + ' · ' + position }]
  })
}

/** Board pads that carry a pin number the selected runtime can drive or read. */
export function boardSignalPoints(doc: CircuitDocV2, pinMap: PinMap, boardId: string | undefined, index: CircuitNetIndexV2) {
  const net = (partId: string, pinId: string) => index.netOf(`${partId}:${pinId}`)?.key ?? `${partId}:${pinId}`
  const board = doc.parts.find(part => part.type === 'board')
  const runtimeBoard = sketchBoards.find(profile=>profile.id===boardId)
  const physical = board?.boardProfile && runtimeBoard ? getBenchBoardProfile(board.boardProfile.boardId,board.boardProfile)?.pins.filter(pin=>pin.status==='named'&&pin.role==='signal'&&!pin.auxiliary).flatMap(pin=>{
    let gpio=pin.gpio??undefined
    if(gpio===undefined)for(const label of pin.label.split(/[ /·]+/)){
      const named=runtimeBoard.nameAliases?.[label] ?? runtimeBoard.analogAliases[label]
      const digital=boardId?.startsWith('arduino-')&&/^D\d+$/.test(label)?Number(label.slice(1)):undefined
      if(named!==undefined||digital!==undefined){gpio=named??digital;break}
    }
    return gpio!==undefined&&runtimeBoard.pins.includes(gpio)?[{id:pin.id,pin:gpio}]:[]
  })??[]:[]
  const descriptors = board ? [...SIGNAL_PINS.filter(role=>!board.boardProfile||Object.hasOwn(board.boardProfile.aliases,role)).map(role=>({id:role,pin:pinMap[role]})),...physical]
    .filter((point,index,all)=>point.pin>=0&&all.findIndex(other=>other.pin===point.pin&&net(board.id,other.id)===net(board.id,point.id))===index) : []
  return { physical, descriptors }
}

export function evaluateFreestyleCircuit(
  doc: CircuitDocV2, pinMap: PinMap, pinStates: Readonly<Record<number, LivePinState>> | undefined,
  controls: ControlState, boardId?: string, netIndex?: CircuitNetIndexV2,
): CircuitEvaluation {
  const blocked = boardContactRuntimeIssue(doc)??xiaoC3DocIssue(doc, boardId)??xiaoS3DocIssue(doc,boardId)
  if (blocked) return { outputs: [], inputs: [], netLevels: new Map(), litPartIds: new Set(), activeWireIds: new Set(), warnings: [blocked], topologyWarnings: [blocked], peripherals: [] }
  const index = netIndex ?? createNetIndexV2(doc)
  const net = (partId: string, pinId: string) => index.netOf(`${partId}:${pinId}`)?.key ?? `${partId}:${pinId}`
  const warnings: string[] = []
  const edges: Edge[] = []
  const sources: Source[] = []

  const board = doc.parts.find(part => part.type === 'board')
  const { physical, descriptors } = boardSignalPoints(doc, pinMap, boardId, index)
  const outputAllowed = (pin:number) => !(boardId==='esp32-devkit'&&pin>=34) && !(boardId==='arduino-nano'&&pin>=20)
  if(board?.boardProfile){
    const supportedNets=new Set(descriptors.map(point=>net(board.id,point.id)))
    const used=new Set(doc.wires.flatMap(wire=>[wire.from,wire.to]).filter(end=>end.kind==='pin'&&end.partId===board.id).map(end=>(end as {pinId:string}).pinId))
    for(const pin of getBenchBoardProfile(board.boardProfile.boardId,board.boardProfile)?.pins??[])if(used.has(pin.id)&&['signal','control'].includes(pin.role)&&!supportedNets.has(net(board.id,pin.id)))warnings.push(`${pin.label}: đã nối chân vật lý nhưng runtime đang chọn chưa mô phỏng chức năng của chân này. Không coi trạng thái chưa chạy là phép đo.`)
    if(hasR8Contacts(board.boardProfile))for(const pin of getBenchBoardProfile(board.boardProfile.boardId,board.boardProfile)?.pins??[])if(used.has(pin.id)&&pin.role==='passive')warnings.push(`${pin.label} · ${pin.header}.${pin.pad}: tiếp điểm thụ động chỉ truyền net đã có. Chưa thêm nguồn/GPIO/reset/USB; mức hiển thị ở net chưa có mô hình không xác nhận điện áp thực.`)
  }
  if (board) {
    if(hasR6Auxiliary(board.boardProfile))for(const id of ['aux-bat0-1','aux-tp6-t'])if(doc.wires.some(wire=>[wire.from,wire.to].some(end=>end.kind==='pin'&&end.partId===board.id&&end.pinId===id)))warnings.push(id+': tiếp điểm nguồn theo CAD; chưa mô phỏng cấp nguồn pin/reset/flash.')
    sources.push({ net: net(board.id, 'gnd'), high: false, rail: 'gnd', owner: board.id })
    sources.push({ net: net(board.id, 'vcc'), high: true, rail: 'vcc', owner: board.id })
    sources.push({ net: net(board.id, 'v5'), high: true, rail: 'vcc', owner: board.id })
    for (const endpoint of descriptors) {
      const state = pinStates?.[endpoint.pin]
      if (state?.mode === 'output'&&outputAllowed(endpoint.pin)) sources.push({ net: net(board.id, endpoint.id), high: state.pwm !== undefined ? state.pwm > 0 : state.level, owner: board.id, ...(state.pwm !== undefined ? { pwm: state.pwm } : {}) })
      else if(state?.mode==='output')warnings.push(`Chân ${endpoint.pin} trên ${boardId} chỉ là đầu vào; không tạo mức xuất giả.`)
    }
  }
  const on = (id: string) => Boolean(controls[id])
  for (const part of doc.parts) {
    const n = (pin: string) => net(part.id, pin)
    switch (part.type) {
      case 'resistor': case 'ldr': case 'thermistor': edges.push({ a: n('a'), b: n('b'), strong: false, partId: part.id }); break
      case 'potentiometer': edges.push({ a: n('vcc'), b: n('wiper'), strong: false }, { a: n('wiper'), b: n('gnd'), strong: false }); break
      case 'button': if (on(part.id)) edges.push({ a: n('contactA'), b: n('contactB'), strong: true }); break
      case 'keypad-4x4': {
        const key = controls[part.id]
        const contact = typeof key === 'number' ? keypadContact(key) : null
        if (contact) edges.push({ a: n(contact.row), b: n(contact.column), strong: true })
        break
      }
      case 'limit-switch': edges.push({ a: n('com'), b: n(on(part.id) ? 'no' : 'nc'), strong: true }); break
      case 'slide-switch': edges.push({ a: n('common'), b: n(on(part.id) ? 'a' : 'b'), strong: true }); break
      case 'battery': sources.push({ net: n('positive'), high: true, rail: 'vcc', owner: part.id }, { net: n('negative'), high: false, rail: 'gnd', owner: part.id }); break
      case 'ir-sensor': sources.push({ net: n('out'), high: !on(part.id), owner: board?.id ?? part.id }); break // module IR thường xuất LOW khi có vật cản
      default: break
    }
  }

  // Lan truyền mức: lặp vài lần để transistor/MOSFET/relay đóng theo mức cực điều khiển.
  let levels = new Map<string, NetLevel>()
  let conductingEdges = edges
  // A current needs one supply on both ends of a load. Supplies become one loop
  // only when a wire or closed contact joins them.
  let loops: Array<{ owners: Set<string>; levels: Map<string, NetLevel> }> = []
  const splitLoops = () => {
    const groups = [...new Set(sources.map(source => source.owner))].map(owner => new Set([owner]))
    if (groups.length < 2) return groups.map(owners => ({ owners, levels }))
    const reachOf = (owners: Set<string>) => {
      const seen = new Set(sources.filter(source => source.rail && owners.has(source.owner)).map(source => source.net)), queue = [...seen]
      for (let i = 0; i < queue.length; i++) for (const edge of conductingEdges) {
        if (!edge.strong || (edge.a !== queue[i] && edge.b !== queue[i])) continue
        const next = edge.a === queue[i] ? edge.b : edge.a
        if (!seen.has(next)) { seen.add(next); queue.push(next) }
      }
      return seen
    }
    for (let i = 0; i < groups.length; i++) for (let j = i + 1; j < groups.length; j++) {
      const near = reachOf(groups[i])
      if (![...reachOf(groups[j])].some(key => near.has(key))) continue
      for (const owner of groups[j]) groups[i].add(owner)
      groups.splice(j, 1); j = i
    }
    return groups.map(owners => ({ owners, levels: groups.length === 1 ? levels : propagate(conductingEdges, sources.filter(source => owners.has(source.owner))) }))
  }
  const float: NetLevel = { level: 'float', strong: false }
  /** Levels seen by one part: the loop that drives most of the given nets. */
  const loopFor = (keys: string[]) => {
    const score = (loop: (typeof loops)[number]) => keys.filter(key => loop.levels.has(key)).length
    const best = loops.reduce<(typeof loops)[number] | undefined>((top, loop) => !top || score(loop) > score(top) ? loop : top, undefined)
    return { owners: best?.owners ?? new Set<string>(), at: (key: string) => best?.levels.get(key) ?? float }
  }
  const switchParts = doc.parts.filter(part => ['transistor', 'mosfet', 'relay'].includes(part.type))
  // A relay module needs its own supply, and a GPIO level only means something
  // to it when both share a ground.
  const joins = (from: string, to: string) => propagate(conductingEdges, [{ net: from, high: true, rail: 'vcc', owner: from }]).get(to)?.rail === 'vcc'
  const supplies = [...(board ? ['vcc', 'v5'].map(pin => [net(board.id, pin), net(board.id, 'gnd')]) : []),
    ...doc.parts.filter(part => part.type === 'battery').map(part => [net(part.id, 'positive'), net(part.id, 'negative')])]
  const relayIssue = (partId: string, control: NetLevel | undefined) => {
    const vcc = net(partId, 'vcc'), ground = net(partId, 'gnd')
    // Both terminals must come from one supply; a floating battery closes no loop.
    if (!supplies.some(([positive, negative]) => joins(positive, vcc) && joins(negative, ground))) return 'Relay cần đủ nguồn VCC và GND trước khi đóng tiếp điểm.'
    if (board && !control?.rail && !joins(net(board.id, 'gnd'), ground))
      return 'Relay cần nối chung GND với board để nhận tín hiệu IN.'
  }
  for (let pass = 0; pass < 3; pass += 1) {
    const dynamic: Edge[] = []
    for (const part of switchParts) {
      const n = (pin: string) => net(part.id, pin)
      const pin = part.type === 'transistor' ? n('base') : part.type === 'mosfet' ? n('gate') : n('in')
      const reference = part.type === 'transistor' ? n('emitter') : n('source')
      const control = part.type === 'relay' ? levels.get(pin) : loops.find(loop => loop.levels.get(pin)?.level === 'high' && loop.levels.has(reference))?.levels.get(pin)
      const closed = control?.level === 'high' && (part.type !== 'relay' || !relayIssue(part.id, control))
      if (part.type === 'transistor' && closed) dynamic.push({ a: n('collector'), b: n('emitter'), strong: true })
      if (part.type === 'mosfet' && closed) dynamic.push({ a: n('drain'), b: n('source'), strong: true })
      if (part.type === 'relay') dynamic.push({ a: n('com'), b: n(closed ? 'no' : 'nc'), strong: true })
    }
    conductingEdges = [...edges, ...dynamic]
    levels = propagate(conductingEdges, sources)
    loops = splitLoops()
  }
  if (!loops.length) loops = splitLoops()
  const diagnostics = freestyleDiagnostics(doc, index, conductingEdges, [...SIGNAL_PINS.filter(role => role !== 'input' && role !== 'echo' && pinMap[role] >= 0),...physical.filter(point=>outputAllowed(point.pin)).map(point=>point.id)])
  warnings.push(...diagnostics.warnings)
  const level = (key: string): NetLevel => levels.get(key) ?? float
  for (const part of switchParts) {
    const issue = part.type === 'relay' && relayIssue(part.id, levels.get(net(part.id, 'in')))
    if (issue) warnings.push(issue)
  }
  /** Driven levels reachable from a net without crossing one part or a driven net. */
  const pullsOn = (start: string, exceptPart: string) => {
    const pulls = new Set<NetLevel['level']>(), seen = new Set([start]), queue = [start]
    while (queue.length) {
      const key = queue.shift()!, value = level(key)
      if (value.strong) { pulls.add(value.level); continue }
      for (const edge of conductingEdges) {
        if (edge.partId === exceptPart || (edge.a !== key && edge.b !== key)) continue
        const next = edge.a === key ? edge.b : edge.a
        if (!seen.has(next)) { seen.add(next); queue.push(next) }
      }
    }
    return pulls
  }

  const outputs: PartOutput[] = []
  const peripherals: CircuitEvaluation['peripherals'] = []
  const litPartIds = new Set<string>()
  const pinOnNet = (key: string) => {
    if (!board) return undefined
    const pins = [...new Set(descriptors.filter(point=>net(board.id,point.id)===key).map(point=>point.pin))]
    return pins.length === 1 ? pins[0] : undefined
  }
  const resistors = doc.parts.filter(part => part.type === 'resistor')
  const resistance = (a: string, b: string) => resistors.find(part => {
    const keys = [net(part.id, 'a'), net(part.id, 'b')]
    return a !== b && keys.includes(a) && keys.includes(b)
  })?.value?.ohm
  for (const part of doc.parts) {
    const n = (pin: string) => net(part.id, pin)
    const loop = loopFor((componentRegistry.find(item => item.id === part.type)?.pins ?? []).map(pin => n(pin.id)))
    const level = loop.at
    /** A board signal is readable only against a ground shared with the board. */
    const sharesBoard = !board || loop.owners.has(board.id)
    const powered = () => level(n('vcc')).rail === 'vcc' && level(n('gnd')).rail === 'gnd'
    if (part.type === 'led') {
      const anode = level(n('anode')), cathode = level(n('cathode'))
      const lit = anode.level === 'high' && cathode.level === 'low'
      const missingResistor = diagnostics.missingResistors.has(part.id)
      if (lit) litPartIds.add(part.id)
      outputs.push({ partId: part.id, kind: 'led', on: lit, brightness: lit ? anode.pwm ?? 1 : 0, missingResistor })
    } else if (part.type === 'rgb-led') {
      const common = level(n('common'))
      const channel = (pin: string) => { const value = level(n(pin)); return common.level === 'low' && value.level === 'high' ? value.pwm ?? 1 : 0 }
      const color: [number, number, number] = [channel('red'), channel('green'), channel('blue')]
      if (color.some(Boolean)) litPartIds.add(part.id)
      outputs.push({ partId: part.id, kind: 'rgb', color })
    } else if (part.type === 'buzzer') {
      const signal = level(n('signal'))
      outputs.push({ partId: part.id, kind: 'buzzer', on: signal.level === 'high' && level(n('gnd')).level === 'low', ...(signal.pwm !== undefined ? { pwm: signal.pwm } : {}) })
    } else if (part.type === 'dc-motor') {
      const plus = level(n('positive')), minus = level(n('negative'))
      const direction = plus.level === 'high' && minus.level === 'low' ? 1 : plus.level === 'low' && minus.level === 'high' ? -1 : 0
      const speed = direction === 0 ? 0 : (direction === 1 ? plus.pwm : minus.pwm) ?? 1
      outputs.push({ partId: part.id, kind: 'motor', direction, speed })
    } else if (part.type === 'servo') {
      const pin = pinOnNet(n('signal'))
      const pulse = pin === undefined ? undefined : pinStates?.[pin]?.servoPulseUs
      const angle = powered() && sharesBoard && pulse !== undefined ? Math.round(Math.min(180, Math.max(0, (pulse - 1000) * 0.18))) : undefined
      outputs.push({ partId: part.id, kind: 'servo', ...(angle === undefined ? {} : { angle }) })
    } else if (part.type === 'dht22-bare') {
      const pin = pinOnNet(n('data'))
      const pullup = resistance(n('data'), n('vcc'))
      if (powered() && sharesBoard && pin !== undefined && pullup && pullup >= 1000 && pullup <= 10000 && !level(n('data')).rail) {
        peripherals.push({ kind: 'dht22', pin, temperature: peripheralValue(controls, part.id, 'temperature'), humidity: peripheralValue(controls, part.id, 'humidity') })
      } else warnings.push('DHT22 cần nguồn, GND và điện trở kéo lên ở DATA trước khi đọc.')
    } else if (part.type === 'ultrasonic') {
      const trigger = pinOnNet(n('trig'))
      const fiveVoltBoard = boardId !== undefined && getFreestyleBoard(boardId).logic === '5 V'
      const fiveVoltSupply = board && (n('vcc') === net(board.id, 'v5') || fiveVoltBoard && n('vcc') === net(board.id, 'vcc'))
        || doc.parts.some(item => item.type === 'battery' && item.value?.label === 'Nguồn 5 V lý tưởng' && net(item.id, 'positive') === n('vcc'))
      const echo = fiveVoltBoard ? pinOnNet(n('echo')) : SIGNAL_PINS.find(signal => {
        if (!board) return false
        const key = net(board.id, signal)
        const top = resistance(n('echo'), key), bottom = resistance(key, n('gnd'))
        if (!top || !bottom) return false
        const volts = 5 * bottom / (top + bottom)
        return volts >= 2.4 && volts <= 3.3 && !level(key).rail
      })
      const echoSignal = SIGNAL_PINS.find(signal => signal === echo)
      const pin = typeof echo === 'number' ? echo : echoSignal ? pinMap[echoSignal] : undefined
      if (powered() && sharesBoard && fiveVoltSupply && trigger !== undefined && pin !== undefined && trigger !== pin &&
          !level(n('trig')).rail && !level(n('echo')).rail) {
        peripherals.push({ kind: 'ultrasonic', pin, trigger, distanceCm: peripheralValue(controls, part.id, 'distance') })
      } else warnings.push('HC-SR04 cần nguồn 5 V, GND chung và dây TRIG/ECHO. Board 3,3 V cần chia áp ECHO.')
    } else if (part.type === 'seven-segment' || part.type === 'seven-segment-anode') {
      const anode = part.type === 'seven-segment-anode'
      const common = [level(n('com1')), level(n('com2'))].some(item => item.level === (anode ? 'high' : 'low'))
      outputs.push({ partId: part.id, kind: 'segments', lit: common ? ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'dp'].filter(seg => level(n(seg)).level === (anode ? 'low' : 'high')) : [] })
    } else if (['oled', 'tb6612', 'h-bridge'].includes(part.type)) {
      warnings.push(`${part.id}: ${componentRegistry.find(item => item.id === part.type)?.label ?? part.type} chưa được mô phỏng trên bàn tự do; chỉ hiển thị dây nối.`)
    }
  }

  // Đầu vào cho firmware: mức của net nối với chân board đang là INPUT.
  const inputs: InputDrive[] = []
  if (board) {
    for (const point of descriptors) {
      const pin = point.pin
      const state = pinStates?.[pin]
      if (state?.mode === 'output') continue
      const key = net(board.id, point.id)
      const connected = index.netOf(key)
      if (!connected || connected.wireIds.size === 0) continue
      const value = level(key)
      const analogPart = doc.parts.find(part => ['potentiometer', 'ldr', 'thermistor'].includes(part.type) && [...connected.endpoints].some(endpoint => endpoint === `${part.id}:${part.type === 'potentiometer' ? 'wiper' : 'a'}` || endpoint === `${part.id}:b`))
      let analog = value.level === 'high' ? 1 : 0
      let sensing = Boolean(analogPart)
      if (analogPart && analogPart.type !== 'potentiometer') {
        const a = net(analogPart.id, 'a'), b = net(analogPart.id, 'b')
        const sensorSide = pullsOn(a === key ? b : a, analogPart.id), otherSide = pullsOn(key, analogPart.id)
        sensing = !value.strong && a !== b
          && (sensorSide.has('high') && otherSide.has('low') || sensorSide.has('low') && otherSide.has('high'))
        if (!sensing) {
          const pulls = value.strong ? otherSide : new Set([...sensorSide, ...otherSide])
          analog = pulls.has('high') && !pulls.has('low') ? 1 : 0
          warnings.push(`${analogPart.type === 'ldr' ? 'Quang trở' : 'Nhiệt điện trở'} cần đủ cầu chia áp: một đầu nối nguồn, đầu kia qua điện trở nối GND (hoặc ngược lại). Giá trị ADC chưa phản ánh cảm biến.`)
        }
      }
      if (analogPart && sensing) {
        const ratio = typeof controls[analogPart.id] === 'number' ? Number(controls[analogPart.id]) : 0.5
        analog = analogPart.type === 'potentiometer' && (level(net(analogPart.id, 'vcc')).level !== 'high' || level(net(analogPart.id, 'gnd')).level !== 'low') ? 0 : ratio
      }
      const digital = analogPart && sensing ? analog >= 0.5 : value.level === 'high' || (value.level === 'float' && state?.mode === 'input_pullup')
      inputs.push({ pin, digital, analog, source: (sensing ? analogPart?.id : undefined) ?? (value.level === 'float' ? 'hở mạch' : value.level) })
    }
  }

  const activeWireIds = new Set<string>()
  for (const wire of doc.wires) {
    const key = wire.from.kind === 'pin' ? net(wire.from.partId, wire.from.pinId) : index.netOf(wire.from.holeId)?.key
    const value = key ? levels.get(key) : undefined
    if (value?.level === 'high' && !value.rail) activeWireIds.add(wire.id)
  }
  return { outputs, inputs, netLevels: levels, litPartIds, activeWireIds, warnings: [...new Set(warnings)], topologyWarnings: [...new Set(diagnostics.warnings)], peripherals }
}

function propagate(edges: Edge[], sources: Source[]): Map<string, NetLevel> {
  const adjacency = new Map<string, Edge[]>()
  for (const edge of edges) {
    if (edge.a === edge.b) continue
    for (const key of [edge.a, edge.b]) adjacency.set(key, [...(adjacency.get(key) ?? []), edge])
  }
  type Reached = { pwm?: number; rail?: 'vcc' | 'gnd' }
  const reach = (high: boolean, strongOnly: boolean) => {
    const seen = new Map<string, Reached>()
    const queue: string[] = []
    for (const source of sources.filter(item => item.high === high)) {
      seen.set(source.net, { ...(source.pwm !== undefined ? { pwm: source.pwm } : {}), ...(source.rail ? { rail: source.rail } : {}) })
      queue.push(source.net)
    }
    while (queue.length) {
      const current = queue.shift()!
      for (const edge of adjacency.get(current) ?? []) {
        if (strongOnly && !edge.strong) continue
        const next = edge.a === current ? edge.b : edge.a
        if (seen.has(next)) continue
        const from = seen.get(current)!
        seen.set(next, { ...(from.pwm !== undefined ? { pwm: from.pwm } : {}), ...(edge.strong && from.rail ? { rail: from.rail } : {}) })
        queue.push(next)
      }
    }
    return seen
  }
  const strongHigh = reach(true, true), strongLow = reach(false, true)
  const weakHigh = reach(true, false), weakLow = reach(false, false)
  const result = new Map<string, NetLevel>()
  for (const key of new Set([...weakHigh.keys(), ...weakLow.keys()])) {
    const sh = strongHigh.get(key), sl = strongLow.get(key)
    if (sh && !sl) result.set(key, { level: 'high', strong: true, ...sh })
    else if (sl && !sh) result.set(key, { level: 'low', strong: true, ...sl })
    else if (sh && sl) result.set(key, { level: 'divider', strong: true })
    else if (weakHigh.has(key) && !weakLow.has(key)) result.set(key, { level: 'high', strong: false, ...(weakHigh.get(key)?.pwm !== undefined ? { pwm: weakHigh.get(key)!.pwm } : {}) })
    else if (weakLow.has(key) && !weakHigh.has(key)) result.set(key, { level: 'low', strong: false })
    else result.set(key, { level: 'divider', strong: false })
  }
  return result
}

// ---------------- Lưu cục bộ ----------------

export const FREESTYLE_STORAGE_KEY = 'machmo-freestyle-v1'
export type FreestyleWorkspace = {
  version: 1
  boardId: string
  doc: CircuitDocV2
  pinMap: PinMap
  language: FreestyleLanguage
  code: string
  sampleId?: FreestyleSampleId
  updatedAt: string
  wireLayout?: FreestyleWireLayout
  /** Retain rejected presentation values for recovery; use the strict reader before use. */
  wireContactFaces?: unknown
  j5R21Upgrade?:J5R21Upgrade
  nanoEveryR26Upgrade?:NanoEveryR26Upgrade
  identity?: { id: string; revision: number }
  xiaoC3Upgrade?: XiaoC3Upgrade
  xiaoS3Upgrade?:XiaoS3Upgrade
  xiaoC3AuxUpgrade?:XiaoC3AuxUpgrade
  arduinoR8Upgrade?:ArduinoR8Upgrade
  arduinoR11Upgrade?:ArduinoR11Upgrade
}

export function defaultFreestyleWorkspace(boardId = 'arduino-uno-r3', sampleId: FreestyleSampleId = 'blink'): FreestyleWorkspace {
  const board = getFreestyleBoard(boardId)
  const { doc, pinMap } = buildSampleCircuit(sampleId, board.id)
  const language = sampleLanguage(sampleId, board.languages[0])
  const freshDoc=r8Target(board.id)?withBoardPinProfile(doc,board.id,freestylePresentation(board.id,pinMap,doc).pinAnchors,{...r8ContactScope,...(board.id===unoR11.boardId?r11ContactScope:{})}):doc
  return { version: 1, boardId: board.id, doc:freshDoc, pinMap, language, code: sampleCode(sampleId, board.id, language, pinMap), sampleId, updatedAt: new Date(0).toISOString() }
}

/** New interactive examples may bind already-approved role pads. Historical
 *  factories/loaded documents must keep their original contact scopes.
 */
export function freshFreestyleSampleWorkspace(boardId: string, sampleId: FreestyleSampleId): FreestyleWorkspace {
  const workspace = defaultFreestyleWorkspace(boardId, sampleId)
  const { doc } = workspace
  if (workspace.boardId !== getFreestyleBoard(boardId).id) return workspace
  const template = templateFor(boardId, sampleId)
  const pinMap = { ...workspace.pinMap }
  if (template) for (const role of template.roles) pinMap[role] = template.source.roles[role].pinMapValue
  const scope = workspace.boardId === nanoEveryR26Target.boardId ? nanoEveryR26Scope
    : getJ5R21Target(workspace.boardId) ? { measurementContactsRevision: j5R21Revision, measurementContactsSha256: j5R21ApprovalSha256 }
    : testPadScopeForBoard(workspace.boardId)
  const presentation = freestylePresentation(workspace.boardId, pinMap, doc)
  const anchors = freshSampleRoleAnchors(presentation, pinMap)
  if (template) Object.assign(anchors, templateAnchors(template, presentation, pinMap))
  const bound = withBoardPinProfile(doc, workspace.boardId, anchors, { ...doc.parts.find(part => part.type === 'board')?.boardProfile, ...scope })
  if (template) {
    const profile = bound.parts.find(part => part.type === 'board')?.boardProfile
    if (!profile || !matchesTemplate(template, pinMap, profile)) throw new Error(templateBlocked)
    return { ...workspace, pinMap, doc: withExpect(bound), code: sampleCode(sampleId, boardId, workspace.language, pinMap) }
  }
  return bound === doc ? workspace : { ...workspace, doc: withExpect(bound) }
}

/** A new bench is a choice, not an implicit Uno/Blink example. Version 1 drafts remain readable. */
export function blankFreestyleWorkspace(): FreestyleWorkspace {
  return { version: 1, boardId: '', doc: { schema: 2, lessonId: 'freestyle', breadboards: [], parts: [], wires: [], expect: { partCount: 0, wireCount: 0, netCount: 0 } }, pinMap: { ...freestyleBoards[2].defaultPins }, language: 'cpp', code: '', updatedAt: new Date(0).toISOString() }
}

/** Atomic board selection for both UI events and a combined board/part URL intent. */
export function workspaceWithFreestyleBoard(current: FreestyleWorkspace, nextId: string): FreestyleWorkspace {
  if(current.nanoEveryR26Upgrade?.state==='review')return current
  if(j5WireContactFacesIssue(current))return current
  const next=getFreestyleBoard(nextId)
  if (next.id !== current.boardId && current.doc.parts.some(part => part.boardProfile && current.doc.wires.some(wire => [wire.from,wire.to].some(end=>end.kind==='pin'&&end.partId===part.id&&!Object.hasOwn(part.boardProfile!.aliases,end.pinId))))) return current
  const fromSample=!next.inspectionOnly && current.sampleId && current.code===sampleCode(current.sampleId,current.boardId,current.language,current.pinMap)?current.sampleId:undefined
  const replacement=fromSample?buildSampleCircuit(fromSample,next.id):undefined
  const hasSeat = current.doc.parts.some(part => part.type === 'board' && part.boardSeat)
  const pinMap=hasSeat && next.id === current.boardId ? current.pinMap : replacement?.pinMap??{...next.defaultPins}
  const language=fromSample ? sampleLanguage(fromSample,next.languages[0]) : next.languages[0]
  const boardDoc=current.doc.parts.some(p=>p.type==='board')?current.doc:{...current.doc,parts:[...current.doc.parts,{id:'board',type:'board',mount:{kind:'bench' as const,lane:'left' as const,order:0}}],expect:{...current.doc.expect,partCount:current.doc.parts.length+1}}
  // A pristine sonar example changes the Echo divider when the board logic voltage changes.
  const pristineSonar = fromSample === 'ultrasonic' && !current.wireLayout && (
    JSON.stringify(current.doc) === JSON.stringify(buildSampleCircuit(fromSample, current.boardId).doc)
    || JSON.stringify(current.doc) === JSON.stringify(defaultFreestyleWorkspace(current.boardId, fromSample).doc)
    || JSON.stringify(current.doc) === JSON.stringify(freshFreestyleSampleWorkspace(current.boardId, fromSample).doc)
  )
  const doc=hasSeat && next.id !== current.boardId
    ? withExpect({ ...boardDoc, parts: boardDoc.parts.map(part => part.type === 'board' ? { ...part, boardSeat: undefined } : part) })
    : pristineSonar&&replacement?replacement.doc:boardDoc
  const selectedDoc = next.id === current.boardId ? doc : { ...doc, parts: doc.parts.map(part => part.type === 'board' ? { ...part, boardProfile: undefined } : part) }
  const freshDoc=next.id!==current.boardId&&r8Target(next.id)?withBoardPinProfile(selectedDoc,next.id,freestylePresentation(next.id,pinMap,selectedDoc).pinAnchors,{...r8ContactScope,...(next.id===unoR11.boardId?r11ContactScope:{})}):selectedDoc
  return {...current,...(next.id !== current.boardId ? {nanoEveryR26Upgrade:undefined,j5R21Upgrade:undefined,wireContactFaces:undefined,xiaoS3Upgrade:undefined,xiaoC3Upgrade:undefined,xiaoC3AuxUpgrade:undefined,arduinoR8Upgrade:undefined,arduinoR11Upgrade:undefined} : {}),boardId:next.id,doc:next.id !== current.boardId ? installFreshC3Profile(freshDoc,next.id,pinMap) : freshDoc,pinMap,language,sampleId:fromSample,...(fromSample?{code:sampleCode(fromSample,next.id,language,pinMap)}:{})}
}

/** New UI board selection uses the approved latest contacts. Historical factories
 * and a resumed/reselected board retain their exact original scope. */
export function workspaceWithLatestFreestyleBoard(current:FreestyleWorkspace,nextId:string):FreestyleWorkspace{
  if(getFreestyleBoard(nextId).id===current.boardId||current.nanoEveryR26Upgrade?.state==='review'||current.j5R21Upgrade?.state==='review'
    ||current.doc.parts.some(part=>part.type==='board'&&part.boardProfile&&boardProfileIssue(part.boardProfile)))return current
  const next=workspaceWithFreestyleBoard(current,nextId)
  if(next===current)return next
  const scope=next.boardId===nanoEveryR26Target.boardId?nanoEveryR26Scope:getJ5R21Target(next.boardId)?{measurementContactsRevision:j5R21Revision,measurementContactsSha256:j5R21ApprovalSha256}:testPadScopeForBoard(next.boardId)
  if(!scope)return next
  const view=freestylePresentation(next.boardId,next.pinMap,next.doc)
  const doc=withBoardPinProfile(next.doc,next.boardId,view.pinAnchors,scope)
  return {...next,doc}
}

export function changeEsp32C49Seat(workspace: FreestyleWorkspace, column: number | null): { doc: CircuitDocV2; error?: string } {
  return workspace.boardId === 'esp32-devkit' ? changeC49BoardSeat(workspace, column)
    : { doc: workspace.doc, error: 'Cấu hình R1 dùng ESP32 DevKit V1 30 chân.' }
}

// Compute expected endpoints without feeding the saved aliases back into the projection.
// Retain the board revision and all seat/contact metadata used to select the correct model.
function independentBoardView(boardId: string, pinMap: PinMap, doc: CircuitDocV2) {
  const parts = doc.parts.map(part => part.boardProfile
    ? { ...part, boardProfile: { ...part.boardProfile, aliases: {} } }
    : part)
  return freestylePresentation(boardId, pinMap, { ...doc, parts })
}

export function changeC49BoardSeat(workspace: FreestyleWorkspace, column: number | null): { doc: CircuitDocV2; pinMap?: PinMap; code?: string; error?: string } {
  const { doc, boardId, pinMap } = workspace
  const legacy = xiaoC3DocIssue(doc, boardId)??xiaoS3DocIssue(doc,boardId)
  if (legacy) return { doc, error: legacy }
  const board = doc.parts.find(part => part.type === 'board')
  const fit = getC49Fit(boardId)
  if (!board || !fit || doc.breadboards[0]?.spec !== C49_SPEC) return { doc, error: 'Cần board có cấu hình cắm và mẫu Adafruit #239.' }
  if (column === null && !board.boardSeat) return { doc }
  const output = getC49R2Profile(boardId)?.acceptanceCircuit.simulationPin
  const mapped = column !== null && output !== undefined && output !== pinMap.ledOut ? { ...pinMap, ledOut: output } : pinMap
  const boardSeat = column === null ? undefined : createC49Seat({ boardId, column }, mapped)
  if (boardSeat && !isC49Seat(boardSeat)) {
    const [first, last] = fit.allowedFirstColumnsInclusive
    return { doc, error: `Chọn cột đầu từ ${first} đến ${last} và dùng chân của board tham chiếu.` }
  }
  const selected = { ...board, boardSeat }
  const result = canMount(selected, selected.mount, doc)
  if (!result.ok) return { doc, error: result.reason }
  // Seating may select a different approved output (for example S3 GPIO4 -> GPIO6).
  // Refresh only an exact generated sample; user code must never be rewritten.
  const refreshSample = mapped !== pinMap && workspace.sampleId
    && workspace.code === sampleCode(workspace.sampleId, boardId, workspace.language, pinMap)
  // The approved seat is a single-LED fixture. Do not silently collapse two
  // distinct signals of a retained generated program onto its fixed output.
  const companion: SignalPin | undefined = workspace.sampleId === 'dual-led' ? 'trig'
    : workspace.sampleId === 'button-led' || workspace.sampleId === 'pot-dimmer' || workspace.sampleId === 'night-light' || workspace.sampleId === 'keypad-five' ? 'input' : undefined
  if (refreshSample && companion && mapped[companion] === mapped.ledOut) {
    return { doc, error: `Mạch mẫu đang dùng hai tín hiệu khác nhau nhưng cấu hình cắm sẽ làm trùng tại chân ${pinCodeName(boardId, mapped.ledOut)}. Giữ nguyên mạch và code; hãy mở bàn LED đơn riêng để dùng cấu hình cắm này.` }
  }
  const seatedDoc = { ...doc, parts: doc.parts.map(part => part.id === board.id ? selected : part) }
  const profiledDoc = board.boardProfile ? withBoardPinProfile(seatedDoc, boardId, independentBoardView(boardId, mapped, seatedDoc).pinAnchors, undefined, { refreshSeatedAliases: true }) : seatedDoc
  const confirmedDoc = withExpect(profiledDoc)
  if (column !== null && board.boardSeat?.column === column && JSON.stringify(confirmedDoc) === JSON.stringify(doc)) return { doc }
  return { doc: confirmedDoc,
    ...(mapped === pinMap ? {} : { pinMap: mapped }),
    ...(refreshSample ? { code: sampleCode(workspace.sampleId!, boardId, workspace.language, mapped) } : {}) }
}

export function updateC49PinMap(doc: CircuitDocV2, pinMap: PinMap): CircuitDocV2 {
  const board = doc.parts.find(part => part.boardSeat)
  if (!board?.boardSeat || SIGNAL_PINS.every(signal => board.boardSeat?.pinMap[signal] === pinMap[signal])) return doc
  const boardSeat = { ...board.boardSeat, pinMap }
  if (!isC49Seat(boardSeat)) return doc
  return withExpect({ ...doc, parts: doc.parts.map(part => part.id === board.id ? { ...part, boardSeat } : part) })
}

/** Đọc workspace đã lưu; dữ liệu hỏng thì trả null (nơi gọi sao lưu bản hỏng). */
function normalizeR4Draft(doc: CircuitDocV2) {
  const renamedWires = new Map<string,string>()
  if (!doc.parts.some(part=>getR4PartByType(part.type))) return {doc,renamedWires}
  const partIds=new Set(doc.parts.map(part=>part.id))
  const taken=new Set([...partIds,...doc.wires.map(wire=>wire.id)])
  const leds=new Set(doc.parts.filter(part=>part.type==='led').map(part=>part.id))
  const normalize=(endpoint:CircuitEndpointV2):CircuitEndpointV2 => {
    if (endpoint.kind!=='pin' || !leds.has(endpoint.partId)) return endpoint
    if (endpoint.pinId==='a') return {...endpoint,pinId:'anode'}
    if (endpoint.pinId==='k') return {...endpoint,pinId:'cathode'}
    return endpoint
  }
  const wires=doc.wires.map(wire=>{
    const id='wire-'+wire.id
    const collided=partIds.has(wire.id)&&/^(ic|driver)-rext$/.test(wire.id)&&!taken.has(id)
    if (collided) { renamedWires.set(wire.id,id);taken.add(id) }
    return {...wire,id:collided?id:wire.id,from:normalize(wire.from),to:normalize(wire.to)}
  })
  return {doc:{...doc,wires},renamedWires}
}

/** Names the first field that keeps a draft from opening or saving. */
export type DraftIssue = { field: string; message: string }
const upgradeCopyInvalid = 'Dữ liệu bản sao đang rà soát không khớp bản gốc.'

type BoardAliases = Record<string, string>
const sameAliases = (expected: BoardAliases | undefined, actual: BoardAliases, except?: ReadonlySet<string>) => Boolean(expected)
  && Object.keys(expected!).length === Object.keys(actual).length
  && Object.entries(expected!).every(([role, pad]) => role in actual && (except?.has(role) || actual[role] === pad))

/** Every approved way to place the board roles for this pin map, computed on demand.
 * The sample a draft started from is not a condition: editing the code clears sampleId,
 * while the pads bound for that sample stay exactly the same. */
function boardProfileCandidates(doc: CircuitDocV2, boardId: string, pinMap: PinMap): Array<() => BoardAliases | undefined> {
  const basis = { ...doc, parts: doc.parts.map(part => part.boardProfile ? { ...part, boardProfile: undefined } : part) }
  const scope = doc.parts.find(part => part.boardProfile)?.boardProfile
  const view = independentBoardView(boardId, pinMap, doc)
  const bind = (anchors: Record<string, readonly number[]>) => withBoardPinProfile(basis, boardId, anchors, scope).parts.find(part => part.boardProfile)?.boardProfile?.aliases
  if (view.seatProfile) return [() => bind(view.pinAnchors)]
  return [
    () => bind(view.pinAnchors),
    () => bind(freshSampleRoleAnchors(view, pinMap)),
    ...freestyleSamples.flatMap(sample => {
      const template = templateFor(boardId, sample.id)
      return template && matchesTemplate(template, pinMap)
        ? [() => bind({ ...freshSampleRoleAnchors(view, pinMap), ...templateAnchors(template, view, pinMap) })] : []
    }),
  ]
}

const isSignalRole = (role: string) => (SIGNAL_PINS as readonly string[]).includes(role)
function withBoardAliases(doc: CircuitDocV2, aliases: BoardAliases): CircuitDocV2 {
  return { ...doc, parts: doc.parts.map(part => part.boardProfile ? { ...part, boardProfile: { ...part.boardProfile, aliases } } : part) }
}

/** Move one signal to the pad of its new pin number. Undefined means this board has no approved pad for it. */
export function rebindBoardSignal(doc: CircuitDocV2, boardId: string, pinMap: PinMap, signal: SignalPin): CircuitDocV2 | undefined {
  const current = doc.parts.find(part => part.type === 'board')?.boardProfile?.aliases
  if (!current) return doc
  for (const candidate of boardProfileCandidates(doc, boardId, pinMap)) {
    const aliases = candidate()
    if (sameAliases(aliases, current, new Set([signal]))) return withBoardAliases(doc, aliases!)
  }
}

/** Drafts from builds that changed a pin number without moving its pad. Power, ground and the role list must already agree. */
export function matchStaleBoardAliases(workspace: Pick<FreestyleWorkspace, 'doc' | 'boardId' | 'pinMap'>): { doc: CircuitDocV2; roles: string[] } | undefined {
  const { doc, boardId, pinMap } = workspace
  const current = doc.parts.find(part => part.type === 'board')?.boardProfile?.aliases
  if (!current || !SIGNAL_PINS.every(signal => Number.isInteger(pinMap?.[signal]))) return
  const signals = new Set(Object.keys(current).filter(isSignalRole))
  for (const candidate of boardProfileCandidates(doc, boardId, pinMap)) {
    const aliases = candidate()
    if (sameAliases(aliases, current, signals)) return { doc: withBoardAliases(doc, aliases!), roles: Object.keys(current).filter(role => aliases![role] !== current[role]) }
  }
}

export function parseFreestyleWorkspace(raw: string | null, report?: (issue: DraftIssue) => void): FreestyleWorkspace | null {
  if (!raw) return null
  const fail = (field: string, message: string) => { report?.({ field, message }); return null }
  try {
    const value = JSON.parse(raw) as Partial<FreestyleWorkspace>
    if (value?.version !== 1) return fail('version', 'Phiên bản dữ liệu mạch không được hỗ trợ.')
    if (typeof value.boardId !== 'string') return fail('boardId', 'Thiếu tên board.')
    if (typeof value.code !== 'string') return fail('code', 'Thiếu phần code.')
    if (value.code.length > 64 * 1024) return fail('code', 'Code dài hơn 64 KB nên không lưu được. Rút gọn code rồi thử lại.')
    const doc = value.doc
    if (!doc || doc.schema !== 2 || !Array.isArray(doc.parts) || !Array.isArray(doc.wires) || !Array.isArray(doc.breadboards)) return fail('doc', 'Thiếu danh sách linh kiện, dây hoặc breadboard.')
    if (value.boardId && getFreestyleBoard(value.boardId).id !== value.boardId) return fail('boardId', `Bản Mạch Mở này không có board “${value.boardId.slice(0, 60)}”. Dự án không được chuyển sang board khác.`)
    if (value.boardId && !doc.parts.some(part => part?.type === 'board')) return fail('doc.parts', 'Dự án có tên board nhưng không có board trên bàn.')
    if (doc.parts.some(part => part?.boardProfile && part.boardProfile.boardId !== getBenchBoardProfile(value.boardId!)?.id)) return fail('doc.parts.boardProfile', 'Cấu hình chân thuộc về một board khác.')
    if (value.boardId === 'stm32-nucleo-f401re' && doc.parts.some(part=>part?.boardProfile)) return fail('doc.parts.boardProfile', 'Board này không dùng cấu hình chân riêng.')
    if (!value.boardId && doc.parts.some(part => part?.type === 'board')) return fail('boardId', 'Có board trên bàn nhưng thiếu tên board.')
    const unknownPart = doc.parts.find(part => typeof part?.id !== 'string' || !componentRegistry.some(item => item.id === part.type))
    if (unknownPart !== undefined || doc.parts.some(part => !part)) return fail('doc.parts', `Có linh kiện không có trong thư viện${typeof unknownPart?.type === 'string' ? `: “${unknownPart.type.slice(0, 60)}”` : ''}.`)
    const {doc:restoredDoc,renamedWires}=normalizeR4Draft({...doc,lessonId:'freestyle'})
    const docIssue = validateCircuitDoc(restoredDoc).find(issue => issue.severity === 'error')
    if (docIssue) return fail(docIssue.path ? 'doc.' + docIssue.path : 'doc', docIssue.message)
    const board = getFreestyleBoard(value.boardId)
    const pinMap = { ...board.defaultPins }
    for (const signal of SIGNAL_PINS) if (Number.isInteger(value.pinMap?.[signal])) pinMap[signal] = Number(value.pinMap![signal])
    if (restoredDoc.parts.some(part=>part.boardProfile)) {
      const candidates = boardProfileCandidates(restoredDoc, value.boardId, pinMap)
      // Blue Pill samples used to bind the LED role to PB5 while the code said PA5.
      // Accept such a draft and follow its pin map instead of rejecting it.
      if (value.boardId === 'stm32-blue-pill-f103') {
        const corrected = candidates[0]()
        const legacyPad = getA9Board(value.boardId)?.led.pinId
        restoredDoc.parts = restoredDoc.parts.map(part => part.boardProfile && corrected && part.boardProfile.aliases.ledOut === legacyPad && corrected.ledOut
          ? { ...part, boardProfile: { ...part.boardProfile, aliases: { ...part.boardProfile.aliases, ledOut: corrected.ledOut } } } : part)
      }
      for (const part of restoredDoc.parts.filter(part=>part.boardProfile)) {
        const actual = part.boardProfile!.aliases
        const matches = candidates.some(candidate => sameAliases(candidate(), actual))
        if (!matches) {
          const recoverableEmptySeat = Object.keys(part.boardProfile!.aliases).length === 0 && Boolean(c49RoleBindingIssue(restoredDoc, value.boardId))
          if (!recoverableEmptySeat) return fail('doc.parts.boardProfile.aliases', 'Vị trí chân trên board không khớp số chân của dự án.')
        }
      }
    }
    if (restoredDoc.parts.some(part => part.boardSeat && (value.boardId !== c49Position(part.boardSeat).boardId
      || SIGNAL_PINS.some(signal => part.boardSeat?.pinMap[signal] !== pinMap[signal])))) return fail('doc.parts.boardSeat', 'Vị trí cắm board không khớp số chân của dự án.')
    if (value.identity !== undefined && (!value.identity || typeof value.identity.id !== 'string' || !value.identity.id || value.identity.id.length > 120 || !Number.isSafeInteger(value.identity.revision) || value.identity.revision < 1)) return fail('identity', 'Định danh bản sao không hợp lệ.')
    const migration = value.xiaoC3Upgrade
    if (migration !== undefined) {
      if (!migration || migration.version !== 1 || migration.revision !== XIAO_C3_R5 || migration.approvalSha256 !== XIAO_C3_R5_SHA
        || !['review','adopted'].includes(migration.state) || typeof migration.originalRaw !== 'string' || migration.originalRaw.length > 1024*1024
        || !value.identity || value.boardId !== XIAO_C3 || xiaoC3DocIssue(restoredDoc, value.boardId)) return fail('xiaoC3Upgrade', upgradeCopyInvalid)
      const original = JSON.parse(migration.originalRaw)
      if (original?.version !== 1 || original.boardId !== XIAO_C3 || original.xiaoC3Upgrade !== undefined || !original.doc || !Array.isArray(original.doc.parts)) return fail('xiaoC3Upgrade', upgradeCopyInvalid)
      const parsedOriginal = parseFreestyleWorkspace(migration.originalRaw)
      if (!parsedOriginal || !xiaoC3DocIssue(parsedOriginal.doc,XIAO_C3) || parsedOriginal.identity?.id === value.identity.id) return fail('xiaoC3Upgrade', upgradeCopyInvalid)
      if (migration.state === 'adopted' && migration.reviewed !== true) return fail('xiaoC3Upgrade', upgradeCopyInvalid)
    }
    const s3Migration = value.xiaoS3Upgrade
    if (s3Migration !== undefined) {
      if (!s3Migration || s3Migration.version !== 1 || s3Migration.revision !== XIAO_S3_R13 || s3Migration.approvalSha256 !== XIAO_S3_R13_SHA
        || !['review','adopted'].includes(s3Migration.state) || typeof s3Migration.originalRaw !== 'string' || s3Migration.originalRaw.length > 1024*1024
        || !value.identity || value.boardId !== XIAO_S3 || xiaoS3DocIssue(restoredDoc, value.boardId)) return fail('xiaoS3Upgrade', upgradeCopyInvalid)
      const original = JSON.parse(s3Migration.originalRaw)
      if (original?.version !== 1 || original.boardId !== XIAO_S3 || original.xiaoS3Upgrade !== undefined || !original.doc || !Array.isArray(original.doc.parts)) return fail('xiaoS3Upgrade', upgradeCopyInvalid)
      const parsedOriginal = parseFreestyleWorkspace(s3Migration.originalRaw)
      if (!parsedOriginal || !xiaoS3DocIssue(parsedOriginal.doc,XIAO_S3) || parsedOriginal.identity?.id === value.identity.id) return fail('xiaoS3Upgrade', upgradeCopyInvalid)
      if (s3Migration.state === 'adopted' && s3Migration.reviewed !== true) return fail('xiaoS3Upgrade', upgradeCopyInvalid)
    }
    const auxiliaryMigration=value.xiaoC3AuxUpgrade
    if(auxiliaryMigration!==undefined){
      if(!auxiliaryMigration||auxiliaryMigration.version!==1||auxiliaryMigration.revision!==XIAO_C3_R6||auxiliaryMigration.approvalSha256!==XIAO_C3_R6_SHA
        ||!['review','adopted'].includes(auxiliaryMigration.state)||typeof auxiliaryMigration.originalRaw!=='string'||auxiliaryMigration.originalRaw.length>1536*1024
        ||!value.identity||value.boardId!==XIAO_C3||!hasR6Auxiliary(restoredDoc.parts.find(part=>part.type==='board')?.boardProfile)||xiaoC3DocIssue(restoredDoc,value.boardId))return fail('xiaoC3AuxUpgrade', upgradeCopyInvalid)
      const source=JSON.parse(auxiliaryMigration.originalRaw)
      if(source?.xiaoC3AuxUpgrade!==undefined)return fail('xiaoC3AuxUpgrade', upgradeCopyInvalid)
      const prior=parseFreestyleWorkspace(auxiliaryMigration.originalRaw)
      if(!prior||prior.boardId!==XIAO_C3||xiaoC3DocIssue(prior.doc,prior.boardId)||prior.xiaoC3Upgrade?.state==='review'
        ||hasR6Auxiliary(prior.doc.parts.find(part=>part.type==='board')?.boardProfile)||prior.identity?.id===value.identity.id)return fail('xiaoC3AuxUpgrade', upgradeCopyInvalid)
      if(auxiliaryMigration.state==='adopted'&&auxiliaryMigration.reviewed!==true)return fail('xiaoC3AuxUpgrade', upgradeCopyInvalid)
      if(JSON.stringify(prior.xiaoC3Upgrade)!==JSON.stringify(value.xiaoC3Upgrade))return fail('xiaoC3AuxUpgrade', upgradeCopyInvalid)
    }
    const arduinoMigration=value.arduinoR8Upgrade
    if(arduinoMigration!==undefined){
      if(!arduinoMigration||arduinoMigration.version!==1||arduinoMigration.revision!==ARDUINO_R8||arduinoMigration.approvalSha256!==ARDUINO_R8_SHA
        ||!['review','adopted'].includes(arduinoMigration.state)||typeof arduinoMigration.originalRaw!=='string'||arduinoMigration.originalRaw.length>1536*1024
        ||!value.identity||!r8Target(value.boardId)||!hasR8Contacts(restoredDoc.parts.find(p=>p.type==='board')?.boardProfile))return fail('arduinoR8Upgrade', upgradeCopyInvalid)
      const source=JSON.parse(arduinoMigration.originalRaw)
      if(source?.arduinoR8Upgrade!==undefined||source?.xiaoC3Upgrade!==undefined||source?.xiaoC3AuxUpgrade!==undefined)return fail('arduinoR8Upgrade', upgradeCopyInvalid)
      const original=parseFreestyleWorkspace(arduinoMigration.originalRaw)
      if(!original||original.boardId!==value.boardId||hasR8Contacts(original.doc.parts.find(p=>p.type==='board')?.boardProfile)||original.identity?.id===value.identity.id)return fail('arduinoR8Upgrade', upgradeCopyInvalid)
      if(arduinoMigration.state==='adopted'&&arduinoMigration.reviewed!==true)return fail('arduinoR8Upgrade', upgradeCopyInvalid)
    }
    const annularMigration=value.arduinoR11Upgrade
    if(annularMigration!==undefined){
      if(!annularMigration||annularMigration.version!==1||annularMigration.revision!==ARDUINO_R11||annularMigration.approvalSha256!==ARDUINO_R11_SHA
        ||!['review','adopted'].includes(annularMigration.state)||typeof annularMigration.originalRaw!=='string'||annularMigration.originalRaw.length>1536*1024
        ||!value.identity||value.boardId!==unoR11.boardId||!hasR11Contacts(restoredDoc.parts.find(p=>p.type==='board')?.boardProfile))return fail('arduinoR11Upgrade', upgradeCopyInvalid)
      const source=JSON.parse(annularMigration.originalRaw)
      if(source?.arduinoR11Upgrade!==undefined)return fail('arduinoR11Upgrade', upgradeCopyInvalid)
      const original=parseFreestyleWorkspace(annularMigration.originalRaw),priorProfile=original?.doc.parts.find(p=>p.type==='board')?.boardProfile
      if(!original||original.boardId!==unoR11.boardId||!hasR8Contacts(priorProfile)||hasR11Contacts(priorProfile)||original.arduinoR8Upgrade?.state==='review'||original.identity?.id===value.identity.id)return fail('arduinoR11Upgrade', upgradeCopyInvalid)
      if(JSON.stringify(original.arduinoR8Upgrade)!==JSON.stringify(value.arduinoR8Upgrade)||annularMigration.state==='adopted'&&annularMigration.reviewed!==true)return fail('arduinoR11Upgrade', upgradeCopyInvalid)
    }
    const j5Migration=value.j5R21Upgrade
    if(j5Migration!==undefined){
      if(!j5Migration||j5Migration.version!==1||j5Migration.revision!==j5R21Revision||j5Migration.approvalSha256!==j5R21ApprovalSha256
        ||!['review','adopted'].includes(j5Migration.state)||typeof j5Migration.originalRaw!=='string'||j5Migration.originalRaw.length>2*1024*1024
        ||!value.identity||j5Migration.state==='review'&&value.identity.revision!==1||j5Migration.state==='adopted'&&value.identity.revision<2||!getJ5R21Target(value.boardId)||restoredDoc.parts.filter(p=>p.type==='board').length!==1
        ||!hasJ5R21(value.boardId,restoredDoc.parts.find(p=>p.type==='board')?.boardProfile))return fail('j5R21Upgrade', upgradeCopyInvalid)
      const source=JSON.parse(j5Migration.originalRaw)
      if(source?.j5R21Upgrade!==undefined)return fail('j5R21Upgrade', upgradeCopyInvalid)
      const original=parseFreestyleWorkspace(j5Migration.originalRaw)
      if(!original||original.boardId!==value.boardId||original.doc.parts.filter(p=>p.type==='board').length!==1||hasJ5R21(original.boardId,original.doc.parts.find(p=>p.type==='board')?.boardProfile)
        ||original.identity?.id===value.identity.id||j5WireContactFacesIssue(original)||j5Migration.state==='adopted'&&j5Migration.reviewed!==true
        ||j5Migration.state==='review'&&boardContactRecoveryIssue(restoredDoc))return fail('j5R21Upgrade', upgradeCopyInvalid)
    }
    const nanoMigration=value.nanoEveryR26Upgrade
    if(nanoMigration!==undefined){
      if(!nanoMigration||nanoMigration.version!==1||nanoMigration.revision!==nanoEveryR26Revision||nanoMigration.approvalSha256!==nanoEveryR26ApprovalSha256
        ||!['review','adopted'].includes(nanoMigration.state)||typeof nanoMigration.originalRaw!=='string'||nanoMigration.originalRaw.length>2*1024*1024
        ||!value.identity||value.boardId!=='arduino-nano-every'||nanoMigration.state==='review'&&value.identity.revision!==1||nanoMigration.state==='adopted'&&(value.identity.revision<2||nanoMigration.reviewed!==true)
        ||restoredDoc.parts.filter(p=>p.type==='board').length!==1||!hasNanoEveryR26(value.boardId,restoredDoc.parts.find(p=>p.type==='board')?.boardProfile))return fail('nanoEveryR26Upgrade', upgradeCopyInvalid)
      const source=JSON.parse(nanoMigration.originalRaw)
      if(source?.nanoEveryR26Upgrade!==undefined)return fail('nanoEveryR26Upgrade', upgradeCopyInvalid)
      const original=parseFreestyleWorkspace(nanoMigration.originalRaw)
      if(!original||original.boardId!==value.boardId||original.doc.parts.filter(p=>p.type==='board').length!==1||original.identity?.id===value.identity.id
        ||hasNanoEveryR26(original.boardId,original.doc.parts.find(p=>p.type==='board')?.boardProfile)||nanoMigration.state==='review'&&nanoEveryUsbRuntimeIssue(restoredDoc))return fail('nanoEveryR26Upgrade', upgradeCopyInvalid)
    }
    const language = board.languages.includes(value.language as FreestyleLanguage) ? value.language as FreestyleLanguage : board.languages[0]
    const layout=value.wireLayout
    const restoredLayout=renamedWires.size&&layout&&typeof layout==='object'&&!Array.isArray(layout)
      ? Object.fromEntries(Object.entries(layout).map(([id,bend])=>[renamedWires.get(id)??id,bend])) : layout
    const wireLayout = readWireLayout(restoredLayout, restoredDoc.wires)
    const sampleId = freestyleSamples.find(sample => sample.id === value.sampleId)?.id
    return { version: 1, boardId: value.boardId, doc: restoredDoc, pinMap, language, code: value.code, ...(nanoMigration?{nanoEveryR26Upgrade:nanoMigration}:{}), ...(j5Migration?{j5R21Upgrade:j5Migration}:{}), ...(Object.hasOwn(value,'wireContactFaces')?{wireContactFaces:value.wireContactFaces}:{}), ...(value.identity ? {identity:value.identity} : {}), ...(s3Migration?{xiaoS3Upgrade:s3Migration}:{}), ...(migration ? {xiaoC3Upgrade:migration} : {}), ...(auxiliaryMigration?{xiaoC3AuxUpgrade:auxiliaryMigration}:{}), ...(arduinoMigration?{arduinoR8Upgrade:arduinoMigration}:{}), ...(annularMigration?{arduinoR11Upgrade:annularMigration}:{}), ...(wireLayout ? { wireLayout } : {}), ...(sampleId ? { sampleId } : {}), updatedAt: typeof value.updatedAt === 'string' ? value.updatedAt : new Date(0).toISOString() }
  } catch { return fail('doc', 'Cấu trúc dữ liệu mạch bị hỏng.') }
}

/** Apply a bench edit; full replacement semantics are covered by lifecycle regressions. */
export function applyFreestyleWorkspaceUpdate(current:FreestyleWorkspace,patch:Partial<FreestyleWorkspace>):FreestyleWorkspace {
  // version:1 denotes a complete workspace replacement. Optional provenance and
  // identity fields belong to that workspace, never to the document being left.
  if(patch.version!==1&&(current.nanoEveryR26Upgrade?.state==='review'||current.j5R21Upgrade?.state==='review'||j5WireContactFacesIssue(current)))return current
  const next=patch.version===1 ? patch as FreestyleWorkspace : {...current,...patch,
    ...(patch.doc&&!Object.hasOwn(patch,'wireContactFaces')?{wireContactFaces:reconcileJ5WireContactFaces(current.wireContactFaces,current.doc,patch.doc)}:{})}
  if(patch.version!==1&&j5WireContactFacesIssue(next))return current
  return {...next,
    ...(patch.doc?{wireLayout:readWireLayout(Object.hasOwn(patch,'wireLayout')||patch.version?patch.wireLayout:current.wireLayout,patch.doc.wires)}:{}),
    updatedAt:new Date().toISOString()}
}
