import r2 from '../../docs/research/2026-11-29-c49-direct-board-mount-r2-proposal.json'
import { getBreadboardGrid } from '../data/componentModels'
import type { BreadboardSpec } from '../data/catalogR2cBoards'
import type { CircuitPartV2 } from './circuitDocV2'
import { holeToMm, type GridHole } from './breadboardGrid'
import {
  ESP32_C49_DEFAULT_COLUMN, ESP32_C49_COLUMN_RANGE, ESP32_C49_R1, ESP32_C49_SNAP_ERROR_MM,
  ESP32_C49_SPEC, ESP32_C49_PCB_BOUNDS_MM, esp32C49AliasPads, esp32C49Contacts, esp32C49Covered,
  esp32C49OverlapsComponent, esp32C49Pose, isEsp32C49Seat, type Esp32C49Seat,
} from './esp32C49Mount'
import type { PinMap } from './freestyle/freestyleBoards'

export const C49_SPEC = ESP32_C49_SPEC
export const C49_R2 = 'MM-C49-DIRECT-BOARD-MOUNT-R2'
export const c49R2Profiles = r2.profiles
const byBoard = new Map(c49R2Profiles.map(profile => [profile.workspaceBoardId, profile]))
const legacyBoardId = 'esp32-devkit'
export type C49Seat = Esp32C49Seat | { profile: typeof C49_R2; boardId: string; column: number; pinMap: PinMap }
export type C49Position = { boardId: string; column: number }
type R2Contact = [pinId: string, offset: number, row: GridHole['row'], exposedRow: GridHole['row'], anchor: [number, number, number]]
type Contact = { id: string; fallbackLabel?: string; hole: GridHole; holeId: string; exposedHoleId?: string; anchorMm: readonly number[] }

export function getC49R2Profile(boardId: string) { return byBoard.get(boardId) }
export function getC49Fit(boardId: string) {
  if (boardId === legacyBoardId) return {
    defaultColumn: ESP32_C49_DEFAULT_COLUMN, allowedFirstColumnsInclusive: ESP32_C49_COLUMN_RANGE, terminalRows: ['b', 'j'],
  }
  return getC49R2Profile(boardId)?.placement
}

export function c49Position(seat: C49Seat): C49Position {
  return { boardId: seat.profile === ESP32_C49_R1 ? legacyBoardId : seat.boardId, column: seat.column }
}

export function isC49Seat(value: unknown): value is C49Seat {
  if (isEsp32C49Seat(value)) return true
  const seat = value as Partial<Extract<C49Seat, { profile: typeof C49_R2 }>> | null
  if (seat?.profile !== C49_R2 || !Number.isInteger(seat.column) || !seat.boardId) return false
  const profile = byBoard.get(seat.boardId)
  if (!profile || seat.pinMap?.ledOut !== profile.acceptanceCircuit.simulationPin) return false
  const [first, last] = profile.placement.allowedFirstColumnsInclusive
  return Number(seat.column) >= first && Number(seat.column) <= last
}

export function boardC49SeatOf(part: CircuitPartV2 | undefined, spec: BreadboardSpec | undefined) {
  return spec === C49_SPEC && part?.type === 'board' && isC49Seat(part.boardSeat) ? part.boardSeat : undefined
}

export function createC49Seat({ boardId, column }: C49Position, pinMap: PinMap): C49Seat {
  return boardId === legacyBoardId ? { profile: ESP32_C49_R1, column, pinMap } : { profile: C49_R2, boardId, column, pinMap }
}

export function c49Contacts({ boardId, column }: C49Position): Contact[] {
  if (boardId === legacyBoardId) return esp32C49Contacts(column).flatMap(({ pin, ...contact }) => pin.anchor ? [{
    ...contact, id: pin.id, fallbackLabel: pin.label, anchorMm: pin.anchor.map(value => value * 1000),
  }] : [])
  const profile = byBoard.get(boardId)
  if (!profile) return []
  // The reviewed JSON stores contact records as fixed length tuples.
  return (profile.contacts as R2Contact[]).map(([id, offset, row, free, anchorMm]) => {
    const at = column + offset
    return { id, anchorMm, hole: { kind: 'grid', board: 'bb1', column: at, row },
      holeId: `bb1:${at}${row}`, exposedHoleId: `bb1:${at}${free}` }
  })
}

function firstColumnX(column: number) { return r2.breadboard.firstColumnXMm + (column - 1) * r2.breadboard.pitchMm }

export function c49Pose({ boardId, column }: C49Position) {
  if (boardId === legacyBoardId) return esp32C49Pose(column)
  const placement = byBoard.get(boardId)!.placement
  const [x, y, z] = placement.translationRelativeToFirstColumnMm
  return { rotationDeg: placement.rotationDeg, originMm: [0, 0, 0] as [number, number, number],
    positionMm: [firstColumnX(column) + x, y, z] as [number, number, number] }
}

export function c49SnapError(boardId: string) {
  return getC49R2Profile(boardId)?.placement.maxRadialErrorMm ?? ESP32_C49_SNAP_ERROR_MM
}

export function c49BodyBounds(position: C49Position) {
  if (position.boardId === legacyBoardId) {
    const [x,,z] = esp32C49Pose(position.column).positionMm
    return { minX: x - ESP32_C49_PCB_BOUNDS_MM.maxX, maxX: x - ESP32_C49_PCB_BOUNDS_MM.minX,
      minZ: z - ESP32_C49_PCB_BOUNDS_MM.maxZ, maxZ: z - ESP32_C49_PCB_BOUNDS_MM.minZ }
  }
  const { bodyXFromColumnMm: [left, right], bodyZMm: [minZ,maxZ] } = byBoard.get(position.boardId)!.placement
  const x = firstColumnX(position.column)
  return { minX: x + left, maxX: x + right, minZ, maxZ }
}

const grid = getBreadboardGrid(C49_SPEC)!

export function c49HoleCovered(seat: C49Seat, hole: GridHole) {
  if (seat.profile === ESP32_C49_R1) return esp32C49Covered(seat, hole)
  const point = holeToMm(hole, grid)
  if (!point) return false
  const [x,,z] = point
  const box = c49BodyBounds(c49Position(seat))
  return x >= box.minX && x <= box.maxX && z >= box.minZ && z <= box.maxZ
}

export function c49OverlapsComponent(seat: C49Seat, holes: readonly GridHole[]) {
  if (seat.profile === ESP32_C49_R1) return esp32C49OverlapsComponent(seat, holes)
  const points = holes.flatMap(hole => { const point = holeToMm(hole, grid); return point ? [point] : [] })
  if (!points.length) return false
  const box = c49BodyBounds(c49Position(seat))
  const margin = grid.pitch
  return Math.min(...points.map(point => point[0])) <= box.maxX + margin
    && Math.max(...points.map(point => point[0])) >= box.minX - margin
}

export function c49AliasPads(seat: C49Seat, aliases: readonly string[]) {
  if (seat.profile === ESP32_C49_R1) return esp32C49AliasPads(seat, aliases)
  const { outputPinId, physicalCommonGroundPads } = byBoard.get(seat.boardId)!.acceptanceCircuit
  return aliases.flatMap(alias => {
    if (alias === 'gnd') return physicalCommonGroundPads.map(pad => ({ alias, pad }))
    return alias === 'ledOut' ? [{ alias, pad: outputPinId }] : []
  })
}

export function c49DemoJumperHoles(position: C49Position) {
  const profile = getC49R2Profile(position.boardId)
  if (!profile) return { label: 'GPIO23', output: `${position.column + 14}a`, ground: `${position.column + 1}a` }
  const { outputLabel, outputPinId, groundPinId } = profile.acceptanceCircuit
  const contacts = c49Contacts(position)
  return { label: outputLabel, output: contacts.find(contact => contact.id === outputPinId)?.exposedHoleId?.slice(4),
    ground: contacts.find(contact => contact.id === groundPinId)?.exposedHoleId?.slice(4) }
}
