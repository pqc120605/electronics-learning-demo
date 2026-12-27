import type { ComponentDefinition } from '../data/componentRegistry'
import { componentRegistry } from '../data/componentRegistry'
import { getBreadboardGrid, getComponentMesh, type ComponentLeg } from '../data/componentModels'
import { getCatalogPart } from '../data/catalogParts'
import { getKitPartProfile } from '../data/kitPartProfiles'
import { getInputAlias } from '../data/builderLessons'
import { getSimulationTarget } from '../data/simulationTargets'
import { esp32DevkitModel } from '../data/esp32DevkitModel'
import { LEGACY_BREADBOARD, type BreadboardSpec } from '../data/catalogR2cBoards'
import { holeNet, holeToMm, parseHole, type BreadboardHole, type GridHole } from './breadboardGrid'
import type { CircuitDocV2, CircuitPartV2, CircuitMountV2 } from './circuitDocV2'
import { c49Contacts, c49HoleCovered, c49OverlapsComponent, boardC49SeatOf, c49Position } from './c49BoardMount'
import { boardProfileIssue, boardProfilePinsMm, getBenchBoardProfile } from './boardCircuitPins'
import {getJ5R21Target,hasJ5R21} from './j5MeasurementContactsR21'

export type GeometrySource = 'cad' | 'parametric' | 'unknown'
export type ResolvedPartGeometry = {
  legsMm: ComponentLeg[]
  pinsMm: Record<string, number[]>
  geometrySource: GeometrySource
  mount: 'breadboard' | 'bench'
}
export type CircuitRegistryEntry = ComponentDefinition & Partial<{
  legsMm: ComponentLeg[]
  pinsMm: Record<string, number[]>
  mount: 'breadboard' | 'bench'
  geometrySource: 'cad' | 'parametric' | 'unknown'
}>
type MountGate = 'G2' | 'G4'
type MountResult = { ok: true } | { ok: false; code: MountGate; reason: string; obstruction?: 'wire-endpoint' }
const mountFailure = (code: MountGate, reason: string, obstruction?: 'wire-endpoint'): MountResult => ({ ok: false, code, reason, ...(obstruction ? { obstruction } : {}) })

const ROWS = 'abcdefghij'
const ROTATIONS = [0, 90, 180, 270]
const MAX_SNAP_ERROR_MM = 0.7

function boardPinsMm(lessonId: string): Record<string, number[]> {
  const target = getSimulationTarget('esp32-devkit')
  const input = getInputAlias(target, lessonId as Parameters<typeof getInputAlias>[1]).pin
  const byGpio = (gpio: number | undefined) => {
    const anchor = esp32DevkitModel.pins.find(pin => pin.gpio === gpio)?.anchor
    return anchor?.map(value => value * 1000)
  }
  const byLabel = (label: string) => {
    const anchor = esp32DevkitModel.pins.find(pin => pin.label === label)?.anchor
    return anchor?.map(value => value * 1000)
  }
  const pins: Record<string, number[] | undefined> = {
    ledOut: byGpio(target.codePin), input: byGpio(input), trig: byGpio(input), echo: byGpio(input + 1),
    vcc: byLabel('3V3'), gnd: byLabel('GND'), 
    // The LED lesson never uses 5 V. Leaving the pin out keeps 5 V away from a GPIO there.
    v5: lessonId === 'blink' ? undefined : byLabel('5V'),
    ...Object.fromEntries((target.sevenSegmentPins ?? []).map((gpio, index) => [`seg${index}`, byGpio(gpio)])),
  }
  return Object.fromEntries(Object.entries(pins).filter((entry): entry is [string, number[]] => Array.isArray(entry[1])))
}

function breadboardPinsMm(): Record<string, number[]> {
  const grid = getComponentMesh('breadboard')?.gridMm
  if (!grid) return {}
  const endpoints = {
    railPlus: parseHole('bb1:T+:1'), railMinus: parseHole('bb1:T-:1'),
    rowA: parseHole('bb1:1a'), rowB: parseHole('bb1:1f'),
  }
  return Object.fromEntries(Object.entries(endpoints).flatMap(([pinId, hole]) => {
    const point = hole && holeToMm(hole, grid)
    return point ? [[pinId, point]] : []
  }))
}

export function resolvePartGeometry(type: string, lessonId = 'blink', registry: readonly CircuitRegistryEntry[] = componentRegistry): ResolvedPartGeometry | null {
  if (type === 'board') return { legsMm: [], pinsMm: boardPinsMm(lessonId), geometrySource: 'unknown', mount: 'bench' }
  if (type === 'breadboard') return { legsMm: [], pinsMm: breadboardPinsMm(), geometrySource: 'parametric', mount: 'bench' }
  const model = getComponentMesh(type)
  const override = registry.find(item => item.id === type)
  if (!model) {
    if (override?.virtualDc) {
      const pins = override.pins
      return { legsMm: [], pinsMm: { [pins[0].id]: [-4, 0, 0], [pins[1].id]: [4, 0, 0] },
        geometrySource: 'parametric', mount: 'bench' }
    }
    if (override?.virtualSignal) {
      const pinsMm = Object.fromEntries(override.pins.map(({id},i)=>[id, [i < 6 ? -9 : 9, 0, (i%6-2.5)*3]]))
      return { legsMm: [], pinsMm, geometrySource: 'parametric', mount: 'bench' }
    }
    const profile = getKitPartProfile(type)
    if (!override || !profile) return null
    // Logical terminals for the bench's 2D illustration; there is no registered 3D mesh.
    const ordered = [...profile.pins].sort((a, b) => a.physicalPin - b.physicalPin)
    const pinsMm = Object.fromEntries(ordered.map(({ id }, index) => [id, [((index % 2) - 0.5) * 8, 0, (Math.floor(index / 2) - (Math.ceil(ordered.length / 2) - 1) / 2) * 3]]))
    return { legsMm: [], pinsMm, geometrySource: 'parametric', mount: 'bench' }
  }
  return {
    legsMm: override?.legsMm ?? model.legsMm,
    pinsMm: override?.pinsMm ?? model.pinsMm,
    geometrySource: override?.geometrySource ?? (model.kind === 'source-cad-mesh' ? 'cad' : model.kind === 'parametric-mesh' ? 'parametric' : 'unknown'),
    mount: override?.mount ?? model.mount,
  }
}

/** Exact selected-board geometry; legacy lesson documents keep their original aliases. */
export function resolveCircuitPartGeometry(part: CircuitPartV2, lessonId = 'blink', registry: readonly CircuitRegistryEntry[] = componentRegistry): ResolvedPartGeometry | null {
  if (part.type === 'board' && part.boardProfile) return { legsMm: [], pinsMm: boardProfilePinsMm(part.boardProfile), geometrySource: getBenchBoardProfile(part.boardProfile.boardId)?.geometrySource ?? 'unknown', mount: 'bench' }
  return resolvePartGeometry(part.type, lessonId, registry)
}

/** R2C measures DIP orientation along the board length. The KiCad mesh runs along its local Z axis. */
export function breadboardPartRotation(type: string, rotation: number, spec?: BreadboardSpec): number {
  if (spec && spec !== LEGACY_BREADBOARD && getCatalogPart(type)?.packageKey.startsWith('dip')) return (rotation+90)%360
  return rotation
}

export function footprintHoles(part: CircuitPartV2, registry: readonly CircuitRegistryEntry[] = componentRegistry,
  spec: BreadboardSpec = LEGACY_BREADBOARD): GridHole[] | null {
  if (!part || !part.mount || part.mount.kind !== 'breadboard') return []
  const geometry = resolvePartGeometry(part.type, 'blink', registry)
  const grid = getBreadboardGrid(spec)
  const legs = geometry?.legsMm
  const mount = part.mount
  // A geometric projection alone must not make a bench-only model appear electrically seated.
  if (geometry?.mount !== 'breadboard') return null
  if (!grid || !legs?.length || !Number.isInteger(mount.col) || !Number.isInteger(mount.row)
    || mount.col < 1 || mount.col > grid.columns
    || mount.row < 0 || mount.row >= grid.rows.length
    || !ROTATIONS.includes(mount.rotation)) return null
  const radians = breadboardPartRotation(part.type,mount.rotation,spec) * Math.PI / 180
  const rotate = (x: number, z: number): [number, number] => [x * Math.cos(radians) + z * Math.sin(radians), -x * Math.sin(radians) + z * Math.cos(radians)]
  const offsets = legs.map(leg => rotate(leg.x, leg.z))
  const [firstX, firstZ] = offsets[0]
  const baseX = grid.firstColumnX + (mount.col - 1) * grid.pitch - firstX
  const baseZ = grid.rows[mount.row] - firstZ
  const snapped = offsets.map(([offsetX, offsetZ]) => {
    const x = baseX + offsetX
    const z = baseZ + offsetZ
    const column = Math.round((x - grid.firstColumnX) / grid.pitch) + 1
    const row = grid.rows.reduce((best, value, index) => Math.abs(value - z) < Math.abs(grid.rows[best] - z) ? index : best, 0)
    return { column, row, dx: grid.firstColumnX + (column - 1) * grid.pitch - x, dz: grid.rows[row] - z }
  })
  if (snapped.some(({ column, row }) => column < 1 || column > grid.columns || !ROWS[row])) return null

  // Match the assembly fit by distributing pitch mismatch across all legs.
  const shiftX = snapped.reduce((sum, leg) => sum + leg.dx, 0) / snapped.length
  const shiftZ = snapped.reduce((sum, leg) => sum + leg.dz, 0) / snapped.length
  if (!snapped.every(leg => Math.hypot(leg.dx - shiftX, leg.dz - shiftZ) <= MAX_SNAP_ERROR_MM)) return null
  const holes: GridHole[] = snapped.map(({ column, row }) => ({ kind: 'grid', board: 'bb1', column, row: ROWS[row] }))
  const verified = getCatalogPart(part.type)
  if (verified) {
    const padsAcrossGap = holes.every(hole => hole.row === 'e' || hole.row === 'f') &&
      holes.filter(hole => hole.row === 'e').length === holes.length / 2
    if (verified.packageKey.startsWith('dip') && !padsAcrossGap) return null
    if (new Set(holes.map(hole => holeNet(hole, {spec}))).size !== holes.length) return null
  }
  return holes
}

function holeId(hole: BreadboardHole): string {
  return hole.kind === 'grid' ? `bb1:${hole.column}${hole.row}` : `bb1:${hole.rail}:${hole.hole}`
}

export function occupancy(doc: Pick<CircuitDocV2, 'parts' | 'wires'> & Partial<Pick<CircuitDocV2, 'breadboards'>>, lessonId = 'blink', registry: readonly CircuitRegistryEntry[] = componentRegistry): Record<string, { legs: Array<{ partId: string; pinId: string }>; wireEndpoints: Array<{ wireId: string; end: 'from' | 'to' }> }> {
  const result: Record<string, { legs: Array<{ partId: string; pinId: string }>; wireEndpoints: Array<{ wireId: string; end: 'from' | 'to' }> }> = {}
  const entry = (key: string) => result[key] ??= { legs: [], wireEndpoints: [] }
  const spec = doc.breadboards?.[0]?.spec
  for (const part of Array.isArray(doc?.parts) ? doc.parts : []) {
    const seat = boardC49SeatOf(part, spec)
    if (seat) for (const { holeId, id } of c49Contacts(c49Position(seat))) entry(holeId).legs.push({ partId: part.id, pinId: id })
    const holes = footprintHoles(part, registry, spec)
    const legs = resolvePartGeometry(part.type, lessonId, registry)?.legsMm ?? []
    if (!holes) continue
    holes.forEach((hole, index) => entry(holeId(hole)).legs.push({ partId: part.id, pinId: legs[index]?.pinId ?? '' }))
  }
  for (const wire of Array.isArray(doc?.wires) ? doc.wires : []) {
    for (const end of ['from', 'to'] as const) {
      const endpoint = wire?.[end]
      if (endpoint?.kind !== 'hole') continue
      const hole = parseHole(endpoint.holeId, spec)
      if (hole) entry(holeId(hole)).wireEndpoints.push({ wireId: wire.id, end })
    }
  }
  return result
}

export function canMount(part: CircuitPartV2, mount: CircuitMountV2, doc: CircuitDocV2, registry: readonly CircuitRegistryEntry[] = componentRegistry): MountResult {
  if (!part || !mount || !doc || !Array.isArray(doc.parts)) return mountFailure('G2', 'Thiếu linh kiện, vị trí hoặc tài liệu mạch hợp lệ.')
  const definition = registry.find(item => item.id === part.type)
  if (!definition) return mountFailure('G2', `Không có loại linh kiện “${part.type}” trong registry.`)
  const geometry = resolvePartGeometry(part.type, doc.lessonId, registry)
  if (!geometry) return mountFailure('G2', `Thiếu hình học cho linh kiện “${part.type}”.`)
  const spec = doc.breadboards?.[0]?.spec
  const seat = boardC49SeatOf(part, spec)
  if (seat) {
    const obstructed = doc.parts.some(other => other.id !== part.id
      && c49OverlapsComponent(seat, footprintHoles(other, registry, spec) ?? []))
    if (obstructed) return mountFailure('G4', 'Vùng đặt board đang có linh kiện. Chọn cột khác hoặc dời linh kiện trước.')
    for (const wire of Array.isArray(doc.wires) ? doc.wires : []) {
      for (const endpoint of [wire?.from, wire?.to]) {
        if (endpoint?.kind === 'pin' && endpoint.partId === part.id) {
          const profile=part.boardProfile
          // R21 solder lands are independent of the main headers seated below the board.
          const solderPad=profile&&profile.boardId===c49Position(seat).boardId&&!boardProfileIssue(profile)&&hasJ5R21(profile.boardId,profile)
            &&getJ5R21Target(profile.boardId)?.contacts.some(contact=>contact.id===endpoint.pinId)
          if(!solderPad)return mountFailure('G4', 'Board đang có dây trên đầu chân trực tiếp. Tháo dây đó trước, rồi nối qua hàng lỗ trống sau khi cắm.')
        }
        const hole = endpoint?.kind === 'hole' && parseHole(endpoint.holeId, spec)
        if (hole && hole.kind === 'grid' && c49HoleCovered(seat, hole)) {
          return mountFailure('G4', `Lỗ ${endpoint.holeId} đang có dây trong vùng đặt board.`)
        }
      }
    }
  }
  if (mount.kind === 'breadboard') {
    if (geometry.mount !== 'breadboard') return mountFailure('G2', `Linh kiện “${part.type}” không được manifest cho phép cắm breadboard.`)
    if (!geometry.legsMm.length) return mountFailure('G2', `Linh kiện “${part.type}” thiếu legsMm để cắm vào lỗ.`)
    if (geometry.legsMm.some(leg => !leg.pinId.startsWith('nc-') && !definition.pins.some(pin => pin.id === leg.pinId))) return mountFailure('G2', `Linh kiện “${part.type}” có legsMm trỏ tới pin không tồn tại trong registry.`)
    const breadboard = doc.breadboards?.find(board => board.id === mount.board)
    if (!breadboard) return mountFailure('G2', `Không tìm thấy breadboard “${mount.board}” trong tài liệu.`)
    const candidate = footprintHoles({ ...part, mount }, registry, breadboard.spec)
    if (!candidate?.length) return mountFailure('G4', 'Chân linh kiện rơi ngoài lưới lỗ breadboard.')
    const mountedBoard = boardC49SeatOf(doc.parts.find(item => item?.type === 'board'), spec)
    if (mountedBoard && c49OverlapsComponent(mountedBoard, candidate)) return mountFailure('G4', 'Vùng này dành cho board đã cắm. Chọn vị trí linh kiện ngoài thân board.')
    const keys = candidate.map(holeId)
    if (new Set(keys).size !== keys.length) return mountFailure('G4', 'Hai chân của cùng linh kiện chiếm cùng một lỗ.')
    const strips = new Map<string, Set<string>>()
    for (const [index, hole] of candidate.entries()) {
      const net = holeNet(hole, breadboard)
      const pinId = geometry.legsMm[index]?.pinId
      if (!net || !pinId) return mountFailure('G2', 'Không thể xác định dải nối hoặc chân linh kiện.')
      const pins = strips.get(net) ?? new Set<string>()
      pins.add(pinId)
      strips.set(net, pins)
    }
    if (!part.intentionalShort && [...strips.values()].some(pins => pins.size > 1)) return mountFailure('G4', 'Hai chân khác nhau của linh kiện rơi cùng một dải nối; chỉ khai báo intentionalShort khi đó là nối nội bộ có chủ đích.')
    const used = occupancy(doc, doc.lessonId, registry)
    for (const key of keys) {
      if (used[key]?.legs.some(leg => leg.partId !== part.id)) return mountFailure('G4', `Lỗ ${key} đã có chân linh kiện khác.`)
      if (used[key]?.wireEndpoints.length) return mountFailure('G4', `Lỗ ${key} đã có đầu dây. Chọn lỗ trống cùng dải hoặc dời dây trước.`, 'wire-endpoint')
    }
    return { ok: true }
  }
  if (mount.kind !== 'bench' || !['left', 'right', 'bottom'].includes(mount.lane) || !Number.isInteger(mount.order) || mount.order < 0) return mountFailure('G2', 'Vị trí bench phải có làn hợp lệ và thứ tự không âm.')
  if (geometry.mount !== 'bench' && doc.lessonId !== 'freestyle') return mountFailure('G2', `Linh kiện “${part.type}” được manifest dành cho breadboard.`)
  if (!Object.keys(geometry.pinsMm).length) return mountFailure('G2', `Linh kiện “${part.type}” thiếu pinsMm cho vị trí bench.`)
  return { ok: true }
}

export function registryMissingBreadboardLegs(registry: readonly CircuitRegistryEntry[] = componentRegistry): string[] {
  return registry.flatMap(part => {
    const geometry = resolvePartGeometry(part.id, 'blink', registry)
    return geometry?.mount === 'breadboard' && !geometry.legsMm.length ? [part.id] : []
  })
}
