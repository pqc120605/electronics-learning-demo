import { esp32DevkitModel } from '../data/esp32DevkitModel'
import type { BreadboardSpec } from '../data/catalogR2cBoards'
import type { CircuitPartV2 } from './circuitDocV2'
import type { GridHole } from './breadboardGrid'
import type { PinMap } from './freestyle/freestyleBoards'

export const ESP32_C49_R1 = 'MM-ESP32-DEVKIT-V1-30PIN-C49-MOUNT-R1'
export const ESP32_C49_SPEC = 'adafruit-239-r2c-1'
export const ESP32_C49_DEFAULT_COLUMN = 8
export const ESP32_C49_COLUMN_RANGE = [6, 47] as const
export const ESP32_C49_SNAP_ERROR_MM = Math.SQRT2 * 0.0508
// PCB outline in the pinned KiCad coordinate system, excluding image padding and the USB shell.
export const ESP32_C49_PCB_BOUNDS_MM = { minX: 126.6194, maxX: 173.679016, minZ: 91.4404, maxZ: 120.675 }
export type Esp32C49Seat = { profile: typeof ESP32_C49_R1; column: number; pinMap: PinMap }

export function isEsp32C49Seat(value: unknown): value is Esp32C49Seat {
  const seat = value as Partial<Esp32C49Seat> | undefined
  return seat?.profile === ESP32_C49_R1 && Number.isInteger(seat.column)
    && Number(seat.column) >= ESP32_C49_COLUMN_RANGE[0] && Number(seat.column) <= ESP32_C49_COLUMN_RANGE[1]
    && Boolean(seat.pinMap && ['ledOut', 'input', 'trig', 'echo', 'seg0', 'seg1', 'seg2', 'seg3', 'seg4', 'seg5', 'seg6'].every(key => {
      const gpio = seat.pinMap?.[key as keyof PinMap]
      return Number.isInteger(gpio) && esp32DevkitModel.pins.some(pin => pin.gpio === gpio)
    }))
}

export function esp32C49Contacts(columnStart: number) {
  return esp32DevkitModel.pins.map(pin => {
    const row = pin.headerReference === 'J2' ? 'b' : 'j'
    const column = columnStart + pin.position - 1
    const hole: GridHole = { kind: 'grid', board: 'bb1', column, row }
    return { pin, hole, holeId: `bb1:${column}${row}`, exposedHoleId: row === 'b' ? `bb1:${column}a` : undefined }
  })
}

export function esp32C49SeatOf(part: CircuitPartV2 | undefined, spec: BreadboardSpec | undefined) {
  return spec === ESP32_C49_SPEC && part?.type === 'board' && isEsp32C49Seat(part.boardSeat) ? part.boardSeat : undefined
}

export function esp32C49Covered(seat: Esp32C49Seat, hole: GridHole) {
  return hole.row !== 'a' && hole.column >= seat.column - 3 && hole.column <= seat.column + 14
}

export function esp32C49OverlapsComponent(seat: Esp32C49Seat, holes: readonly GridHole[]) {
  if (!holes.length) return false
  const columns = holes.map(hole => hole.column)
  // Row a has room for a thin jumper. A component body may overhang an otherwise free hole.
  return Math.min(...columns) <= seat.column + 15 && Math.max(...columns) >= seat.column - 4
}

export function esp32C49AliasPads(seat: Esp32C49Seat, aliases: readonly string[]) {
  return aliases.flatMap(alias => {
    if (alias === 'gnd') return ['left-2', 'right-2'].map(pad => ({ alias, pad }))
    if (alias === 'vcc' || alias === 'v5') return [{ alias, pad: alias === 'vcc' ? 'right-1' : 'left-1' }]
    const gpio = seat.pinMap[alias as keyof PinMap]
    const pad = Number.isInteger(gpio) ? esp32DevkitModel.pins.find(pin => pin.gpio === gpio)?.id : undefined
    return pad ? [{ alias, pad }] : []
  })
}

/** Placement relative to the center of the approved breadboard, in millimetres. */
export function esp32C49Pose(column: number) {
  return {
    rotationDeg: 180,
    originMm: [0, 0, 0] as [number, number, number],
    positionMm: [-78.74 + (column - 1) * 2.54 + 164.46, 10.625, 104.8258] as [number, number, number],
  }
}
