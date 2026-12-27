import { createNetIndexV2 } from './circuitNetsV2'
import {isJ5R21Pin,isJ5R21Endpoint} from './j5MeasurementContactsR21'
import {nanoEveryR26Contact} from './nanoEveryUsbTestpointsR26'
import { XIAO_C3_R5, isR5Mapping } from './xiaoC3PinRevision'
import { componentRegistry, getComponentDefinition } from '../data/componentRegistry'
import { getBreadboardGrid, getComponentMesh } from '../data/componentModels'
import { getApprovedRemainingPart } from '../data/approvedRemainingParts'
import { getInputAlias, type BuilderLessonId } from '../data/builderLessons'
import { getSimulationTarget } from '../data/simulationTargets'
import { getGuidedV5LessonDraft } from './guidedV5LessonDraft'
import type { CircuitDocV2, CircuitEndpointV2 } from './circuitDocV2'
import { physicalWireEndpoint } from './physicalWireEndpoint'
import { getR2cBreadboard, LEGACY_BREADBOARD, type BreadboardSpec } from '../data/catalogR2cBoards'
import { allBreadboardHoles, breadboardCounts, breadboardRowsInView, formatHole, holeNet, holeToMm, parseHole } from './breadboardGrid'
import { footprintHoles, resolvePartGeometry } from './mountResolve'
import { reseatBreadboardParts } from './breadboardMove'
import { boardPartPins,boardProfileIssue } from './boardCircuitPins'
import {j5WireSurfacePoint,type J5ContactFace} from './freestyle/j5WireContactFaces'
import type {J5WireGeometryBinding} from './freestyle/j5VerifiedWireEditR21'
import {getJ5R21GeometryState} from './j5GeometryR21'
import {j5TopArtwork} from './j5TopViewR21'
import { routeWires, type RouterWire, type RoutedWire, type RouterObstacle, type RouterPoint, type WireRouteResult } from './wireRouter'
import { templateFor } from './freestyle/freestyleTemplateContacts'
import {projectTopViewPoint,type BoardDiagramPresentation} from './boardTopView'
import { boardC49SeatOf, c49BodyBounds, c49Contacts, c49HoleCovered, c49Pose, c49Position, getC49Fit } from './c49BoardMount'
import { rotateXZ,localToWorld } from './assemblyLayout'
import { formatEngineering } from './engineeringFormat'
import type { FreestyleWireLayout } from './freestyle/freestyleWireLayout'

export type DiagramPoint = { x: number; y: number }

export function wireEndpointLabel(endpoint: CircuitEndpointV2, doc: CircuitDocV2): string {
  if (endpoint.kind === 'hole') return `Lỗ ${endpoint.holeId}`
  const part = doc.parts.find(item => item.id === endpoint.partId)
  const pin = part && boardPartPins(part).find(item => item.id === endpoint.pinId)
  return `${part?.id ?? endpoint.partId} · ${pin?.label ?? endpoint.pinId}`
}
export type DiagramHole = DiagramPoint & { id: string; kind: 'grid' | 'rail'; net: string | null; covered?: boolean }
export type DiagramPin = DiagramPoint & { partId: string; pinId: string; key: string; label: string; holeId?: string; exposedHoleId?: string; side?: 'left' | 'right' | 'top' | 'bottom'; physicalPad?: number }
export type DiagramUnconnectedPad = DiagramPoint & { partId: string; physicalPad: number }
export type DiagramPart = { id: string; type: string; label: string; value: string; resistance?: number; mount: 'breadboard' | 'bench'; pins: DiagramPin[]; unconnectedPads?: DiagramUnconnectedPad[]; center: DiagramPoint; rotation: number; width: number; height: number }
export type DiagramWire = { id: string; role: 'signal' | 'power' | 'ground'; fromKey: string; toKey: string; from: DiagramPoint; to: DiagramPoint; points: DiagramPoint[]; path: string;fromContactFace?:J5ContactFace;toContactFace?:J5ContactFace }
type UnroutedWire = Pick<DiagramWire, 'id' | 'fromKey' | 'toKey' | 'from' | 'to'>
type DiagramBox = DiagramPoint & { width: number; height: number }
export type BreadboardDiagram = { width: number; height: number; board: DiagramBox; breadboard: DiagramBox; holes: DiagramHole[]; boardPins: DiagramPin[]; parts: DiagramPart[]; wires: DiagramWire[]; unroutedWires: UnroutedWire[]; diagnostics: string[]; diagnosticWireIds: ReadonlyMap<string, string>; railVerified: boolean; boardSeated: boolean; boardRotation: number; seatPreview?: { box: DiagramBox; contacts: DiagramHole[] } }

const SCALE = 9.2
/** Parts with two rows of legs. Their body lies between the rows. */
const dualRowTypes = new Set(['tb6612', 'seven-segment', 'seven-segment-anode'])
const BREADBOARD_BOUNDS = { minX: -41.5, minZ: -27.5, width: 83, depth: 55 }
const BOARD_BOX = { x: 30, y: 190, width: 238, height: 218 }
const BREADBOARD_BOX = { x: 322, y: 34, width: 83 * SCALE, height: 55 * SCALE }
const endpointKey = (endpoint: CircuitEndpointV2) => endpoint.kind === 'hole' ? endpoint.holeId : `${endpoint.partId}:${endpoint.pinId}`
const diagramResistance = (part: CircuitDocV2['parts'][number]) => part.type === 'resistor' ? part.value?.ohm ?? 220 : undefined

export function circuitPartLabel(type: string, catalogLabel?: string): string {
  if (type === 'resistor') return 'Điện trở'
  if (type === 'capacitor') return 'Tụ điện'
  return catalogLabel ?? getComponentDefinition(type)?.label ?? type
}

export function circuitPartValueText(part: CircuitDocV2['parts'][number]): string {
  const value = part.value
  if (value?.label?.trim()) return value.label

  const ohm = diagramResistance(part) ?? value?.ohm
  const farad = value?.farad
  const henry = value?.henry
  const ampere = value?.amp
  return [
    ohm !== undefined ? `${ohm} Ω` : '',
    farad !== undefined ? `${farad} F` : '',
    Number.isFinite(henry) ? formatEngineering(henry, 'H') : '',
    Number.isFinite(ampere) ? formatEngineering(ampere, 'A') : '',
  ].filter(Boolean).join(' · ')
}

/** Returns the adjacent physical hole for arrow-key navigation; no wrapping across board edges. */
export function adjacentBreadboardHole(holeId: string, key: string, spec: BreadboardSpec = LEGACY_BREADBOARD): string | null {
  if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(key)) return null
  const hole = parseHole(holeId, spec)
  if (!hole) return null
  if (hole.kind === 'grid') {
    const rows = breadboardRowsInView(spec)
    let column = hole.column
    let row = rows.indexOf(hole.row)
    if (key === 'ArrowLeft') column -= 1
    else if (key === 'ArrowRight') column += 1
    else if (key === 'ArrowUp') row -= 1
    else row += 1
    if (column < 1 || column > breadboardCounts(spec).columns || row < 0 || row >= rows.length) return null
    return formatHole({ kind: 'grid', board: 'bb1', column, row: rows[row] }, spec)
  }
  if (key === 'ArrowLeft' || key === 'ArrowRight') {
    const nextHole = hole.hole + (key === 'ArrowRight' ? 1 : -1)
    return formatHole({ ...hole, hole: nextHole }, spec)
  }
  if (spec !== LEGACY_BREADBOARD) {
    const rails = ['T-', 'T+', 'B-', 'B+'] as const
    const rail = rails[rails.indexOf(hole.rail) + (key === 'ArrowDown' ? 1 : -1)]
    return rail ? formatHole({ ...hole, rail }, spec) : null
  }
  const railColumn = hole.rail.endsWith('+') ? 0 : 1
  const nextRow = (hole.rail.startsWith('T') ? 0 : 1) + (key === 'ArrowDown' ? 1 : -1)
  if (nextRow < 0 || nextRow > 1) return null
  const rail = `${nextRow === 0 ? 'T' : 'B'}${railColumn === 0 ? '+' : '-'}` as typeof hole.rail
  return formatHole({ ...hole, rail }, spec)
}

function wireColor(role: DiagramWire['role']) {
  return role === 'power' ? '#d94b3d' : role === 'ground' ? '#26333a' : '#2579b8'
}

export const breadboardWireRoleOptions = {
  signal: 'Tín hiệu · mỗi đường một màu',
  power: 'Nguồn dương · đỏ',
  ground: 'GND · đen',
} satisfies Record<DiagramWire['role'], string>

// The four audited layouts and their topology-preserving translations only.
// Other endpoint edits, part/value/board revisions or manual bends stay on the original router.
const PICO_STOCK_PROFILES = new Map([
  ['raspberry-pi-pico', 'Pico R3 · thiết kế tham chiếu chính hãng'],
  ['raspberry-pi-pico-w', 'Pico W · thiết kế tham chiếu chính hãng'],
  ['raspberry-pi-pico-2', 'Pico 2 · thiết kế tham chiếu chính hãng · không header'],
  ['raspberry-pi-pico-2-h', 'Pico 2 H · SC1632 · with headers'],
])
const STOCK_ROUTE_PHASES = [
  {
    template: 'ultrasonic', dx: 0.635,
    parts: [
      ["ultrasonic1","ultrasonic",[7,2,0],null],
      ["battery1","battery",["right",0],{"label":"Nguồn 5 V lý tưởng"}],
      ["resistor1","resistor",[16,7,0],{"ohm":2200}],
      ["resistor2","resistor",[23,7,0],{"ohm":3300}],
    ],
    wires: [
      ["w1","board:gnd","bb1:B-:1","ground"],
      ["w2","battery1:negative","bb1:B-:2","ground"],
      ["w3","battery1:positive","bb1:7e","power"],
      ["w4","bb1:B-:3","bb1:10e","ground"],
      ["w5","board:trig","bb1:8e","signal"],
      ["w6","bb1:9e","bb1:16j","signal"],
      ["w7","bb1:20j","bb1:23j","signal"],
      ["w8","bb1:23i","board:echo","signal"],
      ["w9","bb1:27j","bb1:B-:4","ground"],
    ],
  },
  {
    template: 'seg-display', dx: 0.3175,
    parts: [
      ["sevensegme1","seven-segment",[12,7,90],null],
      ["resistor1","resistor",[3,8,0],{"ohm":330}],
      ["resistor2","resistor",[19,8,0],{"ohm":330}],
      ["resistor3","resistor",[25,8,0],{"ohm":330}],
    ],
    wires: [
      ["w1","board:gnd","bb1:B-:1","ground"],
      ["w2","bb1:14j","bb1:B-:2","ground"],
      ["w3","bb1:14e","bb1:B-:3","ground"],
      ["w4","board:seg0","bb1:3j","signal"],
      ["w5","bb1:7j","bb1:15e","signal"],
      ["w6","board:seg1","bb1:19j","signal"],
      ["w7","bb1:23j","bb1:16e","signal"],
      ["w8","board:seg2","bb1:25j","signal"],
      ["w9","bb1:29j","bb1:15j","signal"],
    ],
  },
  {
    dx: 0.3175, // servo-pulse
    parts: [
      ["battery1","battery",["right",0],null],
      ["servo1","servo",["right",1],null],
    ],
    wires: [
      ["w1","board:gnd","bb1:B-:1","ground"],
      ["w2","battery1:negative","bb1:B-:2","ground"],
      ["w3","servo1:gnd","bb1:B-:3","ground"],
      ["w4","battery1:positive","servo1:vcc","power"],
      ["w5","board:ledOut","servo1:signal","signal"],
    ],
  },
  {
    dx: 0.3175, // relay-led
    parts: [
      ["battery1","battery",["right",0],null],
      ["relay1","relay",["right",1],null],
      ["resistor1","resistor",[4,2,0],null],
      ["led1","led",[12,2,0],null],
    ],
    wires: [
      ["w1","board:gnd","bb1:B-:1","ground"],
      ["w2","battery1:negative","bb1:B-:2","ground"],
      ["w3","relay1:gnd","bb1:B-:3","ground"],
      ["w4","battery1:positive","relay1:vcc","power"],
      ["w5","board:ledOut","relay1:in","signal"],
      ["w6","battery1:positive","relay1:com","power"],
      ["w7","relay1:no","bb1:4e","signal"],
      ["w8","bb1:8e","bb1:13e","signal"],
      ["w9","bb1:12e","bb1:B-:4","ground"],
    ],
  },
].map(({ template, dx, parts, wires }) => ({
  template, dx, signature: JSON.stringify([parts, wires]), parts, wires,
}))
const WIRE_CLEARANCE = 0.6
const POINT_EPSILON = 1e-7

/** An interactive move can translate socket positions but must leave the same
 * wire ends on the same leg strips. Merely changing a mount without relocating
 * its jumpers does NOT qualify for a retry. No endpoint or clearance is changed here. */
function translatedStock(doc: CircuitDocV2, stock: typeof STOCK_ROUTE_PHASES[number]) {
  if (stock.parts.length !== doc.parts.length-1 || stock.wires.length !== doc.wires.length) return false
  const before = new Map<string,string>(), after = new Map<string,string>()
  let changed = false
  for (const [i,part] of doc.parts.slice(1).entries()) {
    const [id,type,at,value] = stock.parts[i]
    if (part.id !== id || part.type !== type || !Array.isArray(at)
      || JSON.stringify(value) !== JSON.stringify(part.value ?? null)) return false
    if (part.mount.kind === 'bench') {
      if (part.mount.lane !== at[0] || part.mount.order !== at[1]) return false
      continue
    }
    const [col,row,rotation]=at
    if (typeof col !== 'number' || typeof row !== 'number' || rotation !== part.mount.rotation) return false
    changed ||= part.mount.col !== col || part.mount.row !== row
    const prev = footprintHoles({...part,mount:{...part.mount,col,row}}), next = footprintHoles(part)
    if (!prev || !next || prev.length !== next.length) return false
    for (const [j,leg] of prev.entries()) {
      const a=holeNet(leg), b=holeNet(next[j])
      if (!a || !b || before.has(a) || after.has(b)) return false
      before.set(a,part.id+':'+j)
      after.set(b,part.id+':'+j)
    }
  }
  const sameEnd=(source:string,end:CircuitEndpointV2) => {
    const target=endpointKey(end)
    const a=before.get(holeNet(source) ?? ''), b=after.get(holeNet(target) ?? '')
    return a || b ? a===b : source===target
  }
  return changed && doc.wires.every((w,i) => {
    const [id,a,b,role] = stock.wires[i]
    return id===w.id && role===(w.role??'signal') && sameEnd(a,w.from) && sameEnd(b,w.to)
  })
}

function stockRoutePhase(doc: CircuitDocV2, presentation?: BoardDiagramPresentation): number | undefined {
  const board = doc.parts[0]
  const profile = board?.boardProfile
  if (doc.schema !== 2 || doc.lessonId !== 'freestyle' || doc.openPins?.length
    || doc.parts.some(part => part.geometrySource || part.boardSeat || part.intentionalShort)
    || !board || board.id !== 'board'
    || board.type !== 'board' || board.mount.kind !== 'bench' || board.mount.lane !== 'left'
    || board.mount.order !== 0 || !profile || !presentation || profile.boardId !== presentation.id
    || presentation.model?.id !== profile.boardId || !presentation.topView
    || boardProfileIssue(profile)) return
  const pico = PICO_STOCK_PROFILES.get(profile.boardId) === profile.revision
  const unoR4 = profile.boardId === 'arduino-uno-r4-minima' || profile.boardId === 'arduino-uno-r4-wifi'
  if (!pico && !unoR4) return
  if (doc.breadboards.length !== 1 || doc.breadboards[0].id !== 'bb1'
    || doc.breadboards[0].spec !== '400-30' || doc.breadboards[0].railSplit !== false) return
  const parts = doc.parts.slice(1).map(({ id, type, mount, value }) => [
    id, type, mount.kind === 'bench' ? [mount.lane, mount.order]
      : mount.kind === 'breadboard' && mount.board === 'bb1' ? [mount.col, mount.row, mount.rotation] : null,
    value ?? null,
  ])
  const wires = doc.wires.map(wire => [wire.id, endpointKey(wire.from), endpointKey(wire.to), wire.role ?? 'signal'])
  const signature = JSON.stringify([parts, wires])
  const stock = STOCK_ROUTE_PHASES.find(stock => stock.signature === signature)
    ?? STOCK_ROUTE_PHASES.find(candidate => translatedStock(doc,candidate))
  if (!stock) return
  if (!stock.template) return pico ? stock.dx : undefined
  if (profile.boardId === 'raspberry-pi-pico') return stock.dx
  // Eight R1-only layouts: Pico W / 2 / 2 H sonar and segments, UNO R4 segments.
  // Match the approved alias IDs as well as the complete part and wire signature.
  if (unoR4 && stock.template !== 'seg-display') return
  const template = templateFor(profile.boardId, stock.template)
  if (template && profile.revision === template.source.boardRevision
      && profile.aliases.gnd === template.source.ground.padId
      && template.roles.every(role => profile.aliases[role] === template.source.roles[role].padId)) return stock.dx
}

type CheckedRouteSegment = {
  horizontal: boolean; line: number; min: number; max: number; terminalKeys: string[]
}
function isSafeStockRoute(routes: readonly RoutedWire[], wires: readonly RouterWire[], obstacles: readonly RouterObstacle[]): boolean {
  const byId = new Map(wires.map(wire => [wire.id, wire]))
  const previousSegments: CheckedRouteSegment[] = []
  for (const { id, points } of routes) {
    const wire = byId.get(id)
    if (!wire || points.length < 2) return false
    byId.delete(id)
    if (points.some(([x, y]) => !Number.isFinite(x) || !Number.isFinite(y))) return false
    const wireSegments: CheckedRouteSegment[] = []
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1], b = points[i]
      const horizontal = Math.abs(a[1] - b[1]) < POINT_EPSILON
      if (!horizontal && Math.abs(a[0] - b[0]) >= POINT_EPSILON) return false
      const axis = horizontal ? 0 : 1
      const line = a[1 - axis], min = Math.min(a[axis], b[axis]), max = Math.max(a[axis], b[axis])
      if (max - min < POINT_EPSILON) continue
      for (const { id: obstacle, x, y, width, height } of obstacles) {
        const left = x - WIRE_CLEARANCE, right = x + width + WIRE_CLEARANCE
        const top = y - WIRE_CLEARANCE, bottom = y + height + WIRE_CLEARANCE
        const [perpLo, perpHi, alongLo, alongHi] = horizontal ? [top, bottom, left, right] : [left, right, top, bottom]
        if (line <= perpLo + POINT_EPSILON || line >= perpHi - POINT_EPSILON
          || Math.min(max, alongHi) - Math.max(min, alongLo) <= POINT_EPSILON) continue
        const inside = ([px, py]: RouterPoint) => px >= left - POINT_EPSILON && px <= right + POINT_EPSILON
          && py >= top - POINT_EPSILON && py <= bottom + POINT_EPSILON
        // Escape only the owning footprint directly from the exact terminal. Re-entering that
        // same footprint later is invalid too; a different footprint has no exception.
        if (!(obstacle === wire.fromObstacleId && points.slice(0, i).every(inside)
          || obstacle === wire.toObstacleId && points.slice(i).every(inside))) return false
      }
      const terminalKeys: string[] = []
      // An exact shared endpoint can overlap its stub/escape (up to three legs).
      // Match the full directed prefix, not just the endpoint name, to prevent
      // accepting an accidental later overlap after the wires diverge.
      const fromTerminal=wire.fromPhysicalKey ?? wire.fromEndpointKey, toTerminal=wire.toPhysicalKey ?? wire.toEndpointKey
      if (i <= 3 && fromTerminal) terminalKeys.push(JSON.stringify([fromTerminal, points.slice(0, i)]))
      if (points.length - i <= 3 && toTerminal) terminalKeys.push(JSON.stringify([toTerminal, points.slice(i).reverse()]))
      const overlaps = previousSegments.some(other => horizontal === other.horizontal
        && Math.abs(line - other.line) < POINT_EPSILON
        && Math.min(max, other.max) - Math.max(min, other.min) > POINT_EPSILON
        && !terminalKeys.some(key => other.terminalKeys.includes(key)))
      if (overlaps) return false
      wireSegments.push({ horizontal, line, min, max, terminalKeys })
    }
    previousSegments.push(...wireSegments)
  }
  return byId.size === 0
}

function rerouteStock(
  primary: WireRouteResult, dx: number, wires: readonly RouterWire[], obstacles: readonly RouterObstacle[],
): WireRouteResult {
  // Same A*, pitch, and physical clearance; translate its grid phase, not the layout.
  const shift = ([x, y]: RouterPoint): RouterPoint => [x + dx, y]
  const candidate = routeWires(wires.map(wire => ({ ...wire, from: shift(wire.from), to: shift(wire.to) })),
    obstacles.map(box => ({ ...box, x: box.x + dx })), { clearanceMm: WIRE_CLEARANCE, maxExpandedNodes: 18_000 })
  if (candidate.errors.length || candidate.routes.length !== wires.length) return primary
  const byId = new Map(wires.map(wire => [wire.id, wire]))
  const routes = candidate.routes.map(route => {
    const wire = byId.get(route.id)
    return {
      ...route,
      points: route.points.map(([x, y], i): RouterPoint =>
        i === 0 && wire ? wire.from : i === route.points.length - 1 && wire ? wire.to : [x - dx, y]),
    }
  })
  return isSafeStockRoute(routes, wires, obstacles) ? { ...candidate, routes } : primary
}

function retryGuidedLdrOrder(
  primary:WireRouteResult, doc:CircuitDocV2, presentation:BoardDiagramPresentation | undefined,
  wires:readonly RouterWire[],obstacles:readonly RouterObstacle[],
):WireRouteResult {
  if (doc.lessonId!=='analog-ldr' || presentation?.id!=='esp32-devkit' || presentation.model?.id!=='esp32-devkit-v1-30pin'
    || !presentation.topView || primary.errors.length!==1 || primary.errors[0].wireId!=='ldr-resistor-mid'
    || wires.length!==doc.wires.length || primary.routes.length!==wires.length-1) return primary
  const stock=getGuidedV5LessonDraft('analog-ldr','esp32-devkit')
  const layout=(c:CircuitDocV2)=>JSON.stringify([c.breadboards,c.parts.map(({boardProfile:_profile,...part})=>part),
    c.wires.map(w=>[w.id,endpointKey(w.from),endpointKey(w.to),w.role])])
  if (!stock) return primary
  if (layout(stock)!==layout(doc)) {
    // Replay only column/row translations from the stock lesson. A changed wire,
    // rotation, component, or shared net must not qualify for stock retry.
    const moved=stock.parts.flatMap((part,index)=>{
      const mount=part.mount, proposed=doc.parts[index]?.mount
      if (mount.kind!=='breadboard' || proposed?.kind!=='breadboard'
        || (mount.col===proposed.col && mount.row===proposed.row)) return []
      return [{...part,mount:{...mount,col:proposed.col,row:proposed.row}}]
    })
    if (!moved.length) return primary
    const placed=reseatBreadboardParts(stock,moved)
    if (placed.error || layout(placed.doc)!==layout(doc)) return primary
  }
  // Both branch leads meet at the same input. Route that fanout together before
  // the other wires constrain its escape. Temporary IDs affect only A* order.
  const prioritized=wires.map(w=>({...w,id:(w.id==='ldr-mid'?'0':w.id==='ldr-resistor-mid'?'1':'2')+w.id}))
  const candidate=routeWires(prioritized,obstacles,{clearanceMm:WIRE_CLEARANCE,maxExpandedNodes:18_000})
  if (candidate.errors.length || candidate.routes.length!==wires.length) return primary
  const routes=candidate.routes.map(route=>({...route,id:route.id.slice(1)}))
  return isSafeStockRoute(routes,wires,obstacles) ? {...candidate,routes} : primary
}

/**
 * Second chance for wires the first pass could not place. Failed wires go first, then
 * jumpers may also pass over parts plugged into the breadboard, as real ones do.
 * The first result with the fewest missing wires is kept.
 */
function retryFailedRoutes(first: ReturnType<typeof routeWires>, wires: readonly RouterWire[], obstacles: Parameters<typeof routeWires>[1], flatParts: ReadonlySet<string>) {
  let best = first
  const solid = obstacles?.filter(obstacle => !flatParts.has(obstacle.id))
  const overParts = wires.map(wire => ({ ...wire,
    fromObstacleId: wire.fromObstacleId && flatParts.has(wire.fromObstacleId) ? undefined : wire.fromObstacleId,
    toObstacleId: wire.toObstacleId && flatParts.has(wire.toObstacleId) ? undefined : wire.toObstacleId }))
  for (const [input, blocks, extra] of [[wires, obstacles, { marginCells: 5 }], [overParts, solid, { marginCells: 5 }],
    [overParts, solid, { marginCells: 5, sharedCellCost: 12 }]] as const) {
    const failed = new Set(best.errors.map(error => error.wireId))
    // The router works in id order, so the order is written into temporary ids.
    const ordered = [...input].sort((a, b) => Number(failed.has(b.id)) - Number(failed.has(a.id)))
    const named = (id: string) => ordered[Number(id)].id
    const result = routeWires(ordered.map((wire, index) => ({ ...wire, id: String(index).padStart(4, '0') })), blocks, { clearanceMm: WIRE_CLEARANCE, ...extra })
    if (result.errors.length < best.errors.length) best = { ...result,
      routes: result.routes.map(route => ({ ...route, id: named(route.id) })),
      errors: result.errors.map(error => ({ ...error, wireId: named(error.wireId) })) }
    if (!best.errors.length) break
  }
  return best
}

/** Top-down teaching diagram geometry. Electrical identity always comes from CircuitDocV2. */
export function buildBreadboardDiagram(doc: CircuitDocV2, presentation?: BoardDiagramPresentation, previewColumn?: number, options?: {
  wireContactFaces?: unknown; j5Geometry?: J5WireGeometryBinding; nanoBottomVisible?: boolean; wireLayout?: FreestyleWireLayout
}): BreadboardDiagram {
  const diagnostics: string[] = []
  const diagnosticWireIds = new Map<string, string>()
  const reportWireIssue = (wireId: string, reason: string) => {
    const message = `${wireId}: ${reason}`
    diagnostics.push(message)
    diagnosticWireIds.set(message, wireId)
  }
  const art=presentation?.topView
  // Workbench display pose only. It leaves board profile, net IDs and millimetre anchors intact.
  const detachedDisplayAngle = art?.id === 'esp32-devkit' && art.assetSha256 === 'b3d0a6b0be0900f4ec6dc2e23ec2bd3a180ab78c359ade9a52b9604723c82f21' ? 180 : 0
  const detachedBox=art?{x:art.id === 'esp32-s3-devkitc-1' ? 64 : 30,y:34,width:(art.boundsMm.maxX-art.boundsMm.minX)*SCALE,height:(art.boundsMm.maxZ-art.boundsMm.minZ)*SCALE}:BOARD_BOX
  const boardPart = doc.parts.find(part => part.type === 'board')
  const breadboard = doc.breadboards[0]
  const spec = breadboard?.spec
  const seat = boardC49SeatOf(boardPart, spec)
  const mounted = seat && c49Position(seat)
  const pose = mounted && c49Pose(mounted)
  const profile = getR2cBreadboard(spec)
  const bounds = profile ? {
    minX: -profile.sizeMm[0] / 2, minZ: -profile.sizeMm[2] / 2,
    width: profile.sizeMm[0], depth: profile.sizeMm[2],
  } : BREADBOARD_BOUNDS
  const breadboardX = seat ? 30 : art ? detachedBox.x + detachedBox.width + 50 : BREADBOARD_BOX.x
  const breadboardBox = { ...BREADBOARD_BOX, x: breadboardX, width: bounds.width*SCALE, height: bounds.depth*SCALE }
  const onBreadboard = (x: number, z: number) => ({
    x: breadboardBox.x + (x - bounds.minX) * SCALE,
    y: breadboardBox.y + (z - bounds.minZ) * SCALE,
  })
  const projectBox = (outline: { minX: number; maxX: number; minZ: number; maxZ: number }): DiagramBox => {
    return { ...onBreadboard(outline.minX, outline.minZ),
      width: (outline.maxX - outline.minX) * SCALE, height: (outline.maxZ - outline.minZ) * SCALE }
  }
  const pcbBox = mounted && projectBox(c49BodyBounds(mounted))
  let boardBox = pcbBox || detachedBox
  if (pose && art) {
    const [x,,z] = pose.positionMm
    const {minX,maxX,minZ,maxZ} = art.boundsMm
    const corners = [minX,maxX].flatMap(a => [minZ,maxZ].map(b => rotateXZ(a,b,pose.rotationDeg)))
    const xs = corners.map(point => x + point[0]), zs = corners.map(point => z + point[1])
    boardBox = projectBox({ minX:Math.min(...xs), maxX:Math.max(...xs), minZ:Math.min(...zs), maxZ:Math.max(...zs) })
  }
  const grid = getBreadboardGrid(spec)
  const holes: DiagramHole[] = !breadboard || !grid ? [] : allBreadboardHoles(spec).map(hole => {
    const [x,,z] = holeToMm(hole,grid)!
    return { ...onBreadboard(x,z), id:formatHole(hole,spec)!, kind:hole.kind, net:holeNet(hole,breadboard),
      covered: Boolean(seat && hole.kind === 'grid' && c49HoleCovered(seat,hole)) }
  })
  const holePoints = new Map(holes.map(hole => [hole.id,hole]))
  const pointOf = (id: string): DiagramPoint | null => holePoints.get(id) ?? null

  const boardDefinition = componentRegistry.find(item => item.id === 'board')
  const target = getSimulationTarget('esp32-devkit')
  const inputAlias = getInputAlias(target, doc.lessonId as BuilderLessonId)
  const boardPinLabel = (pinId: string, fallback: string) => {
    if (presentation) return presentation.pinLabels[pinId] ?? fallback
    if (pinId === 'ledOut') return target.pinLabel
    if (pinId === 'input' || pinId === 'trig') return inputAlias.label
    if (pinId === 'echo') return `GPIO ${inputAlias.pin + 1}`
    if (pinId === 'vcc') return '3V3'
    if (pinId === 'v5') return '5V'
    const segment = /^seg(\d)$/.exec(pinId)
    const segmentPin = segment ? target.sevenSegmentPins?.[Number(segment[1])] : undefined
    return segmentPin === undefined ? fallback : `GPIO ${segmentPin}`
  }
  const boardPinDefinitions = (boardPart?.boardProfile ? boardPartPins(boardPart).filter(pin => !Object.hasOwn(boardPart.boardProfile!.aliases, pin.id)) : boardDefinition?.pins ?? []).filter(pin=>!isJ5R21Pin(boardPart?.boardProfile?.boardId??presentation?.model?.id,pin.id,boardPart?.boardProfile))
  const missingBoardPins:string[]=[]
  const leftPinCount = Math.ceil(boardPinDefinitions.length / 2)
  const boardPins: DiagramPin[] = boardPart && mounted ? c49Contacts(mounted).flatMap(({id,holeId,exposedHoleId,fallbackLabel}) => {
    const point = pointOf(holeId)
    const label = presentation?.model?.pins.find(pin => pin.id === id)?.label ?? fallbackLabel ?? id
    return point ? [{ ...point, partId: boardPart.id, pinId: id, key: `${boardPart.id}:${id}`, label, holeId, exposedHoleId }] : []
  }) : boardPart ? boardPinDefinitions.flatMap((pin, index):DiagramPin[] => {
    let side:DiagramPin['side'] = index < leftPinCount ? 'left' : 'right'
    const row = side === 'left' ? index : index - leftPinCount
    const count = side === 'left' ? leftPinCount : boardPinDefinitions.length - leftPinCount
    let position={x:side==='left'?BOARD_BOX.x+4:BOARD_BOX.x+BOARD_BOX.width-4,y:BOARD_BOX.y+92+row*(112/Math.max(1,count-1))}
    if(presentation){
      const anchor=presentation.pinAnchors[pin.id]
      const projected=art&&anchor?projectTopViewPoint(art.boundsMm,boardBox,anchor):null
      if(!projected){missingBoardPins.push(pin.id);return []}
      position=options?.nanoBottomVisible&&nanoEveryR26Contact(boardPart.boardProfile?.boardId,pin.id,boardPart.boardProfile)
        ? {...projected,x:boardBox.x+boardBox.width-(projected.x-boardBox.x)}
        : detachedDisplayAngle === 180 ? {x:2*boardBox.x+boardBox.width-projected.x,y:2*boardBox.y+boardBox.height-projected.y} : projected
      const edges:Array<[NonNullable<DiagramPin['side']>,number]>=[['left',position.x-boardBox.x],['right',boardBox.x+boardBox.width-position.x],['top',position.y-boardBox.y],['bottom',boardBox.y+boardBox.height-position.y]]
      side=edges.sort((a,b)=>a[1]-b[1])[0][0]
    }
    return [{
      partId: boardPart.id, pinId: pin.id, key: `${boardPart.id}:${pin.id}`, label: boardPinLabel(pin.id, pin.label), side,
      ...position,
    }]
  }) : []
  if(missingBoardPins.length)diagnostics.push(`${boardPart?.id}: chưa có tọa độ chân đủ nguồn cho ${missingBoardPins.join(', ')}; các chân này chỉ có trong danh sách logic, không đặt ước lượng lên ảnh.`)
  if(boardPart?.boardProfile&&pose)for(const pin of boardPinDefinitions){
    if(boardPins.some(point=>point.pinId===pin.id))continue
    const anchor=presentation?.pinAnchors[pin.id]
    if(!anchor){missingBoardPins.push(pin.id);continue}
    const [x,z]=rotateXZ(anchor[0],anchor[2],pose.rotationDeg)
    boardPins.push({...onBreadboard(pose.positionMm[0]+x,pose.positionMm[2]+z),partId:boardPart.id,pinId:pin.id,key:`${boardPart.id}:${pin.id}`,label:boardPinLabel(pin.id,pin.label)})
  }
  const pinPoints = new Map<string, DiagramPoint>(boardPins.map(pin => [pin.key, pin]))
  const pinByKey = new Map<string, DiagramPin>(boardPins.map(pin => [pin.key, pin]))
  // Old logical endpoints keep the same displayed pad without duplicate hit targets.
  if (boardPart?.boardProfile) for (const [alias, id] of Object.entries(boardPart.boardProfile.aliases)) {
    const point = pinPoints.get(`${boardPart.id}:${id}`)
    const pin = pinByKey.get(`${boardPart.id}:${id}`)
    if (point) pinPoints.set(`${boardPart.id}:${alias}`, point)
    if (pin) pinByKey.set(`${boardPart.id}:${alias}`, pin)
  }
  const diagramParts: DiagramPart[] = []

  for (const part of doc.parts) {
    if (part.type === 'board' || part.type === 'breadboard' || part.mount.kind !== 'breadboard') continue
    const def = componentRegistry.find(item => item.id === part.type)
    const geometry = resolvePartGeometry(part.type, doc.lessonId)
    const footprint = footprintHoles(part, componentRegistry, spec)
    if (!def || !geometry?.legsMm.length || !footprint || footprint.length !== geometry.legsMm.length) {
      diagnostics.push(`${part.id}: chưa có hình học chân đủ để vẽ đúng vị trí trên breadboard.`)
      continue
    }
    const unusedLegs: DiagramPoint[] = []
    const pins: DiagramPin[] = geometry.legsMm.flatMap((leg, index) => {
      const holeId = `bb1:${footprint[index].column}${footprint[index].row}`, point = pointOf(holeId)
      const pin = def.pins.find(item => item.id === leg.pinId)
      if (point && !pin && leg.pinId.startsWith('nc-')) unusedLegs.push(point)
      if (!point || !pin) return []
      const value = { ...point, partId: part.id, pinId: leg.pinId, key: `${part.id}:${leg.pinId}`, label: pin.label, holeId }
      pinPoints.set(value.key, point)
      pinByKey.set(value.key, value)
      return [value]
    })
    if (pins.length + unusedLegs.length !== geometry.legsMm.length) {
      diagnostics.push(`${part.id}: một hoặc nhiều chân không thể ánh xạ tới lỗ của breadboard.`)
      continue
    }
    if (dualRowTypes.has(part.type)) {
      const legs = [...pins, ...unusedLegs], xs = legs.map(leg => leg.x), ys = legs.map(leg => leg.y)
      const left = Math.min(...xs), right = Math.max(...xs), top = Math.min(...ys), bottom = Math.max(...ys)
      diagramParts.push({ id: part.id, type: part.type, label: circuitPartLabel(part.type, def.label), value: circuitPartValueText(part), mount: 'breadboard', pins,
        center: { x: (left + right) / 2, y: (top + bottom) / 2 }, rotation: 0, width: right - left + 20, height: bottom - top - 22 })
      continue
    }
    // At the outer rows the sensor hangs over the edge, as it does on a real breadboard.
    const outward = part.type === 'ultrasonic' && part.mount.rotation % 180 === 0 ? part.mount.row === 9 ? 1 : part.mount.row === 0 ? -1 : 0 : 0
    if (outward) {
      const x = pins.reduce((sum, pin) => sum + pin.x / pins.length, 0)
      diagramParts.push({ id: part.id, type: part.type, label: circuitPartLabel(part.type, def.label), value: circuitPartValueText(part), mount: 'breadboard', pins,
        center: { x, y: pins[0].y + outward * 62 }, rotation: 0, width: 216, height: 98 })
      continue
    }
    const center = pins.reduce((sum, pin) => ({ x: sum.x + pin.x / pins.length, y: sum.y + pin.y / pins.length }), { x: 0, y: 0 })
    const first = pins[0], last = pins[pins.length - 1]
    const rotation = Math.atan2(last.y - first.y, last.x - first.x) * 180 / Math.PI
    const span = Math.hypot(last.x - first.x, last.y - first.y)
    diagramParts.push({ id: part.id, type: part.type, label: circuitPartLabel(part.type, def.label), value: circuitPartValueText(part), resistance: diagramResistance(part), mount: 'breadboard', pins, center, rotation, width: Math.max(24, span * 0.68), height: 28 })
  }

  const benchParts = doc.parts.filter(part => part.type !== 'board' && part.type !== 'breadboard' && part.mount.kind === 'bench')
    .sort((a, b) => a.mount.kind === 'bench' && b.mount.kind === 'bench' ? a.mount.order - b.mount.order || a.id.localeCompare(b.id) : a.id.localeCompare(b.id))
  const firstBenchCenter = Math.max(482, boardBox.y + boardBox.height + 50)
  let nextBenchTop = firstBenchCenter - 34
  for (const part of benchParts) {
    const def = componentRegistry.find(item => item.id === part.type)
    const approved = getApprovedRemainingPart(part.type)
    const mesh = getComponentMesh(approved?.id)
    if (def && approved && mesh && approved.pins.every(pin => mesh.pinsMm[pin.id])) {
      const pads = approved.pins.map(pin => ({ ...pin, point: mesh.pinsMm[pin.id] }))
      const xs = pads.map(({ point }) => point[0]), zs = pads.map(({ point }) => point[2])
      const minX = Math.min(...xs), maxX = Math.max(...xs), minZ = Math.min(...zs), maxZ = Math.max(...zs)
      const singleRow = minZ === maxZ
      // Give a single row a front-view illustration. The two-row display uses
      // the approved footprint orientation and spacing directly.
      const height = singleRow ? (part.type === 'keypad-4x4' ? 60 : 52) : (maxZ - minZ) * SCALE - 20
      const topRoom = singleRow ? height / 2 : (maxZ - minZ) * SCALE / 2
      const bottomRoom = singleRow ? height / 2 + 12 : topRoom
      const center = { x: boardBox.x + boardBox.width / 2, y: nextBenchTop + topRoom + 13 }
      nextBenchTop = center.y + bottomRoom + 13
      const pins: DiagramPin[] = [], unconnectedPads: DiagramUnconnectedPad[] = []
      for (const pad of pads) {
        const x = center.x + (pad.point[0] - (minX + maxX) / 2) * SCALE
        const y = center.y + (singleRow ? bottomRoom : (pad.point[2] - (minZ + maxZ) / 2) * SCALE)
        if (pad.label === 'NC') {
          unconnectedPads.push({ x, y, partId: part.id, physicalPad: pad.pad })
          continue
        }
        const pin = def.pins.find(candidate => candidate.id === pad.id)
        if (!pin) continue
        const value: DiagramPin = { x, y, partId: part.id, pinId: pin.id, key: `${part.id}:${pin.id}`, label: pin.label,
          physicalPad: pad.pad, side: y < center.y ? 'top' : 'bottom' }
        pins.push(value)
        pinPoints.set(value.key, value)
        pinByKey.set(value.key, value)
      }
      const width = Math.max(part.type === 'keypad-4x4' ? 86 : 66, (maxX - minX) * SCALE + 20)
      diagramParts.push({ id: part.id, type: part.type, label: def.label, value: circuitPartValueText(part), mount: 'bench', pins,
        unconnectedPads, center, rotation: 0, width, height })
      continue
    }
    const geometry = resolvePartGeometry(part.type, doc.lessonId)
    const definitions = def?.pins ?? []
    const coordinates = definitions.map(pin => geometry?.pinsMm[pin.id]).filter((point): point is number[] => Array.isArray(point) && point.length >= 3 && point.every(Number.isFinite))
    if (!def || !geometry || coordinates.length !== definitions.length || !definitions.length) {
      diagnostics.push(`${part.id}: chưa có tọa độ chân bench đủ để vẽ đầu nối.`)
      continue
    }
    const minX = Math.min(...coordinates.map(point => point[0])), maxX = Math.max(...coordinates.map(point => point[0]))
    const minZ = Math.min(...coordinates.map(point => point[2])), maxZ = Math.max(...coordinates.map(point => point[2]))
    if (part.type === 'buck-converter' || part.type === 'boost-converter') {
      // IN terminals on the left and OUT on the right, the way the module is printed.
      const scale = 200 / (maxX - minX), height = (maxZ - minZ) * scale + 26
      const center = { x: boardBox.x + boardBox.width / 2, y: nextBenchTop + height / 2 + 10 }
      nextBenchTop += height + 20
      const pins: DiagramPin[] = def.pins.map((pin, index) => {
        const [x,, z] = coordinates[index]
        const value: DiagramPin = { x: center.x + (x - (minX + maxX) / 2) * scale, y: center.y + (z - (minZ + maxZ) / 2) * scale,
          partId: part.id, pinId: pin.id, key: `${part.id}:${pin.id}`, label: pin.label, side: x < (minX + maxX) / 2 ? 'left' : 'right' }
        pinPoints.set(value.key, value)
        pinByKey.set(value.key, value)
        return value
      })
      diagramParts.push({ id: part.id, type: part.type, label: circuitPartLabel(part.type, def.label), value: circuitPartValueText(part), mount: 'bench', pins, center, rotation: 0, width: 214, height })
      continue
    }
    const midpointX = (minX + maxX) / 2, midpointZ = (minZ + maxZ) / 2
    // In this projection source X is the vertical axis. Reserve space for both
    // the drawn body and exact terminal offsets, plus a margin to its neighbors.
    const halfTerminalHeight = (maxX - minX) * SCALE / 2
    // A module with one row at each end lets its wires out of the top and the bottom for the same reason.
    const endRows = definitions.length > 2 && (maxX - minX) * SCALE > 54
      && definitions.every(pin => [minX, maxX].some(x => Math.abs(geometry.pinsMm[pin.id]?.[0] - x) < 1e-6))
    const halfSlot = Math.max(34, Math.ceil(halfTerminalHeight + 13)) + (endRows ? 34 : 0)
    const center = { x: boardBox.x + boardBox.width / 2, y: nextBenchTop + halfSlot }
    nextBenchTop += 2 * halfSlot
    // Escape a multi-pin row perpendicularly so neighboring pads do not share a lead.
    const horizontalRow = definitions.length > 2 && maxX - minX < 1e-8 && maxZ - minZ > 1e-8
    const pins: DiagramPin[] = definitions.flatMap(pin => {
      const pointMm = geometry.pinsMm[pin.id]
      const definition = def.pins.find(item => item.id === pin.id)
      if (!pointMm || !definition) return []
      // Bench terminals are shown on opposite sides of the device body. This view does not claim a breadboard hole.
      const point = { x: center.x + (pointMm[2] - midpointZ) * SCALE, y: center.y + (pointMm[0] - midpointX) * SCALE }
      const value: DiagramPin = { ...point, partId: part.id, pinId: pin.id, key: `${part.id}:${pin.id}`, label: definition.label, side: horizontalRow ? 'bottom' : endRows ? (point.y < center.y ? 'top' : 'bottom') : point.x < center.x ? 'left' : 'right' }
      pinPoints.set(value.key, point)
      pinByKey.set(value.key, value)
      return [value]
    })
    const span = pins.length > 1 ? Math.hypot(pins.at(-1)!.x - pins[0].x, pins.at(-1)!.y - pins[0].y) : 0
    // Terminals at both ends of a tall module (a relay, a converter) must sit on its drawn body.
    const spanX = (maxZ - minZ) * SCALE, spanY = (maxX - minX) * SCALE
    const body = pins.length > 2 && spanY > 54
      ? { width: Math.max(58, spanX + 24), height: spanY + 24 }
      : { width: Math.max(58, span + 18), height: 54 }
    diagramParts.push({ id: part.id, type: part.type, label: circuitPartLabel(part.type, def.label), value: circuitPartValueText(part), resistance: diagramResistance(part), mount: 'bench', pins, center, rotation: 0, ...body })
  }

  const wirePoint=(wireId:string,end:'from'|'to',endpoint:CircuitEndpointV2):{point:DiagramPoint|null|undefined;face?:J5ContactFace}=>{
    if(endpoint.kind==='hole')return {point:pointOf(endpoint.holeId)}
    const profile=boardPart?.boardProfile
    if(endpoint.partId===boardPart?.id&&nanoEveryR26Contact(profile?.boardId,endpoint.pinId,profile)){
      return {point:options?.nanoBottomVisible&&!seat?pinPoints.get(endpointKey(endpoint)):undefined}
    }
    if(!isJ5R21Endpoint(doc,endpoint))return {point:pinPoints.get(endpointKey(endpoint))}
    const binding=options?.j5Geometry,state=binding&&getJ5R21GeometryState(binding.geometry)
    if(!art||!presentation?.model||!profile||boardProfileIssue(profile)||endpoint.partId!==boardPart?.id||binding?.partId!==boardPart.id||binding.boardId!==profile.boardId||art.id!==profile.boardId||presentation.model.id!==profile.boardId||binding.assetUrl!==presentation.model.assetUrl||state?.state!=='ready'||state.boardId!==profile.boardId)return {point:undefined}
    const surface=j5WireSurfacePoint(doc,options?.wireContactFaces,wireId,end),artwork=j5TopArtwork(art,binding.assetUrl,boardBox)
    if(!surface||!artwork?.contacts.some(c=>c.pinId===endpoint.pinId))return {point:undefined}
    if(pose){const [x,,z]=localToWorld(pose,surface.pointMm);return {point:onBreadboard(x,z),face:surface.face}}
    return {point:projectTopViewPoint(art.boundsMm,boardBox,surface.pointMm),face:surface.face}
  }
  const wireCandidates: Array<{ wire: CircuitDocV2['wires'][number]; fromKey: string; toKey: string; from: DiagramPoint; to: DiagramPoint;fromContactFace?:J5ContactFace;toContactFace?:J5ContactFace }> = []
  doc.wires.forEach(wire => {
    const fromKey = endpointKey(wire.from), toKey = endpointKey(wire.to)
    const a=wirePoint(wire.id,'from',wire.from),b=wirePoint(wire.id,'to',wire.to),from=a.point,to=b.point
    if (!from || !to) {
      reportWireIssue(wire.id, `không vẽ dây vì thiếu vị trí của endpoint ${!from ? fromKey : toKey}.`)
      return
    }
    wireCandidates.push({ wire, fromKey, toKey, from, to,...(a.face?{fromContactFace:a.face}:{}),...(b.face?{toContactFace:b.face}:{}) })
  })

  const obstacleBoxes: Array<{ id: string; x: number; y: number; width: number; height: number }> = [
    ...(boardPart ? [{ id:boardPart.id, ...(pcbBox || boardBox) }] : []),
    ...diagramParts.map(part => {
      const radians = part.rotation * Math.PI / 180
      const width = Math.abs(part.width * Math.cos(radians)) + Math.abs(part.height * Math.sin(radians))
      const height = Math.abs(part.width * Math.sin(radians)) + Math.abs(part.height * Math.cos(radians))
      return { id: part.id, x: part.center.x - width / 2, y: part.center.y - height / 2, width, height }
    }),
  ]
  const obstacleAt = (point: DiagramPoint) => obstacleBoxes
    .filter(box => point.x >= box.x && point.x <= box.x + box.width && point.y >= box.y && point.y <= box.y + box.height)
    .sort((a, b) => a.width * a.height - b.width * b.height)[0]?.id
  const sideToExit = (side: DiagramPin['side']): RouterWire['fromExit'] => side === 'left' ? 'W' : side === 'right' ? 'E' : side==='top'?'N':side==='bottom'?'S':undefined
  const toRouterPoint = (point: DiagramPoint): RouterWire['from'] => [point.x / SCALE, point.y / SCALE]
  const nearSeatedEdge = (key: string, point: DiagramPoint): 'N' | 'S' | undefined => {
    if (!pcbBox || !/^bb1:\d+[a-j]$/.test(key) || point.x < pcbBox.x - SCALE * .6 || point.x > pcbBox.x + pcbBox.width + SCALE * .6) return
    const gap = SCALE * 1.3
    if (point.y <= pcbBox.y && point.y >= pcbBox.y - gap) return 'N'
    const bottom = pcbBox.y + pcbBox.height
    if (point.y >= bottom && point.y <= bottom + gap) return 'S'
  }
  const boardExit=(p:DiagramPoint):RouterWire['fromExit']=>{
    const choices:Array<[NonNullable<RouterWire['fromExit']>,number]>=[['W',p.x-boardBox.x],['E',boardBox.x+boardBox.width-p.x],['N',p.y-boardBox.y],['S',boardBox.y+boardBox.height-p.y]]
    // Leave perpendicular to the two-pad row: running along that row would
    // overlay the escape of the other, electrically distinct J5 terminal.
    const contacts = art && options?.j5Geometry && j5TopArtwork(art,options.j5Geometry.assetUrl,boardBox)?.contacts
    if(contacts?.length===2){
      const a=contacts[0].surfacePoints.top,b=contacts[1].surfacePoints.top
      const [dx,dy]=rotateXZ(b.x-a.x,b.y-a.y,pose?.rotationDeg??0)
      const perpendicular=choices.filter(([edge])=>Math.abs(dx)>=Math.abs(dy)?edge==='N'||edge==='S':edge==='W'||edge==='E')
      return perpendicular.sort((a,b)=>a[1]-b[1])[0][0]
    }
    return choices.sort((a,b)=>a[1]-b[1])[0][0]
  }
  const manualBends = new Map(Object.entries(options?.wireLayout ?? {}))
  const routerWires: RouterWire[] = wireCandidates.map(({ wire, fromKey, toKey, from, to,fromContactFace,toContactFace }) => {
    const fromPin = pinByKey.get(fromKey), toPin = pinByKey.get(toKey)
    const fromEdge = nearSeatedEdge(fromKey, from), toEdge = nearSeatedEdge(toKey, to)
    return {
      id: wire.id,
      // Keep the visible and saved keys untouched. Only an exact physical
      // terminal (including its logical alias) may share a fixed escape lead.
      fromEndpointKey: fromKey,
      toEndpointKey: toKey,
      fromPhysicalKey: physicalWireEndpoint(doc,wire.from),
      toPhysicalKey: physicalWireEndpoint(doc,wire.to),
      from: toRouterPoint(from),
      to: toRouterPoint(to),
      fromExit: fromEdge ?? (fromContactFace?boardExit(from):sideToExit(fromPin?.side)),
      toExit: toEdge ?? (toContactFace?boardExit(to):sideToExit(toPin?.side)),
      fromObstacleId: fromEdge||fromContactFace ? boardPart?.id : fromPin?.partId ?? obstacleAt(from),
      toObstacleId: toEdge||toContactFace ? boardPart?.id : toPin?.partId ?? obstacleAt(to),
      role: wire.role,
    }
  })
  const routerObstacles = obstacleBoxes.map(box => ({ ...box, x: box.x / SCALE, y: box.y / SCALE, width: box.width / SCALE, height: box.height / SCALE }))
  let routed = routeWires(routerWires, routerObstacles, { clearanceMm: WIRE_CLEARANCE })
  if (!seat && previewColumn === undefined && !manualBends.size && routerWires.length === doc.wires.length
    && routed.errors.length === 1 && routed.errors[0].wireId === 'w5' && routed.routes.length === routerWires.length - 1) {
    const phase = stockRoutePhase(doc, presentation)
    if (phase !== undefined) routed = rerouteStock(routed, phase, routerWires, routerObstacles)
  }
  if (!seat && previewColumn===undefined && !manualBends.size)
    routed=retryGuidedLdrOrder(routed,doc,presentation,routerWires,routerObstacles)
  if (routed.errors.length && previewColumn === undefined && !manualBends.size) {
    const flat = new Set(diagramParts.filter(part => part.mount === 'breadboard').map(part => part.id))
    routed = retryFailedRoutes(routed, routerWires, routerObstacles, flat)
  }
  routed.errors.filter(error => !manualBends.has(error.wireId)).forEach(error => reportWireIssue(error.wireId, `không thể định tuyến dây vuông góc: ${error.reason}`))
  const routesById = new Map(routed.routes.map(route => [route.id, route]))
  const unroutedWires: UnroutedWire[] = []
  const wires: DiagramWire[] = wireCandidates.flatMap(({ wire, fromKey, toKey, from, to,fromContactFace,toContactFace }) => {
    const bend = manualBends.get(wire.id)
    const route = routesById.get(wire.id)
    const points = bend ? [from, bend, to] : route?.points.map(([x, y]) => ({ x: x * SCALE, y: y * SCALE }))
    if (!points) {
      // Both terminal positions were resolved above. Keep them for inspection
      // without inventing a route or changing the electrical connection.
      unroutedWires.push({ id: wire.id, fromKey, toKey, from, to })
      return []
    }
    const path = points.map((point, index) => `${index === 0 ? 'M' : 'L'} ${point.x} ${point.y}`).join(' ')
    return [{ id: wire.id, role: wire.role ?? 'signal', fromKey, toKey, from, to, points, path,...(fromContactFace?{fromContactFace}:{}),...(toContactFace?{toContactFace}:{}) }]
  })

  const height = Math.max(570, boardBox.y + boardBox.height + 60) + nextBenchTop - (firstBenchCenter - 34)
  const preview = previewColumn !== undefined && presentation && getC49Fit(presentation.id)
    ? { boardId: presentation.id, column: previewColumn, profile: isR5Mapping(boardPart?.boardProfile) ? XIAO_C3_R5 : undefined } : undefined
  const seatPreview = preview ? {
    box: projectBox(c49BodyBounds(preview)),
    contacts: c49Contacts(preview).flatMap(({holeId}) => {
      const hole = holePoints.get(holeId)
      return hole ? [hole] : []
    }),
  } : undefined
  return { width: doc.breadboards.length ? breadboardBox.x+breadboardBox.width+34 : Math.max(330,boardBox.x+boardBox.width+30), height, board:boardBox, breadboard:breadboardBox, holes, boardPins, parts: diagramParts, wires, unroutedWires, diagnostics, diagnosticWireIds, railVerified: Boolean(profile?.railHoles), boardSeated: Boolean(seat), boardRotation: pose ? pose.rotationDeg : detachedDisplayAngle, seatPreview }
}

/** Where to put the drag handle of a wire: near its middle, but never on top of a pin the learner may need to click. */
export function clearRouteHandle(points: readonly DiagramPoint[], pins: readonly DiagramPoint[], clearance = 22): DiagramPoint {
  const fallback = points[Math.floor(points.length / 2)]
  const lengths = points.slice(1).map((point, index) => Math.hypot(point.x - points[index].x, point.y - points[index].y))
  const total = lengths.reduce((sum, length) => sum + length, 0)
  if (!total) return fallback
  let best = fallback
  let bestGap = -1
  // Walk outwards from the middle, so the first clear spot is also the most central one.
  for (let step = 0; step <= 40; step++) {
    const offset = (step % 2 ? 1 : -1) * Math.ceil(step / 2) / 44
    let distance = total * (0.5 + offset)
    let index = 0
    while (index < lengths.length - 1 && distance > lengths[index]) distance -= lengths[index++]
    const ratio = lengths[index] ? distance / lengths[index] : 0
    const spot = {
      x: points[index].x + (points[index + 1].x - points[index].x) * ratio,
      y: points[index].y + (points[index + 1].y - points[index].y) * ratio,
    }
    const gap = pins.reduce((nearest, pin) => Math.min(nearest, Math.hypot(pin.x - spot.x, pin.y - spot.y)), Infinity)
    if (gap >= clearance) return spot
    if (gap > bestGap) { best = spot; bestGap = gap }
  }
  return best
}

export { wireColor as breadboardDiagramWireColor }

/** Red and near-black stay reserved for power and GND. */
const SIGNAL_COLORS = ['#2579b8', '#2f8f4e', '#e0861a', '#8250b5', '#0b9aa5', '#c2438c', '#9a7400', '#5a6fd0']

/** One colour per signal net, so two crossing jumpers can be told apart. Keyed by wire id. */
export function signalWireColors(doc: CircuitDocV2): Map<string, string> {
  const index = createNetIndexV2(doc), byNet = new Map<string, string>()
  return new Map(doc.wires.filter(wire => (wire.role ?? 'signal') === 'signal').map(wire => {
    const net = index.netOf(endpointKey(wire.from))?.key ?? wire.id
    if (!byNet.has(net)) byNet.set(net, SIGNAL_COLORS[byNet.size % SIGNAL_COLORS.length])
    return [wire.id, byNet.get(net)!]
  }))
}
