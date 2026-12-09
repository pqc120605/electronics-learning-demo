import {isJ5R21Pin,isJ5R21Endpoint} from './j5MeasurementContactsR21'
import {nanoEveryR26Contact} from './nanoEveryUsbTestpointsR26'
import { XIAO_C3_R5, isR5Mapping } from './xiaoC3PinRevision'
import { componentRegistry, getComponentDefinition } from '../data/componentRegistry'
import { getBreadboardGrid, getComponentMesh } from '../data/componentModels'
import { getApprovedRemainingPart } from '../data/approvedRemainingParts'
import { getInputAlias, type BuilderLessonId } from '../data/builderLessons'
import { getSimulationTarget } from '../data/simulationTargets'
import type { CircuitDocV2, CircuitEndpointV2 } from './circuitDocV2'
import { getR2cBreadboard, LEGACY_BREADBOARD, type BreadboardSpec } from '../data/catalogR2cBoards'
import { allBreadboardHoles, breadboardCounts, breadboardRowsInView, formatHole, holeNet, holeToMm, parseHole } from './breadboardGrid'
import { footprintHoles, resolvePartGeometry } from './mountResolve'
import { boardPartPins,boardProfileIssue } from './boardCircuitPins'
import {j5WireSurfacePoint,type J5ContactFace} from './freestyle/j5WireContactFaces'
import type {J5WireGeometryBinding} from './freestyle/j5VerifiedWireEditR21'
import {getJ5R21GeometryState} from './j5GeometryR21'
import {j5TopArtwork} from './j5TopViewR21'
import { routeWires, type RouterWire } from './wireRouter'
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
type DiagramBox = DiagramPoint & { width: number; height: number }
export type BreadboardDiagram = { width: number; height: number; board: DiagramBox; breadboard: DiagramBox; holes: DiagramHole[]; boardPins: DiagramPin[]; parts: DiagramPart[]; wires: DiagramWire[]; diagnostics: string[]; diagnosticWireIds: ReadonlyMap<string, string>; railVerified: boolean; boardSeated: boolean; boardRotation: number; seatPreview?: { box: DiagramBox; contacts: DiagramHole[] } }

const SCALE = 9.2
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
  signal: 'Tín hiệu · xanh dương',
  power: 'Nguồn dương · đỏ',
  ground: 'GND · đen',
} satisfies Record<DiagramWire['role'], string>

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
  const detachedBox=art?{x:30,y:34,width:(art.boundsMm.maxX-art.boundsMm.minX)*SCALE,height:(art.boundsMm.maxZ-art.boundsMm.minZ)*SCALE}:BOARD_BOX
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
        : projected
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
    const pins: DiagramPin[] = geometry.legsMm.flatMap((leg, index) => {
      const holeId = `bb1:${footprint[index].column}${footprint[index].row}`, point = pointOf(holeId)
      const pin = def.pins.find(item => item.id === leg.pinId)
      if (!point || !pin) return []
      const value = { ...point, partId: part.id, pinId: leg.pinId, key: `${part.id}:${leg.pinId}`, label: pin.label, holeId }
      pinPoints.set(value.key, point)
      pinByKey.set(value.key, value)
      return [value]
    })
    if (pins.length !== geometry.legsMm.length) {
      diagnostics.push(`${part.id}: một hoặc nhiều chân không thể ánh xạ tới lỗ của breadboard.`)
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
    const center = { x: boardBox.x + boardBox.width / 2, y: nextBenchTop + 34 }
    nextBenchTop += 68
    const geometry = resolvePartGeometry(part.type, doc.lessonId)
    const definitions = def?.pins ?? []
    const coordinates = definitions.map(pin => geometry?.pinsMm[pin.id]).filter((point): point is number[] => Array.isArray(point) && point.length >= 3 && point.every(Number.isFinite))
    if (!def || !geometry || coordinates.length !== definitions.length || !definitions.length) {
      diagnostics.push(`${part.id}: chưa có tọa độ chân bench đủ để vẽ đầu nối.`)
      continue
    }
    const minX = Math.min(...coordinates.map(point => point[0])), maxX = Math.max(...coordinates.map(point => point[0]))
    const minZ = Math.min(...coordinates.map(point => point[2])), maxZ = Math.max(...coordinates.map(point => point[2]))
    const midpointX = (minX + maxX) / 2, midpointZ = (minZ + maxZ) / 2
    const pins: DiagramPin[] = definitions.flatMap(pin => {
      const pointMm = geometry.pinsMm[pin.id]
      const definition = def.pins.find(item => item.id === pin.id)
      if (!pointMm || !definition) return []
      // Bench terminals are shown on opposite sides of the device body. This view does not claim a breadboard hole.
      const point = { x: center.x + (pointMm[2] - midpointZ) * SCALE, y: center.y + (pointMm[0] - midpointX) * SCALE }
      const value: DiagramPin = { ...point, partId: part.id, pinId: pin.id, key: `${part.id}:${pin.id}`, label: definition.label, side: point.x < center.x ? 'left' : 'right' }
      pinPoints.set(value.key, point)
      pinByKey.set(value.key, value)
      return [value]
    })
    const span = pins.length > 1 ? Math.hypot(pins.at(-1)!.x - pins[0].x, pins.at(-1)!.y - pins[0].y) : 0
    diagramParts.push({ id: part.id, type: part.type, label: circuitPartLabel(part.type, def.label), value: circuitPartValueText(part), resistance: diagramResistance(part), mount: 'bench', pins, center, rotation: 0, width: Math.max(58, span + 18), height: 54 })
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
      fromEndpointKey: fromKey,
      toEndpointKey: toKey,
      from: toRouterPoint(from),
      to: toRouterPoint(to),
      fromExit: fromEdge ?? (fromContactFace?boardExit(from):sideToExit(fromPin?.side)),
      toExit: toEdge ?? (toContactFace?boardExit(to):sideToExit(toPin?.side)),
      fromObstacleId: fromEdge||fromContactFace ? boardPart?.id : fromPin?.partId ?? obstacleAt(from),
      toObstacleId: toEdge||toContactFace ? boardPart?.id : toPin?.partId ?? obstacleAt(to),
      role: wire.role,
    }
  })
  const routed = routeWires(routerWires, obstacleBoxes.map(box => ({ id: box.id, x: box.x / SCALE, y: box.y / SCALE, width: box.width / SCALE, height: box.height / SCALE })), { clearanceMm: 0.6 })
  routed.errors.filter(error => !manualBends.has(error.wireId)).forEach(error => reportWireIssue(error.wireId, `không thể định tuyến dây vuông góc: ${error.reason}`))
  const routesById = new Map(routed.routes.map(route => [route.id, route]))
  const wires: DiagramWire[] = wireCandidates.flatMap(({ wire, fromKey, toKey, from, to,fromContactFace,toContactFace }) => {
    const bend = manualBends.get(wire.id)
    const route = routesById.get(wire.id)
    const points = bend ? [from, bend, to] : route?.points.map(([x, y]) => ({ x: x * SCALE, y: y * SCALE }))
    if (!points) return []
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
  return { width: doc.breadboards.length ? breadboardBox.x+breadboardBox.width+34 : Math.max(330,boardBox.x+boardBox.width+30), height, board:boardBox, breadboard:breadboardBox, holes, boardPins, parts: diagramParts, wires, diagnostics, diagnosticWireIds, railVerified: Boolean(profile?.railHoles), boardSeated: Boolean(seat), boardRotation: pose ? pose.rotationDeg : 0, seatPreview }
}

export { wireColor as breadboardDiagramWireColor }
