import { formatHole, holeNet, parseHole, stripHoles, type GridHole } from './breadboardGrid'
import { boardC49SeatOf, c49HoleCovered } from './c49BoardMount'
import { createNetIndexV2 } from './circuitNetsV2'
import type { CircuitDocV2, CircuitEndpointV2, CircuitPartV2 } from './circuitDocV2'
import { canMount, footprintHoles, occupancy } from './mountResolve'

export type MoveResult = { doc: CircuitDocV2; error?: string }
type StripMove = { from: GridHole; to: GridHole }
const rows = 'abcdefghij'
const row = (h: GridHole) => rows.indexOf(h.row)
const noFit = 'Chân linh kiện không khớp lỗ. Chọn vị trí khác trên breadboard.'
const shared = 'Dải lỗ dùng chung. Chọn cả nhóm hoặc tách dây trước khi di chuyển.'
const collision = 'Vị trí này trùng linh kiện khác. Chọn vùng trống.'

// A net's key can be its first hole and therefore legitimately change. Compare the
// complete partition of stable terminals and wire IDs, including open pins and
// hole-only jumpers. Net count alone would miss swapped connections.
function topology(doc: CircuitDocV2) {
  return createNetIndexV2(doc).netsList()
    .filter(net => net.endpoints.size || net.wireIds.size)
    .map(net => JSON.stringify([[...net.endpoints].sort(), [...net.wireIds].sort()]))
    .sort().join('\n')
}

function covers(holes: GridHole[], hole: GridHole) {
  const cols = holes.map(h => h.column), lines = holes.map(row)
  return holes.length > 0 && Math.min(...cols) <= hole.column && hole.column <= Math.max(...cols)
    && Math.min(...lines) <= row(hole) && row(hole) <= Math.max(...lines)
}

function overlaps(a: GridHole[], b: GridHole[]) {
  const xs = a.map(h => h.column), ys = a.map(row), u = b.map(h => h.column), v = b.map(row)
  return Math.min(...xs) <= Math.max(...u) && Math.min(...u) <= Math.max(...xs)
    && Math.min(...ys) <= Math.max(...v) && Math.min(...v) <= Math.max(...ys)
}

/** One transaction, shared by direct dragging, explicit 2D/3D moves and keyboard edits.
 * Only move loose jumper ends on strips owned by the moving footprint. A physical pin
 * endpoint stays keyed by partId/pinId; supply rails and other strips never translate. */
export function reseatBreadboardParts(doc: CircuitDocV2, moved: CircuitPartV2[]): MoveResult {
  const fail = (error: string) => ({ doc, error })
  const board = doc.breadboards[0]
  if (!board || !moved.length) return fail(noFit)
  const spec = board.spec
  const seat = boardC49SeatOf(doc.parts.find(p => p.type === 'board'), spec)
  const replacements = new Map(moved.map(p => [p.id,p]))
  const parts = doc.parts.map(part => replacements.get(part.id) ?? part)
  const targets = new Map<string, StripMove>()
  const stationary = new Set<string>()
  for (const [key,use] of Object.entries(occupancy(doc,doc.lessonId))) {
    if (!use.legs.some(leg => !replacements.has(leg.partId))) continue
    const strip = holeNet(key,board)
    if (strip) stationary.add(strip)
  }
  const footprints = parts.map(part => footprintHoles(part, undefined, spec) ?? [])
  for (const [i,part] of parts.entries()) {
    if (!replacements.has(part.id)) continue
    const original = doc.parts[i]
    const before = footprintHoles(original, undefined, spec)
    const after = footprints[i]
    if (part.mount.kind !== 'breadboard' || !before?.length || before.length !== after.length) return fail(noFit)
    for (const [j,from] of before.entries()) {
      const source = holeNet(from,board), to = after[j]
      if (!source) return fail(noFit)
      const prior = targets.get(source)
      if (prior && holeNet(prior.to,board) !== holeNet(to,board)) return fail(shared)
      targets.set(source,{from,to})
    }
    for (const [j,other] of parts.entries()) {
      if (j === i || !footprints[j].length || !overlaps(after, footprints[j])) continue
      // Preserve pre-existing relative overlaps in a translated group, never add one.
      if (replacements.has(other.id) && overlaps(before,footprintHoles(doc.parts[j],undefined,spec) ?? [])) continue
      return fail(collision)
    }
  }
  for (const key of stationary) targets.delete(key)
  const targetOf = (end: CircuitEndpointV2) => end.kind === 'hole' ? targets.get(holeNet(end.holeId,board) ?? '') : undefined
  const used = new Set<string>()
  for (const wire of doc.wires) for (const end of [wire.from,wire.to]) {
    if (end.kind === 'hole' && !targetOf(end)) used.add(end.holeId)
  }

  function follow(end: CircuitEndpointV2): CircuitEndpointV2 | undefined {
    const target = targetOf(end)
    if (!target || end.kind !== 'hole') return end
    const old = parseHole(end.holeId,spec)
    if (old?.kind !== 'grid') return end
    const preferred = row(target.to) + row(old) - row(target.from)
    const options = stripHoles(target.to,spec).filter((h): h is GridHole => h.kind === 'grid')
      .sort((a,b) => Math.abs(row(a)-preferred) - Math.abs(row(b)-preferred))
    for (const hole of options) {
      const id = formatHole(hole,spec)
      if (!id || used.has(id) || seat && c49HoleCovered(seat,hole) || footprints.some(fp => covers(fp,hole))) continue
      used.add(id)
      return id === end.holeId ? end : {kind:'hole',holeId:id}
    }
  }
  const wires: CircuitDocV2['wires'] = []
  for (const wire of doc.wires) {
    const from = follow(wire.from), to = follow(wire.to)
    if (!from || !to) return fail('Không đủ lỗ trống cùng dải cho dây đi theo. Chọn vùng khác.')
    wires.push(from === wire.from && to === wire.to ? wire : {...wire,from,to})
  }
  const next = {...doc,parts,wires}
  for (const part of moved) {
    const check = canMount(part,part.mount,next)
    if (!check.ok) return fail(check.reason)
  }
  if (topology(next) !== topology(doc)) return fail(shared)
  return {doc:next}
}

export function translateBreadboardParts(doc: CircuitDocV2, ids: readonly string[], column: number, row: number): MoveResult {
  if (column === 0 && row === 0) return {doc}
  const moved: CircuitPartV2[] = []
  for (const part of doc.parts) {
    if (!ids.includes(part.id)) continue
    const mount = part.mount
    if (mount.kind !== 'breadboard') return {doc,error:'Chỉ di chuyển được linh kiện đang cắm trên breadboard.'}
    moved.push({...part,mount:{...mount,col:mount.col+column,row:mount.row+row}})
  }
  return reseatBreadboardParts(doc,moved)
}
