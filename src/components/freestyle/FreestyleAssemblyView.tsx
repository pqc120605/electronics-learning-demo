import { getComponentDefinition } from '../../data/componentRegistry'
import { AssemblyWirePreview, AssemblyWireToolbar, assemblyWireHoleAt, assemblyWirePoint, useAssemblyStageFit, useAssemblyWireTool } from '../builder/AssemblyWireTool'
import {getJ5R21Target,isJ5R21Endpoint,isJ5R21Pin} from '../../lib/j5MeasurementContactsR21'
import {localToWorld} from '../../lib/assemblyLayout'
import type {J5ContactChoiceR21,J5ContactFace} from '../../lib/freestyle/j5WireContactFaces'
import { arduinoTestPads, arduinoTestPadTarget, isReferenceTestPadId } from '../../lib/arduinoTestPadSurfacesR38'
import { useAdafruitTestPadGeometry } from '../../lib/useAdafruitTestPadGeometry'
import {nanoEveryR26Contact} from '../../lib/nanoEveryUsbTestpointsR26'
import type {J5CurrentGeometry} from '../../lib/freestyle/j5VerifiedWireEditR21'
import {BoardCadPadTable} from '../board/BoardCadPadTable'
import {bottomContact,hasR6Auxiliary,matchesBottomContactHit} from '../../lib/xiaoC3AuxRevision'
import {isR13Mapping} from '../../lib/xiaoS3PinRevision'
import {r8Contact,matchesR8ContactHit,hasR8Contacts,r8SourceNote} from '../../lib/arduinoFlatContactsR8'
import {r11Contact,matchesR11SourceHit,hasR11Contacts,r11SourceNote} from '../../lib/unoAnnularContactsR11'
import { useEffect,useId,useMemo,useRef,useState } from 'react'
import { AssemblyScene, type ScenePick, type SceneWireStyle, type ScreenPoint } from '../builder/AssemblyScene'
import { assemblyMoveStatusStyle, useAssemblyPartDrag, type CommitAssemblyMove } from '../builder/useAssemblyPartDrag'
import { freestyleAssembly } from '../../lib/freestyle/freestyleAssembly'
import { freestylePresentation } from '../../lib/freestyle/freestylePresentation'
import type { CircuitDocV2, CircuitEndpointV2, CircuitPartV2 } from '../../lib/circuitDocV2'
import type { PinMap } from '../../lib/freestyle/freestyleCircuit'
import type { WireSignalLabel } from '../builder/BreadboardDiagram'
import { getKitPartProfile } from '../../data/kitPartProfiles'
import { getCatalogPart } from '../../data/catalogParts'
import { assemblyHolePoint, getAssemblyComponentMesh, getAssemblyKitContact, groupedSurfacePad, type Vec3 } from '../../lib/assemblyLayout'
import { getR2cBreadboard } from '../../data/catalogR2cBoards'
import { formatHole, holeToMm, parseHole, snapNearest } from '../../lib/breadboardGrid'
import type { CircuitNetV2 } from '../../lib/circuitNetsV2'
import { boardC49SeatOf, c49Contacts, c49Position } from '../../lib/c49BoardMount'
import { boardContactInspectionFace, boardPartPins, getBenchBoardProfile, boardPinConnectionIssue, boardPinInspectionReason, createCircuitPinSearch } from '../../lib/boardCircuitPins'
import { boardFeatureAtNode, boardFeatureById, boardFeatureNodeNames, loadBoardPinDetails } from '../../lib/boardInspection'
import { isFeatherTftBottomConnector } from '../../lib/boardAuxConnectors'
import { boardFeatureDisplayDescription as boardFeatureDescription, boardFeatureDisplayName, boardFeatureInspectionFace, boardFeatureUsefulText, findBoardInspectionFeatures } from '../../lib/boardInspectionPresentation'
import type { BoardFeature, BoardFeatureSelection, BoardPin, BoardModelManifest } from '../board/boardSceneTypes'
import { CircuitPartInspector, CircuitPartPinPreview, CircuitPartPreview, loosePartPin, useInspectionListHover } from '../builder/CircuitPartInspector'
import { breadboardDiagramWireColor, breadboardWireRoleOptions, circuitPartLabel, wireEndpointLabel, type DiagramWire } from '../../lib/breadboardDiagram'

type Props = {
 registerNanoScene?:(canReach:(partId:string,pinId:string)=>boolean)=>(()=>void)|undefined
 wireContactFaces?:unknown;registerJ5Geometry?:(get:J5CurrentGeometry)=>()=>void;onJ5GeometryChange?:()=>void
 doc:CircuitDocV2;boardId:string;pinMap:PinMap;selectedPartId:string|null;selectedEndpointKey:string
 highlightedNet?: CircuitNetV2
 inspectedPartId: string | null
 onInspectPart: (partId: string | null) => void
 onChangePartValue?: (id: string, value: CircuitPartV2['value']) => boolean
 moveSelection?: ReadonlySet<string>
 onDropParts?: CommitAssemblyMove
 movePartControls?: { partId: string | null; begin: (id: string) => void; place: (holeId: string) => void; cancel: () => void }
 boardFeatureSelection: BoardFeatureSelection | null
 onSelectBoardFeature: (selection: BoardFeatureSelection | null) => void
 litPartIds:ReadonlySet<string>;onSelectPart:(id:string)=>void;onInspectEndpoint:(key:string)=>void
 wireSignals:ReadonlyMap<string,WireSignalLabel>
 selectedWireId: string | null
 onSelectWire: (id: string) => void
 onRemoveWire?: (id: string) => void
 onSetWireRole?: (id: string, role: DiagramWire['role']) => void
 onEditWireEndpoint?: (id: string, end: 'from' | 'to', key: string, choice?: J5ContactChoiceR21) => boolean
 onConnectEndpoint?:(key:string,choice?:J5ContactChoiceR21)=>void
 wireNotice?: string
 pendingEndpoint: CircuitEndpointV2 | null
 onCancelPending: () => void
}

const pointMetres = ([x,y,z]:Vec3):Vec3 => [x/1000,y/1000,z/1000]
const HOVER_INSPECTION_INTERVAL_MS = 100
// Picking tolerance around the registered contact, measured on the visible source surface.
const LOOSE_TERMINAL_PICK_RADIUS_MM = 0.65

function wireRoleColor(role: DiagramWire['role']): Vec3 {
  const hex = breadboardDiagramWireColor(role)
  return [1, 3, 5].map(offset => parseInt(hex.slice(offset, offset + 2), 16) / 255) as Vec3
}

const wireRoleColors = { signal: wireRoleColor('signal'), power: wireRoleColor('power'), ground: wireRoleColor('ground') }

type UnconnectedKitContact = { partId: string; pad: number }

// Some already registered header anchors are inside their source connector mesh.
// This authorizes the visible top face for picking, without moving or redefining a pin.
function connectorNodes(boardId: string, header: string | undefined): string[] {
  if (!header) return []
  if (boardId === 'raspberry-pi-pico-2-h') {
    if (header === 'J0') return ['mtconn_jtp254dl36-220sb1n15']
    if (header === 'SWD') return ['mtconn_wtb10-03-01-2']
  }
  return [header, 'CAD_PART_' + header]
}

function visibleModelAt(renderer: AssemblyScene, x: number, y: number) {
  const surface = renderer.pickSurface(x, y)
  return surface?.kind === 'part' ? surface.hit : undefined
}

export function FreestyleAssemblyView({wireContactFaces,registerJ5Geometry,registerNanoScene,onJ5GeometryChange,doc,highlightedNet,boardId,pinMap,selectedPartId,selectedEndpointKey,inspectedPartId,onInspectPart,onChangePartValue,movePartControls,onDropParts,moveSelection,boardFeatureSelection,onSelectBoardFeature,litPartIds,onSelectPart,onInspectEndpoint,wireSignals,selectedWireId,onSelectWire,onRemoveWire,onSetWireRole,onEditWireEndpoint,onConnectEndpoint,wireNotice,pendingEndpoint,onCancelPending}:Props){
 const canvas=useRef<HTMLCanvasElement>(null),scene=useRef<AssemblyScene|null>(null)
 const stageRef=useRef<HTMLDivElement>(null)
 const fittedHeight=useAssemblyStageFit(stageRef)
 const [sceneFailure, setSceneFailure] = useState<{ kind: 'startup' | 'context-lost'; message: string }>()
 const error = sceneFailure?.message
 const [loading,setLoading]=useState(0)
 const [sceneGeneration, setSceneGeneration] = useState(0)
 const [failed,setFailed]=useState(false)
 const [nanoUnavailable,setNanoUnavailable]=useState(false)
 const [projectedMarker, setMarker] = useState<{ endpointKey: string; point: ScreenPoint }>()
 const marker = projectedMarker?.endpointKey === selectedEndpointKey ? projectedMarker.point : undefined
 const [hoveredFeature,setHoveredFeature]=useState<BoardFeature>()
 const [hoveredPin,setHoveredPin]=useState('')
 const [focusedPin,setFocusedPin]=useState('')
 const pinDescriptionId = useId()
 const [hoveredPartId, setHoveredPartId] = useState<string>()
 const [focusedPartId, setFocusedPartId] = useState<string>()
 const [hoveredNc, setHoveredNc] = useState<UnconnectedKitContact>()
 const [selectedNc, setSelectedNc] = useState<UnconnectedKitContact>()
 const [filter,setFilter]=useState('')
 const [underside,setUnderside]=useState(false)
 const [j5Face,setJ5Face]=useState<J5ContactFace>('top')
 const pinPicker = useRef<HTMLElement>(null)
 const retryStartupButton = useRef<HTMLButtonElement>(null)
 const rotateLeftButton = useRef<HTMLButtonElement>(null)
 const pointerInspectionActivation = useRef(false)
 const endPointerInspection = () => { pointerInspectionActivation.current = false }
 const inspectionListPointerHandlers = {
   onPointerDown: () => { pointerInspectionActivation.current = true },
   onPointerUp: endPointerInspection,
   onPointerCancel: endPointerInspection,
   onPointerLeave: endPointerInspection,
 }
 const hoverFrame=useRef(0),hoverTimer=useRef(0),lastHoverTime=useRef(0)
 const hoverPointer=useRef<{x:number;y:number}|null>(null)
 useEffect(() => () => {
   window.clearTimeout(hoverTimer.current)
   cancelAnimationFrame(hoverFrame.current)
 }, [])
 const basePlan=useMemo(()=>freestyleAssembly(doc,boardId,pinMap,{wireContactFaces}),[doc,boardId,pinMap,wireContactFaces])
 const selectedWire = doc.wires.find(wire => wire.id === selectedWireId)
 const selectedWireSignal = selectedWire && wireSignals.get(selectedWire.id)
 const [wireEdit, setWireEdit] = useState<{ wire: CircuitDocV2['wires'][number]; end: 'from' | 'to' }>()
 const editingEnd = onEditWireEndpoint && wireEdit?.wire === selectedWire ? wireEdit?.end : undefined
 const partDrag = useAssemblyPartDrag({
   doc, grid: basePlan.grid, plan:basePlan, renderer: scene, commit: onDropParts, selection: moveSelection,
   blocked: Boolean(error || loading || failed || movePartControls?.partId || pendingEndpoint || editingEnd),
 })
 const renderPlan = useMemo(() => partDrag.previewDoc
   ? freestyleAssembly(partDrag.previewDoc,boardId,pinMap,{wireContactFaces}) : basePlan,
   [partDrag.previewDoc,boardId,pinMap,wireContactFaces,basePlan])
 const padBoardId = basePlan.arduinoTestPadsR38?.boardId
 const r39Geometry = useAdafruitTestPadGeometry(padBoardId && arduinoTestPadTarget(padBoardId)?.revision === 'R39' ? padBoardId : undefined)
 const plan = useMemo(() => r39Geometry.geometry ? { ...renderPlan, adafruitTestPadGeometry: r39Geometry.geometry } : renderPlan,
   [renderPlan, r39Geometry.geometry])
 const presentation=useMemo(()=>boardId?freestylePresentation(boardId,pinMap,doc):undefined,[boardId,pinMap,doc])
 const [loadedInspection,setLoadedInspection]=useState<BoardModelManifest>()
 const [inspectionAttempt, setInspectionAttempt] = useState(0)
 const refreshInspectionAsset = useRef<string | undefined>(undefined)
 const inspectionModel=loadedInspection?.id===presentation?.model.id&&loadedInspection?.assetUrl===presentation?.model.assetUrl?loadedInspection:presentation?.model
 const selectedFeature = boardFeatureSelection && boardFeatureSelection.assetUrl === inspectionModel?.assetUrl
   ? boardFeatureById(inspectionModel.features, boardFeatureSelection.feature.id)?.id ?? '' : ''
 function setSelectedFeature(id: string) {
   const feature = inspectionModel && boardFeatureById(inspectionModel.features, id)
   onSelectBoardFeature(inspectionModel && feature ? { assetUrl: inspectionModel.assetUrl, feature } : null)
 }
 useEffect(()=>{
   const request=new AbortController(),model=presentation?.model,catalogId=presentation?.canonicalId
   setHoveredFeature(undefined)
   if (model && catalogId) void import('../../lib/boardCatalogModels')
     .then(({ loadBoardInspectionForAsset }) => loadBoardInspectionForAsset(catalogId, model.assetUrl, request.signal, manifest => {
       setLoadedInspection(previous => previous?.id === manifest.id && previous.assetUrl === manifest.assetUrl ? previous : manifest)
     }))
     .then(({ model: inspected }) => {
       if (request.signal.aborted) return
       setLoadedInspection(inspected)
       if (refreshInspectionAsset.current === model.assetUrl) {
         refreshInspectionAsset.current = undefined
         scene.current?.refreshBoardInspection(model.assetUrl)
       }
     }).catch(() => undefined)
   return()=>request.abort()
 },[presentation?.canonicalId,presentation?.model.id,presentation?.model.assetUrl,inspectionAttempt])
 const boardPart=doc.parts.find(part=>part.type==='board')
 const recoveryPreset = useRef<'top' | 'bottom' | 'overview'>('overview')
 const inspectedBodyFace = boardFeatureSelection?.assetUrl === presentation?.model.assetUrl
   ? boardFeatureInspectionFace(boardFeatureSelection?.feature) : undefined
 recoveryPreset.current = boardContactInspectionFace(boardPart, selectedEndpointKey) ?? (inspectedBodyFace === 'bottom' ? 'bottom' : 'overview')
 const storedBoardProfile=boardPart?.boardProfile
 const boardContactProfile=useMemo(()=>getBenchBoardProfile(boardId,storedBoardProfile),[boardId,storedBoardProfile])
 const looseParts = useMemo(() => doc.parts.filter(part => part.type !== 'board' && part.type !== 'breadboard'), [doc.parts])
 const selectedLoosePin = loosePartPin(looseParts, selectedEndpointKey)
 const [selectedLooseSurface, setSelectedLooseSurface] = useState<{ key: string; anchor: Vec3; pointMm: Vec3 }>()
 const hoveredPart = looseParts.find(part => part.id === hoveredPartId)
 const listPartHover = useInspectionListHover(looseParts)
 const focusedPart = looseParts.find(part => part.id === (listPartHover.id ?? focusedPartId))
 const selectedLoosePart = looseParts.find(part => part.id === selectedPartId)
 const movingPart = looseParts.find(part => part.id === movePartControls?.partId && part.mount.kind === 'breadboard')
 const looseFocusTarget = selectedLoosePart && plan.placements.find(part => part.partId === selectedLoosePart.id)
 const pending3DKey=pendingEndpoint?.kind==='pin' ? pendingEndpoint.partId+':'+pendingEndpoint.pinId : pendingEndpoint?.holeId ?? null
 const wire=useAssemblyWireTool({enabled:Boolean(onConnectEndpoint)&&!movingPart&&!error,pendingKey:pending3DKey,renderer:scene,canvas,
   terminalPoint:key=>assemblyWirePoint(key,plan),cancel:onCancelPending})
 const latestWire=useRef(wire);latestWire.current=wire
 const [wireIssue,setWireIssue]=useState('')
 const canFocusLoosePart = !error && Boolean(looseFocusTarget?.assetUrl && scene.current?.hasSourceModel(looseFocusTarget.partId, looseFocusTarget.assetUrl))
 const unconnectedKitPin = hoveredNc ?? (!hoveredPart && !hoveredPin && !hoveredFeature && !selectedEndpointKey && !focusedPart && selectedNc?.partId === selectedLoosePart?.id ? selectedNc : undefined)
 const unconnectedKitPart = unconnectedKitPin && looseParts.find(part => part.id === unconnectedKitPin.partId)
 const partDetailsButton = useRef<HTMLButtonElement>(null)
 const showPartDetails = Boolean(selectedLoosePart && selectedLoosePart.id === inspectedPartId)
 function closePartDetails() {
   onInspectPart(null)
   partDetailsButton.current?.focus({ preventScroll: true })
 }
 function focusLoosePart() {
   const renderer = scene.current
   const asset = looseFocusTarget?.assetUrl
   if (!asset || !renderer?.hasSourceModel(looseFocusTarget.partId, asset)) return
   const { partId } = looseFocusTarget
   if (renderer.focusFeature(partId, [...renderer.loadedNodeNames(partId)])) canvas.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
 }
 const seatSpec=plan.grid?.spec
 const boardSeat=useMemo(()=>boardC49SeatOf(boardPart,seatSpec),[boardPart,seatSpec])
 const contacts=useMemo(()=>boardSeat ? c49Contacts(c49Position(boardSeat)) : [],[boardSeat])
 const boardPins=presentation?.model.pins
 const seatedPins=useMemo(()=>new Map(contacts.map(({id,fallbackLabel}) =>
   [`${boardPart?.id}:${id}`,boardPins?.find(pin => pin.id === id)?.label ?? fallbackLabel ?? id])),[contacts,boardPart?.id,boardPins])
 const boardPinCandidates=useMemo(()=>{
   if(!boardPart)return []
   return Object.entries(plan.pinPoints).flatMap(([key,point])=>{
     if(!key.startsWith(`${boardPart.id}:`) || (boardSeat && !boardPart.boardProfile && !seatedPins.has(key)))return []
     const id=key.slice(boardPart.id.length+1)
     if(boardPart.boardProfile && Object.hasOwn(boardPart.boardProfile.aliases,id))return []
     return [{key,id,point}]
   })
 },[plan.pinPoints,boardPart,boardSeat,seatedPins])
 const worldPinPoints=useMemo(()=>boardPinCandidates.map(({point})=>pointMetres(point)),[boardPinCandidates])
 const pinConnectorSurfaces=useMemo(()=>new Map(boardContactProfile?.pins.map(pin=>[pin.id,{
   nodes:connectorNodes(boardContactProfile.id,pin.header),
   bottom:isFeatherTftBottomConnector(boardContactProfile.id,pin.header),
 }])),[boardContactProfile])
 const only2D=doc.parts.filter(part=>getKitPartProfile(part.type)&&!getAssemblyComponentMesh(part.type))
 const profile=getR2cBreadboard(plan.grid?.spec)
 const planRef=useRef(plan);planRef.current=plan
 const refreshMarker=useRef<()=>void>(()=>{})
 // The selected part also carries its name, so 3D shows the same choice as 2D and the schematic.
 const [partTag,setPartTag]=useState<{id:string;x:number;y:number}>()
 refreshMarker.current=()=>{
   const pins=selectedPartId&&selectedPartId!==boardPart?.id?Object.entries(plan.pinPoints).filter(([key])=>key.startsWith(selectedPartId+':')).map(([,at])=>at):[]
   const middle=pins.length&&scene.current?scene.current.project(pointMetres([0,1,2].map(axis=>pins.reduce((sum,at)=>sum+at[axis],0)/pins.length+(axis===1?14:0)) as Vec3)):undefined
   setPartTag(selectedPartId&&middle?.visible?{id:selectedPartId,x:middle.x,y:middle.y}:undefined)
   const point=plan.pinPoints[selectedEndpointKey] ?? assemblyHolePoint(selectedEndpointKey,plan.grid)
   const renderer=scene.current
   if (selectedLoosePin && renderer && point) {
     // The marker may follow the clicked patch of metal when the registered anchor is recessed.
     const clickedPoint = selectedLooseSurface?.key === selectedEndpointKey && selectedLooseSurface.anchor === point
       ? selectedLooseSurface.pointMm : undefined
     const rect = canvas.current?.getBoundingClientRect()
     if (rect) {
       for (const candidate of clickedPoint ? [clickedPoint, point] : [point]) {
         const projected = renderer.project(pointMetres(candidate))
         if (!projected.visible) continue
         const hit = visibleModelAt(renderer, rect.left + projected.x, rect.top + projected.y)
         if (hit?.partId === selectedLoosePin.part.id && hit.pointMm &&
           looseContactAtSurface(renderer, selectedLoosePin.part, hit)?.key === selectedEndpointKey) {
           setMarker({ endpointKey: selectedEndpointKey, point: projected })
           return
         }
       }
     }
     setMarker(undefined)
     return
   }
   const j5PinId=selectedEndpointKey.startsWith((boardPart?.id??'')+':')?selectedEndpointKey.slice((boardPart?.id.length??0)+1):''
   const j5Contact=getJ5R21Target(boardId)?.contacts.find(c=>c.id===j5PinId)
   if(j5Contact&&renderer&&boardPart){
     const binding=renderer.getJ5GeometryBinding(boardPart.id),placement=plan.placements.find(p=>p.partId===boardPart.id)
     const projected=binding&&placement?renderer.project(pointMetres(localToWorld(placement,j5Contact.viewSurfaceContactPointsMm[j5Face] as Vec3))):undefined
     const rect=canvas.current?.getBoundingClientRect(),hit=projected?.visible&&rect?renderer.pickJ5Contact(rect.left+projected.x,rect.top+projected.y):undefined
     if(projected)projected.visible=Boolean(hit&&hit.partId===boardPart.id&&hit.pinId===j5PinId&&hit.face===j5Face)
     setMarker(projected && { endpointKey: selectedEndpointKey, point: projected });return
   }
   const nanoPad=nanoEveryR26Contact(boardId,j5PinId,boardPart?.boardProfile)
   const placement=plan.placements.find(p=>p.partId===boardPart?.id)
   const visiblePoint=nanoPad&&placement?localToWorld(placement,[nanoPad.anchorMm[0],-nanoPad.copperGeometry.heightMm,nanoPad.anchorMm[2]]):point
   const projected=visiblePoint&&renderer?renderer.project(pointMetres(visiblePoint)):undefined
   if(nanoPad&&projected&&renderer&&boardPart)projected.visible=projected.visible&&renderer.canReachNanoContact(boardPart.id,nanoPad.pinId)
   const testPad = arduinoTestPads(boardPart?.boardProfile?.boardId, boardPart?.boardProfile).find(pad => pad.id === j5PinId)
   if (testPad && projected && renderer) {
     const rect = canvas.current?.getBoundingClientRect()
     const hit = rect && visibleModelAt(renderer, rect.left + projected.x, rect.top + projected.y)
     projected.visible = projected.visible && renderer.pickArduinoTestPad(hit) === testPad.id
   }
   const r8=boardPart?.boardProfile&&r8Contact(boardPart.boardProfile.boardId,selectedEndpointKey.split(':').at(-1)!)
   const r11=boardPart?.boardProfile&&r11Contact(boardPart.boardProfile.boardId,selectedEndpointKey.split(':').at(-1)!)
   const xiaoBottom = hasR6Auxiliary(boardPart?.boardProfile) && bottomContact(selectedEndpointKey.split(':').at(-1)!)
   if(projected&&boardPart&&selectedEndpointKey.startsWith(boardPart.id+':')&&
     (!presentation||presentation.model.pinPicking===false||!renderer?.hasSourceModel(boardPart.id,presentation.model.assetUrl))){
     projected.visible=false
   }
   if(projected&&renderer&&point&&boardPart&&selectedEndpointKey.startsWith(boardPart.id+':')&&!nanoPad&&!r8&&!r11&&!xiaoBottom&&!testPad){
     const pinId=boardPart.boardProfile?.aliases[j5PinId]??j5PinId
     projected.visible=projected.visible&&(!isR13Mapping(boardPart.boardProfile)||!renderer.isUnderneath())&&visiblePinAnchor(renderer,pointMetres(point),boardPart.id,pinId)
   }
   if(projected&&renderer&&r11&&point){
     const rect=canvas.current?.getBoundingClientRect(),radius=(r11.interactionRegion.innerRadiusMm+r11.interactionRegion.outerRadiusMm)/2
     projected.visible=projected.visible&&renderer.isUnderneath()&&Boolean(rect)&&Array.from({length:8},(_,i)=>i).some(i=>{
       const at:Vec3=[point[0]+radius*Math.cos(i*Math.PI/4),point[1],point[2]+radius*Math.sin(i*Math.PI/4)],screen=renderer.project(pointMetres(at)),hit=visibleModelAt(renderer,rect!.left+screen.x,rect!.top+screen.y)
       return hit?.partId===boardPart?.id&&matchesR11SourceHit(boardPart!.boardProfile!.boardId,r11.id,hit?.pointMm,point,hit?.nodeName)
     })
   }
   if(projected&&renderer&&r8){const rect=canvas.current?.getBoundingClientRect(),hit=rect&&visibleModelAt(renderer,rect.left+projected.x,rect.top+projected.y);projected.visible=projected.visible&&(renderer.isUnderneath()===(r8.side==='back'))&&hit?.partId===boardPart?.id&&matchesR8ContactHit(boardPart!.boardProfile!.boardId,r8.id,hit?.pointMm,point)}
   if(projected&&renderer&&xiaoBottom){
     const rect=canvas.current?.getBoundingClientRect(),hit=rect&&visibleModelAt(renderer,rect.left+projected.x,rect.top+projected.y)
     projected.visible=projected.visible&&renderer.isUnderneath()&&hit?.partId===boardPart?.id&&matchesBottomContactHit(selectedEndpointKey.split(':').at(-1)!,hit?.pointMm,point)
   }
   setMarker(projected && { endpointKey: selectedEndpointKey, point: projected })
 }
 useEffect(() => {
   const element = canvas.current
   if (!element) return
   let renderer: AssemblyScene | undefined
   const observer = new ResizeObserver(() => renderer?.resize())

   function disposeRenderer() {
     observer.disconnect()
     scene.current = null
     renderer?.dispose()
     renderer = undefined
   }

   function onContextLost(event: Event) {
     event.preventDefault()
     partDrag.cancel()
     const pointer = drag.current
     drag.current = null
     if (pointer && element?.hasPointerCapture(pointer.pointerId)) element.releasePointerCapture(pointer.pointerId)
     disposeRenderer()
     clearInspectionHover()
     setMarker(undefined)
     setLoading(0)
     setFailed(false)
     setNanoUnavailable(false)
     j5Change.current?.()
     setSceneFailure({
       kind: 'context-lost',
       message: 'WebGL tạm bị mất. Khi trình duyệt khôi phục đồ họa, mô hình sẽ tự mở lại. Bạn vẫn có thể tra cứu linh kiện hoặc chuyển sang 2D.',
     })
   }

   const onContextRestored = () => setSceneGeneration(value => value + 1)
   element.addEventListener('webglcontextlost', onContextLost)
   element.addEventListener('webglcontextrestored', onContextRestored)
   try {
     renderer = AssemblyScene.create(element)
     scene.current = renderer
     renderer.onViewChange = () => {
       // A pointer hit belongs to the camera pose that produced it.
       clearInspectionHover()
       refreshMarker.current()
       latestWire.current.refresh()
       setUnderside(renderer?.isUnderneath() ?? false)
     }
     renderer.onAssets = state => {
       setLoading(state.loading)
       setFailed(state.failedUrls.length > 0)
       setNanoUnavailable(Boolean(state.nanoUnavailable))
       refreshMarker.current()
       latestWire.current.refresh()
       j5Change.current?.()
     }
     renderer.update(planRef.current)
     renderer.setPreset(recoveryPreset.current)
     observer.observe(element)
     if (element.ownerDocument.activeElement === retryStartupButton.current) pinPicker.current?.focus()
     setSceneFailure(undefined)
   } catch (reason) {
     disposeRenderer()
     setLoading(0)
     setMarker(undefined)
     setSceneFailure({
       kind: 'startup',
       message: reason instanceof Error ? reason.message : 'Không mở được WebGL. Bạn có thể tiếp tục ở chế độ 2D.',
     })
   }

   return () => {
     element.removeEventListener('webglcontextlost', onContextLost)
     element.removeEventListener('webglcontextrestored', onContextRestored)
     disposeRenderer()
   }
 }, [sceneGeneration])
 useEffect(()=>{scene.current?.update(plan);onJ5GeometryChange?.()},[plan,onJ5GeometryChange])
 useEffect(()=>registerNanoScene?.((partId,pinId)=>scene.current?.canReachNanoContact(partId,pinId)??false),[registerNanoScene])
 useEffect(()=>registerJ5Geometry?.(partId=>scene.current?.getJ5GeometryBinding(partId)),[registerJ5Geometry])
 const j5Change=useRef(onJ5GeometryChange);j5Change.current=onJ5GeometryChange
 useEffect(()=>refreshMarker.current(),[plan,selectedPartId,selectedEndpointKey,selectedLooseSurface,j5Face])
 useEffect(()=>{scene.current?.setSelection(selectedPartId??'');scene.current?.setHighlights([], [...litPartIds])},[selectedPartId,litPartIds,sceneGeneration])
 useEffect(() => {
   const styles = new Map<string, SceneWireStyle>()
   for (const wire of doc.wires) {
     styles.set(wire.id, {
       color: wireRoleColors[wire.role ?? 'signal'],
       stripes: wireSignals.get(wire.id)?.flowing === true,
       direction: 0,
       selected: wire.id === selectedWireId,
       netHighlighted: highlightedNet?.wireIds.has(wire.id),
     })
   }
   scene.current?.setWireStyles(styles, false)
 }, [doc.wires, wireSignals, selectedWireId, highlightedNet, sceneGeneration])
 function inspectContact(partId: string, key: string) {
   if (!editingEnd) onSelectPart(partId)
   onInspectEndpoint(key)
 }
 function cancelWireEdit() {
   setWireEdit(undefined)
   onInspectEndpoint('')
 }
 function selectSceneWire(id: string) {
   setWireEdit(undefined)
   clearInspectionHover()
   setSelectedNc(undefined)
   setSelectedFeature('')
   onSelectWire(id)
 }
 const drag = useRef<{ pointerId: number; x: number; y: number; moved: boolean } | null>(null)
 function moveCanvasPointer(event: React.PointerEvent<HTMLCanvasElement>) {
   if (partDrag.move(event)) return
   const pointer = drag.current
   if (!pointer) {
     if (!movingPart && event.pointerType !== 'touch' && !event.buttons) queueHover(event.clientX, event.clientY)
     return
   }
   if (pointer.pointerId !== event.pointerId) return
   const dx = event.clientX - pointer.x, dy = event.clientY - pointer.y
   // Keep the initial point until the drag starts so the first rotation includes the full displacement.
   if (!pointer.moved && Math.abs(dx) + Math.abs(dy) <= 3) return
   pointer.moved = true
   pointer.x = event.clientX
   pointer.y = event.clientY
   if (dx || dy) scene.current?.rotate(dx * .006, dy * .006, 'next-frame')
 }
 function visiblePinAnchor(renderer:AssemblyScene,point:Vec3,partId:string,pinId:string) {
   const connector=pinConnectorSurfaces.get(pinId)
   const facing=connector?.nodes.length&&connector.bottom===renderer.isUnderneath()
   return renderer.isPointVisible(point,facing?{partId,nodes:connector.nodes}:undefined)
 }
 function looseContactAtSurface(renderer: AssemblyScene, part: CircuitPartV2, hit: ScenePick): { key?: string; ncPad?: number } | undefined {
   const placement = plan.placements.find(item => item.partId === part.id)
   if (!placement?.assetUrl || placement.kind === 'fallback-box' || !renderer.hasSourceModel(part.id, placement.assetUrl)) return undefined
   const kitContact = getAssemblyKitContact(placement.type, placement.assetUrl, hit.nodeName)
   if (kitContact) return kitContact.pinId ? { key: part.id + ':' + kitContact.pinId } : { ncPad: kitContact.pad }
   const catalog = placement.kind === 'component-parametric' ? getCatalogPart(placement.type) : undefined
   if (catalog?.id === placement.type && (catalog.revision === 'R4' || catalog.revision === 'R5')) {
     // These package meshes name each metal surface after the same source pad used by the catalog.
     const pad = /^Contact ([1-9]\d*)$/.exec(hit.nodeName)?.[1]
     const pin = pad && catalog.pins.find(candidate => String(candidate.pad) === pad)
     const key = pin && `${part.id}:${pin.id}`
     return key && plan.pinPoints[key] ? { key } : undefined
   }
   if (!hit.pointMm) return undefined
   const footprintContact = hit.surfaceColor && groupedSurfacePad(placement, hit.pointMm, hit.surfaceColor)
   if (footprintContact) {
     const key = footprintContact.pinId && `${part.id}:${footprintContact.pinId}`
     return key && plan.pinPoints[key] ? { key } : undefined
   }
   const [x, y, z] = hit.pointMm
   const meshPins = getAssemblyComponentMesh(placement.type)?.pinsMm
   let match: string | undefined
   for (const pin of boardPartPins(part)) {
     if (!meshPins?.[pin.id] && !placement.legs?.some(leg => leg.pinId === pin.id)) continue
     const key = `${part.id}:${pin.id}`
     const point = plan.pinPoints[key]
     if (!point || Math.hypot(x - point[0], y - point[1], z - point[2]) > LOOSE_TERMINAL_PICK_RADIUS_MM) continue
     if (match) return undefined
     match = key
   }
   return match ? { key: match } : undefined
 }
 function chooseWireContact(key:string, choice?:J5ContactChoiceR21) {
   if (!wire.active || !onConnectEndpoint) return
   const partId=key.startsWith('bb1:') ? 'bb1' : key.slice(0,key.lastIndexOf(':'))
   const pinId=key.slice(partId.length+1),part=doc.parts.find(p=>p.id===partId)
   const point=assemblyWirePoint(key,plan), placement=plan.placements.find(p=>p.partId===partId)
   const seated=boardSeat && part?.type==='board' && contacts.find(p=>p.id===pinId)
   const issue=(partId==='bb1' ? undefined : boardPinConnectionIssue(part,pinId)) ??
     (seated ? seated.exposedHoleId ? 'Chân đã cắm vào breadboard. Chọn lỗ '+seated.exposedHoleId.slice(4)+' thay vì chân này.' : 'Chân đã cắm và chưa có lỗ jumper trống ở hàng này.' : undefined) ??
     (!point || !placement?.assetUrl || !scene.current?.hasSourceModel(partId,placement.assetUrl) ? 'Điểm này chưa có vị trí 3D khả dụng. Hãy dùng bàn 2D.' : undefined)
   setWireIssue(issue??'')
   if(!issue){inspectContact(partId,key);onConnectEndpoint(key,choice)}
 }
 function wireHit(x:number,y:number,hover:boolean,key?:string,choice?:J5ContactChoiceR21) {
   if(!wire.active) return false
   if(hover){wire.hover(key,key ? terminalLabel(key,loosePartPin(looseParts,key)?.label) : undefined,x,y);return true}
   if(key)chooseWireContact(key,choice)
   else setWireIssue('Không thấy chân hoặc lỗ hợp lệ ở đây. Xoay hoặc phóng gần mạch rồi chọn lại.')
   return true
 }
 function inspectAt(x:number,y:number,hover=false) {
   const renderer=scene.current, rect=canvas.current?.getBoundingClientRect()
   if(!renderer||!rect)return
   if (movingPart) {
     if (hover || loading || failed || renderer.isUnderneath()) return
     const surface = renderer.pickSurface(x, y)
     if (surface && (surface.kind !== 'part' || surface.hit.partId !== 'bb1')) return
     const target = holeAt(renderer, x, y)
     if (target?.hole.kind === 'grid') movePartControls?.place(target.id)
     return
   }
   if (hover) setHoveredNc(undefined)
   else setSelectedNc(undefined)
   const j5=renderer.pickJ5Contact(x,y)
   if(j5){
     const key=j5.partId+':'+j5.pinId
     if(wireHit(x,y,hover,key,{endpoint:{kind:'pin',partId:j5.partId,pinId:j5.pinId},face:j5.face}))return
     if(hover){setHoveredPin(key);setHoveredFeature(undefined);setHoveredPartId(undefined);return}
     setJ5Face(j5.face);inspectContact(j5.partId,key);return
   }
   const nano=renderer.pickNanoContact(x,y)
   if(nano){
     const key=nano.partId+':'+nano.pinId
     if(wireHit(x,y,hover,key))return
     if(hover){setHoveredPin(key);setHoveredFeature(undefined);setHoveredPartId(undefined);return}
     inspectContact(nano.partId,key);return
   }
   const surface=renderer.pickSurface(x,y)
   if(surface?.kind==='jumper'){
     if(wireHit(x,y,hover))return
     if (hover) clearInspectionHover()
     else selectSceneWire(surface.wireId)
     return
   }
   const surfacePick=surface?.hit
   const testPad = renderer.pickArduinoTestPad(surfacePick)
   if (testPad && surfacePick) {
     const key = surfacePick.partId + ':' + testPad
     if(wireHit(x,y,hover,key))return
     if (hover) {
       setHoveredPin(key)
       setHoveredFeature(undefined)
       setHoveredPartId(undefined)
     } else {
       inspectContact(surfacePick.partId, key)
     }
     return
   }
   const boardFeature = surfacePick && surfacePick.partId === boardPart?.id && inspectionModel
     ? boardFeatureAtNode(inspectionModel, surfacePick.nodeName) : undefined
   const hitBoardBody = boardFeatureInspectionFace(boardFeature) || boardFeature?.sourceInspection?.nodeName
     || boardFeature?.topReference || boardFeature?.inspectionAliases?.length
     ? surfacePick?.nodeName : undefined
   const loosePart = surfacePick && looseParts.find(part => part.id === surfacePick.partId)
   if (loosePart && surfacePick?.pointMm) {
     const terminal = looseContactAtSurface(renderer, loosePart, surfacePick)
     if (terminal?.ncPad !== undefined) {
       if(wireHit(x,y,hover))return
       const contact = { partId: loosePart.id, pad: terminal.ncPad }
       if (hover) {
         setHoveredNc(contact)
         setHoveredPin('')
         setHoveredFeature(undefined)
         setHoveredPartId(undefined)
       } else {
         setSelectedNc(contact)
         setSelectedFeature('')
         inspectContact(loosePart.id, '')
       }
       return
     }
     const endpoint = terminal?.key
     if (endpoint) {
       if(wireHit(x,y,hover,endpoint))return
       if (hover) {
         setHoveredPin(endpoint)
         setHoveredFeature(undefined)
         setHoveredPartId(undefined)
       } else {
         setSelectedLooseSurface({ key: endpoint, anchor: plan.pinPoints[endpoint], pointMm: surfacePick.pointMm })
         setSelectedFeature('')
         inspectContact(loosePart.id, endpoint)
       }
       return
     }
   }
   if(boardPart && presentation && presentation.model.pinPicking!==false &&
     renderer.hasSourceModel(boardPart.id,presentation.model.assetUrl) && !loosePart) {
     const screenPins=renderer.projectPoints(worldPinPoints)
     const candidates=boardPinCandidates.flatMap(({key,id,point},index)=>{
       const screen=screenPins[index]
       const bottom=hasR6Auxiliary(boardPart.boardProfile)&&bottomContact(id)
       if(isReferenceTestPadId(id)||nanoEveryR26Contact(boardId,id,boardPart.boardProfile))return []
       if(isJ5R21Pin(boardPart.boardProfile?.boardId??presentation.model.id,id,boardPart.boardProfile))return []
       const r8=boardPart.boardProfile&&r8Contact(boardPart.boardProfile.boardId,id)
       const r11=boardPart.boardProfile&&r11Contact(boardPart.boardProfile.boardId,id)
       if(r11)return screen.visible&&renderer.isUnderneath()&&surfacePick?.partId===boardPart.id&&matchesR11SourceHit(boardPart.boardProfile!.boardId,id,surfacePick.pointMm,point,surfacePick.nodeName)?[{key,distance:0}]:[]
       if(r8&&((renderer.isUnderneath()!==(r8.side==='back'))||surfacePick?.partId!==boardPart.id||!matchesR8ContactHit(boardPart.boardProfile!.boardId,id,surfacePick.pointMm,point)))return []
       if(hasR6Auxiliary(boardPart.boardProfile)){
         if(bottom&&(!renderer.isUnderneath()||surfacePick?.partId!==boardPart.id||!matchesBottomContactHit(id,surfacePick.pointMm,plan.pinPoints[key])))return []
         if(!bottom&&renderer.isUnderneath())return []
       }
       // The enlarged pin target must not cover a directly hit body on another footprint.
       if (hitBoardBody && !r8 && !bottom && !pinConnectorSurfaces.get(id)?.nodes.includes(hitBoardBody)) return []
       const distance=Math.hypot(screen.x+rect.left-x,screen.y+rect.top-y)
       if(!screen.visible||distance>8||(isR13Mapping(boardPart.boardProfile)&&renderer.isUnderneath()))return []
       // Revision-specific surface checks above already verified their contacts.
       return (r8||bottom||visiblePinAnchor(renderer,worldPinPoints[index],boardPart.id,id))?[{key,distance}]:[]
     }).sort((a,b)=>a.distance-b.distance)
     const first=candidates[0]
     if(first && (!candidates[1] || candidates[1].distance-first.distance>1)) {
       if(wireHit(x,y,hover,first.key))return
       if(hover){setHoveredPin(first.key);setHoveredFeature(undefined);setHoveredPartId(undefined);return}
       inspectContact(boardPart.id, first.key)
       return
     }
   }
   if(wire.active){wireHit(x,y,hover,assemblyWireHoleAt(renderer,plan,x,y)??undefined);return}
   const pick=surfacePick
   if(hover){setHoveredPin('');setHoveredFeature(previous=>previous?.id===boardFeature?.id?previous:boardFeature);setHoveredPartId(loosePart?.id);return}
   setSelectedFeature(boardFeature?.id??'')
   if (profile && plan.grid && !failed && (!pick || pick.partId === 'bb1')) {
     const target = holeAt(renderer, x, y)
     if (target) {
       inspectContact('bb1', target.id)
       return
     }
   }
   if(pick){onSelectPart(pick.partId);onInspectEndpoint('')}
 }

 function holeAt(renderer: AssemblyScene, x: number, y: number) {
   const grid = plan.grid
   const hit = grid && renderer.planePoint(x, y, grid.topY)
   if (!grid || !hit) return null
   const local: Vec3 = [hit[0] - grid.originX, grid.topY, hit[1] - grid.originZ]
   const hole = snapNearest(local, grid)
   const point = hole && holeToMm(hole, grid)
   const id = hole && formatHole(hole, grid.spec)
   return hole && point && id && Math.hypot(point[0] - local[0], point[2] - local[2]) <= 1.1 ? { hole, id } : null
 }
 // Coalesce movement but retain the final pointer position inside the throttle window.
 function queueHover(x:number,y:number){
   hoverPointer.current={x,y}
   if (hoverFrame.current || hoverTimer.current) return
   const publish=()=>{
     hoverFrame.current=0
     if(!hoverPointer.current||drag.current)return
     const point=hoverPointer.current;hoverPointer.current=null
     lastHoverTime.current=performance.now();inspectAt(point.x,point.y,true)
   }
   const delay = Math.ceil(lastHoverTime.current + HOVER_INSPECTION_INTERVAL_MS - performance.now())
   if (delay > 0) {
     hoverTimer.current = window.setTimeout(() => {
       hoverTimer.current = 0
       hoverFrame.current = requestAnimationFrame(publish)
     }, delay)
   } else {
     hoverFrame.current = requestAnimationFrame(publish)
   }
 }
 /** Leaving the canvas returns to the selected component. With none selected, the last one stays,
  * so the pointer can reach its pad table. */
 function clearInspectionHover(keepFeature = false) {
   wire.clear()
   hoverPointer.current = null
   window.clearTimeout(hoverTimer.current)
   hoverTimer.current = 0
   cancelAnimationFrame(hoverFrame.current)
   hoverFrame.current = 0
   setHoveredPin('')
   setHoveredPartId(undefined)
   setHoveredNc(undefined)
   if (!keepFeature || selectedFeature) setHoveredFeature(undefined)
 }
 function cancelCanvasGesture(event: React.PointerEvent<HTMLCanvasElement>) {
   if (partDrag.abort(event)) return
   if (drag.current?.pointerId !== event.pointerId) return
   drag.current = null
   scene.current?.finishRotation()
   clearInspectionHover()
 }
 function selectEndpointFromList(key: string) {
   clearInspectionHover()
   setFocusedPin('')
   setFocusedPartId(undefined)
   if (movingPart) {
     movePartControls?.place(key)
     return
   }
   if(wire.active){
     const endpoint={kind:'pin' as const,partId:key.slice(0,key.lastIndexOf(':')),pinId:key.slice(key.lastIndexOf(':')+1)}
     const choice=isJ5R21Endpoint(doc,endpoint) ? {endpoint,face:j5Face} : undefined
     chooseWireContact(key,choice)
     return
   }
   const face = boardContactInspectionFace(boardPart, key)
   if (face) scene.current?.setPreset(face)
   inspectContact(key.startsWith('bb1:') ? 'bb1' : key.slice(0, key.lastIndexOf(':')), key)
 }
 const allPinChoices = useMemo(() => doc.parts.flatMap(part => boardPartPins(part)
   .filter(pin => !part.boardProfile || !Object.hasOwn(part.boardProfile.aliases, pin.id))
   .map(pin => ({ key: `${part.id}:${pin.id}`, label: `${part.id} · ${pin.label}` }))), [doc.parts])
 const pinChoices = useMemo(() => {
   const query = filter.trim()
   if (!query) return movingPart ? [] : allPinChoices
   const matches = createCircuitPinSearch(query)
   const choices = movingPart ? [] : allPinChoices.filter(pin => matches(`${pin.label} ${pin.key}`))
   const code = query.replace(/^bb1:/i, '')
   const holeId = `bb1:${code.includes(':') ? code.toUpperCase() : code.toLowerCase()}`
   const hole = plan.grid && parseHole(holeId, plan.grid.spec)
   if (hole && (!movingPart || hole.kind === 'grid')) {
     choices.unshift({ key: holeId, label: `Lỗ ${holeId.slice(4)}` })
   }
   return choices
 }, [allPinChoices, filter, movingPart, plan.grid])
 const listPinHover = useInspectionListHover(pinChoices)
 const pinKey = listPinHover.id || hoveredPin || focusedPin || selectedEndpointKey
 const inspectedLoosePin = pinKey === selectedEndpointKey ? selectedLoosePin : loosePartPin(looseParts, pinKey)
 function terminalLabel(key: string, looseLabel?: string) {
   if (key.startsWith('bb1:')) return `Lỗ ${key.slice(4)}`
   return seatedPins.get(key) ?? looseLabel ?? (key.startsWith(`${boardPart?.id}:`)
     ? presentation?.pinLabels[key.slice(key.lastIndexOf(':') + 1)] ?? key
     : key)
 }
 const selectedPinLabel = terminalLabel(selectedEndpointKey, selectedLoosePin?.label)
 const pendingKey = pendingEndpoint?.kind === 'pin' ? `${pendingEndpoint.partId}:${pendingEndpoint.pinId}` : undefined
 const pendingLabel = pendingKey ? terminalLabel(pendingKey, loosePartPin(looseParts, pendingKey)?.label)
   : pendingEndpoint?.kind === 'hole' ? `Lỗ ${pendingEndpoint.holeId.slice(4)}` : undefined
 const selectedPinSeparator=selectedEndpointKey.lastIndexOf(':')
 const selectedNanoPad=boardPart&&selectedEndpointKey.startsWith(boardPart.id+':')&&nanoEveryR26Contact(boardId,selectedEndpointKey.slice(boardPart.id.length+1),boardPart.boardProfile)
 const selectedConnectionIssue=selectedPinSeparator<0?undefined:boardPinConnectionIssue(doc.parts.find(part=>part.id===selectedEndpointKey.slice(0,selectedPinSeparator)),selectedEndpointKey.slice(selectedPinSeparator+1))
   ?? (selectedNanoPad&&!marker?.visible?'Pad mặt dưới chưa tiếp cận được. Xoay board hoặc kiểm tra phần bị che.':undefined)
 const pinInfo=boardPart && pinKey.startsWith(boardPart.id+':') ? boardContactProfile?.pins.find(pin=>pin.id===pinKey.slice(boardPart.id.length+1)) : undefined
 const pinInspectionReason = pinInfo && boardPinInspectionReason(pinInfo)
 const inspectedTestPad = arduinoTestPads(boardPart?.boardProfile?.boardId, boardPart?.boardProfile).find(pad => pad.id === pinInfo?.id)
 const showHiddenPinNote = pinKey === selectedEndpointKey && marker?.visible === false &&
   !selectedConnectionIssue && !pinInspectionReason && !error && !loading && boardPart && presentation &&
   presentation.model.pinPicking !== false && scene.current?.hasSourceModel(boardPart.id, presentation.model.assetUrl)
 const pinBoardId=getBenchBoardProfile(boardId)?.id
 const pinIdentity=pinBoardId&&pinInfo?`${pinBoardId}:${pinInfo.id}`:''
 const [pinDetails,setPinDetails]=useState<{identity:string;pin?:BoardPin;failed?:boolean}>()
 useEffect(()=>{
   const request=new AbortController()
   if(pinBoardId&&pinInfo&&!inspectedTestPad)void loadBoardPinDetails(pinBoardId,pinInfo.id,request.signal).then(pin=>setPinDetails({identity:pinIdentity,pin,failed:!pin})).catch(()=>{if(!request.signal.aborted)setPinDetails({identity:pinIdentity,failed:true})})
   return()=>request.abort()
 },[pinBoardId,pinInfo?.id,pinIdentity,inspectedTestPad])
 const scopedJ5Detail=pinInfo&&isJ5R21Pin(boardPart?.boardProfile?.boardId,pinInfo.id,boardPart?.boardProfile)?presentation?.model.pins.find(pin=>pin.id===pinInfo.id):undefined
 const scopedNanoDetail=pinInfo&&nanoEveryR26Contact(boardId,pinInfo.id,boardPart?.boardProfile)?presentation?.model.pins.find(pin=>pin.id===pinInfo.id):undefined
 const pinDetail=scopedNanoDetail??scopedJ5Detail??(pinDetails?.identity===pinIdentity?pinDetails?.pin:undefined)
 const selectedFeatureInfo=inspectionModel?.features.find(feature=>feature.id===selectedFeature)
 const inspectedFeature=hoveredFeature??selectedFeatureInfo
 const [cadSearch, setCadSearch] = useState('')
 const catalogFeatures = inspectionModel?.features
 const matchingFeatures = useMemo(() => findBoardInspectionFeatures(catalogFeatures ?? [], cadSearch), [catalogFeatures, cadSearch])
 const catalogOptions = useMemo(() => matchingFeatures.map(feature => <option key={feature.id} value={feature.id}>
   {feature.designator && !feature.name.includes(feature.designator) ? `${feature.designator} · ` : ''}{feature.name}
 </option>), [matchingFeatures])
 const retainedFeature = selectedFeatureInfo && !matchingFeatures.some(feature => feature.id === selectedFeature) ? selectedFeatureInfo : undefined
 const cadPicker = useRef<HTMLSelectElement>(null)
 const cadPickerSummary = useRef<HTMLElement>(null)
 const cadSelectionStatusId = useId()
 const mappedNodes=boardPart?scene.current?.loadedNodeNames(boardPart.id):undefined
 const hasFeatureMesh = (feature: BoardFeature) => Boolean(mappedNodes && inspectionModel &&
   boardFeatureNodeNames(inspectionModel, feature.id).some(name => mappedNodes.has(name)))
 const canFocusFeature = selectedFeatureInfo && hasFeatureMesh(selectedFeatureInfo)
 return <section className="freestyle-assembly" data-assembly-wiring={wire.active || undefined} aria-label="Lắp mạch 3D" onPointerLeave={()=>setHoveredFeature(undefined)} onBlur={event=>{if(!event.currentTarget.contains(event.relatedTarget))setHoveredFeature(undefined)}} onKeyDownCapture={() => {listPinHover.clear();listPartHover.clear()}} onKeyDown={event => {
   if (event.key !== 'Escape' || event.defaultPrevented) return
   if (wire.active) {event.preventDefault();wire.stop();setWireIssue('');return}
   if (partDrag.cancel()) { event.preventDefault(); return }
   if (movingPart) {
     event.preventDefault()
     movePartControls?.cancel()
     pinPicker.current?.focus({ preventScroll: true })
     return
   }
   if (showPartDetails) {
     event.preventDefault()
     closePartDetails()
     return
   }
   if (editingEnd) {
     event.preventDefault()
     cancelWireEdit()
     pinPicker.current?.focus({ preventScroll: true })
     return
   }
   if (!pendingEndpoint || !onConnectEndpoint) return
   event.preventDefault()
   onCancelPending()
 }}>
   <div className="freestyle-assembly-meta">
     <strong>{presentation?.name??'Bàn chưa chọn board'}</strong>
     <span>{loading?'Đang tải model…':failed?'Một model chưa tải được':error?'3D không khả dụng':'Hình tham khảo'}</span>
     {boardSeat && <span className="freestyle-assembly-seat" data-board-seat-3d={boardSeat.column}>Đã cắm {contacts.length} chân lên Adafruit #239 tại cột {boardSeat.column}.</span>}
   </div>
   {onConnectEndpoint && <AssemblyWireToolbar tool={wire} pendingLabel={pendingLabel}
     notice={wireIssue || wireNotice} disabled={Boolean(loading || error || movingPart)}
     beforeStart={()=>{clearInspectionHover();setWireEdit(undefined);setSelectedFeature('');setWireIssue('')}}/>}
   <div className="freestyle-assembly-stage" ref={stageRef} data-fit-assembly={fittedHeight ? true : undefined} style={fittedHeight ? {height:fittedHeight} : undefined}>
     <div className="freestyle-view-controls assembly-wire-camera" aria-label="Điều khiển cảnh 3D">
      <button ref={rotateLeftButton} disabled={Boolean(error)} onClick={()=>scene.current?.rotate(-Math.PI/9,0)} aria-label="Xoay trái 3D">↶</button><button disabled={Boolean(error)} onClick={()=>scene.current?.rotate(Math.PI/9,0)} aria-label="Xoay phải 3D">↷</button><button disabled={Boolean(error)} onClick={()=>scene.current?.zoom(-1)} aria-label="Thu nhỏ 3D">−</button><button disabled={Boolean(error)} onClick={()=>scene.current?.zoom(1)} aria-label="Phóng to 3D">+</button><button disabled={Boolean(error)} onClick={()=>scene.current?.setPreset('top')}>Nhìn từ trên</button><button disabled={Boolean(error)} onClick={()=>scene.current?.setPreset('bottom')}>Nhìn từ dưới</button><button disabled={Boolean(error)} onClick={()=>scene.current?.resetView()}>Vừa mạch</button>
     </div>
     <canvas ref={canvas} tabIndex={-1} style={movingPart ? { cursor: 'crosshair' } : partDrag.previewKind ? { cursor: 'grabbing' } : undefined} aria-label="Mô hình mạch 3D. Kéo nền để xoay; kéo thân linh kiện để di chuyển. Có thể dùng các nút camera."
       onPointerDown={event => {
         if (!scene.current || drag.current || !event.isPrimary || event.button !== 0) return
         if (movingPart || wire.active) event.currentTarget.focus({ preventScroll: true })
         clearInspectionHover()
         const { clientX: x, clientY: y, pointerId } = event
         const renderer = scene.current
         if (onDropParts && !wire.active && !movingPart && !pendingEndpoint && !editingEnd && !error && !loading && !failed && !renderer.isUnderneath()) {
           const surface = renderer.pickSurface(x, y)
           const hit = surface?.kind === 'part' ? surface.hit : undefined
           const part = hit && looseParts.find(item => item.id === hit.partId)
           if (hit && part && partDrag.canStart(part.id) && !looseContactAtSurface(renderer, part, hit)
             && partDrag.start(event, part.id)) return
         }
         drag.current = { pointerId, x, y, moved: false }
         event.currentTarget.setPointerCapture(event.pointerId)
       }}
       onPointerMove={moveCanvasPointer} onPointerLeave={() => clearInspectionHover(true)}
       onPointerCancel={cancelCanvasGesture} onLostPointerCapture={cancelCanvasGesture}
       onPointerUp={event => {
         const moved = partDrag.finish(event)
         if (moved) {
           if (moved === 'click') inspectAt(event.clientX, event.clientY)
           return
         }
         const pointer = drag.current
         if (pointer?.pointerId !== event.pointerId) return
         drag.current = null
         scene.current?.finishRotation()
         if (!pointer.moved && event.button === 0) inspectAt(event.clientX, event.clientY)
       }} />
     <AssemblyWirePreview tool={wire}/>
     {partDrag.message && <div role="status" data-assembly-move-preview={partDrag.previewKind}
       style={{ ...assemblyMoveStatusStyle, background: partDrag.invalid ? '#9f3127' : assemblyMoveStatusStyle.background }}>{partDrag.message}</div>}
     {!wire.active && partTag && !(marker?.visible) && !error && <span className="freestyle-assembly-part" data-selected-part={partTag.id} style={{left:partTag.x,top:partTag.y}}>{getComponentDefinition(doc.parts.find(part=>part.id===partTag.id)?.type??'')?.label ?? partTag.id} · {partTag.id}</span>}
     {!wire.active && marker?.visible && !error && <span className="freestyle-assembly-pin" data-pin-key={selectedEndpointKey} style={{left:marker.x,top:marker.y}}>{selectedPinLabel}</span>}
     {unconnectedKitPin && unconnectedKitPart ? <aside className="freestyle-part-preview-overlay" role="status" aria-label="Chân không kết nối" data-loose-nc-pad={unconnectedKitPin.pad}>
       <strong>{circuitPartLabel(unconnectedKitPart.type)} · Chân {unconnectedKitPin.pad} (NC)</strong>
       <p>Chân này để hở, chỉ dùng để tra cứu.</p>
     </aside> : hoveredPart ? <CircuitPartPreview part={hoveredPart} overlay />
       : selectedLoosePart && !focusedPart && !showPartDetails && <CircuitPartPreview part={selectedLoosePart} selected overlay />}
   </div>
   {selectedLoosePart && !wire.active && <div className="freestyle-feature-actions">
     <button ref={partDetailsButton} type="button" aria-expanded={showPartDetails}
       onClick={() => showPartDetails ? closePartDetails() : onInspectPart(selectedLoosePart.id)}>Xem chi tiết linh kiện đã chọn</button>
     <button type="button" disabled={!canFocusLoosePart} title={canFocusLoosePart ? 'Giữ góc đang nhìn' : 'Cần có mô hình 3D đã tải để phóng gần'}
       onClick={focusLoosePart}>Phóng gần linh kiện rời</button>
     {movePartControls && plan.grid && selectedLoosePart.mount.kind === 'breadboard' && <button type="button" disabled={Boolean(movingPart || loading || failed || error)}
       onMouseDown={event => {
         // The list preview can scroll this button out of the pointer's path when it loses focus.
         if (focusedPart) event.preventDefault()
       }} onClick={() => {
       clearInspectionHover()
       setFilter('')
       setWireEdit(undefined)
       scene.current?.setPreset('top')
       movePartControls.begin(selectedLoosePart.id)
       pinPicker.current?.focus({ preventScroll: true })
     }}>Di chuyển trong 3D</button>}
     {partDrag.loose(selectedLoosePart.id) && partDrag.canStart(selectedLoosePart.id) &&
       <details><summary>Dời linh kiện rời</summary><div role="group" aria-label="Dời linh kiện rời 5 mm">
         {([['trái',-1,0,'←'],['phải',1,0,'→'],['lên',0,-1,'↑'],['xuống',0,1,'↓']] as const).map(([name,x,z,label])=>
           <button key={name} type="button" aria-label={'Dịch '+name+' 5 mm'}
             onClick={()=>partDrag.nudge(selectedLoosePart.id,x,z)}>{label}</button>)}
       </div></details>}
     {movingPart && <button type="button" onClick={() => {
       movePartControls?.cancel()
       pinPicker.current?.focus({ preventScroll: true })
     }}>Hủy di chuyển</button>}
   </div>}
   {selectedLoosePart && showPartDetails && <CircuitPartInspector key={selectedLoosePart.id} part={selectedLoosePart} onClose={closePartDetails}
     onSave={onChangePartValue && (value => onChangePartValue(selectedLoosePart.id, value))} />}
   {r39Geometry.state === 'unavailable' && <p className="freestyle-note" role="status">Chưa tải được vùng đồng R39. <button type="button" className="freestyle-button" onClick={r39Geometry.retry}>Thử tải lại vùng đồng R39</button></p>}
   <p className="sr-only" role="status" aria-label="Lựa chọn linh kiện trên board">
     <span id={cadSelectionStatusId}>{selectedFeatureInfo ? boardFeatureDescription(selectedFeatureInfo) : ''}</span>
   </p>
   {inspectedFeature && <aside role="status" aria-live="off" className="freestyle-inspection-info" data-board-feature-3d={inspectedFeature.id}>{boardFeatureDescription(inspectedFeature)}
    <BoardCadPadTable feature={inspectedFeature} boardId={inspectionModel?.id??''}/>
   </aside>}
   {selectedFeatureInfo&&<div className="freestyle-feature-actions" role="group" aria-label="Thao tác linh kiện đang chọn" data-selected-feature-actions={selectedFeatureInfo.id}>
    <span>Đang chọn: {boardFeatureDisplayName(selectedFeatureInfo)}</span>
    <button type="button" disabled={loading > 0 || !canFocusFeature} title={canFocusFeature ? 'Căn camera theo mesh của mục đang chọn, giữ mặt đang nhìn' : 'Mục đang chọn chưa có mesh để phóng gần'} onClick={() => {
      if (boardPart && inspectionModel) scene.current?.focusFeature(boardPart.id, boardFeatureNodeNames(inspectionModel, selectedFeatureInfo.id))
    }}>Phóng gần linh kiện</button>
    <button type="button" onClick={event => {
      if (event.currentTarget === event.currentTarget.ownerDocument.activeElement) {
        const focusTarget = cadPicker.current?.closest('details')?.open ? cadPicker.current : cadPickerSummary.current
        focusTarget?.focus()
      }
      clearInspectionHover()
      setSelectedFeature('')
    }}>Đóng thông tin linh kiện3D</button>
   </div>}
   {getJ5R21Target(boardId)&&boardPart?.boardProfile?.measurementContactsRevision&&<label>Mặt tiếp xúc J5<select aria-label="Mặt tiếp xúc J5 3D" value={j5Face} onChange={e=>setJ5Face(e.target.value as J5ContactFace)}><option value="top">Mặt trên</option><option value="bottom">Mặt dưới</option></select></label>}
   <details className="freestyle-pin-list"><summary ref={pinPicker}>{movingPart ? 'Chọn lỗ để đặt linh kiện' : wire.active ? 'Chọn chân / lỗ theo tên' : `Chọn chân trong 3D (${pinChoices.length})`}</summary>
     <p>Dùng Tab để xem thông tin chân. Nhấn Enter hoặc phím cách để chọn.</p>
     {plan.grid && <p>Nhập mã lỗ breadboard như 12c{plan.grid.rails.length > 0 ? ' hoặc T+:2' : ''} để chọn lỗ.</p>}
     <label className="freestyle-filter">{movingPart ? 'Tìm lỗ trên breadboard' : 'Tìm chân 3D'}<input type="search" placeholder={movingPart ? 'Ví dụ 9c' : undefined} value={filter} onFocus={() => clearInspectionHover()} onChange={event=>setFilter(event.target.value)}/></label>
     <div role="group" aria-label="Tất cả chân trong 3D" {...inspectionListPointerHandlers}>
       {pinChoices.map(pin => <button type="button" key={pin.key} data-pin-key={pin.key} aria-pressed={selectedEndpointKey === pin.key}
         {...listPinHover.handlers(pin.key)}
         aria-describedby={pinInfo && pin.key === pinKey ? pinDescriptionId : undefined}
         onFocus={() => {
           // A preview can move the list between pointer down and the native click.
           if (pointerInspectionActivation.current) return
           clearInspectionHover()
           setFocusedPin(pin.key)
         }}
         onBlur={() => { if (!pointerInspectionActivation.current) setFocusedPin('') }}
         onClick={() => selectEndpointFromList(pin.key)}>{pin.label}</button>)}
     </div>
     {filter.trim() && !pinChoices.length && <p role="status">{movingPart ? 'Không tìm thấy lỗ cắm phù hợp.' : 'Không tìm thấy chân phù hợp.'}</p>}
   </details>
   {!wire.active && selectedEndpointKey && (onConnectEndpoint || editingEnd) && <button type="button" className="freestyle-button" disabled={Boolean(selectedConnectionIssue)} title={selectedConnectionIssue} onClick={() => {
      const endpoint = { kind: 'pin' as const, partId: selectedEndpointKey.slice(0, selectedPinSeparator), pinId: selectedEndpointKey.slice(selectedPinSeparator + 1) }
      const choice = isJ5R21Endpoint(doc, endpoint) ? { endpoint, face: j5Face } : undefined
      if (editingEnd && selectedWire) {
        if (onEditWireEndpoint?.(selectedWire.id, editingEnd, selectedEndpointKey, choice)) setWireEdit(undefined)
      } else onConnectEndpoint?.(selectedEndpointKey, choice)
    }}>{editingEnd ? 'Chuyển đầu dây tới' : 'Nối dây tại'} {selectedPinLabel}</button>}
   {!wire.active && pendingLabel && onConnectEndpoint && <div className="freestyle-wire-actions">
     <span role="status">Đang nối từ {pendingLabel}</span>
     <button type="button" className="freestyle-button" aria-keyshortcuts="Escape" onClick={() => {
       onCancelPending()
       pinPicker.current?.focus({ preventScroll: true })
     }}>Hủy nối dây</button>
   </div>}
   {underside&&<p role="note">Đang nhìn từ dưới. Breadboard có thể che mặt dưới board.</p>}
   <aside role="status" className={pinInfo ? 'freestyle-inspection-info' : 'sr-only'}>
     {pinInfo && <>
       <strong>{pinInfo.label} · {pinInfo.header}.{pinInfo.pad}</strong>
       <div id={pinDescriptionId}>
         {pinDetail ? <>
           <p>{[...new Set([pinDetail.plainDescription, pinDetail.technicalRole].map(boardFeatureUsefulText))].filter(Boolean).join(' · ')}</p>
           <p>{pinDetail.functions.join(' · ')}</p>
           {boardFeatureUsefulText(pinDetail.safetyNote) && <p>{boardFeatureUsefulText(pinDetail.safetyNote)}</p>}
         </> : inspectedTestPad ? <p>{inspectedTestPad.net ? 'Net ' + inspectedTestPad.net + ' · nối dây thụ động.' : 'Chỉ tra cứu.'}</p> : <p>{pinDetails?.identity === pinIdentity && pinDetails.failed ? 'Chưa tải được mô tả chân; định danh và dây vẫn được giữ nguyên.' : 'Đang tải thông tin chân theo board đã chọn…'}</p>}
         {pinInspectionReason && <p>{pinInspectionReason}</p>}
         {showHiddenPinNote && <p>Dấu chân đang khuất hoặc nằm ngoài khung 3D. Xoay hoặc thu nhỏ để tìm dấu.</p>}
       </div>
     </>}
   </aside>
   {inspectedLoosePin && <CircuitPartPinPreview terminal={inspectedLoosePin} />}
   {looseParts.length > 0 && <details className="freestyle-pin-list">
     <summary>Tra cứu linh kiện rời ({looseParts.length})</summary>
     <div role="group" aria-label="Linh kiện rời trong 3D" {...inspectionListPointerHandlers}>{looseParts.map(part => <button key={part.id} type="button"
       {...listPartHover.handlers(part.id)}
       aria-pressed={selectedPartId === part.id} onFocus={() => {
         if (pointerInspectionActivation.current) return
         clearInspectionHover()
         setFocusedPartId(part.id)
       }} onBlur={() => { if (!pointerInspectionActivation.current) setFocusedPartId(undefined) }}
       onClick={event => {
         clearInspectionHover()
         setFocusedPin('')
         setFocusedPartId(document.activeElement === event.currentTarget ? part.id : undefined)
         setSelectedNc(undefined)
         setSelectedFeature('')
         onInspectEndpoint('')
         onSelectPart(part.id)
       }}>
       {circuitPartLabel(part.type)} · {part.id}
     </button>)}</div>
     {focusedPart && !hoveredPart && <CircuitPartPreview part={focusedPart} />}
   </details>}
   {inspectionModel&&<details className="freestyle-feature-list"><summary ref={cadPickerSummary}>Linh kiện trên board ({inspectionModel.features.length})</summary>
    <label>Tìm linh kiện trên board
      <input type="search" value={cadSearch} onFocus={() => clearInspectionHover()} onChange={event => setCadSearch(event.target.value)} />
    </label>
    <label>Chọn linh kiện hoặc nhóm CAD3D
      <select ref={cadPicker} aria-describedby={selectedFeatureInfo ? cadSelectionStatusId : undefined} value={selectedFeature} onFocus={() => clearInspectionHover()} onChange={event=>{clearInspectionHover();setSelectedFeature(event.target.value)}}>
        <option value="">Chọn mục để tra cứu</option>
        {retainedFeature && <optgroup label="Đang chọn ngoài kết quả"><option value={retainedFeature.id}>{retainedFeature.name}</option></optgroup>}
        {catalogOptions}
      </select>
    </label>
    {cadSearch.trim() && <p role="status">{matchingFeatures.length ? `${matchingFeatures.length} mục phù hợp` : 'Không tìm thấy linh kiện phù hợp.'}</p>}
   </details>}
   {hasR6Auxiliary(boardPart?.boardProfile)&&<p role="note">Mặt dưới có 8 tiếp điểm hàn, không cắm được vào breadboard.</p>}
   {hasR8Contacts(boardPart?.boardProfile)&&<p role="note">R8 · {r8SourceNote} Breadboard có thể che mặt dưới khi board đang cắm.</p>}
   {hasR11Contacts(boardPart?.boardProfile)&&<p role="note">{r11SourceNote}</p>}
   {selectedConnectionIssue && selectedConnectionIssue !== pinInspectionReason && <p role="note">{selectedConnectionIssue}</p>}
   {highlightedNet && <p className="breadboard-net-cross-probe" role="status">
     Đang xem net <code>{highlightedNet.key}</code> · {highlightedNet.wireIds.size} dây
     {highlightedNet.holes.size > 0 && ` · ${highlightedNet.holes.size} lỗ trên cùng net`}
   </p>}
   {nanoUnavailable&&<p role="status">Chưa tải được lớp đồng Nano Every. <button type="button" onClick={()=>scene.current?.retryFailed()}>Thử tải lại pad Nano Every</button></p>}
   {inspectionModel?.sourceInspectionUnavailable && <>
     <p role="status">Đang dùng dữ liệu có sẵn của board. Phần tra cứu bổ sung chưa tải được.</p>
     <button type="button" onClick={() => { refreshInspectionAsset.current = inspectionModel.assetUrl; setInspectionAttempt(attempt => attempt + 1) }}>Thử tải lại dữ liệu tra cứu</button>
   </>}
   {error && <p role="alert">{error}</p>}
   {sceneFailure?.kind === 'startup' && <button ref={retryStartupButton} type="button" className="freestyle-button"
     onClick={() => setSceneGeneration(value => value + 1)}>Thử lại 3D</button>}
   {failed && <>
     <p role="status">Một mô hình 3D chưa tải được. Bạn vẫn có thể nối dây ở chế độ 2D.</p>
     <button type="button" onClick={event => {
       if (event.currentTarget === event.currentTarget.ownerDocument.activeElement) rotateLeftButton.current?.focus()
       scene.current?.retryFailed()
       setInspectionAttempt(attempt => attempt + 1)
     }}>Thử tải lại mô hình</button>
   </>}
   {only2D.length>0&&<p role="note">{only2D.map(part=>part.id).join(', ')} chỉ có minh họa 2D và sơ đồ nguyên lý.</p>}
   {selectedWire && <section className="freestyle-inspection-info" aria-label="Dây đang chọn">
     <p role={highlightedNet ? undefined : 'status'}>{selectedWire.id} · {wireEndpointLabel(selectedWire.from, doc)} ↔ {wireEndpointLabel(selectedWire.to, doc)}</p>
     {selectedWireSignal && <p>Mức mô phỏng · {selectedWireSignal.text}</p>}
     {onSetWireRole && <label>Loại dây <select aria-label="Đổi loại dây" value={selectedWire.role ?? 'signal'} disabled={Boolean(editingEnd)}
       onChange={event => onSetWireRole(selectedWire.id, event.currentTarget.value as DiagramWire['role'])}>
       {Object.entries(breadboardWireRoleOptions).map(([role, label]) => <option key={role} value={role}>{label}</option>)}
     </select></label>}
     {onEditWireEndpoint && (['from', 'to'] as const).map(end => <button key={end} type="button" aria-pressed={editingEnd === end} onClick={() => {
       onInspectEndpoint('')
       if (pendingEndpoint) onCancelPending()
       setWireEdit(editingEnd === end ? undefined : { wire: selectedWire, end })
     }}>Đổi điểm {end === 'from' ? 'bắt đầu' : 'kết thúc'}</button>)}
     {editingEnd && <>
       <p role="status">Chọn chân hoặc lỗ mới trên mô hình hoặc trong danh sách chân, rồi bấm «Chuyển đầu dây tới».</p>
       <button type="button" onClick={cancelWireEdit}>Hủy đổi đầu dây</button>
     </>}
     {onRemoveWire && <button type="button" onClick={() => onRemoveWire(selectedWire.id)}>Xóa dây {selectedWire.id}</button>}
   </section>}
   {doc.wires.length > 0 && <details className="breadboard-wire-list"><summary>Danh sách dây 3D</summary><ol>
     {doc.wires.map(wire => <li key={wire.id}><button type="button" aria-pressed={wire.id === selectedWireId}
       className={highlightedNet?.wireIds.has(wire.id) ? 'breadboard-wire-net-highlighted' : undefined} onClick={() => selectSceneWire(wire.id)}>
       {wire.id} · {wireEndpointLabel(wire.from, doc)} ↔ {wireEndpointLabel(wire.to, doc)}
       {highlightedNet?.wireIds.has(wire.id) && ' · thuộc net đang xem'}
     </button></li>)}
   </ol></details>}
   <details><summary>Nguồn hình học và {plan.diagnostics?.length??0} dây chưa có tọa độ</summary><p>{presentation?.revision}. Chân không có anchor từ đúng nguồn sẽ không có dây 3D.</p><p>LED và chân linh kiện theo footprint của model tham chiếu. Sáng/tắt là trạng thái trace giáo dục, không phải ánh sáng hay điện áp đo thật. {profile ? 'Adafruit '+profile.pid+' · hình học tham chiếu từ bản vẽ.' : 'Vị trí lỗ rail là giả định của breadboard 400 lỗ.'}</p>{plan.diagnostics?.map(d=><p key={d.wireId}>{d.message}</p>)}</details>
 </section>
}
