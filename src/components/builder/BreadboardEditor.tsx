import {isJ5R21Endpoint} from '../../lib/j5MeasurementContactsR21'
import type {J5ContactChoiceR21,J5ContactFace} from '../../lib/freestyle/j5WireContactFaces'
import type {J5WireGeometryBinding} from '../../lib/freestyle/j5VerifiedWireEditR21'
import type { BoardDiagramPresentation } from '../../lib/boardTopView'
import { useId, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent } from 'react'
import { boardPartPins, boardPinConnectionIssue, createCircuitPinSearch } from '../../lib/boardCircuitPins'
import { boardCapabilityRegistry } from '../../data/boardCapabilityRegistry'
import { getR2cBreadboard, LEGACY_BREADBOARD } from '../../data/catalogR2cBoards'
import { breadboardCounts, breadboardRowsInView, holeNet, RAIL_IDS, parseHole, type RailId } from '../../lib/breadboardGrid'
import { boardC49SeatOf } from '../../lib/c49BoardMount'
import { occupancy } from '../../lib/mountResolve'
import { createNetIndexV2, type CircuitNetIndexV2 } from '../../lib/circuitNetsV2'
import { circuitEndpointId as endpointId, type CircuitDocV2, type CircuitEndpointV2 } from '../../lib/circuitDocV2'
import { breadboardWireRoleOptions, wireEndpointLabel } from '../../lib/breadboardDiagram'
import { BreadboardDiagram, type WireSignalLabel } from './BreadboardDiagram'
import { CircuitPartInspector, useInspectionListHover } from './CircuitPartInspector'
import type { BoardFeatureSelection } from '../board/boardSceneTypes'
import type { FreestyleWireLayout, WireBend } from '../../lib/freestyle/freestyleWireLayout'
import './BreadboardEditor.css'

type WireRole = NonNullable<CircuitDocV2['wires'][number]['role']>
type WireEnd = 'from' | 'to'
type LessonGesture = { kind: 'select' } | { kind: 'connect'; from: CircuitEndpointV2 | null } | { kind: 'edit'; wireId: string; end: WireEnd }
type WireDrag = { pointerId: number; pointerType: string; from: CircuitEndpointV2; startX: number; startY: number; x: number; y: number; moved: boolean;choice?:J5ContactChoiceR21;context?:object }
const wireDragThreshold = 5
type Props = {
  j5Context?:object
  nanoGeometryReady?:boolean
  j5Geometry?: J5WireGeometryBinding
  wireContactFaces?: unknown
  doc: CircuitDocV2
  netIndex?: CircuitNetIndexV2
  presentation?: BoardDiagramPresentation
  compact?: boolean
  deskTools?: { undo?: () => void; canUndo?: boolean; undoMove?: boolean }
  inspectPartBodies?: boolean
  selectedWireId: string | null
  selectedPartId?: string | null
  selectedPartIds?: ReadonlySet<string>
  partInspection?: { partId: string | null; onChange: (partId: string | null) => void }
  boardFeatureSelection?: BoardFeatureSelection | null
  onSelectBoardFeature?: (selection: BoardFeatureSelection | null) => void
  selectedEndpointKey?: string | null
  highlightedNetKey?: string | null
  pendingEndpoint: CircuitEndpointV2 | null
  pendingWireControls?: { j5Choice?: J5ContactChoiceR21; cancel: () => void }
  onSelectEndpoint: (endpoint: CircuitEndpointV2, choice?: J5ContactChoiceR21, use?: 'start-wire' | 'inspect') => void | boolean
  onInspectEndpoint?: (key: string) => void
  onProbeEndpoint?: (key: string) => void
  onSelectPart?: (partId: string, extend?: boolean) => void
  onSelectParts?: (partIds: string[]) => void
  onSelectWire: (id: string) => void
  onCommitWire: (from: CircuitEndpointV2, to: CircuitEndpointV2, role: WireRole,choices?:Partial<Record<WireEnd,J5ContactChoiceR21>>) => void | boolean
  onEditWireEndpoint: (id: string, end: WireEnd, endpoint: CircuitEndpointV2,choice?:J5ContactChoiceR21) => void | boolean
  onSetWireRole: (id: string, role: WireRole) => void
  onRemoveWire: (id: string) => void
  onChangePartValue?: (id: string, value: CircuitDocV2['parts'][number]['value']) => boolean | void
  onMovePart?: (partId: string) => void
  onDropParts?: (next: CircuitDocV2, ids: string[]) => void | boolean
  onRemovePart?: (partId: string) => void
  onCancelMove?: () => void
  movingPart?: boolean
  seatPreview?: number
  notice?: string
  activeWireIds?: ReadonlySet<string>
  traceLevel?: 'HIGH' | 'LOW' | null
  litPartIds?: ReadonlySet<string>
  /** Segments a to g of a seven-segment display, 1 when lit. */
  segmentBits?: readonly number[]
  wireSignals?: ReadonlyMap<string, WireSignalLabel>
  lessonWiring?: { selectedEndpointId?: string; noticeIsError: boolean; onClearNotice: () => void }
  /** Opt-in controls for an educational fixture with reviewed pin aliases/geometry. */
  fixturePins?: { hidden: ReadonlySet<string>; diagramHidden: ReadonlySet<string>; unavailable: ReadonlyMap<string, string> }
  readOnly?: boolean
  initialViewportFit?: boolean
  wireLayout?: FreestyleWireLayout
  onWireBendChange?: (wireId: string, bend: WireBend | null) => void
}

const toEndpoint = (id: string): CircuitEndpointV2 => ({ kind: 'hole', holeId: id })
export const wireRoleLabels = { signal: 'Tín hiệu', power: 'Nguồn dương', ground: 'GND' } as const
const lessonRoleOptions = Object.entries(wireRoleLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)
const wireEndLabel = (end: WireEnd) => end === 'from' ? 'điểm bắt đầu' : 'điểm kết thúc'

function endpointFromId(id: string): CircuitEndpointV2 {
  if (id.startsWith('bb1:')) return toEndpoint(id)
  const separator = id.lastIndexOf(':')
  return { kind: 'pin', partId: id.slice(0, separator), pinId: id.slice(separator + 1) }
}

type NetProbe = { doc: CircuitDocV2; source: CircuitEndpointV2; other?: CircuitEndpointV2 }

function probeReading(probe: NetProbe, index: CircuitNetIndexV2) {
  const { source, other, doc } = probe
  const first = index.netOf(endpointId(source))
  const board = doc.breadboards[0]
  const label = (point: CircuitEndpointV2) => point.kind === 'hole'
    ? point.holeId.replace(/^bb1:/, '')
    : wireEndpointLabel(point, doc)
  if (!first) return 'Chưa xác định điểm đầu.'
  const origin = label(source)
  if (!other) return origin + ' · ' + first.holes.size + ' lỗ, ' + first.wireIds.size + ' dây. Chọn điểm thứ hai để so sánh.'
  const second = index.netOf(endpointId(other))
  const pair = origin + ' ↔ ' + label(other) + ': '
  if (!second) return pair + 'Chưa xác định kết nối.'
  if (endpointId(source) === endpointId(other)) return origin + ' · Đây là điểm đầu. Chọn một điểm khác.'
  const same = first === second
  const a = parseHole(endpointId(source), board?.spec)
  const b = parseHole(endpointId(other), board?.spec)
  if (a && b && board) {
    const strip = holeNet(a, board)
    if (strip && strip === holeNet(b, board) && same)
      return pair + (a.kind === 'grid' ? 'Nối chung qua dải 5 lỗ.' : 'Nối chung trên cùng đoạn ray.')
    if (a.kind === 'grid' && b.kind === 'grid' && a.column === b.column)
      return pair + (same ? 'Nối chung qua đường nối bắc qua khe.' : 'Không nối chung. Khe giữa tách hai dải.')
    if (!same && a.kind === 'rail' && b.kind === 'rail' && a.rail === b.rail)
      return pair + 'Không nối chung. Ray này chia thành hai đoạn.'
  }
  return pair + (same ? 'Nối chung trong mô hình.' : 'Không nối chung trực tiếp. Không tính đường qua linh kiện.')
}

export function BreadboardEditor(props: Props) {
  const pinLabels = props.presentation?.pinLabels
  // A lesson board without its own pin map wires supply to the pin the drawing shows (5V on an Uno), not the registry's 3V3.
  const endpointLabel = (point: CircuitEndpointV2, source: CircuitDocV2) => point.kind === 'pin' && point.pinId === 'vcc' && pinLabels?.vcc
    && source.parts.some(part => part.id === point.partId && part.type === 'board' && !part.boardProfile)
    ? `${point.partId} · ${pinLabels.vcc}` : wireEndpointLabel(point, source)
  const { doc, selectedWireId, selectedPartId = null, traceLevel = null, litPartIds = new Set<string>(), wireSignals, selectedEndpointKey = null, highlightedNetKey = null, pendingEndpoint, onSelectEndpoint, onSelectPart, onSelectWire, onCommitWire, onEditWireEndpoint, onSetWireRole, onRemoveWire, notice, lessonWiring, activeWireIds = new Set<string>(), readOnly = false } = props
  const spec = doc.breadboards[0]?.spec
  const r2c = getR2cBreadboard(spec)
  const { columns: gridColumns, railHoles: railCount } = breadboardCounts(spec)
  const rails: readonly RailId[] = r2c ? ['T-', 'T+', 'B-', 'B+'] : RAIL_IDS
  const gridHoles = useMemo(() => [...breadboardRowsInView(spec)].flatMap(row => Array.from({length:gridColumns}, (_,i)=>'bb1:'+(i+1)+row)),[spec,gridColumns])
  const [localClickStart, setClickStart] = useState<CircuitEndpointV2 | null>(null)
  const clickStart = props.pendingWireControls ? pendingEndpoint : localClickStart
  const [j5Face,setJ5Face]=useState<J5ContactFace>('top')
  useEffect(() => {
    clearDrag()
  }, [props.j5Context])
  const [editingEnd, setEditingEnd] = useState<WireEnd | null>(null)
  const [gesture, setGesture] = useState<LessonGesture>({ kind: 'select' })
  const [newRole, setNewRole] = useState<WireRole>('signal')
  const [focusedHoles, setFocusedHoles] = useState<Record<string, string>>({})
  const [focusedDiagramHoleId, setFocusedDiagramHoleId] = useState('bb1:1a')
  const [focusedPickerPin, setFocusedPickerPin] = useState<string | null>(null)
  const [pinFilter, setPinFilter] = useState('')
  const pickerPinProfile = doc.parts.find(part => part.type === 'board')?.boardProfile
  useLayoutEffect(() => { setFocusedPickerPin(null) }, [props.presentation?.id, props.presentation?.topView?.assetSha256, pickerPinProfile])
  const [drag, setDrag] = useState<WireDrag | null>(null)
  const dragRef = useRef<WireDrag | null>(null)
  const dragFrame = useRef<number | null>(null)
  const dragLine = useRef<SVGLineElement>(null)
  const dragLabel = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (drag) drawDragPreview()
  }, [drag])
  useEffect(() => cancelDragFrame, [])
  const editorRef = useRef<HTMLElement>(null)
  const wireDetailsRef = useRef<HTMLElement>(null)
  const canDragWithTouch = !readOnly && !lessonWiring && !props.movingPart
  useEffect(() => {
    const editor = editorRef.current
    if (!editor || !canDragWithTouch) return
    // SVG hit targets can lose pointer capture to browser panning. Reserve the
    // gesture only after a touch that started on an editable endpoint moves.
    const keepWireGesture = (event: TouchEvent) => {
      const drag = dragRef.current
      const touch = event.touches.item(0)
      if (drag?.pointerType !== 'touch' || event.touches.length !== 1 || !touch || !event.cancelable) return
      if (drag.moved || Math.hypot(touch.clientX - drag.startX, touch.clientY - drag.startY) > wireDragThreshold) event.preventDefault()
    }
    editor.addEventListener('touchmove', keepWireGesture, { passive: false })
    return () => editor.removeEventListener('touchmove', keepWireGesture)
  }, [canDragWithTouch])
  const suppressClickRef = useRef(false)
  const [localInspectedPartId, setLocalInspectedPartId] = useState<string | null>(null)
  const inspectedPartId = props.partInspection ? props.partInspection.partId : localInspectedPartId
  const setInspectedPartId = props.partInspection?.onChange ?? setLocalInspectedPartId
  const inspectorTrigger = useRef<HTMLElement | SVGElement | null>(null)
  const inspectedPart = doc.parts.find(part => part.id === inspectedPartId)
  const netIndex = useMemo(() => props.netIndex ?? createNetIndexV2(doc), [doc, props.netIndex])
  const ledSeries = useMemo(() => {
    if (!inspectedPart || !['led', 'resistor'].includes(inspectedPart.type)) return undefined
    const board = doc.parts.find(part => part.type === 'board')
    if (!board) return undefined
    const logicLevel = boardCapabilityRegistry.find(entry => entry.boardId === (props.presentation?.topView?.id ?? props.presentation?.id))?.logicLevel
    const volts = Number(logicLevel?.split(' ')[0].replace(',', '.'))
    const output = netIndex.netOf(`${board.id}:ledOut`)
    const ground = netIndex.netOf(`${board.id}:gnd`)
    if (!output || !ground || output === ground || !Number.isFinite(volts)) return undefined
    const resistors = doc.parts.filter(part => part.type === 'resistor')
    const branches = doc.parts.filter(part => part.type === 'led').flatMap(led => {
      const anode = netIndex.netOf(`${led.id}:anode`)
      if (!anode || anode === output || anode === ground || anode.endpoints.size !== 2
        || netIndex.netOf(`${led.id}:cathode`) !== ground) return []
      return resistors.filter(resistor => (
        anode.endpoints.has(`${resistor.id}:a`) && output.endpoints.has(`${resistor.id}:b`)
        || anode.endpoints.has(`${resistor.id}:b`) && output.endpoints.has(`${resistor.id}:a`)
      )).map(resistor => ({ ledId: led.id, resistorId: resistor.id, volts }))
    }).filter(branch => branch.ledId === inspectedPart.id || branch.resistorId === inspectedPart.id)
    return branches.length === 1 ? branches[0] : undefined
  }, [doc, inspectedPart, netIndex, props.presentation])
  function closeInspector() {
    setInspectedPartId(null)
    const trigger = inspectorTrigger.current ?? (inspectedPartId
      ? editorRef.current?.querySelector<SVGElement>(`[data-diagram-part="${CSS.escape(inspectedPartId)}"] .diagram-part-body-control`)
      : null)
    trigger?.focus({ preventScroll: true })
  }
  const selectModeRef = useRef<HTMLButtonElement>(null)
  const wirePickerRef = useRef<HTMLSelectElement>(null)
  const gridHelpId = useId()
  const inspectUnroutedWire = (wireId: string) => {
    setInspectedPartId(null)
    onSelectWire(wireId)
    requestAnimationFrame(() => wireDetailsRef.current?.focus(props.deskTools && window.matchMedia('(min-width: 901px)').matches ? { preventScroll: true } : undefined))
  }
  const selectedWire = doc.wires.find(wire => wire.id === selectedWireId)
  const [previousWireId, setPreviousWireId] = useState(selectedWireId)
  if (previousWireId !== selectedWireId) {
    setPreviousWireId(selectedWireId)
    if (gesture.kind === 'edit') setGesture({ kind: 'select' })
    if (editingEnd) setEditingEnd(null)
  }
  const occupied = useMemo(() => occupancy(doc, doc.lessonId), [doc])
  // Transient only: never add a wire to compare two points. Invalidate the
  // reading when the editable document, selection, or interaction mode changes.
  const [inspection, setInspection] = useState<NetProbe | null>(null)
  const probe = inspection && inspection.doc === doc && !readOnly && !props.movingPart && !pendingEndpoint
    && !clickStart && !editingEnd && selectedEndpointKey === endpointId(inspection.source) ? inspection : null
  const closeProbeRef = useRef<HTMLButtonElement>(null)
  useLayoutEffect(() => {
    if (inspection && !probe) setInspection(null)
    if (probe && !probe.other) closeProbeRef.current?.focus({ preventScroll: true })
  }, [probe, inspection])
  const inspectNet = props.onProbeEndpoint ?? props.onInspectEndpoint
  const probeAction = clickStart && inspectNet && !readOnly && !editingEnd && !props.movingPart && !lessonWiring
    && netIndex.netOf(endpointId(clickStart)) && <button type="button" className="tw-tool-button breadboard-probe-start" onClick={() => {
      clearDrag()
      cancelClickConnection()
      setInspectedPartId(null)
      setInspection({ doc, source: clickStart })
      inspectNet(endpointId(clickStart))
    }}>Xem các điểm nối chung</button>
  function closeProbe() {
    setInspection(null)
    inspectNet?.('')
    editorRef.current?.focus({ preventScroll: true })
  }
  const highlightKey = probe ? endpointId(probe.source) : highlightedNetKey
  const highlightedNet = highlightKey ? netIndex.netOf(highlightKey) : undefined
  const highlightedNetWireIds = useMemo(() => new Set(highlightedNet?.wireIds ?? []), [highlightedNet])
  const selectedNet = selectedWire ? netIndex.netOf(endpointId(selectedWire.from)) : undefined
  const connecting = gesture.kind === 'connect'
  const lessonEdit = gesture.kind === 'edit' && selectedWire?.id === gesture.wireId ? gesture.end : null
  const activePending = lessonWiring ? connecting ? gesture.from : null : clickStart ?? pendingEndpoint
  const usedBySelected = (endpoint: CircuitEndpointV2) => {
    const net = netIndex.netOf(endpointId(endpoint))
    return Boolean(selectedNet && net?.key === selectedNet.key)
  }

  function changeGesture(next: LessonGesture) {
    lessonWiring?.onClearNotice()
    setGesture(next)
  }

  function cancelGesture() {
    changeGesture({ kind: 'select' })
    selectModeRef.current?.focus()
  }

  function cancelClickConnection() {
    setClickStart(null)
    props.pendingWireControls?.cancel()
  }

  function commitLessonWire(from: CircuitEndpointV2, to: CircuitEndpointV2) {
    if (onCommitWire(from, to, newRole) !== false) setGesture({ kind: 'select' })
    else setGesture({ kind: 'connect', from })
  }

  function contactChoice(endpoint:CircuitEndpointV2):J5ContactChoiceR21|undefined{
    return endpoint.kind==='pin'&&isJ5R21Endpoint(doc,endpoint)&&props.j5Geometry?.partId===endpoint.partId&&props.j5Context?{endpoint,face:j5Face}:undefined
  }
  function inspectOnlyEndpoint(endpoint: CircuitEndpointV2, choice?: J5ContactChoiceR21) {
    if (endpoint.kind !== 'pin' || !boardPinConnectionIssue(doc.parts.find(part => part.id === endpoint.partId), endpoint.pinId)) return false
    cancelClickConnection()
    if (lessonWiring) setGesture({ kind: 'select' })
    onSelectEndpoint(endpoint, choice)
    return true
  }

  function choose(endpoint: CircuitEndpointV2, chosen?:J5ContactChoiceR21) {
    if (props.fixturePins?.hidden.has(endpointId(endpoint)) || props.fixturePins?.unavailable.has(endpointId(endpoint))) return
    if (probe) {
      setInspection({ ...probe, other: endpoint })
      return
    }
    const choice=chosen??contactChoice(endpoint)
    if (readOnly) { onSelectEndpoint(endpoint); return }
    if (inspectOnlyEndpoint(endpoint, choice)) return
    if (lessonWiring) {
      if (selectedWire && lessonEdit) {
        if (onEditWireEndpoint(selectedWire.id, lessonEdit, endpoint) !== false) setGesture({ kind: 'select' })
      } else if (connecting) {
        if (gesture.from) commitLessonWire(gesture.from, endpoint)
        else changeGesture({ kind: 'connect', from: endpoint })
      } else {
        onSelectEndpoint(endpoint)
      }
      return
    }
    if (onSelectEndpoint(endpoint, choice, clickStart || editingEnd ? 'inspect' : 'start-wire') === true) {
      setClickStart(null)
      return
    }
    if (selectedWire && editingEnd) {
      if (onEditWireEndpoint(selectedWire.id, editingEnd, endpoint,choice) === false) return
      setEditingEnd(null)
      setClickStart(null)
      return
    }
    if (!clickStart) {
      if (!props.pendingWireControls) setClickStart(endpoint)
      return
    }
    if (endpointId(endpoint) === endpointId(clickStart)) {
      cancelClickConnection()
      return
    }
    if (onCommitWire(clickStart, endpoint, 'signal',{from:props.pendingWireControls?.j5Choice,to:choice}) !== false) setClickStart(null)
  }

  function activateEndpoint(event: MouseEvent<HTMLElement | SVGElement>, endpoint: CircuitEndpointV2) {
    if (suppressClickRef.current && event.detail > 0) {
      event.preventDefault()
      suppressClickRef.current = false
      return
    }
    choose(endpoint)
  }

  function drawDragPreview() {
    const current = dragRef.current
    if (!current) return
    const line = dragLine.current
    const matrix = line?.ownerSVGElement?.getScreenCTM()
    if (line && matrix) {
      const point = new DOMPoint(current.x, current.y).matrixTransform(matrix.inverse())
      line.setAttribute('x2', String(point.x))
      line.setAttribute('y2', String(point.y))
    }
    const label = dragLabel.current
    if (label) {
      label.style.left = `${current.x}px`
      label.style.top = `${current.y}px`
    }
  }

  function cancelDragFrame() {
    if (dragFrame.current === null) return
    cancelAnimationFrame(dragFrame.current)
    dragFrame.current = null
  }

  function clearDrag() {
    cancelDragFrame()
    dragRef.current = null
    setDrag(null)
  }

  function startDrag(event: PointerEvent<HTMLElement | SVGElement>, endpoint: CircuitEndpointV2,choice?:J5ContactChoiceR21) {
    if (probe || readOnly || props.movingPart || event.button !== 0 || !event.isPrimary) return
    suppressClickRef.current = false
    if (inspectOnlyEndpoint(endpoint, choice)) return
    if (lessonWiring && (!connecting || gesture.from || event.pointerType === 'touch')) return
    dragRef.current = { pointerId: event.pointerId, pointerType: event.pointerType, from: endpoint, startX: event.clientX, startY: event.clientY, x: event.clientX, y: event.clientY, moved: false,choice:choice??contactChoice(endpoint),context:props.j5Context }
    if (!lessonWiring) setDrag(dragRef.current)
    try { (event.currentTarget as Element & { setPointerCapture: (pointerId: number) => void }).setPointerCapture(event.pointerId) } catch { /* detached target during rerender */ }
  }

  function moveDrag(event: PointerEvent<HTMLElement | SVGSVGElement>) {
    const current = dragRef.current
    if (!current || current.pointerId !== event.pointerId) return
    const x = current.startX
    const y = current.startY
    const moved = current.moved || Math.hypot(event.clientX - x, event.clientY - y) > wireDragThreshold
    if (lessonWiring && !moved) return
    dragRef.current = { ...current, x: event.clientX, y: event.clientY, moved }
    // Crossing the threshold mounts the line. Subsequent moves only update its tip and label.
    if (moved && !current.moved) setDrag(dragRef.current)
    else if (dragFrame.current === null) {
      dragFrame.current = requestAnimationFrame(() => {
        dragFrame.current = null
        drawDragPreview()
      })
    }
  }

  function finishDrag(event: PointerEvent<HTMLElement | SVGSVGElement>) {
    const current = dragRef.current
    if (!current || current.pointerId !== event.pointerId) return
    clearDrag()
    const x = current.startX
    const y = current.startY
    if (!current.moved && Math.hypot(event.clientX - x, event.clientY - y) <= wireDragThreshold) return
    suppressClickRef.current = true
    const target = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>('[data-circuit-endpoint]')
    const id = target?.dataset.circuitEndpoint
    if (!id || !editorRef.current?.contains(target) || (lessonWiring && !connecting)) return
    if(current.context!==props.j5Context)return
    const to = endpointFromId(id)
    const toChoice=contactChoice(to)
    if (inspectOnlyEndpoint(to, toChoice)) return
    if (lessonWiring) commitLessonWire(current.from, to)
    else if (selectedWire && editingEnd) {
      if (onEditWireEndpoint(selectedWire.id, editingEnd, to,toChoice) !== false) setEditingEnd(null)
    } else if (endpointId(current.from) !== id && onCommitWire(current.from, to, 'signal',{from:current.choice,to:toChoice}) !== false) setClickStart(null)
  }

  const renderHole = (id: string, kind: 'grid' | 'rail', tabIndex?: number) => {
    const hole = parseHole(id,spec)
    if (!hole) return null
    const endpoint = toEndpoint(id)
    const use = occupied[id]
    const active = probe ? highlightedNet?.holes.has(id) : usedBySelected(endpoint)
    const pending = activePending?.kind === 'hole' && activePending.holeId === id
    const label = hole.kind === 'grid'
      ? `Lỗ ${hole.column}${hole.row} · dải ${hole.column}${hole.row <= 'e' ? 'a–e' : 'f–j'}`
      : `Ray ${hole.rail.startsWith('T') ? 'trên' : 'dưới'} ${hole.rail.endsWith('+') ? '+' : '−'} · lỗ ${hole.hole}`
    return <button
      key={id}
      type="button"
      className={`breadboard-hole ${kind === 'rail' ? 'breadboard-hole-rail' : ''} ${active ? 'breadboard-hole-active' : ''} ${pending ? 'breadboard-hole-pending' : ''} ${use?.legs.length ? 'breadboard-hole-occupied' : ''}`}
      data-hole-id={id}
      data-breadboard-control-endpoint={id}
      data-occupied={use?.legs.length || use?.wireEndpoints.length ? 'true' : 'false'}
      aria-label={`${label}${use?.legs.length ? `; ${use.legs.length} chân linh kiện` : ''}${use?.wireEndpoints.length ? `; ${use.wireEndpoints.length} dây nối` : ''}`}
      aria-pressed={lessonWiring ? pending || (!connecting && id === lessonWiring.selectedEndpointId) : pending || active}
      tabIndex={tabIndex}
      title={label}
      onClick={event => activateEndpoint(event, endpoint)}
      onPointerDown={event => startDrag(event, endpoint)}
      onPointerMove={moveDrag}
      onPointerUp={finishDrag}
      onPointerCancel={clearDrag}
    />
  }

  const breadboardSpec = doc.breadboards[0]?.spec
  const pinButtons = useMemo(() => doc.parts
    .filter(part => part.boardProfile || !boardC49SeatOf(part, breadboardSpec))
    .flatMap(part => boardPartPins(part)
      .filter(pin => (!part.boardProfile || !Object.hasOwn(part.boardProfile.aliases, pin.id)) && !props.fixturePins?.hidden.has(part.id + ':' + pin.id))
      .map(pin => ({
        partId: part.id,
        pinId: pin.id,
        label: part.type === 'board' ? pinLabels?.[pin.id] ?? pin.label : pin.label,
        catalogLabel: pin.label,
      }))), [doc.parts, breadboardSpec, pinLabels, props.fixturePins])
  const visiblePinButtons = useMemo(() => {
    if (!props.compact || !pinFilter.trim()) return pinButtons
    const matches = createCircuitPinSearch(pinFilter)
    return pinButtons.filter(pin => matches(`${pin.partId}:${pin.pinId} ${pin.label} ${pin.catalogLabel}`))
  }, [pinButtons, pinFilter, props.compact])

  const pickerHover = useInspectionListHover(visiblePinButtons)
  const pinPicker = <div className="breadboard-pin-picker" role="group" aria-label="Chân linh kiện và board">
      {visiblePinButtons.map(pin => {
        const endpoint: CircuitEndpointV2 = { kind: 'pin', partId: pin.partId, pinId: pin.pinId }
        const key = endpointId(endpoint)
        const pending = activePending?.kind === 'pin' && endpointId(activePending) === key
        const unavailable = props.fixturePins?.unavailable.get(key)
        return <button key={key} type="button" disabled={!!unavailable} title={unavailable} aria-description={unavailable} className={`breadboard-pin-target ${pending ? 'is-pending' : ''}`} data-breadboard-control-endpoint={key}
          {...pickerHover.handlers(key)}
          aria-pressed={pending || (!connecting && lessonWiring?.selectedEndpointId === key)} aria-label={lessonWiring ? `${pin.partId} · ${pin.label}; Chân ${key}` : `Chọn chân ${pin.partId} ${pin.label}`}
          onFocus={() => setFocusedPickerPin(key)} onBlur={() => setFocusedPickerPin(null)} onClick={event => { setFocusedPickerPin(key); activateEndpoint(event, endpoint) }} onPointerDown={event => startDrag(event, endpoint)} onPointerMove={moveDrag} onPointerUp={finishDrag} onPointerCancel={clearDrag}>{pin.partId} · {pin.label}</button>
      })}
    </div>

  return <section className={`breadboard-editor mm-keep-light${lessonWiring ? ' breadboard-editor-lesson' : ''}`} data-desk-editor={!!props.deskTools || undefined} ref={editorRef} onKeyDownCapture={pickerHover.clear} tabIndex={-1} aria-label="Lắp mạch trên breadboard" onKeyDown={event => {
    if (event.key !== 'Escape') return
    if (event.target instanceof HTMLSelectElement) return
    if (probe) {
      event.preventDefault()
      event.stopPropagation()
      closeProbe()
      return
    }
    if (lessonWiring) {
      if (!connecting && !lessonEdit) return
    } else if (!clickStart && !editingEnd && !drag) return
    event.preventDefault()
    clearDrag()
    if (lessonWiring) cancelGesture()
    else { cancelClickConnection(); setEditingEnd(null) }
  }}>
    {probe && <div className="breadboard-probe" role="group" aria-label="Xem các điểm nối chung">
      <span role="status" aria-atomic="true"><strong>Chỉ xem · </strong>{probeReading(probe, netIndex)}</span>
      <button type="button" ref={closeProbeRef} aria-keyshortcuts="Escape" onClick={closeProbe}>Thoát xem</button>
    </div>}
    {props.deskTools && !probe && !readOnly && !lessonWiring && <div className="tw-editor-tools" role="group" aria-label="Thao tác nối dây trên bàn">
      <span role="status" className="tw-editor-status" data-idle-hint={!clickStart || undefined} title={clickStart ? endpointLabel(clickStart, doc) : undefined}>
        {clickStart ? 'Đầu dây: ' + endpointLabel(clickStart, doc) : props.onDropParts && doc.parts.some(p=>p.mount.kind==='breadboard') ? 'Kéo thân linh kiện để di chuyển. Chọn hai điểm để nối dây.' : 'Chọn hai điểm để nối dây'}
      </span>
      {probeAction}
      {!readOnly && clickStart && <button type="button" className="tw-tool-button" aria-keyshortcuts="Escape" onClick={() => {
        clearDrag()
        cancelClickConnection()
        editorRef.current?.focus({ preventScroll: true })
      }}>Hủy đầu dây</button>}
      {!readOnly && props.deskTools.undo && <button type="button" className="tw-tool-button" disabled={!props.deskTools.canUndo} onClick={props.deskTools.undo}>{props.deskTools.undoMove ? 'Hoàn tác di chuyển' : 'Hoàn tác dây'}</button>}
    </div>}
    {probeAction && <div className="breadboard-probe-inline">{probeAction}</div>}
    {lessonWiring ? renderLessonWiring() : !probe && !props.compact && <><header className="breadboard-editor-heading">
      <div><p className="breadboard-editor-eyebrow">LẮP MẠCH · ĐIỂM CẮM THẬT TRONG MÔ HÌNH</p><h2>Breadboard và dây nối</h2></div>
      <p>Chọn một chân hoặc lỗ để bắt đầu; chọn đích để nối. Có thể kéo trực tiếp giữa hai điểm.</p>
    </header>
    {renderModelNote()}</>}
    {props.j5Geometry&&<label>Mặt tiếp xúc J5<select aria-label="Mặt tiếp xúc J5 2D" value={j5Face} onChange={event=>setJ5Face(event.target.value as J5ContactFace)}><option value="top">Mặt trên</option><option value="bottom">Mặt dưới</option></select></label>}
    {props.compact ? <details className="breadboard-pin-details">
      <summary>Nối bằng danh sách chân</summary>
      <label className="freestyle-filter">Tìm chân 2D<input type="search" value={pinFilter} onChange={event => setPinFilter(event.target.value)} /></label>
      {pinPicker}
      {pinFilter.trim() && !visiblePinButtons.length && <p role="status">Không tìm thấy chân phù hợp.</p>}
    </details> : pinPicker}
    <div className="breadboard-workspace" onKeyDown={event => {
      if (event.key === 'Escape' && props.movingPart) { event.stopPropagation(); props.onCancelMove?.() }
      else if (event.key === 'Escape' && inspectedPart) { event.stopPropagation(); closeInspector() }
    }}>
      <BreadboardDiagram onDropParts={probe || readOnly || props.movingPart || activePending || editingEnd || connecting || lessonEdit || drag ? undefined : props.onDropParts}
        initialViewportFit={props.initialViewportFit} omittedBoardPinKeys={props.fixturePins?.diagramHidden} onInspectUnroutedWire={probe || readOnly || lessonWiring ? undefined : inspectUnroutedWire}
        boardFeatureSelection={props.boardFeatureSelection} onSelectBoardFeature={props.onSelectBoardFeature}
        inspectPartBodies={props.inspectPartBodies} nanoGeometryReady={props.nanoGeometryReady} hoveredPickerId={pickerHover.id} focusedEndpointId={focusedPickerPin} onPointerInspectPin={() => setFocusedPickerPin(null)} j5Face={props.j5Geometry ? j5Face : undefined} onChooseJ5Contact={readOnly?undefined:(endpoint,face,detail)=>{if(suppressClickRef.current&&(detail??0)>0){suppressClickRef.current=false;return}setJ5Face(face);choose(endpoint,{endpoint,face})}} onStartJ5ContactDrag={readOnly?undefined:(event,endpoint,face)=>startDrag(event,endpoint,{endpoint,face})} j5Geometry={props.j5Geometry} wireContactFaces={props.wireContactFaces} seatPreview={props.seatPreview} wirePreview={drag?.moved ? { endpoint: endpointId(drag.from), lineRef: dragLine, contactFace: drag.choice?.face } : undefined}
        wireLayout={props.wireLayout} onWireBendChange={probe || readOnly ? undefined : props.onWireBendChange} doc={doc} presentation={props.presentation} selectedWireId={selectedWireId} selectedPartId={selectedPartId} selectedPartIds={props.selectedPartIds} onSelectParts={!probe && props.onSelectParts ? ids=>{setInspectedPartId(null);props.onSelectParts?.(ids)} : undefined} selectedEndpointId={lessonWiring?.selectedEndpointId ?? (pendingEndpoint ? endpointId(pendingEndpoint) : clickStart ? endpointId(clickStart) : selectedEndpointKey)} focusedHoleId={focusedDiagramHoleId} showHeading={Boolean(lessonWiring)} onFocusHole={setFocusedDiagramHoleId} activeWireIds={activeWireIds} traceLevel={traceLevel} litPartIds={litPartIds} segmentBits={props.segmentBits} wireSignals={wireSignals} highlightedHoleIds={highlightedNet?.holes ?? (r2c ? netIndex.netOf(selectedEndpointKey ?? '')?.holes : undefined)} highlightedWireIds={highlightedNetWireIds} onChooseEndpoint={choose} onActivateEndpoint={activateEndpoint} onStartEndpointDrag={startDrag} onMoveEndpointDrag={moveDrag} onFinishEndpointDrag={finishDrag} onCancelEndpointDrag={clearDrag} onSelectWire={id => { setInspectedPartId(null); onSelectWire(id) }} adjustWirePath={!probe && !readOnly && !editingEnd && !connecting && !lessonEdit} onSelectPart={(partId,extend) => {
        if (probe) return
        const active = document.activeElement
        inspectorTrigger.current = active instanceof HTMLElement || active instanceof SVGElement ? active : null
        onSelectPart?.(partId,extend)
        setInspectedPartId(extend ? null : partId)
      }} />
      {inspectedPart && <CircuitPartInspector key={inspectedPart.id} part={inspectedPart} presentation={props.presentation} onClose={closeInspector}
        actions={!readOnly && inspectedPart.type !== 'board' && (props.onMovePart || props.onRemovePart) && <div className="freestyle-selected-actions">
          {inspectedPart.mount.kind === 'breadboard' && props.onMovePart && <button type="button" onClick={() => {
            props.onMovePart?.(inspectedPart.id)
            setClickStart(null)
            closeInspector()
          }}>Di chuyển</button>}
          {props.onRemovePart && <button type="button" onClick={() => {
            props.onRemovePart?.(inspectedPart.id)
            setClickStart(null)
            setInspectedPartId(null)
          }}>Xóa linh kiện</button>}
        </div>}
        selectedBoardPin={selectedEndpointKey?.startsWith(`${inspectedPart.id}:`) ? selectedEndpointKey.split(':').at(-1) : undefined}
        onInspectBoardPin={pin => props.onInspectEndpoint?.(pin ? `${inspectedPart.id}:${pin}` : '')}
        ledSeries={ledSeries} onApplyResistor={!readOnly ? props.onChangePartValue : undefined}
        onSave={!readOnly && props.onChangePartValue ? value => props.onChangePartValue?.(inspectedPart.id, value) : undefined} />}
    </div>
    {props.compact && !readOnly && clickStart && props.pendingWireControls && <div className="freestyle-wire-actions">
      <span role="status">Đang nối từ {endpointLabel(clickStart, doc)}</span>
      <button type="button" className="freestyle-button" aria-keyshortcuts="Escape" onClick={() => {
        clearDrag()
        cancelClickConnection()
        editorRef.current?.focus({ preventScroll: true })
      }}>Hủy nối dây</button>
    </div>}
    {highlightedNet && !probe && <p className="breadboard-net-cross-probe" role="status">Đang xem net <code>{highlightedNet.key}</code> · {highlightedNet.wireIds.size} dây</p>}
    <details className="breadboard-grid-details">
      <summary>Lưới lỗ chi tiết</summary>
      <div className="breadboard-editor-scroll" aria-label="Lưới lỗ breadboard">
        <div className="breadboard-board">
          {railCount>0 && <div className="breadboard-rail-block"><strong>Rail trên</strong>{renderHoleGroup(rails.slice(0, 2))}</div>}
          <div className="breadboard-main-grid">
            {renderHoleGroup(gridHoles.slice(0, gridColumns * 5), 'grid', 'Nửa trên, mỗi dải nối 5 lỗ')}
            <div className="breadboard-center-trench" role="separator" aria-label="Rãnh giữa, hai nửa không nối điện"><span>RÃNH GIỮA</span></div>
            {renderHoleGroup(gridHoles.slice(gridColumns * 5), 'grid', 'Nửa dưới, mỗi dải nối 5 lỗ')}
          </div>
          {railCount>0 && <div className="breadboard-rail-block"><strong>Rail dưới</strong>{renderHoleGroup(rails.slice(2))}</div>}
        </div>
      </div>
    </details>
    {drag && <div className="breadboard-wire-preview" aria-hidden="true" ref={dragLabel}>Đang nối từ {endpointLabel(drag.from, doc)}</div>}
    {!lessonWiring && <>{notice && <p className="breadboard-editor-notice" role="status">{notice}</p>}
    {props.movingPart && props.seatPreview === undefined && <button type="button" onClick={props.onCancelMove}>Hủy di chuyển</button>}
    {selectedWire && !probe && !readOnly && <section className="breadboard-selected-wire" aria-label={`Chỉnh dây ${selectedWire.id}`} ref={wireDetailsRef} tabIndex={-1}>
      <h3>Đang chọn dây {selectedWire.id}</h3>
      <p>{endpointLabel(selectedWire.from, doc)} ↔ {endpointLabel(selectedWire.to, doc)}</p>
      <div className="breadboard-wire-actions">
        <button type="button" aria-label={`Chỉnh đầu dây ${selectedWire.id}`} aria-pressed={editingEnd === 'from'} onClick={() => setEditingEnd(editingEnd === 'from' ? null : 'from')}>Đổi điểm bắt đầu</button>
        <button type="button" aria-label={`Chỉnh cuối dây ${selectedWire.id}`} aria-pressed={editingEnd === 'to'} onClick={() => setEditingEnd(editingEnd === 'to' ? null : 'to')}>Đổi điểm kết thúc</button>
        <label>Loại dây <select aria-label="Đổi loại dây" value={selectedWire.role ?? 'signal'} onChange={event => onSetWireRole(selectedWire.id, event.currentTarget.value as WireRole)}>
          {Object.entries(breadboardWireRoleOptions).map(([role, label]) => <option key={role} value={role}>{label}</option>)}
        </select></label>
        <button type="button" aria-label={`Xóa dây ${selectedWire.id}`} onClick={() => onRemoveWire(selectedWire.id)}>Xóa dây</button>
      </div>
      {editingEnd && <p role="status">Chọn một chân hoặc lỗ mới để đổi {editingEnd === 'from' ? 'điểm bắt đầu' : 'điểm kết thúc'}.</p>}
    </section>}
    <details className="breadboard-wire-list"><summary>{doc.wires.length} dây trong mạch</summary><ol>{doc.wires.map(wire => <li key={wire.id}><button type="button" className={`${activeWireIds.has(wire.id) ? 'breadboard-wire-flow-active' : ''} ${highlightedNetWireIds.has(wire.id) ? 'breadboard-wire-net-highlighted' : ''}`} aria-pressed={wire.id === selectedWireId} onClick={() => onSelectWire(wire.id)}>{wire.id}: {endpointLabel(wire.from, doc)} ↔ {endpointLabel(wire.to, doc)}{activeWireIds.has(wire.id) ? ' · đường lệnh đang xem' : highlightedNetWireIds.has(wire.id) ? ' · thuộc net đang xem' : ''}</button></li>)}</ol></details></>}
    {lessonWiring && renderModelNote()}
    {!props.compact && <p className="breadboard-editor-help" role="note">Mỗi dải 5 lỗ là một net. Khe giữa tách hai nửa. {r2c
      ? railCount ? 'Bốn rail tách riêng. Trong mỗi rail, 50 lỗ nối liên tục.' : 'Mẫu 170 điểm không có rail nguồn.'
      : 'Sơ đồ rail của mẫu 400 điểm là giả định.'}</p>}
  </section>

  function renderModelNote() {
    // The opt-in LED editor embeds the same legacy assumption next to its 2D canvas.
    // Adafruit's parent source/dimensions and child rail topology are distinct.
    if (props.fixturePins && !lessonWiring && doc.lessonId === 'blink' && spec === LEGACY_BREADBOARD) return null
    return <p className="breadboard-model-note" role="note">{r2c
      ? 'Lưới '+gridColumns+' × 10 của mẫu Adafruit '+r2c.pid+'. Tọa độ tham chiếu theo bản vẽ.'
      : 'Lưới 30 × 10 theo mô hình giáo dục. Số lỗ và cách nối ray nguồn là giả định 400 tie-point, chưa xác minh trên mẫu vật lý.'}</p>
  }

  function renderHoleGroup(group: string[], kind: 'grid' | 'rail' = 'rail', label = group.join(' và ')) {
    const columns = kind === 'grid' ? gridColumns : railCount
    const ids = kind === 'grid' ? group : group.flatMap(rail => Array.from({ length: columns }, (_, index) => `bb1:${rail}:${index + 1}`))
    const selectedHole = lessonWiring?.selectedEndpointId && ids.includes(lessonWiring.selectedEndpointId) ? lessonWiring.selectedEndpointId : undefined
    const tabbable = focusedHoles[label] ?? selectedHole ?? ids[0]
    return <div className={kind === 'grid' ? 'breadboard-grid-half' : 'breadboard-rail-holes'} aria-label={label}
      role="group" aria-describedby={lessonWiring ? gridHelpId : undefined}
      onFocus={event => {
        const id = (event.target as HTMLElement).dataset.holeId
        if (id && id !== tabbable) setFocusedHoles(current => ({ ...current, [label]: id }))
      }}
      onKeyDown={event => moveHoleFocus(event, columns)}>
      {ids.map(id => renderHole(id, kind, id === tabbable ? 0 : -1))}
    </div>
  }

  function renderLessonWiring() {
    const selectionId = lessonWiring?.selectedEndpointId
    const inspection = selectionId ? `Đang chọn ${selectionId}. Net ${netIndex.netOf(selectionId)?.key ?? 'chưa xác định'}.` : 'Chọn chân, lỗ hoặc dây để xem kết nối.'
    const from = connecting && gesture.from ? endpointId(gesture.from) : null
    let instruction = inspection
    if (connecting) instruction = from ? `Điểm bắt đầu ${from}. Chọn điểm kết thúc.` : 'Chọn điểm bắt đầu hoặc kéo dây bằng chuột.'
    else if (lessonEdit && selectedWire) instruction = `Chọn ${wireEndLabel(lessonEdit)} mới cho dây ${selectedWire.id}. Điểm hiện tại ${endpointId(selectedWire[lessonEdit])}.`
    else if (selectedWire) instruction = `Dây ${selectedWire.id}. Điểm bắt đầu ${endpointId(selectedWire.from)}. Điểm kết thúc ${endpointId(selectedWire.to)}.`

    return <div className="breadboard-wiring-panel">
      <div className="breadboard-wiring-toolbar">
        <div className="breadboard-mode" role="group" aria-label="Thao tác breadboard">
          <button type="button" ref={selectModeRef} aria-pressed={!connecting && !lessonEdit} onClick={() => changeGesture({ kind: 'select' })}>Chọn</button>
          <button type="button" aria-pressed={connecting} disabled={readOnly} onClick={() => { if (!connecting) changeGesture({ kind: 'connect', from: null }) }}>Nối dây</button>
        </div>
        <select ref={wirePickerRef} aria-label="Chọn dây" value={selectedWireId ?? ''} onChange={event => {
          changeGesture({ kind: 'select' })
          onSelectWire(event.currentTarget.value)
        }}>
          <option value="" disabled>Dây nối ({doc.wires.length})</option>
          {doc.wires.map(wire => <option key={wire.id} value={wire.id}>{wire.id} · {endpointId(wire.from)} ↔ {endpointId(wire.to)} · {wireRoleLabels[wire.role ?? 'signal']} · Net {netIndex.netOf(endpointId(wire.from))?.key ?? 'chưa xác định'}</option>)}
        </select>
      </div>
      <p className={`breadboard-interaction-status${selectedWire && !connecting && !lessonEdit ? ' breadboard-status-announcement' : ''}`} role="status" aria-atomic="true">{instruction}</p>
      {connecting && <div className="breadboard-wire-actions">
        <label>Loại dây mới <select value={newRole} onChange={event => setNewRole(event.currentTarget.value as WireRole)}>{lessonRoleOptions}</select></label>
        <button type="button" onClick={cancelGesture}>Hủy nối dây</button>
      </div>}
      {selectedWire && !connecting && !readOnly && <section className="breadboard-selected-wire" aria-label={`Chỉnh dây ${selectedWire.id}`}>
        <h2><code>{selectedWire.id}</code></h2>
        <dl className="breadboard-wire-identifiers">
          <div><dt>Điểm bắt đầu</dt><dd><code>{endpointId(selectedWire.from)}</code></dd></div>
          <div><dt>Điểm kết thúc</dt><dd><code>{endpointId(selectedWire.to)}</code></dd></div>
          <div><dt>Net</dt><dd><code>{selectedNet?.key ?? 'chưa xác định'}</code></dd></div>
        </dl>
        <div className="breadboard-wire-actions">
          {(['from', 'to'] as const).map(end => <button key={end} type="button" aria-pressed={lessonEdit === end}
            onClick={() => changeGesture(lessonEdit === end ? { kind: 'select' } : { kind: 'edit', wireId: selectedWire.id, end })}>Đổi {wireEndLabel(end)}</button>)}
          <label>Loại dây <select aria-label="Đổi loại dây" value={selectedWire.role ?? 'signal'} onChange={event => {
            setGesture({ kind: 'select' })
            onSetWireRole(selectedWire.id, event.currentTarget.value as WireRole)
          }}>{lessonRoleOptions}</select></label>
          <button type="button" className="breadboard-remove-wire" aria-label={`Xóa dây ${selectedWire.id}`} onClick={() => {
            setGesture({ kind: 'select' })
            onRemoveWire(selectedWire.id)
            wirePickerRef.current?.focus()
          }}>Xóa dây</button>
        </div>
        {lessonEdit && <button type="button" className="breadboard-cancel-edit" onClick={cancelGesture}>Hủy đổi điểm</button>}
      </section>}
      {notice && <p className="breadboard-editor-notice" role={lessonWiring?.noticeIsError ? 'alert' : 'status'}>{notice}</p>}
      <p id={gridHelpId} className="breadboard-status-announcement">Dùng phím mũi tên để chuyển lỗ. Nhấn Enter hoặc Space để chọn lỗ.</p>
    </div>
  }
}

function moveHoleFocus(event: KeyboardEvent<HTMLDivElement>, columns: number) {
  const buttons = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('button[data-hole-id]')]
  const index = buttons.indexOf(event.target as HTMLButtonElement)
  if (index < 0) return
  const column = index % columns
  let target: number
  switch (event.key) {
    case 'ArrowLeft': target = column > 0 ? index - 1 : index; break
    case 'ArrowRight': target = column < columns - 1 ? index + 1 : index; break
    case 'ArrowUp': target = index - columns; break
    case 'ArrowDown': target = index + columns; break
    case 'Home': target = index - column; break
    case 'End': target = index - column + columns - 1; break
    default: return
  }
  event.preventDefault()
  buttons[target]?.focus()
}
