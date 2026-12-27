import type { ReactNode } from 'react'
import type {J5ContactFace} from '../../lib/freestyle/j5WireContactFaces'
import type {J5WireGeometryBinding} from '../../lib/freestyle/j5VerifiedWireEditR21'
import {bottomContact,hasR6Auxiliary} from '../../lib/xiaoC3AuxRevision'
import {hasR8Contacts,r8Target,r8Contact,r8SourceNote} from '../../lib/arduinoFlatContactsR8'
import {hasR11Contacts,r11Contact,r11SourceNote} from '../../lib/unoAnnularContactsR11'
import { arduinoTestPads, arduinoTestPadTarget } from '../../lib/arduinoTestPadSurfacesR38'
import { useAdafruitTestPadGeometry } from '../../lib/useAdafruitTestPadGeometry'
import { useInspectionPointerMotion } from '../../lib/useInspectionPointerMotion'
import { rotateXZ } from '../../lib/assemblyLayout'
import { FreestyleBoardArt, type PinInspectionHandlers, type BoardArtInspection, type BoardArtTouchInspection } from '../freestyle/FreestyleBoardArt'
import {BoardCadPadTable} from '../board/BoardCadPadTable'
import { isDhtPart, keypadKeys } from '../../data/kitPartProfiles'
import type { BoardDiagramPresentation } from '../../lib/boardTopView'
import { boardContactInspectionFace, boardPinInspectionReason, boardProfileIssue, getBenchBoardProfile } from '../../lib/boardCircuitPins'
import {hasJ5R21,isJ5R21Pin} from '../../lib/j5MeasurementContactsR21'
import {getJ5R21GeometryState} from '../../lib/j5GeometryR21'
import {hasNanoEveryR26,nanoEveryR26Contact} from '../../lib/nanoEveryUsbTestpointsR26'
import {j5TopContactPoint} from '../../lib/j5TopViewR21'
import { boardFeatureById, loadBoardPinDetails, type BoardInspectionFeature } from '../../lib/boardInspection'
import type { BoardFeature, BoardFeatureSelection } from '../board/boardSceneTypes'
import { boardFeatureDisplayDescription as boardFeatureDescription, boardFeatureDisplayName, boardFeatureInspectionFace, boardFeatureUsefulText, findBoardInspectionFeatures, resolveBoardInspectionPreference } from '../../lib/boardInspectionPresentation'
import type { BoardPin } from '../board/boardSceneTypes'
import { adjacentBreadboardHole, buildBreadboardDiagram, clearRouteHandle, breadboardDiagramWireColor, signalWireColors, wireEndpointLabel, type DiagramPart, type DiagramPin, type DiagramUnconnectedPad } from '../../lib/breadboardDiagram'
import { getR2cBreadboard, type BreadboardSpec } from '../../data/catalogR2cBoards'
import { RAIL_IDS, breadboardCounts } from '../../lib/breadboardGrid'
import type { CircuitDocV2, CircuitEndpointV2 } from '../../lib/circuitDocV2'
import type { FreestyleWireLayout, WireBend } from '../../lib/freestyle/freestyleWireLayout'
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties, KeyboardEvent, MouseEvent, PointerEvent, RefObject } from 'react'
import { CircuitPartPinPreview, CircuitPartPreview, loosePartPin } from './CircuitPartInspector'
import { buildPinHitAreas, type PinHitArea } from '../../lib/diagramPinTargets'
import './CircuitPinAssist.css'
import { useBreadboardMove, type DropParts } from './useBreadboardMove'
import { WorkspacePartArtwork } from './WorkspacePartArtwork'

export type WireSignalLabel = { text: string; tone: 'high' | 'low' | 'power' | 'ground' | 'other'; flowing: boolean }

type DiagramTouchTarget = { kind: 'pin'; key: string }
  | { kind: 'part'; element: SVGGElement }
  | { kind: 'board-feature'; element: SVGRectElement; point: DOMPointReadOnly }

// Leave a hittable body gap between tightly packed header contacts.
// The visible marker, source coordinates and electrical identity stay unchanged.
const boardPinHitRadius = 10

function boardPinHitClip(pin: DiagramPin, pins: DiagramPin[]): string | undefined {
  const extent = boardPinHitRadius + 1
  let polygon = [{ x: -extent, y: -extent }, { x: extent, y: -extent },
    { x: extent, y: extent }, { x: -extent, y: extent }]
  let hasNeighbor = false
  for (const other of pins) {
    const dx = other.x - pin.x, dy = other.y - pin.y
    const gapSquared = dx * dx + dy * dy
    if (gapSquared === 0 || gapSquared >= (2 * extent) ** 2) continue
    hasNeighbor = true
    // Clip against the halfway line so the closer contact owns each overlap.
    const distance = (point: { x: number; y: number }) => point.x * dx + point.y * dy - gapSquared / 2
    polygon = polygon.flatMap((point, index) => {
      const previous = polygon[(index + polygon.length - 1) % polygon.length]
      const from = distance(previous), to = distance(point)
      if ((from <= 0) === (to <= 0)) return to <= 0 ? [point] : []
      const fraction = from / (from - to)
      const edge = { x: previous.x + fraction * (point.x - previous.x), y: previous.y + fraction * (point.y - previous.y) }
      return to <= 0 ? [edge, point] : [edge]
    })
  }
  return hasNeighbor ? polygon.map(point => `${pin.x + point.x},${pin.y + point.y}`).join(' ') : undefined
}

type Props = {
  onDropParts?: DropParts
  initialViewportFit?: boolean
  omittedBoardPinKeys?: ReadonlySet<string>
  j5Face?:J5ContactFace
  onChooseJ5Contact?:(endpoint:CircuitEndpointV2,face:J5ContactFace,detail?:number)=>void
  onStartJ5ContactDrag?:(event:PointerEvent<SVGPathElement>,endpoint:CircuitEndpointV2,face:J5ContactFace)=>void
  j5Geometry?: J5WireGeometryBinding
  nanoGeometryReady?:boolean
  wireContactFaces?: unknown
  doc: CircuitDocV2
  inspectPartBodies?: boolean
  boardFeatureSelection?: BoardFeatureSelection | null
  onSelectBoardFeature?: (selection: BoardFeatureSelection | null) => void
  presentation?: BoardDiagramPresentation
  seatPreview?: number
  selectedWireId?: string | null
  selectedPartId?: string | null
  selectedPartIds?: ReadonlySet<string>
  selectedEndpointId?: string | null
  focusedEndpointId?: string | null
  hoveredPickerId?: string
  onPointerInspectPin?: () => void
  focusedHoleId?: string
  showHeading?: boolean
  activeWireIds?: ReadonlySet<string>
  highlightedWireIds?: ReadonlySet<string>
  highlightedHoleIds?: ReadonlySet<string>
  /** Mức logic từ trace bài học/provider đang chạy; null = không chạy, không vẽ tín hiệu. */
  traceLevel?: 'HIGH' | 'LOW' | null
  /** LED đang sáng theo state mô phỏng (không phải phép đo). */
  segmentBits?: readonly number[]; litPartIds?: ReadonlySet<string>
  /** Nhãn tín hiệu theo từng dây từ provider trace (ưu tiên hơn traceLevel). */
  wireSignals?: ReadonlyMap<string, WireSignalLabel>
  wirePreview?: { endpoint: string; lineRef: RefObject<SVGLineElement | null>; contactFace?: J5ContactFace }
  onChooseEndpoint: (endpoint: CircuitEndpointV2) => void
  onActivateEndpoint: (event: MouseEvent<SVGElement>, endpoint: CircuitEndpointV2) => void
  onStartEndpointDrag: (event: PointerEvent<SVGElement>, endpoint: CircuitEndpointV2) => void
  onMoveEndpointDrag: (event: PointerEvent<SVGSVGElement>) => void
  onFinishEndpointDrag: (event: PointerEvent<SVGSVGElement>) => void
  onCancelEndpointDrag: () => void
  onSelectWire: (wireId: string) => void
  onInspectUnroutedWire?: (wireId: string) => void
  onSelectPart: (partId: string, extend?: boolean) => void
  onSelectParts?: (partIds: string[]) => void
  onFocusHole?: (holeId: string) => void
  adjustWirePath?: boolean
  wireLayout?: FreestyleWireLayout
  onWireBendChange?: (wireId: string, bend: WireBend | null) => void
}

function selectByKeyboard(event: KeyboardEvent<SVGElement>, select: () => void) {
  if (event.key !== 'Enter' && event.key !== ' ') return
  event.preventDefault()
  select()
}

function navigateHoleByKeyboard(event: KeyboardEvent<SVGCircleElement>, holeId: string, visibleHoleIds: ReadonlySet<string>, select: () => void, spec?: BreadboardSpec) {
  let nextId = adjacentBreadboardHole(holeId, event.key, spec)
  while (nextId && !visibleHoleIds.has(nextId)) nextId = adjacentBreadboardHole(nextId, event.key, spec)
  if (nextId) {
    const next = event.currentTarget.ownerSVGElement?.querySelector<SVGCircleElement>(`.diagram-hole-hit-target[data-circuit-endpoint="${CSS.escape(nextId)}"]`)
    if (next) {
      event.preventDefault()
      next.focus()
      return
    }
  }
  selectByKeyboard(event, select)
}

const resistorDigitColors = ['#211e1c', '#664026', '#c52f28', '#d96324', '#d0a120', '#45823b', '#2e6397', '#82469a', '#72757c', '#f7f3ec']

function resistorValueBands(ohms: number | undefined): string[] {
  if (!ohms || !Number.isFinite(ohms) || ohms <= 0) return []
  const digits = Number(ohms.toPrecision(2)) === ohms ? 2 : 3
  if (Number(ohms.toPrecision(digits)) !== ohms) return []
  const [mantissa, exponent] = ohms.toExponential(digits - 1).split('e')
  const power = Number(exponent) - digits + 1
  const multiplier = power === -2 ? '#a4a5aa' : power === -1 ? '#a77c2d' : resistorDigitColors[power]
  return multiplier ? [...mantissa.replace('.', '').split('').map(digit => resistorDigitColors[Number(digit)]), multiplier] : []
}

/** Parts whose top view is too small to recognise at the breadboard's scale. Centred on their legs. */
const smallPartArt: Partial<Record<string, ReactNode>> = {
  potentiometer: <><rect x="-24" y="-20" width="48" height="40" rx="5" fill="#2b6cb0" stroke="#173f69" /><circle r="14" fill="#e8ecee" stroke="#73818a" strokeWidth="2" /><path d="M0 0V-12" stroke="#1f2a2e" strokeWidth="3.5" strokeLinecap="round" /></>,
  ldr: <><circle r="16" fill="#e7c9a0" stroke="#8a5a2b" strokeWidth="2" /><path d="M-9 -7H7q4 0 4 3.5T7 0H-7q-4 0-4 3.5T-7 7H9" fill="none" stroke="#b2452f" strokeWidth="2.4" strokeLinecap="round" /></>,
  mosfet: <><rect x="-22" y="-22" width="44" height="12" rx="2" fill="#aeb8bd" stroke="#6d797f" /><circle cy="-16" r="3" fill="#f7f7f2" stroke="#6d797f" /><rect x="-22" y="-12" width="44" height="24" rx="3" fill="#1f2a2e" /><path d="M-13 12V8M0 12V8M13 12V8" stroke="#aeb8bd" strokeWidth="3" /></>,
}

/** Pin names along the body edge next to each leg. */
function PinNames({ part }: { part: DiagramPart }) {
  return part.pins.map(pin => {
    const x = pin.x - part.center.x, up = pin.y < part.center.y
    return <text key={pin.key} className="diagram-module-pin" transform={`translate(${x + 3} ${(up ? -1 : 1) * (part.height / 2 - 4)}) rotate(-90)`}
      textAnchor={up ? 'end' : 'start'}>{pin.label.split(' ')[0]}</text>
  })
}

/** Segments a to g, drawn upright around the centre. */
const segmentPaths = ['M-9 -21H9', 'M12 -18V-3', 'M12 3V18', 'M-9 21H9', 'M-12 3V18', 'M-12 -18V-3', 'M-9 0H9']

/** Pins e and d share the bottom edge, so they give the reading direction of the digit. */
function sevenSegmentBox(part: DiagramPart) {
  const e = part.pins.find(item => item.pinId === 'e'), d = part.pins.find(item => item.pinId === 'd')
  if (!e || !d) return
  const rotation = Math.atan2(d.y - e.y, d.x - e.x) * 180 / Math.PI, turned = Math.abs(Math.sin(rotation * Math.PI / 180)) > .5
  return { rotation, width: turned ? part.height : part.width, height: turned ? part.width : part.height }
}

function PartBody({ part, movement, selected, lit = false, crowded = false, segmentBits, selectedEndpointId, onSelect, onChoosePin, onActivateEndpoint, onStartEndpointDrag, onPreview, pinInspectionHandlers, onPreviewUnconnected, hitAreas, hitPrefix }: { part: DiagramPart; movement: ReturnType<typeof useBreadboardMove>; selected: boolean; lit?: boolean; crowded?: boolean; segmentBits?: readonly number[]; selectedEndpointId: string | null; onSelect: (extend?: boolean) => void; onChoosePin: (pin: DiagramPin) => void; onActivateEndpoint: Props['onActivateEndpoint']; onStartEndpointDrag: Props['onStartEndpointDrag']; onPreview?: (source: 'pointer' | 'focus' | 'select', active: boolean) => void; pinInspectionHandlers?: (key: string) => PinInspectionHandlers; onPreviewUnconnected: (source: 'pointer' | 'focus', pad?: DiagramUnconnectedPad) => void; hitAreas: ReadonlyMap<string,PinHitArea>; hitPrefix: string }) {
  const lastPin = part.pins[part.pins.length - 1]
  const pinSpan = lastPin && part.pins.length > 1 ? Math.hypot(lastPin.x - part.pins[0].x, lastPin.y - part.pins[0].y) : 0
  const kitPads = part.unconnectedPads && [...part.pins, ...part.unconnectedPads]
  // Half-turned parts keep readable text.
  const upright = Math.abs(Math.abs(part.rotation) - 180) < 1 ? 'rotate(180)' : undefined
  const displayBox = part.type.startsWith('seven-segment') && part.mount === 'breadboard' ? sevenSegmentBox(part) : undefined
  const hitRadii = useMemo(() => {
    const pads = [...part.pins, ...(part.unconnectedPads ?? [])]
    return new Map(pads.map(pad => {
      const radius = pads.reduce((limit, other) => {
        const gap = Math.hypot(pad.x - other.x, pad.y - other.y)
        return gap > 0.001 ? Math.min(limit, gap * 0.49) : limit
      }, 11)
      return [pad, radius]
    }))
  }, [part.pins, part.unconnectedPads])
  return <g transform={movement.shift(part.id)} data-diagram-part={part.id} data-mount={part.mount} className={`breadboard-diagram-part breadboard-diagram-part-${part.type} diagram-part-${part.mount} ${selected ? 'is-selected' : ''} ${lit ? 'is-lit' : ''}`}>
    {kitPads?.map(pad => <line key={pad.physicalPad} className="diagram-component-lead" x1={pad.x} x2={pad.x} y1={pad.y}
      y2={part.center.y + (pad.y < part.center.y ? -1 : 1) * part.height / 2} aria-hidden="true" pointerEvents="none" />)}
    <g className="diagram-part-body-control" {...movement.body(part)} role="button" tabIndex={0} aria-pressed={selected} aria-label={`${part.label}${part.type === 'button' ? ' SW' : ''}${part.value ? ` ${part.value}` : ''} · ${part.id}`}
      onPointerEnter={onPreview && (event => { if (event.pointerType !== 'touch' && !event.buttons) onPreview('pointer', true) })}
      onPointerMove={onPreview && (event => { if (event.pointerType !== 'touch' && !event.buttons && (event.movementX || event.movementY)) onPreview('pointer', true) })}
      onPointerLeave={onPreview && (() => onPreview('pointer', false))}
      onFocus={onPreview && (() => onPreview('focus', true))} onBlur={onPreview && (() => onPreview('focus', false))}
      onClick={event => { onPreview?.('select', false); onSelect(event.shiftKey) }}
      onKeyDown={event => selectByKeyboard(event, () => { onPreview?.('select', false); onSelect(event.shiftKey) })}
      transform={`translate(${part.center.x} ${part.center.y}) rotate(${displayBox?.rotation ?? part.rotation})`}>
    {displayBox ? <g aria-hidden="true" className="diagram-seven-segment">
      <rect x={-displayBox.width / 2} y={-displayBox.height / 2} width={displayBox.width} height={displayBox.height} rx="5" />
      <g transform={`scale(${displayBox.height / 62})`}>
        {segmentPaths.map((d, index) => <path key={index} d={d} data-lit={Boolean(segmentBits?.[index])} />)}
        <circle cx="17" cy="21" r="2.6" />
      </g>
    </g> : part.type === 'button' ? <g>
      <path className="diagram-component-lead" d={`M${-pinSpan / 2} 0H${-part.width / 2} M${part.width / 2} 0H${pinSpan / 2}`} />
      <rect className="diagram-button-body" x={-part.width / 2 + 6} y={-part.height / 2} width={part.width - 12} height={part.height} rx="9" />
      <circle className="diagram-button-cap" cx="0" cy="-2" r="14" />
      <text className="diagram-button-mark" x="0" y="3" textAnchor="middle">SW</text>
    </g> : part.type === 'resistor' ? <g>
      <path className="diagram-component-lead" d={`M${-pinSpan / 2} 0H${-part.width / 2} M${part.width / 2} 0H${pinSpan / 2}`} />
      <rect className="diagram-resistor-body" x={-part.width / 2} y={-part.height / 2 + 3} width={part.width} height={part.height - 6} rx="8" />
      {resistorValueBands(part.resistance).map((color, index) => <path key={index} className="diagram-resistor-band"
        d={`M${part.width * (-0.3 + index * 0.2)} ${-part.height / 2 + 4}v${part.height - 8}`}
        stroke={color} aria-hidden="true" />)}
      {!crowded && <text className="diagram-component-value" x="0" y={-part.height / 2 - 7} textAnchor="middle" transform={upright}>{part.resistance && part.resistance >= 1000 && !/[a-z]/i.test((part.value ?? '').replace('Ω', '')) ? `${part.resistance / 1000} kΩ` : part.value || part.id}</text>}
    </g> : part.mount === 'breadboard' && smallPartArt[part.type] ? <g aria-hidden="true" className="diagram-small-part">{smallPartArt[part.type]}</g> : part.type === 'led' ? <g>
      <path className="diagram-component-lead" d={`M${-pinSpan / 2} 0h${(pinSpan - 22) / 2} M${22 / 2} 0h${(pinSpan - 22) / 2}`} />
      <circle className="diagram-led-body" cx="0" cy="0" r="13" />
      <path className="diagram-led-cap" d="M-10 1q10 13 20 0v-3q-10-12-20 0z" />
      <text className="diagram-component-value" x="0" y="-20" textAnchor="middle" transform={upright}>LED</text>
    </g> : part.type === 'tb6612' && part.mount === 'breadboard' ? <g aria-hidden="true" className="diagram-module">
      <rect x={-part.width / 2} y={-part.height / 2} width={part.width} height={part.height} rx="5" />
      <rect className="diagram-module-chip" x="6" y="-15" width="50" height="30" rx="3" /><text x="31" y="4" textAnchor="middle">TB6612</text>
      <PinNames part={part} />
    </g> : part.type === 'ultrasonic' && part.width > 200 ? <g aria-hidden="true" className="diagram-module diagram-sonar">
      <rect x={-part.width / 2} y={-part.height / 2} width={part.width} height={part.height} rx="8" />
      {[-62, 62].map(x => <g key={x} transform={`translate(${x} ${part.pins[0].y < part.center.y ? 8 : -8})`}><circle r="35" /><circle className="diagram-sonar-mesh" r="26" /></g>)}
      <text x="0" y="8" textAnchor="middle">HC-SR04</text>
      <PinNames part={part} />
    </g> : isDhtPart(part.type) ? <g aria-hidden="true">
      <rect x={-part.width / 2} y="-26" width={part.width} height="52" rx="7" fill={part.type === 'dht11' ? '#096997' : '#d2d9d7'} stroke="#2c484e"/>
      {Array.from({length:12}, (_,i) => <rect key={i} x={-21 + (i % 4) * 12} y={-19 + Math.floor(i / 4) * 8} width="7" height="4" rx="1" fill="#1e3a45"/>)}
      <text x="0" y="19" textAnchor="middle" fontSize="11" fill={part.type === 'dht11' ? '#fff' : '#1e3a45'}>{part.type === 'dht11' ? 'DHT11' : 'DHT22'}</text>
    </g> : part.type === 'keypad-4x4' ? <g aria-hidden="true">
      <rect x={-part.width / 2} y="-30" width={part.width} height="60" rx="6" fill="#263841"/>
      {keypadKeys.map((key, index) => <g key={key} transform={`translate(${-32 + index % 4 * 16},${-22 + Math.floor(index / 4) * 12})`}><rect width="13" height="9" rx="2" fill="#f6eee0"/><text x="6.5" y="7" fill="#1e3a45" textAnchor="middle" fontSize="7">{key}</text></g>)}
    </g> : part.type === 'seven-segment' || part.type === 'seven-segment-anode' ? <g aria-hidden="true">
      <rect x={kitPads ? -part.width / 2 : -24} y={kitPads ? -part.height / 2 : -25} width={kitPads ? part.width : 48} height={kitPads ? part.height : 50} rx="4" fill="#23323a"/>
      <g transform={kitPads ? 'scale(2)' : undefined}>
        <path d="M-10 -16H7M9 -13V-3M9 3V13M-10 16H7M-12 3V13M-12 -13V-3M-10 0H7" fill="none" stroke="#e9867f" strokeWidth="3" strokeLinecap="round" opacity=".73"/>
        <circle cx="16" cy="16" r="2" fill="#e9867f"/>
      </g>
    </g> : <><title>{part.label}{part.value ? ' · '+part.value : ''} · Hình tham chiếu</title><WorkspacePartArtwork part={part} /></>}
    </g>
    {part.pins.map(pin => {
      const area=hitAreas.get(pin.key), clip=hitPrefix+'-placed-'+Array.from(pin.key,c=>c.codePointAt(0)?.toString(36)).join('-')
      return <g key={pin.key} className="diagram-part-pin-cell">
      {area?.points && <clipPath id={clip}><polygon points={area.points}/></clipPath>}
      <circle className="diagram-part-pin-visible" cx={pin.x} cy={pin.y} r={Math.min(6.5, hitRadii.get(pin) ?? 11)} aria-hidden="true" />
      <circle className={`diagram-part-pin ${selectedEndpointId === pin.key ? 'is-selected' : ''}`} cx={pin.x} cy={pin.y} r={area?.radius ?? hitRadii.get(pin)} clipPath={area?.points ? 'url(#'+clip+')' : undefined} style={{ pointerEvents: 'fill' }}
        data-hit-assist={area ? 'nearest' : undefined} data-diagram-endpoint={pin.key} data-circuit-endpoint={pin.key} aria-label={`${part.id} ${pin.label}${pin.holeId ? `, lỗ ${pin.holeId}` : ', đầu nối trên bàn'}${pin.physicalPad ? ` · chân ${pin.physicalPad}` : ''}`}
        role="button" tabIndex={0} {...pinInspectionHandlers?.(pin.key)} onClick={event => onActivateEndpoint(event, { kind: 'pin', partId: pin.partId, pinId: pin.pinId })}
        onPointerDown={event => onStartEndpointDrag(event, { kind: 'pin', partId: pin.partId, pinId: pin.pinId })} onKeyDown={event => selectByKeyboard(event, () => onChoosePin(pin))} />
      {pin.physicalPad && <text x={pin.x} y={pin.y + 3} textAnchor="middle" fontSize="8" fill="#15232b" pointerEvents="none" aria-hidden="true">{pin.physicalPad}</text>}
    </g>})}
    {part.unconnectedPads?.map(pad => <g key={pad.physicalPad}>
      <circle className="diagram-part-pin" cx={pad.x} cy={pad.y} r={hitRadii.get(pad)} style={{ fill: '#e5e4e0', stroke: '#666b72', strokeDasharray: '2 2', cursor: 'help', pointerEvents: 'fill' }}
        role="button" tabIndex={0} aria-label={`Chân ${pad.physicalPad} (NC) · ${part.label}`}
        onPointerEnter={event => { if (event.pointerType !== 'touch' && !event.buttons) onPreviewUnconnected('pointer', pad) }}
        onPointerLeave={() => onPreviewUnconnected('pointer')} onFocus={() => onPreviewUnconnected('focus', pad)} onBlur={() => onPreviewUnconnected('focus')}
        onClick={event => event.currentTarget.focus()} onKeyDown={event => selectByKeyboard(event, () => onPreviewUnconnected('focus', pad))} />
      <text x={pad.x} y={pad.y + 3.5} textAnchor="middle" fontSize="9" fill="#303641" pointerEvents="none" aria-hidden="true">NC</text>
    </g>)}
  </g>
}

/** Name of a wired board pin, placed inward so it does not sit on the jumper. */
function BoardPinTag({ pin }: { pin: DiagramPin }) {
  const name = (pin.label.split(' · ').filter(text => !/^hàng/i.test(text)).at(-1) ?? pin.label).replace(/^GPIO ?/, 'IO'), width = name.length * 8 + 10
  const vertical = pin.side === 'top' || pin.side === 'bottom'
  const inward = pin.side === 'left' || pin.side === 'top' ? 1 : -1
  return <g className="diagram-pin-tag" aria-hidden="true" transform={`translate(${pin.x} ${pin.y})${vertical ? ' rotate(90)' : ''}`}>
    <rect x={inward > 0 ? 10 : -10 - width} y="-9" width={width} height="18" rx="4" />
    <text x={inward * (10 + width / 2)} y="4.5" textAnchor="middle">{name}</text>
  </g>
}

function WireLevelPill({ path, signal }: { path: string; signal: WireSignalLabel }) {
  const match = /M\s*(-?[\d.]+)[\s,]+(-?[\d.]+)/.exec(path)
  if (!match) return null
  const x = Number(match[1]) + 14
  const y = Number(match[2]) - 16
  const width = signal.text.length * 7 + 14
  return <g className={`diagram-level-pill is-${signal.tone}`} transform={`translate(${x} ${y})`} aria-hidden="true"><rect x="-4" y="-11" width={width} height="18" rx="9" /><text x={width / 2 - 4} y="2" textAnchor="middle">{signal.text}</text></g>
}

export function BreadboardDiagram({ onDropParts, initialViewportFit = false, omittedBoardPinKeys, nanoGeometryReady, j5Face, onChooseJ5Contact, onStartJ5ContactDrag, j5Geometry, wireContactFaces, doc, inspectPartBodies, boardFeatureSelection, onSelectBoardFeature, presentation, seatPreview, selectedWireId = null, selectedPartId = null, selectedPartIds, selectedEndpointId: requestedEndpointId = null, focusedEndpointId = null, hoveredPickerId, onPointerInspectPin, focusedHoleId = 'bb1:1a', showHeading = false, activeWireIds = new Set<string>(), highlightedWireIds = new Set<string>(), highlightedHoleIds, traceLevel = null, litPartIds = new Set<string>(), segmentBits, wireSignals, wirePreview, onChooseEndpoint, onActivateEndpoint, onStartEndpointDrag, onMoveEndpointDrag, onFinishEndpointDrag, onCancelEndpointDrag, onSelectWire, onInspectUnroutedWire, onSelectPart, onSelectParts, onFocusHole, adjustWirePath = false, wireLayout, onWireBendChange }: Props) {
  const [hoveredPartId, setHoveredPartId] = useState<string>()
  const [focusedPartId, setFocusedPartId] = useState<string>()
  const [hoveredUnconnected, setHoveredUnconnected] = useState<DiagramUnconnectedPad>()
  const [focusedUnconnected, setFocusedUnconnected] = useState<DiagramUnconnectedPad>()
  const unconnectedPad = hoveredUnconnected ?? focusedUnconnected
  const unconnectedPart = doc.parts.find(part => part.id === unconnectedPad?.partId)
  const partPreview = doc.parts.find(part => part.id === (hoveredPartId ?? focusedPartId))
  const selectionPart=doc.parts.find(part=>requestedEndpointId?.startsWith(part.id+':')&&part.boardProfile)
  const selectedPad=selectionPart?.boardProfile?.aliases[requestedEndpointId!.slice(selectionPart.id.length+1)]
  const selectedEndpointId=selectedPad?selectionPart!.id+':'+selectedPad:requestedEndpointId
  const selectedFeatureFace = boardFeatureSelection?.assetUrl === presentation?.model?.assetUrl
    ? boardFeatureInspectionFace(boardFeatureSelection?.feature) : undefined
  const selectedFace = boardContactInspectionFace(selectionPart, selectedEndpointId) ?? selectedFeatureFace
  const [showBottom, setShowBottom] = useState(selectedFace === 'bottom')
  const auxiliaryProfile=doc.parts.find(part=>part.type==='board')?.boardProfile
  const r8=auxiliaryProfile&&hasR8Contacts(auxiliaryProfile)?r8Target(auxiliaryProfile.boardId):undefined
  const r11=auxiliaryProfile&&hasR11Contacts(auxiliaryProfile)
  const nanoActive=hasNanoEveryR26(auxiliaryProfile?.boardId??'',auxiliaryProfile)
  const nanoContact=(id:string)=>nanoEveryR26Contact(auxiliaryProfile?.boardId,id,auxiliaryProfile)
  useEffect(() => {
    if (selectedFace) setShowBottom(selectedFace === 'bottom')
  }, [selectedEndpointId, selectedFace])
  const testPads = useMemo(() => arduinoTestPads(auxiliaryProfile?.boardId, auxiliaryProfile), [auxiliaryProfile])
  const testPadRevision = auxiliaryProfile && arduinoTestPadTarget(auxiliaryProfile.boardId)?.revision
  const r39Geometry = useAdafruitTestPadGeometry(testPads.some(pad => pad.assetGeometry) ? auxiliaryProfile?.boardId : undefined)
  const visibleTestPads = useMemo(() => new Map(testPads.filter(pad => (pad.side === 'back') === showBottom).map(pad => [pad.id, pad])), [testPads, showBottom])
  const auxEnabled=hasR6Auxiliary(auxiliaryProfile)||Boolean(r8)||nanoActive||testPads.length>0
  const [zoom, setZoom] = useState(1)
  const [fit, setFit] = useState(() => typeof window !== 'undefined' && ((initialViewportFit && window.matchMedia?.('(min-width: 901px)').matches) || (window.matchMedia?.('(max-width: 767px)').matches && doc.breadboards.length > 0)))
  const [guidedFitHeight, setGuidedFitHeight] = useState<number>()
  const [explicitZoom, setExplicitZoom] = useState(false)
  const [hoveredPin, setHoveredPin] = useState<string | null>(null)
  const pointerMotion = useInspectionPointerMotion()
  const [focusedPin, setFocusedPin] = useState<string | null>(null)
  const pinDescriptionId = useId()
  const [previewHidden, setPreviewHidden] = useState(false)
  const [featurePreviewActive, setFeaturePreviewActive] = useState(false)
  const pinInspectionHandlers = (key: string): PinInspectionHandlers => ({
    'aria-describedby': indicatedInfo && key === indicatedKey ? pinDescriptionId : undefined,
    onPointerEnter: event => { if (event.pointerType !== 'touch' && !event.buttons) { setPreviewHidden(false); setFeaturePreviewActive(false); setHoveredPin(key) } },
    onPointerMove: event => {
      // Touch belongs to the wire gesture. A stationary pointer must not replace keyboard focus.
      if (event.pointerType === 'touch' || event.buttons || !pointerMotion.current?.moved) return
      onPointerInspectPin?.()
      setPreviewHidden(false)
      setFeaturePreviewActive(false)
      setFocusedPin(null)
      setHoveredPin(key)
    },
    onPointerLeave: () => setHoveredPin(null),
    onFocus: () => { setPreviewHidden(false); setFeaturePreviewActive(false); setHoveredPin(null); setFocusedPin(key) },
    onKeyDownCapture: () => { setHoveredPin(null); setFocusedPin(key) },
    onBlur: () => setFocusedPin(null),
  })
  const [inspectedFeatures,setInspectedFeatures]=useState<BoardInspectionFeature[]>([])
  const [chosenFeature,setChosenFeature]=useState('')
  const [boardInspection, setBoardInspection] = useState<BoardArtInspection>()
  const [inspectionAttempt, setInspectionAttempt] = useState(0)
  const [cadSearch, setCadSearch] = useState('')
  const cadPicker = useRef<HTMLSelectElement>(null)
  const cadPickerSummary = useRef<HTMLElement>(null)
  const cadSelectionStatusId = useId()
  const featureAsset = presentation?.model?.assetUrl
  const currentInspection = boardInspection && boardInspection.assetUrl === featureAsset && boardInspection.boardId === presentation?.topView?.id ? boardInspection : undefined
  const catalogFeatures = currentInspection?.features
  const hasBottomFeatures = currentInspection?.hasBottomFeatures
  const matchingFeatures = useMemo(() => findBoardInspectionFeatures(catalogFeatures ?? [], cadSearch), [catalogFeatures, cadSearch])
  const catalogOptions = useMemo(() => matchingFeatures.map(feature => <option key={feature.id} value={feature.id}>
    {feature.designator && !feature.name.includes(feature.designator) ? `${feature.designator} · ` : ''}{feature.name}
  </option>), [matchingFeatures])
  const savedFeature = boardFeatureSelection?.assetUrl === featureAsset ? boardFeatureSelection?.feature : undefined
  const pinnedFeature = savedFeature && (boardFeatureById(catalogFeatures ?? [], savedFeature.id) ?? savedFeature)
  const retainedFeature = pinnedFeature && !matchingFeatures.some(feature => feature.id === pinnedFeature.id) ? pinnedFeature : undefined
  const shownFeatures = inspectedFeatures.length ? inspectedFeatures : pinnedFeature ? [pinnedFeature] : []
  const shownFeature = shownFeatures.length === 1 ? shownFeatures[0] : shownFeatures.find(feature => feature.id === chosenFeature)
  function pinFeature(feature: BoardFeature) {
    setFeaturePreviewActive(false)
    setPreviewHidden(false)
    if (featureAsset && onSelectBoardFeature) {
      onSelectBoardFeature({ assetUrl: featureAsset, feature })
      setInspectedFeatures([])
      setChosenFeature('')
    } else setChosenFeature(feature.id)
  }
  function closeFeatureInspection() {
    setFeaturePreviewActive(false)
    setInspectedFeatures([])
    setChosenFeature('')
    onSelectBoardFeature?.(null)
  }
  const inspectFeatures=(features:BoardInspectionFeature[],pinned?:boolean,targetId?:string)=>{
    setFeaturePreviewActive(Boolean(features.length && !pinned))
    if (features.length) setPreviewHidden(false)
    // SVG pointer-leave and blur fire while moving into the adjacent inspector.
    // Keep that inspector stable until another feature, Close, or a document change.
    if (!features.length) {
      if (pinnedFeature) { setInspectedFeatures([]); setChosenFeature('') }
      return
    }
    const preferredId = resolveBoardInspectionPreference(features, targetId).preferredId
    const chosen = preferredId ?? (features.length === 1 ? features[0].id : '')
    if(pinned && chosen && featureAsset && onSelectBoardFeature) {
      pinFeature(features.find(feature => feature.id === chosen)!)
      if (features.length > 1) { setInspectedFeatures(features); setChosenFeature(chosen) }
      return
    }
    setChosenFeature(chosen)
    setInspectedFeatures(previous=>previous.length===features.length&&previous.every((feature,index)=>feature.id===features[index].id)?previous:features)
  }
  useEffect(()=>{setInspectedFeatures([]);setChosenFeature('');setFeaturePreviewActive(false);setPreviewHidden(false)},[doc,presentation?.id,presentation?.topView?.assetSha256])
  useEffect(() => { setCadSearch('') }, [featureAsset])
  const [bends, setBends] = useState<ReadonlyMap<CircuitDocV2['wires'][number], { x: number; y: number }>>(new Map())
  const dragBend = useRef<{ wireId: string; point: WireBend } | null>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const svgRef = useRef<SVGSVGElement>(null)
  const touchTarget = useRef<DiagramTouchTarget | null>(null)
  const boardArtTouchInspection = useRef<BoardArtTouchInspection>(null)
  const rangeStart = useRef<DOMPoint | null>(null)
  const [range, setRange] = useState<{x:number;y:number;width:number;height:number}>()
  const zoomAnchor = useRef<{ x: number; y: number; offsetX: number; offsetY: number } | null>(null)
  const diagram = useMemo(() => buildBreadboardDiagram(doc, presentation, seatPreview, { wireLayout, wireContactFaces, j5Geometry, nanoBottomVisible: nanoGeometryReady && showBottom }),
    [doc, presentation, seatPreview, wireLayout, wireContactFaces, j5Geometry, nanoGeometryReady, showBottom])
  const movement = useBreadboardMove(doc,diagram,onDropParts,selectedPartIds)
  const visibleHoles = useMemo(() => diagram.holes.filter(hole => !hole.covered), [diagram.holes])
  const visibleHoleIds = useMemo(() => new Set(visibleHoles.map(hole => hole.id)), [visibleHoles])
  const keyboardHoleId = visibleHoleIds.has(focusedHoleId) ? focusedHoleId : visibleHoles[0]?.id
  const contentTop = useMemo(() => {
    // Jumpers that pass above the board still belong in the picture.
    const wireTop = Math.min(0, ...diagram.wires.flatMap(wire => wire.points.map(point => point.y - 8)))
    if (!inspectPartBodies || doc.breadboards.length || doc.parts.some(part => part.type === 'board') || !diagram.parts.length) return Math.floor(wireTop)
    let top = diagram.height
    for (const part of diagram.parts) {
      top = Math.min(top, part.center.y - part.height / 2)
      for (const pin of part.pins) top = Math.min(top, pin.y)
      for (const pad of part.unconnectedPads ?? []) top = Math.min(top, pad.y)
    }
    for (const wire of diagram.wires) for (const point of wire.points) top = Math.min(top, point.y)
    return Math.max(0, Math.floor(top - 32))
  }, [inspectPartBodies, doc.breadboards.length, doc.parts, diagram])
  const contentLeft = useMemo(() => Math.floor(Math.min(0, ...diagram.wires.flatMap(wire => wire.points.map(point => point.x - 8)))), [diagram.wires])
  const pinClipPrefix = useId()
  const topAuxiliaryPinIds = useMemo(() => {
    if (!hasBottomFeatures || !presentation || !catalogFeatures) return new Set<string>()
    const topFootprints = new Set(catalogFeatures.filter(feature => boardFeatureInspectionFace(feature) === 'top').map(feature => feature.designator))
    return new Set(getBenchBoardProfile(presentation.id, auxiliaryProfile)?.pins
      .filter(pin => pin.auxiliary && pin.header && topFootprints.has(pin.header)).map(pin => pin.id))
  }, [hasBottomFeatures, presentation?.id, auxiliaryProfile, catalogFeatures])
  const roundBoardPins = useMemo(() => diagram.boardPins.filter(pin => {
    if (omittedBoardPinKeys?.has(pin.key)) return false
    if (/^aux-r3[89]-/.test(pin.pinId) || (showBottom && topAuxiliaryPinIds.has(pin.pinId))) return false
    if (nanoEveryR26Contact(auxiliaryProfile?.boardId, pin.pinId, auxiliaryProfile)) return false
    if (r11 && auxiliaryProfile && r11Contact(auxiliaryProfile.boardId, pin.pinId)) return showBottom
    const contact = auxiliaryProfile && r8Contact(auxiliaryProfile.boardId, pin.pinId)
    return contact ? (contact.side === 'back') === showBottom : !bottomContact(pin.pinId) || showBottom
  }), [diagram.boardPins, auxiliaryProfile, r11, showBottom, topAuxiliaryPinIds, omittedBoardPinKeys])
  const pinHitClips = useMemo(() => new Map(roundBoardPins.flatMap((pin, index) => {
    const points = boardPinHitClip(pin, roundBoardPins)
    return points ? [[pin.key, { id: `${pinClipPrefix}-pin-${index}`, points }] as const] : []
  })), [roundBoardPins, pinClipPrefix])
  const [pinScale,setPinScale]=useState(.65)
  useLayoutEffect(() => {
    const svg=svgRef.current
    if (!svg) return
    const desk=initialViewportFit ? svg.closest('.builder-main') : null
    const actions=desk?.closest('.builder-content')?.querySelector('.builder-step-actions')
    const measure=() => {
      if (fit && desk && window.matchMedia?.('(min-width: 901px)').matches && svg.getClientRects().length) {
        const bounds=svg.getBoundingClientRect()
        const footer=actions?.getBoundingClientRect()
        const bottom=Math.min(window.innerHeight,desk.getBoundingClientRect().bottom,
          footer && footer.height && footer.top>bounds.top+120 ? footer.top : window.innerHeight)
        const available=Math.max(140,Math.floor(bottom-bounds.top-12))
        setGuidedFitHeight(current=>current===available ? current : available)
      } else if (desk) setGuidedFitHeight(undefined)
      const m=svg.getScreenCTM(), cssScale=m?Math.hypot(m.a,m.b):0
      if (cssScale>.01) setPinScale(current=>Math.abs(current-cssScale)<.001 ? current : cssScale)
    }
    measure()
    const resize=new ResizeObserver(measure)
    resize.observe(svg)
    if (desk) resize.observe(desk)
    if (actions) resize.observe(actions)
    if (desk) window.addEventListener('resize',measure)
    return () => {resize.disconnect();if (desk) window.removeEventListener('resize',measure)}
  },[zoom,fit,initialViewportFit,diagram.width,diagram.height,contentTop])
  // On a phone the whole drawing is too small to tap, so one press shows the breadboard at reading size.
  const zoomToParts=() => {
    const scroll=scrollRef.current
    setFit(false);setExplicitZoom(true);setZoom(1)
    requestAnimationFrame(() => scroll?.querySelector('.diagram-breadboard')?.scrollIntoView({block:'nearest',inline:'start'}))
  }
  const partHitAreas=useMemo(() => {
    const pins=diagram.parts.flatMap(part=>part.pins)
    const occupied=new Set(pins.flatMap(pin=>pin.holeId?[pin.holeId]:[]))
    const boundary=[
      ...roundBoardPins,
      // Leave a grip between enlarged contact zones (particularly a two-pin LED).
      // Never move the pin or take away its center.
      ...diagram.parts.flatMap(part => {
        if (!onDropParts || part.mount !== 'breadboard') return []
        // An odd pin count can put a real terminal at the exact body center.
        // In that case reserve a grip alongside that contact instead of covering it.
        const angle = part.rotation * Math.PI / 180
        const grips = [0, .32, -.32].map(f => ({
          key:'grip:'+part.id+':'+f, x:part.center.x+f*part.width*Math.cos(angle),
          y:part.center.y+f*part.width*Math.sin(angle),
        })).filter(g => part.pins.every(p => Math.hypot(p.x-g.x,p.y-g.y) > 10))
        return grips[0]?.x === part.center.x && grips[0]?.y === part.center.y ? [grips[0]] : grips
      }),
      ...diagram.boardPins.filter(pin=>visibleTestPads.has(pin.pinId)),
      ...visibleHoles.filter(hole=>!occupied.has(hole.id)).map(hole=>({key:hole.id,x:hole.x,y:hole.y})),
      ...diagram.parts.flatMap(part=>(part.unconnectedPads??[]).map((p,i)=>({key:part.id+':NC:'+i,x:p.x,y:p.y}))),
    ]
    return buildPinHitAreas(pins,boundary,Math.max(10,Math.min(64,13/pinScale)))
  },[diagram.parts,diagram.boardPins,roundBoardPins,visibleTestPads,visibleHoles,pinScale,Boolean(onDropParts)])
  const touchPins = useMemo(() => new Map([...roundBoardPins, ...diagram.boardPins.filter(pin => visibleTestPads.has(pin.pinId)),
    ...diagram.parts.flatMap(part => part.pins)].map(pin => [pin.key, pin])), [roundBoardPins, diagram.boardPins, diagram.parts, visibleTestPads])
  const touchPinSelector = '.diagram-board-pin-hit-target, [data-arduino-test-pad-r38], [data-adafruit-test-pad-r39], .diagram-part-pin[data-circuit-endpoint]'
  const touchPinAt = (element: EventTarget | null) => {
    if (!(element instanceof Element)) return undefined
    const target = element.closest(touchPinSelector)
    if (!target || !svgRef.current?.contains(target)) return undefined
    return touchPins.get(target.getAttribute('data-circuit-endpoint') ?? '')
  }
  const touchBodyAt = (target: EventTarget | null) => target instanceof Element
    ? target.closest<SVGGElement>('.diagram-part-body-control') : null
  const startTouchInspection = (event: PointerEvent<SVGSVGElement>) => {
    movement.resetClick()
    onPointerInspectPin?.()
    touchTarget.current = null
    if (event.pointerType !== 'touch' || !event.isPrimary) return
    // Chrome may snap a touch to a neighboring button. The raw pointer point still identifies the contact.
    const rawTarget = document.elementFromPoint(event.clientX, event.clientY)
    const pin = touchPinAt(rawTarget)
    if (!pin) {
      const feature = onSelectBoardFeature ? rawTarget?.closest<SVGRectElement>('[data-board-feature-2d]') : null
      const matrix = feature?.getScreenCTM()
      if (feature && matrix && event.currentTarget.contains(feature)) {
        const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse())
        touchTarget.current = { kind: 'board-feature', element: feature, point }
        if (event.target !== feature) event.stopPropagation()
        return
      }
      const body = inspectPartBodies ? touchBodyAt(rawTarget) : null
      if (body && event.currentTarget.contains(body)) {
        touchTarget.current = { kind: 'part', element: body }
        if (touchBodyAt(event.target) !== body) event.stopPropagation()
      }
      return
    }
    touchTarget.current = { kind: 'pin', key: pin.key }
    if (touchPinAt(event.target)?.key === pin.key) return
    event.stopPropagation()
    if (pin.partId !== board?.id || !pin.holeId) onStartEndpointDrag(event, { kind: 'pin', partId: pin.partId, pinId: pin.pinId })
  }
  const activateTouchInspection = (event: MouseEvent<SVGSVGElement>) => {
    const target = touchTarget.current
    touchTarget.current = null
    if (event.detail && movement.skipClick()) { event.preventDefault(); event.stopPropagation(); return }
    if (!target || event.detail === 0) return
    if (target.kind === 'board-feature') {
      if (event.currentTarget.contains(target.element) && boardArtTouchInspection.current) {
        // A synthesized click may move even when Chrome leaves the target unchanged.
        event.stopPropagation()
        boardArtTouchInspection.current(target.element, target.point)
      }
      return
    }
    if (target.kind === 'part') {
      const body = target.element
      if (!event.currentTarget.contains(body) || touchBodyAt(event.target) === body) return
      const partId = body.closest('[data-diagram-part]')?.getAttribute('data-diagram-part')
      if (partId) {
        event.stopPropagation()
        body.focus({ preventScroll: true })
        setHoveredPartId(undefined)
        setFocusedPartId(undefined)
        onSelectPart(partId)
      }
      return
    }
    const touchedKey = target.key
    const pin = touchPins.get(touchedKey)
    if (!pin) return
    // The same retargeted tap can focus its neighbor before click is dispatched.
    svgRef.current?.querySelector<SVGElement>(`:is(${touchPinSelector})[data-circuit-endpoint="${CSS.escape(touchedKey)}"]`)?.focus({ preventScroll: true })
    if (touchPinAt(event.target)?.key === touchedKey) return
    event.stopPropagation()
    onActivateEndpoint(event, { kind: 'pin', partId: pin.partId, pinId: pin.pinId })
  }
  const j5PreviewSource = (() => {
    if(!wirePreview||!presentation?.topView||!presentation.model||!j5Geometry)return undefined
    const part=doc.parts.find(part=>part.type==='board'),profile=part?.boardProfile
    const state=getJ5R21GeometryState(j5Geometry.geometry)
    if(!part||!profile||boardProfileIssue(profile)||!hasJ5R21(profile.boardId,profile)
      ||doc.parts.filter(candidate=>candidate.id===part.id).length!==1
      ||!wirePreview.endpoint.startsWith(part.id+':')||j5Geometry.partId!==part.id
      ||j5Geometry.boardId!==profile.boardId||presentation.model.id!==profile.boardId
      ||j5Geometry.assetUrl!==presentation.model.assetUrl||state?.state!=='ready'||state.boardId!==profile.boardId)return undefined
    return j5TopContactPoint(presentation.topView,j5Geometry.assetUrl,diagram.board,diagram.boardRotation,wirePreview.endpoint.slice(part.id.length+1),wirePreview.contactFace)
  })()
  const previewSource = wirePreview && (diagram.holes.find(hole => hole.id === wirePreview.endpoint)
    ?? diagram.boardPins.find(pin => pin.key === wirePreview.endpoint)
    ?? diagram.parts.flatMap(part => part.pins).find(pin => pin.key === wirePreview.endpoint)
    ?? j5PreviewSource)
  const pointInDiagram = (event: PointerEvent<SVGSVGElement>) => {
    const matrix=event.currentTarget.getScreenCTM()
    return matrix ? new DOMPoint(event.clientX,event.clientY).matrixTransform(matrix.inverse()) : null
  }
  const rectangle = (start: DOMPoint, end: DOMPoint) => ({x:Math.min(start.x,end.x),y:Math.min(start.y,end.y),width:Math.abs(end.x-start.x),height:Math.abs(end.y-start.y)})
  const startRange = (event: PointerEvent<SVGSVGElement>) => {
    if (!onSelectParts || !event.shiftKey || event.pointerType!=='mouse' || event.button!==0 || (event.target instanceof Element && event.target.closest('[role="button"]'))) return
    const point=pointInDiagram(event)
    if (!point) return
    event.preventDefault()
    rangeStart.current=point
    event.currentTarget.setPointerCapture(event.pointerId)
    setRange(rectangle(point,point))
  }
  const moveRange = (event: PointerEvent<SVGSVGElement>) => {
    if (movement.move(event)) return
    if (!rangeStart.current) { onMoveEndpointDrag(event);return }
    const end=pointInDiagram(event)
    if (end) setRange(rectangle(rangeStart.current,end))
  }
  const endRange = (event: PointerEvent<SVGSVGElement>) => {
    if (movement.finish(event)) {
      if (movement.active) { setHoveredPartId(undefined); setFocusedPartId(undefined) }
      return
    }
    const start=rangeStart.current
    if (!start) { onFinishEndpointDrag(event);return }
    rangeStart.current=null;setRange(undefined)
    const end=pointInDiagram(event)
    if (!end) return
    const box=rectangle(start,end)
    onSelectParts?.(diagram.parts.filter(({center})=>center.x>=box.x&&center.x<=box.x+box.width&&center.y>=box.y&&center.y<=box.y+box.height).map(part=>part.id))
  }
  useEffect(() => {
    const container = scrollRef.current
    if (!container) return
    const wheel = (event: WheelEvent) => {
      if (!event.deltaY || event.ctrlKey || event.metaKey || event.shiftKey) return
      const bounds = svgRef.current?.getBoundingClientRect()
      if (!bounds?.width || !bounds.height) return
      const current = bounds.width / diagram.width
      const next = event.deltaY < 0 ? Math.min(4, current * 1.16) : Math.min(current, Math.max(.25, current / 1.16))
      if (Math.abs(next - current) < 0.001) return
      event.preventDefault()
      const viewport = container.getBoundingClientRect()
      zoomAnchor.current = {
        x: (event.clientX - bounds.left) / bounds.width, y: (event.clientY - bounds.top) / bounds.height,
        offsetX: event.clientX - viewport.left, offsetY: event.clientY - viewport.top,
      }
      setFit(false)
      setExplicitZoom(true)
      setZoom(next)
    }
    container.addEventListener('wheel', wheel, { passive: false })
    return () => container.removeEventListener('wheel', wheel)
  }, [diagram.width])
  useLayoutEffect(() => {
    const anchor = zoomAnchor.current
    zoomAnchor.current = null
    if (!anchor || !scrollRef.current || !svgRef.current) return
    const box = svgRef.current.getBoundingClientRect()
    scrollRef.current.scrollTo(anchor.x * box.width - anchor.offsetX, anchor.y * box.height - anchor.offsetY)
  }, [zoom, explicitZoom, fit])
  const occupiedHoleIds = new Set(diagram.parts.flatMap(part => part.pins.flatMap(pin => pin.holeId ? [pin.holeId] : [])))
  const signalOf = (wireId: string): WireSignalLabel | null => !activeWireIds.has(wireId) ? null : wireSignals?.get(wireId) ?? (traceLevel ? { text: traceLevel, tone: traceLevel === 'HIGH' ? 'high' : 'low', flowing: traceLevel === 'HIGH' } : null)
  const choosePin = (pin: DiagramPin) => onChooseEndpoint({ kind: 'pin', partId: pin.partId, pinId: pin.pinId })
  const rowHole = (holeId: string) => onChooseEndpoint({ kind: 'hole', holeId })
  const board = doc.parts.find(part => part.type === 'board')
  const signalColors = useMemo(() => signalWireColors(doc), [doc])
  const wireTitles = new Map(doc.wires.map(wire => [wire.id, wire]))
  // Function aliases can share a sourced physical pad (e.g. input and trig).
  // Keep stable endpoint IDs, but don't let an unused alias cover a wired pin.
  const connectedPins=new Set(doc.wires.flatMap(wire=>[wire.from,wire.to].flatMap(endpoint=>endpoint.kind==='pin'?[`${endpoint.partId}:${endpoint.pinId}`]:[])))
  // A wire may name a pin by its lesson role while the board lists it by position.
  const wiredSpots=new Set(diagram.wires.flatMap(wire=>[wire.from,wire.to].map(point=>`${point.x.toFixed(1)},${point.y.toFixed(1)}`)))
  const isWired=(pin:DiagramPin)=>connectedPins.has(pin.key)||wiredSpots.has(`${pin.x.toFixed(1)},${pin.y.toFixed(1)}`)
  const pinPriority=(key:string)=>selectedEndpointId===key?2:connectedPins.has(key)?1:0
  const boardPinMarkers=diagram.boardPins.filter(pin => !omittedBoardPinKeys?.has(pin.key)).sort((a,b)=>pinPriority(a.key)-pinPriority(b.key))
  const roundPinMarkers = [...roundBoardPins].sort((a, b) => pinPriority(a.key) - pinPriority(b.key))
  // Keyboard focus wins over pointer-enter caused by scrolling/layout under a
  // stationary mouse. Real pointer movement explicitly returns to hover mode.
  const indicatedKey = hoveredPickerId ?? focusedPin ?? focusedEndpointId ?? hoveredPin ?? selectedEndpointId
  const indicatedLoosePin = inspectPartBodies && loosePartPin(doc.parts, indicatedKey)
  const indicatedPin = diagram.boardPins.find(pin => pin.key === indicatedKey)
  const indicatedBoardPart = doc.parts.find(part => part.type === 'board')
  useLayoutEffect(() => { setHoveredPin(null); setFocusedPin(null) }, [presentation?.id, presentation?.topView?.assetSha256, indicatedBoardPart?.boardProfile])
  // Lists can select underside/source-only contacts without a visible diagram marker.
  // Resolve text by stable identity; tooltip geometry still requires indicatedPin.
  const indicatedPinId = indicatedPin?.pinId ?? (indicatedBoardPart && indicatedKey?.startsWith(indicatedBoardPart.id + ':') ? indicatedKey.slice(indicatedBoardPart.id.length + 1) : undefined)
  const indicatedInfo = presentation && indicatedPinId ? getBenchBoardProfile(presentation.id,indicatedBoardPart?.boardProfile)?.pins.find(pin=>pin.id===indicatedPinId) : undefined
  const indicatedPinReason = indicatedInfo && boardPinInspectionReason(indicatedInfo)
  const indicatedTestPad = testPads.find(pad => pad.id === indicatedPinId)
  const indicatedBoardId = presentation && getBenchBoardProfile(presentation.id)?.id
  const indicatedIdentity = indicatedBoardId && indicatedInfo ? `${indicatedBoardId}:${indicatedInfo.id}` : ''
  const [pinDetails,setPinDetails] = useState<{identity:string;pin?:BoardPin;failed?:boolean}>()
  useEffect(()=>{
    const request=new AbortController()
    if(indicatedIdentity&&indicatedBoardId&&indicatedInfo&&!indicatedTestPad)void loadBoardPinDetails(indicatedBoardId,indicatedInfo.id,request.signal).then(pin=>setPinDetails({identity:indicatedIdentity,pin,failed:!pin})).catch(()=>{if(!request.signal.aborted)setPinDetails({identity:indicatedIdentity,failed:true})})
    return()=>request.abort()
  },[indicatedIdentity,indicatedBoardId,indicatedInfo?.id,indicatedTestPad])
  const scopedJ5Detail = indicatedInfo && indicatedBoardPart?.boardProfile && presentation?.model?.id === indicatedBoardPart.boardProfile.boardId && isJ5R21Pin(indicatedBoardPart.boardProfile.boardId,indicatedInfo.id,indicatedBoardPart.boardProfile)
    ? presentation.model.pins.find(pin => pin.id === indicatedInfo.id) : undefined
  const scopedNanoDetail=indicatedInfo&&nanoContact(indicatedInfo.id)?presentation?.model?.pins.find(pin=>pin.id===indicatedInfo.id):undefined
  const indicatedDetail = scopedNanoDetail ?? scopedJ5Detail ?? (pinDetails?.identity===indicatedIdentity?pinDetails?.pin:undefined)
  const pinDescription = indicatedTestPad
    ? <p>{indicatedTestPad.net ? 'Net ' + indicatedTestPad.net + ' · nối dây thụ động.' : 'Chỉ tra cứu.'}</p>
    : indicatedDetail ? <><p>{[...new Set([indicatedDetail.plainDescription, indicatedDetail.technicalRole].map(boardFeatureUsefulText))].filter(Boolean).join(' · ')}</p><p>{indicatedDetail.functions.join(' · ')}</p>{boardFeatureUsefulText(indicatedDetail.safetyNote) && <p>{boardFeatureUsefulText(indicatedDetail.safetyNote)}</p>}</>
      : <p>{pinDetails?.identity===indicatedIdentity&&pinDetails.failed?'Chưa tải được mô tả chân; định danh và dây vẫn được giữ nguyên.':'Đang tải thông tin chân theo board đã chọn…'}</p>
  const previewPin = !featurePreviewActive && Boolean(hoveredPin || focusedPin) && indicatedInfo
  const previewFeature = featurePreviewActive ? shownFeature : pinnedFeature
  const previewId = featurePreviewActive && shownFeatures.length ? shownFeature?.id ?? 'overlap' : previewPin ? indicatedKey : pinnedFeature?.id
  const editableRoute = adjustWirePath ? diagram.wires.find(wire => wire.id === selectedWireId) : undefined
  const editableWire = editableRoute ? wireTitles.get(editableRoute.id) : undefined
  const previewBendOf = (wire: CircuitDocV2['wires'][number]) => onWireBendChange
    ? (dragBend.current?.wireId === wire.id ? dragBend.current.point : undefined)
    : bends.get(wire)
  const routeHandle = editableRoute && ((editableWire && previewBendOf(editableWire))
    ?? clearRouteHandle(editableRoute.points, [...diagram.boardPins, ...diagram.parts.flatMap(part => part.pins)]))
  const resetBend = () => {
    if (editableWire && onWireBendChange) onWireBendChange(editableWire.id, null)
    else setBends(current => new Map([...current].filter(([wire]) => wire !== editableWire)))
  }
  const moveBend = (x: number, y: number, preview = false) => {
    if (!editableWire) return
    const point = { x: Math.min(diagram.width - 8, Math.max(8, x)), y: Math.min(diagram.height - 8, Math.max(contentTop + 8, y)) }
    if (onWireBendChange && !preview) { onWireBendChange(editableWire.id, point); return }
    if (onWireBendChange) dragBend.current = { wireId: editableWire.id, point }
    setBends(current => {
      const next = new Map([...current].filter(([wire]) => doc.wires.includes(wire)))
      next.set(editableWire, point)
      return next
    })
  }

  const revealPinList = (event:MouseEvent<HTMLButtonElement>) => {
    const editor=event.currentTarget.closest('.breadboard-editor')
    const details=editor?.querySelector<HTMLDetailsElement>('.breadboard-pin-details')
    if (details) details.open=true
    const target=details?.querySelector('input') ?? editor?.querySelector<HTMLButtonElement>('.breadboard-pin-picker button:not(:disabled)')
    if (target && target.getClientRects().length) {
      target.focus({preventScroll:true})
      target.scrollIntoView({block:'nearest',inline:'nearest'})
      return
    }
    setFit(false);setExplicitZoom(true);setZoom(value=>Math.max(1.6,value))
  }
  const spec = doc.breadboards[0]?.spec
  const profile = getR2cBreadboard(spec)
  const railCount = breadboardCounts(spec).railHoles
  const marks = diagram.holes.filter(hole=>hole.kind==='rail'&&hole.id.endsWith(':1'))
  return <section className="breadboard-diagram" aria-label="Mạch lắp thử nhìn từ trên xuống" onKeyDownCapture={event => {
    if (event.key !== 'Escape') return
    setPreviewHidden(true)
    if (movement.escape()) { event.preventDefault(); event.stopPropagation() }
  }}>
    {!movement.active && !previewHidden && previewId && <div className="freestyle-board-preview" data-board-inspection-preview={previewId}>
      <div aria-hidden="true" data-board-preview-copy="">
      {previewPin ? <><strong>{previewPin.label} · {previewPin.header}.{previewPin.pad}</strong><div className="freestyle-board-preview-excerpt">{pinDescription}</div>{indicatedPinReason && <p>{indicatedPinReason}</p>}</>
        : previewFeature ? <><strong>{boardFeatureDisplayName(previewFeature)}</strong><p className="freestyle-board-preview-excerpt">{boardFeatureDescription(previewFeature).split(' · ').slice(boardFeatureDisplayName(previewFeature).split(' · ').length).join(' · ')}</p></>
          : <><strong>Các vùng linh kiện chồng nhau</strong><p>{shownFeatures.map(feature => feature.name).join(' · ')}</p></>}
      <small>{previewPin ? indicatedPinReason ? 'Chân này chỉ để tra cứu.' : 'Chọn chân để bắt đầu hoặc hoàn tất nối dây.' : 'Chọn linh kiện để giữ thông tin.'} Esc để ẩn phần xem nhanh.</small>
      </div>
      <button type="button" className="freestyle-board-preview-dismiss" aria-label="Ẩn phần xem nhanh" onClick={event => {
        if (event.currentTarget === event.currentTarget.ownerDocument.activeElement) {
          const selector = previewPin && indicatedKey ? '[data-circuit-endpoint="' + CSS.escape(indicatedKey) + '"]'
            : previewFeature ? '[data-board-feature-2d="' + CSS.escape(previewFeature.id) + '"]' : undefined
          const invoker = selector ? svgRef.current?.querySelector<SVGElement>(selector) : undefined
          ;(invoker ?? scrollRef.current)?.focus({ preventScroll: true })
        }
        setPreviewHidden(true)
      }}>Ẩn</button>
    </div>}
    {nanoActive&&<><button type="button" className="freestyle-button" aria-pressed={showBottom} onClick={()=>setShowBottom(value=>!value)}>Mặt dưới Nano Every</button>{showBottom&&diagram.boardSeated&&<p role="note">Breadboard che các pad mặt dưới. Nhấc board ra để nối tại pad.</p>}</>}
    {r39Geometry.state === 'unavailable' && <p className="freestyle-note" role="status">Chưa tải được vùng đồng R39. <button type="button" className="freestyle-button" onClick={r39Geometry.retry}>Thử tải lại vùng đồng R39</button></p>}
    {testPads.length > 0 && <><button type="button" className="freestyle-button" aria-pressed={showBottom} onClick={() => setShowBottom(value => !value)}>Mặt dưới pad {testPadRevision === 'R38' ? 'Arduino R38' : 'Adafruit R39'}</button>{showBottom && <p role="note">Vùng đồng mặt dưới theo PCB nguồn. {diagram.boardSeated ? 'Nhấc board ra để xem pad đang bị breadboard che.' : ''}</p>}</>}
    {auxEnabled&&!nanoActive&&!testPads.length&&<><button type="button" className="freestyle-button" aria-pressed={showBottom} onClick={()=>setShowBottom(value=>!value)}>{r8?`Hiện ${r8.contacts.filter(c=>c.side==='back').length} tiếp điểm mặt dưới R8`:'Hiện 8 tiếp điểm mặt dưới'}{r11?' và 12 tiếp điểm R11':''}</button>{showBottom&&<p role="note">{r8?r8SourceNote+' Lớp tọa độ mặt dưới, không phải ảnh chụp; giữ nguyên chân header cũ.':'Lớp tiếp điểm mặt dưới theo tọa độ CAD v1.3; không phải ảnh chụp mặt dưới. 14 chân PTH vẫn giữ định danh. Không suy ra khả năng tiếp cận trên breadboard.'}{r11?' '+r11SourceNote:''}</p>}</>}
    {hasBottomFeatures && !auxEnabled && !j5Face && <>
      <button type="button" className="freestyle-button" aria-pressed={showBottom} onClick={() => {
        setShowBottom(value => !value)
        setInspectedFeatures([])
        setChosenFeature('')
      }}>Mặt dưới board</button>
      {showBottom && <p role="note">Viền linh kiện mặt dưới chiếu từ mô hình CAD theo tọa độ của mạch.</p>}
    </>}
    {showHeading && <header className="breadboard-diagram-header"><div><p className="breadboard-editor-eyebrow">MẠCH LẮP · CÙNG CIRCUITDOC V2</p><h3>Breadboard và dây nối</h3></div><p>Lỗ cắm, chân linh kiện và từng dây lấy từ cùng sơ đồ mạch; chọn điểm để nối hoặc xem net.</p></header>}
    <div className="freestyle-view-controls" aria-label="Thu phóng mạch 2D"><button type="button" onClick={() => { setFit(false); setExplicitZoom(true); setZoom(z => Math.max(.25, z / 1.25)) }} disabled={zoom<=.25&&!fit} aria-label="Thu nhỏ mạch 2D">−</button><span>{fit ? 'Tổng quan' : `${Math.round(zoom*100)}%`}</span><button type="button" onClick={() => { setFit(false); setExplicitZoom(true); setZoom(z => Math.min(4, z * 1.25)) }} disabled={zoom>=4&&!fit} aria-label="Phóng to mạch 2D">+</button><button type="button" onClick={() => { setZoom(1); setFit(true); setExplicitZoom(false) }}>Vừa khung 2D</button>{fit && doc.breadboards.length>0 && <button type="button" className="diagram-zoom-parts" onClick={zoomToParts}>Phóng to linh kiện</button>}{diagram.parts.length>0 && <button type="button" className="diagram-pin-by-name" onClick={revealPinList}>Chọn chân theo tên</button>}</div>
    <p className="diagram-navigation-hint sr-only">{onDropParts && 'Kéo thân linh kiện để dời, kéo từ chân để nối. '}Cuộn để thu phóng. Dùng “Chọn chân theo tên” khi các chân nằm sát nhau.</p>
    {diagram.unroutedWires.length>0 && <details className="breadboard-diagram-diagnostic">
      <summary>{diagram.unroutedWires.length} dây đã lưu, chưa vẽ đường đi 2D</summary>
      <p>Vòng cam chỉ đánh dấu hai đầu. Mạch vẫn giữ kết nối; xem 3D hoặc sơ đồ nguyên lý để kiểm tra.</p>
      {diagram.unroutedWires.map(({id})=>onInspectUnroutedWire
        ? <button key={id} type="button" className="breadboard-pin-target" onClick={()=>onInspectUnroutedWire(id)}>Xem dây {id}</button>
        : <span key={id}>{id} </span>)}
    </details>}
    <div className="freestyle-diagram-stage">
    <div ref={scrollRef} className="breadboard-diagram-scroll mm-keep-light" tabIndex={0} role="region" aria-label="Khung mạch 2D có thể cuộn và thu phóng">
      <svg ref={svgRef} onPointerDownCapture={startTouchInspection} onClickCapture={activateTouchInspection} className="breadboard-diagram-svg" data-fit={fit} style={{ '--diagram-natural-width': `${diagram.width}px`, ...(explicitZoom ? {width: `${diagram.width * zoom}px`, minWidth: 0, maxHeight:'none'} : fit && initialViewportFit ? {maxHeight:guidedFitHeight} : {}) } as CSSProperties & { '--diagram-natural-width': string }} viewBox={`${contentLeft} ${contentTop} ${diagram.width - contentLeft} ${diagram.height - contentTop}`} role="group" aria-label={`${presentation?.name ?? (board ? "Board ESP32" : "Chưa chọn board")}, breadboard, linh kiện và dây jumper`} onPointerDown={startRange} onPointerMove={moveRange} onPointerUp={endRange} onPointerCancel={()=>{movement.clear();touchTarget.current=null;rangeStart.current=null;setRange(undefined);onCancelEndpointDrag()}}>
        <defs>
          {[...pinHitClips.values()].map(({ id, points }) => <clipPath key={id} id={id}><polygon points={points} /></clipPath>)}
          <linearGradient id="diagram-board" x1="0" x2="1" y1="0" y2="1"><stop offset="0" stopColor="#1d7769"/><stop offset="1" stopColor="#103e39"/></linearGradient>
          <filter id="diagram-shadow" x="-20%" y="-20%" width="140%" height="150%"><feDropShadow dx="0" dy="5" stdDeviation="5" floodColor="#23353a" floodOpacity=".2"/></filter>
        </defs>
        <rect className="diagram-bench" x={contentLeft} y={Math.min(0, contentTop)} width={diagram.width - contentLeft} height={diagram.height - Math.min(0, contentTop)} rx="13" />
        {doc.breadboards.length > 0 && <g className="diagram-breadboard" filter="url(#diagram-shadow)">
          <rect x={diagram.breadboard.x} y={diagram.breadboard.y} width={diagram.breadboard.width} height={diagram.breadboard.height} rx="18" />
          <rect className="diagram-breadboard-core" x={diagram.breadboard.x + 12} y={diagram.breadboard.y + 12} width={diagram.breadboard.width - 24} height={diagram.breadboard.height - 24} rx="12" />
        </g>}
        {doc.breadboards.length > 0 && <g className="diagram-rail" aria-hidden="true">
          {RAIL_IDS.map(rail=>{
            const points = diagram.holes.filter(hole=>hole.id.startsWith('bb1:'+rail+':'))
            if (!points.length) return null
            const halves = doc.breadboards[0]?.railSplit ? [points.slice(0,Math.floor(railCount/2)),points.slice(Math.floor(railCount/2))] : [points]
            return halves.map(([start,...rest])=><line key={start.id} className={rail.endsWith('+')?'diagram-rail-positive':'diagram-rail-ground'}
              x1={start.x} y1={start.y} x2={rest.at(-1)?.x??start.x} y2={start.y} />)
          })}
        </g>}
        {board && <g className="diagram-board" data-diagram-part={board.id} data-board-seated={diagram.boardSeated}>
          <g>
            {presentation ? <FreestyleBoardArt j5PartId={board.id} j5PinInspection={pinInspectionHandlers} j5IndicatedKey={indicatedKey} j5Geometry={j5Geometry} onStartJ5ContactDrag={onStartJ5ContactDrag?(event,pinId,face)=>onStartJ5ContactDrag(event,{kind:'pin',partId:board.id,pinId},face):undefined} onSelectJ5Contact={onChooseJ5Contact?(pinId,face,_binding,detail)=>onChooseJ5Contact({kind:'pin',partId:board.id,pinId},face,detail):undefined} bottomOverlay={j5Face ? j5Face === 'bottom' : showBottom && Boolean(auxEnabled || hasBottomFeatures)} view={presentation} {...diagram.board} seated={diagram.boardSeated} rotation={diagram.boardRotation} onInspect={inspectFeatures} touchInspectionRef={boardArtTouchInspection} onInspectionReady={onSelectBoardFeature ? setBoardInspection : undefined} inspectionAttempt={inspectionAttempt} onSelectBoard={()=>onSelectPart(board.id)} /> : <g className="diagram-board-body-control" role="button" tabIndex={0} aria-label="Thông tin board" onClick={()=>onSelectPart(board.id)} onKeyDown={event=>selectByKeyboard(event,()=>onSelectPart(board.id))}>
            <rect x={diagram.board.x} y={diagram.board.y} width={diagram.board.width} height={diagram.board.height} rx="18" />
            <rect className="diagram-board-module" x={diagram.board.x + 43} y={diagram.board.y + 22} width={126} height={66} rx="9" />
            <path className="diagram-board-antenna" d={`M${diagram.board.x + 70} ${diagram.board.y + 48}h72`} />
            <rect className="diagram-board-usb" x={diagram.board.x - 8} y={diagram.board.y + 72} width="22" height="58" rx="4" />
            <text className="diagram-board-name" x={diagram.board.x + diagram.board.width / 2} y={diagram.board.y + 154} textAnchor="middle">ESP32 DevKit V1</text>
            <text className="diagram-board-note" x={diagram.board.x + diagram.board.width / 2} y={diagram.board.y + 174} textAnchor="middle">board pin map · minh họa</text>
            </g>}
          </g>
        </g>}
        {diagram.seatPreview && <g data-board-seat-preview="" pointerEvents="none" aria-hidden="true">
          <rect {...diagram.seatPreview.box} rx="5" fill="#08857922" stroke="#087f79" strokeWidth="3" strokeDasharray="8 5" />
          {diagram.seatPreview.contacts.map(hole => <circle key={hole.id} cx={hole.x} cy={hole.y} r="7" fill="none" stroke="#087f79" strokeWidth="2" />)}
        </g>}
        <g className="diagram-wire-routes" role="group" aria-label="Dây jumper">
          {diagram.wires.map(wire => {
            const sourceWire = wireTitles.get(wire.id)
            const bend = sourceWire && previewBendOf(sourceWire)
            const path = movement.wirePath(wire) ?? (bend
              ? `M ${wire.from.x} ${wire.from.y} L ${bend.x} ${bend.y} L ${wire.to.x} ${wire.to.y}`
              : wire.path)
            return <g key={wire.id} className={`diagram-wire ${selectedWireId === wire.id ? 'is-selected' : ''} ${activeWireIds.has(wire.id) ? 'is-active' : ''} ${signalOf(wire.id) ? `is-level-${signalOf(wire.id)!.tone}` : ''} ${highlightedWireIds.has(wire.id) ? 'is-net-highlighted' : ''}`} data-diagram-wire={wire.id} data-wire-role={wire.role} role="button" tabIndex={0} aria-label={`${wire.id}: ${wire.fromKey} nối ${wire.toKey}${highlightedWireIds.has(wire.id) ? ' · thuộc net đang xem' : ''}${wireTitles.get(wire.id)?.role ? ` · ${wireTitles.get(wire.id)?.role}` : ''}`} onClick={() => onSelectWire(wire.id)} onKeyDown={event => selectByKeyboard(event, () => onSelectWire(wire.id))}>
              <path className="diagram-wire-outline" d={path} /><path className="diagram-wire-color" d={path} style={{ stroke: signalColors.get(wire.id) ?? breadboardDiagramWireColor(wire.role) }} />
              {signalOf(wire.id)?.flowing && <path className="diagram-wire-flow" d={path} aria-hidden="true" />}
              {signalOf(wire.id) && <WireLevelPill path={path} signal={signalOf(wire.id)!} />}
            </g>
          })}
        </g>
        {presentation?.topView?.id === 'esp32-s3-devkitc-1' && <g aria-hidden="true" data-board-readable-pin-labels="" pointerEvents="none">
          {diagram.boardPins.map(pin => {
            const left = pin.x < diagram.board.x + diagram.board.width / 2
            // Names come from the signed pin map. They are outside the source body rather than
            // repainted onto the artwork, and never receive pointer events.
            const physicalId = board?.boardProfile?.aliases[pin.pinId] ?? pin.pinId
            const header = /^(J[13])\.(\d+)\s*·/.exec(pin.label)
            const pins = presentation.model?.pins
            const source = pins?.find(entry => entry.id === physicalId) ??
              (header ? pins?.find(entry => entry.headerReference === header[1] && entry.padNumber === header[2]) : undefined)
            if (!source) return null
            const label = source.label.replace(/^(TX|RX)\/GPIO(\d+)$/, '$1/$2')
            return <text key={pin.key} x={left ? diagram.board.x - 4 : diagram.board.x + diagram.board.width + 4}
              y={pin.y + 4} className="diagram-readable-board-pin" textAnchor={left ? 'end' : 'start'}>{label}</text>
          })}
        </g>}
        <g className="diagram-board-pin-layer" role="group" aria-label="Chân board">
          {roundPinMarkers.map(pin => {
            const clip = pinHitClips.get(pin.key)
            const clipPath = clip ? `url(#${clip.id})` : undefined
            return <g key={pin.key} className={`diagram-board-pin ${selectedEndpointId === pin.key ? 'is-selected' : ''}`}>
            <circle className="diagram-board-pin-visible" cx={pin.x} cy={pin.y} r="6" clipPath={clipPath} aria-hidden="true" />
            <circle className="diagram-board-pin-hit-target" cx={pin.x} cy={pin.y} r={boardPinHitRadius} clipPath={clipPath} role="button" tabIndex={0} data-diagram-endpoint={pin.key} data-circuit-endpoint={pin.key} aria-pressed={selectedEndpointId === pin.key} aria-label={[pin.key, pin.label, pin.exposedHoleId ? "nối tại " + pin.exposedHoleId.slice(4) : null].filter(Boolean).join(" · ")} data-seated-hole={pin.holeId} data-exposed-hole={pin.exposedHoleId}
              {...pinInspectionHandlers(pin.key)} onClick={event => onActivateEndpoint(event, { kind: 'pin', partId: pin.partId, pinId: pin.pinId })} onPointerDown={event => { if (!pin.holeId) onStartEndpointDrag(event, { kind: 'pin', partId: pin.partId, pinId: pin.pinId }) }} onKeyDown={event => {setHoveredPin(null);setFocusedPin(pin.key);selectByKeyboard(event, () => onChooseEndpoint({ kind: 'pin', partId: pin.partId, pinId: pin.pinId }))}} />
            <title>{`${pin.label} · ${pin.key}`}</title>
            {!presentation&&<text x={pin.x + (pin.side === 'left' ? 11 : -11)} y={pin.y + 4} textAnchor={pin.side === 'left' ? 'start' : 'end'}>{pin.label}</text>}
            {presentation&&(isWired(pin)||selectedEndpointId===pin.key)&&<BoardPinTag pin={pin} />}
            </g>
          })}
        </g>
        {presentation?.topView && auxiliaryProfile
          && presentation.topView.assetSha256 === arduinoTestPadTarget(auxiliaryProfile.boardId)?.baselineAssetSha256
          && (!showBottom || !diagram.boardSeated) && diagram.boardPins.map(pin => {
            const pad = visibleTestPads.get(pin.pinId)
            if (!pad) return null
            const top = presentation.topView!
            const sideways = diagram.boardRotation % 180 !== 0
            const pxPerMmX = diagram.board.width / (sideways ? top.boundsMm.maxZ - top.boundsMm.minZ : top.boundsMm.maxX - top.boundsMm.minX)
            const pxPerMmY = diagram.board.height / (sideways ? top.boundsMm.maxX - top.boundsMm.minX : top.boundsMm.maxZ - top.boundsMm.minZ)
            const x = pin.x, y = pin.y
            const point = (a: number, b: number, rotation: number) => {
              const [u, v] = rotateXZ(a, b, rotation)
              return (x + u * pxPerMmX) + ' ' + (y + v * pxPerMmY)
            }
            let path: string
            if (pad.assetGeometry) {
              const geometry = r39Geometry.geometry?.pads[pad.id]
              if (!geometry) return null
              path = geometry.rings.map(ring => 'M ' + ring.map(index => {
                const [px, pz] = geometry.pointsMm[index]
                return point(px - pad.anchorMm[0], pz - pad.anchorMm[2], diagram.boardRotation)
              }).join(' L ') + ' Z').join(' ')
            } else {
              const [rx, ry] = pad.sizeMm.map(value => value / 2)
              const dx = rx * pxPerMmX, dy = ry * pxPerMmY
              if (pad.shape === 'disk') {
                path = ['M', x - dx, y, 'a', dx, dy, 0, 1, 0, dx * 2, 0, 'a', dx, dy, 0, 1, 0, -dx * 2, 0, 'z'].join(' ')
              } else {
                const rect = [[-rx, -ry], [rx, -ry], [rx, ry], [-rx, ry]]
                path = 'M ' + rect.map(([a, b]) => point(a, b, pad.rotationDeg + diagram.boardRotation)).join(' L ') + ' Z'
              }
            }
            const endpoint = { kind: 'pin' as const, partId: pin.partId, pinId: pin.pinId }
            const label = pin.label + ' · ' + (pad.side === 'back' ? 'Mặt dưới' : 'Mặt trên')
            const active = indicatedKey === pin.key
            return <path key={pin.key} d={path} fillRule="evenodd" fill={active ? '#ffb83e' : '#b58a49'} pointerEvents="visiblePainted"
              style={{ cursor: pad.inspectionOnly ? 'help' : 'crosshair', touchAction: 'none' }}
              role="button" tabIndex={0} aria-label={label} aria-pressed={selectedEndpointId === pin.key}
              data-arduino-test-pad-r38={pad.assetGeometry ? undefined : pin.pinId} data-adafruit-test-pad-r39={pad.assetGeometry ? pin.pinId : undefined} data-circuit-endpoint={pin.key} data-diagram-endpoint={pin.key}
              {...pinInspectionHandlers(pin.key)}
              onPointerDown={event => { if (!pad.inspectionOnly) onStartEndpointDrag(event, endpoint) }}
              onClick={event => onActivateEndpoint(event, endpoint)}
              onKeyDown={event => selectByKeyboard(event, () => onChooseEndpoint(endpoint))}>
              <title>{label}</title>
            </path>
          })}
        {nanoActive&&nanoGeometryReady&&showBottom&&!diagram.boardSeated&&presentation?.topView&&boardPinMarkers.map(pin=>{
          const contact=nanoContact(pin.pinId),top=presentation.topView!
          if(!contact)return null
          const radius=contact.copperGeometry.diameterMm/2
          const endpoint={kind:'pin' as const,partId:pin.partId,pinId:pin.pinId}
          return <ellipse key={pin.key} cx={pin.x} cy={pin.y}
            rx={radius*diagram.board.width/(top.boundsMm.maxX-top.boundsMm.minX)}
            ry={radius*diagram.board.height/(top.boundsMm.maxZ-top.boundsMm.minZ)}
            fill={indicatedKey===pin.key?'#ffb83e':'#ae7834'} style={{cursor:'crosshair',touchAction:'none'}}
            role="button" tabIndex={0} aria-label={pin.label} aria-pressed={selectedEndpointId===pin.key}
            {...pinInspectionHandlers(pin.key)}
            data-nanoevery-r26-pad={pin.pinId} data-circuit-endpoint={pin.key} data-diagram-endpoint={pin.key}
            onPointerDown={event=>onStartEndpointDrag(event,endpoint)} onClick={event=>onActivateEndpoint(event,endpoint)}
            onKeyDown={event=>selectByKeyboard(event,()=>onChooseEndpoint(endpoint))}>
            <title>{pin.label} · {contact.net}</title>
          </ellipse>
        })}
        <g className="diagram-hole-layer" role="group" aria-label="Các lỗ cắm breadboard">
          {visibleHoles.map(hole => <circle key={hole.id} className={`diagram-hole ${hole.kind === 'rail' ? 'is-rail' : ''} ${selectedEndpointId === hole.id ? 'is-selected' : highlightedHoleIds?.has(hole.id) ? 'is-same-net' : ''}`} cx={hole.x} cy={hole.y} r={hole.kind === 'rail' ? 3.2 : 3.4} data-diagram-hole={hole.id} />)}
        </g>
        {doc.breadboards.length > 0 && <g className="diagram-row-labels" aria-hidden="true">
          {'abcdefghij'.split('').map(row => <text key={row} x={diagram.breadboard.x + 28} y={diagram.holes.find(hole => hole.id === `bb1:1${row}`)?.y! + 4}>{row.toUpperCase()}</text>)}
          {Array.from({ length: Math.ceil(breadboardCounts(spec).columns / 5) }, (_, index) => index * 5 + 1).map(column => <text key={column} x={diagram.holes.find(hole => hole.id === `bb1:${column}a`)?.x} y={diagram.breadboard.y + 40}>{column}</text>)}
        </g>}
        {diagram.parts.some(part => part.mount === 'bench') && <g className="diagram-bench-lane" role="group" pointerEvents="none" aria-label="Linh kiện đặt ngoài breadboard">
        </g>}
        <g className="diagram-hole-hit-layer" role="group" aria-label="Điểm chọn lỗ breadboard">
          {visibleHoles.map(hole => <circle key={hole.id} className={`diagram-hole-hit-target ${hole.kind === 'rail' ? 'is-rail' : ''} ${selectedEndpointId === hole.id ? 'is-selected' : highlightedHoleIds?.has(hole.id) ? 'is-same-net' : ''}`} cx={hole.x} cy={hole.y} r={11} style={occupiedHoleIds.has(hole.id) ? { pointerEvents: 'none' } : undefined} data-occupied={occupiedHoleIds.has(hole.id)} data-diagram-endpoint={hole.id} data-circuit-endpoint={hole.id} role="button" tabIndex={hole.id === keyboardHoleId ? 0 : -1} aria-label={`${hole.id} · net ${hole.net ?? 'chưa rõ'}${occupiedHoleIds.has(hole.id) ? ' · đang có chân linh kiện; dùng bàn phím hoặc lưới chi tiết để chọn lỗ' : ''}`} onFocus={() => onFocusHole?.(hole.id)} onClick={event => onActivateEndpoint(event, { kind: 'hole', holeId: hole.id })} onPointerDown={event => onStartEndpointDrag(event, { kind: 'hole', holeId: hole.id })} onKeyDown={event => navigateHoleByKeyboard(event, hole.id, visibleHoleIds, () => rowHole(hole.id), spec)} />)}
        </g>
        <g className="diagram-mounted-parts">
          {diagram.parts.map(part => <PartBody key={part.id} part={part} movement={movement} hitAreas={partHitAreas} hitPrefix={pinClipPrefix} selected={selectedPartId === part.id || Boolean(selectedPartIds?.has(part.id))} lit={litPartIds.has(part.id)} crowded={part.type === 'resistor' && diagram.parts.some(other => other !== part && other.type === 'resistor' && Math.abs(other.center.x - part.center.x) < 60 && Math.abs(other.center.y - part.center.y) < 30)} segmentBits={segmentBits} selectedEndpointId={selectedEndpointId} onSelect={extend => onSelectPart(part.id,Boolean(onSelectParts)&&extend)} onChoosePin={choosePin} onActivateEndpoint={onActivateEndpoint} onStartEndpointDrag={onStartEndpointDrag}
            pinInspectionHandlers={inspectPartBodies ? pinInspectionHandlers : undefined}
            onPreviewUnconnected={(source, pad) => {
              if (source === 'pointer') setHoveredUnconnected(pad)
              else setFocusedUnconnected(pad)
            }}
            onPreview={inspectPartBodies ? (source, active) => {
              const clearPart = (current: string | undefined) => current === part.id ? undefined : current
              if (source === 'pointer') setHoveredPartId(active ? part.id : clearPart)
              if (source === 'focus') {
                if (active) setHoveredPartId(undefined)
                setFocusedPartId(active ? part.id : clearPart)
              }
              if (source === 'select') {
                setHoveredPartId(undefined)
                setFocusedPartId(undefined)
              }
            } : undefined} />)}
        </g>
        {doc.breadboards.length > 0 && <g pointerEvents="none" className="diagram-rail-labels" aria-hidden="true">
          {marks.map(mark=><text key={mark.id} x={diagram.breadboard.x+10} y={mark.y+4}>{mark.id.includes('+')?'+':'−'}</text>)}
        </g>}
        {diagram.unroutedWires.map(wire => {
          const selected = wire.id === selectedWireId
          return <g key={wire.id} data-unrouted-wire={wire.id} data-selected={selected} pointerEvents="none" aria-hidden="true">
            {([['from', wire.fromKey], ['to', wire.toKey]] as const).map(([end, key]) =>
              <g key={end} data-unrouted-end={key} transform={`translate(${wire[end].x} ${wire[end].y})`}>
                <circle r={selected ? 13 : 10} fill="none" stroke="#fff" strokeWidth={5} />
                <circle r={selected ? 13 : 10} fill="none" stroke={selected ? '#9a3412' : '#b45309'} strokeWidth={selected ? 4 : 3} strokeDasharray="5 3" />
              </g>)}
          </g>
        })}
        {editableRoute && routeHandle && <circle className="diagram-wire-handle" cx={routeHandle.x} cy={routeHandle.y} r="10" tabIndex={0} role="button"
          aria-label={`Chỉnh đường đi dây ${editableRoute.id}. Dùng phím mũi tên để di chuyển, Enter để đặt lại.`}
          onPointerDown={event => { if (event.button === 0) event.currentTarget.setPointerCapture(event.pointerId) }}
          onPointerMove={event => {
            if (!event.currentTarget.hasPointerCapture(event.pointerId)) return
            const matrix = svgRef.current?.getScreenCTM()
            if (!matrix) return
            const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse())
            moveBend(point.x, point.y, true)
          }}
          onPointerUp={event => {
            if (!event.currentTarget.hasPointerCapture(event.pointerId)) return
            const pending = dragBend.current
            dragBend.current = null
            if (pending) onWireBendChange?.(pending.wireId, pending.point)
            event.currentTarget.releasePointerCapture(event.pointerId)
          }}
          onPointerCancel={() => { dragBend.current = null; setBends(new Map()) }}
          onKeyDown={event => {
            const delta = { ArrowLeft: [-8, 0], ArrowRight: [8, 0], ArrowUp: [0, -8], ArrowDown: [0, 8] }[event.key]
            if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); resetBend() }
            if (delta) { event.preventDefault(); moveBend(routeHandle.x + delta[0], routeHandle.y + delta[1]) }
          }} />}
        {movement.marks}
        {range && <rect {...range} fill="#087f9b22" stroke="#087f9b" strokeDasharray="7 3" pointerEvents="none" aria-hidden="true" />}
        {wirePreview && previewSource && <line className="diagram-wire-preview" ref={wirePreview.lineRef}
          x1={previewSource.x} y1={previewSource.y} pointerEvents="none" aria-hidden="true" />}
        {indicatedPin && <g className="diagram-pin-tooltip" aria-hidden="true" transform={`translate(${Math.max(65, Math.min(diagram.width - 65, indicatedPin.x))} ${Math.max(19, indicatedPin.y - 19)})`}>
          <rect x="-62" y="-14" width="124" height="24" rx="5" />
          <text textAnchor="middle" y="3">{indicatedPin.label}</text>
        </g>}
      </svg>
    </div>
    {movement.message}
    {movement.active ? null : unconnectedPad && unconnectedPart ? <aside className="freestyle-part-preview-overlay" role="status" aria-label="Chân không kết nối">
      <strong>{diagram.parts.find(part => part.id === unconnectedPart.id)?.label} · Chân {unconnectedPad.physicalPad} (NC)</strong>
      <p>Chân này để hở, chỉ dùng để tra cứu.</p>
    </aside> : inspectPartBodies && partPreview && <CircuitPartPreview part={partPreview} overlay />}
    </div>
    {board && onSelectBoardFeature && catalogFeatures && catalogFeatures.length > 0 && <details className="freestyle-feature-list">
      <summary ref={cadPickerSummary}>Tra cứu linh kiện trên board</summary>
      {currentInspection?.catalogUnavailable && <>
        <p role="status">Đang dùng dữ liệu có sẵn của board. Phần tra cứu bổ sung chưa tải được.</p>
        <button type="button" onClick={() => setInspectionAttempt(attempt => attempt + 1)}>Thử tải lại dữ liệu tra cứu</button>
      </>}
      {currentInspection?.geometryUnavailable && <>
        <p role="status">Chưa tải được hình học để chọn trực tiếp trên board. Bạn vẫn có thể tra cứu từ danh sách.</p>
        <button type="button" onClick={event => {
          if (event.currentTarget === event.currentTarget.ownerDocument.activeElement) cadPicker.current?.focus()
          setInspectionAttempt(attempt => attempt + 1)
        }}>Thử tải lại mô hình</button>
      </>}
      <label>Tìm linh kiện trên board
        <input type="search" value={cadSearch} onFocus={() => setInspectedFeatures([])} onChange={event => setCadSearch(event.target.value)} />
      </label>
      <label>Chọn linh kiện hoặc nhóm CAD trong 2D
        <select ref={cadPicker} aria-describedby={pinnedFeature ? cadSelectionStatusId : undefined} value={pinnedFeature?.id ?? ''} onChange={event => {
          const feature = catalogFeatures.find(item => item.id === event.target.value)
          if (feature) pinFeature(feature)
          else closeFeatureInspection()
        }}>
          <option value="">Chọn mục để tra cứu</option>
          {retainedFeature && <optgroup label="Đang chọn ngoài kết quả"><option value={retainedFeature.id}>{retainedFeature.name}</option></optgroup>}
          {catalogOptions}
        </select>
      </label>
      {cadSearch.trim() && <p role="status">{matchingFeatures.length ? `${matchingFeatures.length} mục phù hợp` : 'Không tìm thấy linh kiện phù hợp.'}</p>}
    </details>}
    {onSelectBoardFeature && <p className="sr-only" role="status" aria-label="Lựa chọn linh kiện trên board">
      <span id={cadSelectionStatusId}>{pinnedFeature ? boardFeatureDescription(pinnedFeature) : ''}</span>
    </p>}
    {shownFeatures.length > 0 && <aside role="status" aria-live="off" aria-label="Thông tin linh kiện trên board" className="freestyle-inspection-info" data-board-feature-info={shownFeature?.id ?? 'overlap'}>
      {shownFeature ? boardFeatureDescription(shownFeature) : <><p>Có nhiều linh kiện ở chỗ này. Chọn một:</p>{shownFeatures.map(feature=><button type="button" key={feature.id} onClick={()=>pinFeature(feature)}>{feature.name}</button>)}</>}
      {shownFeature && shownFeatures.length > 1 && <button type="button" onClick={() => { setChosenFeature(''); setFeaturePreviewActive(true) }}>Xem các vùng chồng nhau ({shownFeatures.length})</button>}
      <button type="button" onClick={event => {
        if (event.currentTarget === event.currentTarget.ownerDocument.activeElement) {
          const focusTarget = cadPicker.current?.closest('details')?.open ? cadPicker.current : cadPickerSummary.current
          focusTarget?.focus()
        }
        closeFeatureInspection()
      }}>Đóng thông tin trên board</button>
      {shownFeature && <BoardCadPadTable feature={shownFeature} boardId={presentation?.model?.id ?? ''}/>}
    </aside>}
    <aside role="status" className={indicatedInfo ? 'freestyle-inspection-info' : 'sr-only'} data-board-pin-info={indicatedInfo?.id}>
      {indicatedInfo && <>
        <strong>{indicatedInfo.label} · {indicatedInfo.header}.{indicatedInfo.pad}</strong>
        <div id={pinDescriptionId}>
          {pinDescription}
          {indicatedPinReason && <p>{indicatedPinReason}</p>}
        </div>
      </>}
    </aside>
    {indicatedLoosePin && <CircuitPartPinPreview terminal={indicatedLoosePin} />}
    {editableRoute && <p className="diagram-navigation-hint">Kéo chốt trên dây để đổi đường đi hiển thị. Hai đầu dây giữ nguyên.{onWireBendChange ? ' Đường đi được lưu cùng bản nháp trên trình duyệt này.' : ''} <button type="button" onClick={resetBend}>Về đường tự động</button></p>}
    {presentation?.model?.audit?.status==='educational-reconstruction'&&<p role="note">Hình tham khảo. Đối chiếu chữ in trên board thật trước khi lắp.</p>}
    {!presentation && doc.breadboards.length > 0 && <details className="diagram-source-details"><summary>Về hình vẽ này</summary>{doc.breadboards.length > 0 && <p className="breadboard-diagram-assumption" role="note">{profile
      ? 'Adafruit '+profile.pid+' · '+profile.pointCount+' điểm · '+(railCount ? '4 rail độc lập, mỗi rail 50 lỗ.' : 'Hai dải 5 lỗ mỗi cột, không có rail nguồn.')
      : 'Lưới minh họa 400 tie-point. Số lỗ và cách nối dải ray là giả định của mô hình, chưa xác minh trên mẫu vật lý.'}</p>}</details>}
    {presentation && <details className="diagram-source-details"><summary>Về hình vẽ này</summary>{doc.breadboards.length > 0 && <p className="breadboard-diagram-assumption" role="note">{profile
      ? 'Adafruit '+profile.pid+' · '+profile.pointCount+' điểm · '+(railCount ? '4 rail độc lập, mỗi rail 50 lỗ.' : 'Hai dải 5 lỗ mỗi cột, không có rail nguồn.')
      : 'Lưới minh họa 400 tie-point. Số lỗ và cách nối dải ray là giả định của mô hình, chưa xác minh trên mẫu vật lý.'}</p>}<p>{presentation.revision} · Hình chiếu trực giao của model tham chiếu, không phải ảnh chụp hay số đo board thật.{presentation.topView?.id === 'raspberry-pi-pico' && ' Màu phân biệt thân chip và PCB, không phải màu đo trên board.'}{diagram.parts.length > 0 && ' Hình linh kiện chỉ để nhận diện; sử dụng các điểm bấm và tên chân để nối dây.'}</p><a href="/board-reference/topview/NOTICE.md" target="_blank" rel="noreferrer">Nguồn, giấy phép và giới hạn model</a></details>}
    {diagram.diagnostics.map((message, index) => {
      const wireId = diagram.diagnosticWireIds.get(message)
      const issueWire = wireId && wireTitles.get(wireId)
      const marked = issueWire && diagram.unroutedWires.some(wire => wire.id === issueWire.id)
      return <p key={index} className="breadboard-diagram-diagnostic" role="note">
        <span>{message}</span>
        {issueWire && <span> Hai đầu dây: {wireEndpointLabel(issueWire.from, doc)} ↔ {wireEndpointLabel(issueWire.to, doc)}.
          {marked && ' Vòng nét đứt màu cam đánh dấu hai đầu, chưa có đường dây 2D.'}</span>}
        {wireId && onInspectUnroutedWire && <> <button type="button" className="breadboard-pin-target" onClick={() => onInspectUnroutedWire(wireId)}>Xem dây {wireId}</button></>}
      </p>
    })}
  </section>
}
