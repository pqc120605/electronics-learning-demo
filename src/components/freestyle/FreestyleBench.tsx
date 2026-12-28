import {j5VerifiedWireEditIssue} from '../../lib/freestyle/j5VerifiedWireEditR21'
import {useJ5GeometryR21} from './useJ5GeometryR21'
import {hasJ5R21, isJ5R21Endpoint} from '../../lib/j5MeasurementContactsR21'
import {hasR6Auxiliary} from '../../lib/xiaoC3AuxRevision'
import {ArduinoR8Review} from './ArduinoR8Review'
import {ArduinoR11Review} from './ArduinoR11Review'
import {previewArduinoR11Upgrade,persistArduinoR11Adoption,arduinoR11WorkspaceIssue,preserveArduinoR11ReviewOriginal} from '../../lib/freestyle/arduinoR11Upgrade'
import {r8Target} from '../../lib/arduinoFlatContactsR8'
import {previewArduinoR8Upgrade,persistArduinoR8Adoption,arduinoR8WorkspaceIssue,preserveArduinoR8ReviewOriginal} from '../../lib/freestyle/arduinoR8Upgrade'
import {previewXiaoC3AuxUpgrade,persistXiaoC3AuxAdoption,xiaoC3AuxWorkspaceIssue,xiaoC3AuxContactReview,preserveXiaoC3AuxReviewOriginal} from '../../lib/freestyle/xiaoC3AuxUpgrade'
import { lazy, Suspense, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, type ChangeEvent, type DragEvent, type KeyboardEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useProductRoute } from '../../lib/useProductRoute'
import { BreadboardEditor } from '../builder/BreadboardEditor'
import { getBenchBoardId, getFreestylePartId } from '../../lib/catalogPracticeLinks'
import type { WireSignalLabel } from '../builder/BreadboardDiagram'
import { SignalFlowPanel } from '../builder/SignalFlowPanel'
import { componentRegistry } from '../../data/componentRegistry'
import { parseHole, breadboardRowsInView } from '../../lib/breadboardGrid'
import { createNetIndexV2 } from '../../lib/circuitNetsV2'
import { addWire, setWireRole, editWireEndpoint, removeWire, setPartValue } from '../../lib/circuitDocEdits'
import { circuitEndpointId, type CircuitDocV2, type CircuitEndpointV2 } from '../../lib/circuitDocV2'
import type { BoardFeatureSelection } from '../board/boardSceneTypes'
import type { FlowLegendEntry, SerialEntry } from '../../lib/signalFlow'
import type { LivePinState } from '../../lib/avrLiveMachine'
import { getBrowserStorage, isVolatileStorage } from '../../lib/workspaceStorage'
import {
  FREESTYLE_STORAGE_KEY, SIGNAL_PINS, SIGNAL_PIN_LABELS, addFreestyleWire, availablePins, controlsFor, peripheralTypes, peripheralControls, peripheralValue, createEmptyFreestyleDoc, blankFreestyleWorkspace, isBreadboardPart, canChangeFreestyleBreadboard, withFreestyleBreadboard,
  workspaceWithLatestFreestyleBoard, applyFreestyleWorkspaceUpdate, evaluateFreestyleCircuit, freestyleBoards, freestyleSamples, getFreestyleBoard, getMotorProtection, movePart, changeC49BoardSeat, updateC49PinMap,
  parseFreestyleWorkspace, rebindBoardSignal, type DraftIssue, pinDisplayName, placePart, placeableParts, removePartAndWires, rotatePart, sampleCode,
  type ControlState, type FreestyleLanguage, type FreestyleSampleId, type FreestyleWorkspace, type SignalPin,
} from '../../lib/freestyle/freestyleCircuit'
import { BreadboardContinuity } from '../CatalogBreadboardExplorer'
import { getR2cBreadboard, isBreadboardSpec, LEGACY_BREADBOARD, r2cBreadboards, type BreadboardSpec } from '../../data/catalogR2cBoards'
import { isC49VersionedSeat, C49_SPEC, boardC49SeatOf, c49Contacts, c49DemoJumperHoles, c49HoleCovered, c49Position, c49R2Profiles, getC49Fit, getC49R2Profile } from '../../lib/c49BoardMount'
import { XIAO_C3, xiaoC3DocIssue } from '../../lib/xiaoC3PinRevision'
import {XIAO_S3,xiaoS3DocIssue} from '../../lib/xiaoS3PinRevision'
import {previewXiaoS3Upgrade,persistXiaoS3Adoption,xiaoS3WorkspaceIssue,xiaoS3ContactReview,preserveXiaoS3ReviewOriginal} from '../../lib/freestyle/xiaoS3MappingUpgrade'
import { previewXiaoC3Upgrade, persistXiaoC3Adoption, xiaoC3WorkspaceIssue, xiaoC3ContactReview, preserveXiaoC3ReviewOriginal } from '../../lib/freestyle/xiaoC3MappingUpgrade'
import { R2bBusTrace, R2bCircuitControls } from './R2bCircuitControls'
import { CoupledFirmwareControls, type CoupledHexRun } from './CoupledFirmwareControls'
import { firmwareChoices, runCapability } from '../../lib/freestyle/runCapability'
import { RunOptions } from './VirtualSampleLab'
import { a1BoardId, buildA1UnoFixture, getA1UnoFixture, getA1UnoFixtureFromDoc } from '../../lib/freestyle/a1UnoFixtures'
import { a2BoardId, a2ButtonId, a2FixtureId, a2LedId, buildA2C3Fixture, isA2FixtureOpen } from '../../lib/freestyle/a2C3Fixture'
import type { A2Sample } from '../../lib/freestyle/a2C3Runtime'
import { canOpenFirmwareFixture } from '../../lib/freestyle/firmwareDelivery'
import { a3ButtonId, a3LedId, buildA3Fixture, getActiveA3Board } from '../../lib/freestyle/a3EspFixture'
import { getA3Board } from '../../lib/freestyle/a3EspProfiles'
import { a4ButtonId, a4LedId, buildA4Fixture, getActiveA4Board } from '../../lib/freestyle/a4EspFixture'
import { a5ButtonId, a5LedId, buildA5Fixture, getActiveA5Board } from '../../lib/freestyle/a5PicoFixture'
import { a6ButtonId, a6LedId, buildA6Fixture, getActiveA6Board } from '../../lib/freestyle/a6PicoFixture'
import { getA6Board } from '../../lib/freestyle/a6PicoProfiles'
import { a7ButtonId, a7LedId, buildA7Fixture, getActiveA7Board } from '../../lib/freestyle/a7Stm32Fixture'
import { getA7Board } from '../../lib/freestyle/a7Stm32Profiles'
import { a8ButtonId, a8LedId, buildA8Fixture, getActiveA8Board } from '../../lib/freestyle/a8Ra4m1Fixture'
import { getA8Board } from '../../lib/freestyle/a8Ra4m1Profiles'
import { a9ButtonId, a9LedId, buildA9Fixture, getActiveA9Board } from '../../lib/freestyle/a9Stm32Fixture'
import { a10ButtonId, a10LedId, buildA10Fixture, getActiveA10Board } from '../../lib/freestyle/a10AvrFixture'
import { a11ButtonId, a11LedId, buildA11Fixture, getActiveA11Board } from '../../lib/freestyle/a11EspFixture'
import { a12ButtonId, buildA12Fixture, getActiveA12Board } from '../../lib/freestyle/a12Fixture'
import { getA12Board } from '../../lib/freestyle/a12Profiles'
import A12CircuitControls from './A12CircuitControls'
import A2C3Controls from './A2C3Controls'
import type { CoupledFrame } from '../../simulation/coupledDigital'
import { dhtStimulusLimits } from '../../simulation/dhtWire'
import { getCatalogPart } from '../../data/catalogParts'
import { getR3PartByType } from '../../data/catalogR3Parts'
import { getR3CircuitFixture } from '../../simulation/catalogR3Fixtures'
import { getR4CircuitFixture } from '../../simulation/catalogR4Fixtures'
import { getR4PartByType, r4ControllerType } from '../../data/catalogR4Parts'
import { getR5PartByType } from '../../data/catalogR5Parts'
import { getR5CircuitFixture } from '../../simulation/catalogR5Fixtures'
import { chooseEngine, detectHostedArduinoTools, detectLocalTools, startFreestyleRun, type LocalTools, type RuntimeController } from '../../lib/freestyle/freestyleRuntime'
import { importRp2040Bootrom } from '../../lib/rp2040BootromImport'
import { FreestyleDraftsDialog } from './FreestyleDraftsDialog'
import { DraftRecoveryDialog, type DraftRecovery } from './DraftRecoveryDialog'
import { describeDraftIssue, readFreestyleDraft } from '../../lib/freestyle/freestyleRecovery'
import { FreestyleSampleExplorer } from './FreestyleSampleExplorer'
import { freestyleOrdinaryRuntimeIssue, inspectFreestyleSample, planSampleBoardSwap, prepareFreestyleSample } from '../../lib/freestyle/freestyleSampleCompatibility'
import { matchesTemplate, templateBlocked, templateFor, templateLimit, templatePinLabel, verifyTemplateAsset } from '../../lib/freestyle/freestyleTemplateContacts'
import { archiveFreestyleReplacement } from '../../lib/freestyle/freestyleDrafts'
import { BenchMeter } from './BenchMeter'
import { LearningEvidenceCard } from '../learning/LearningEvidenceCard'
import { FreestyleToolsDrawer } from './FreestyleToolsDrawer'
import './FreestyleBench.css'
import { GuideContextBridge, requestGuideOpen } from '../guide/GuideContext'
import { CURRENT_CIRCUIT_QUESTION } from '../../lib/guideKnowledge'
import { freestylePresentation } from '../../lib/freestyle/freestylePresentation'
import { benchBoardProfiles, getBenchBoardProfile, withBoardPinProfile, boardPinConnectionIssue, boardPartPins, c49RoleBindingIssue } from '../../lib/boardCircuitPins'
import { appendTrace, type TraceSample } from '../../lib/freestyle/freestyleTrace'
import { FreestyleWaveform } from './FreestyleWaveform'
import { SerialPlotter } from './SerialPlotter'
import { SerialSender } from './SerialSender'
import { appendSerialPlot, createSerialPlot } from '../../lib/freestyle/serialPlot'
import { appendSerialEvents, createSerialEvents } from '../../lib/freestyle/serialEvents'
import { CircuitSchematicV2 } from '../builder/CircuitSchematicV2'
import { pushWireHistory, readWireLayout, type WireBend, type WireHistoryEntry } from '../../lib/freestyle/freestyleWireLayout'
import {j5FacesForWireEdit,reconcileJ5WireContactFaces,type J5ContactChoiceR21,type J5WireContactFaces,j5WireContactFacesIssue} from '../../lib/freestyle/j5WireContactFaces'
import {getJ5R21Target} from '../../lib/j5MeasurementContactsR21'
import {boardContactRuntimeIssue,hasNanoEveryR26,nanoEveryR26Contact,nanoEveryR26WireEditIssue} from '../../lib/nanoEveryUsbTestpointsR26'
import {useNanoEveryR26Geometry} from '../board/NanoEveryContactProjectionR26'
import {nanoEveryR26WorkspaceIssue,persistNanoEveryR26Adoption,previewNanoEveryR26Upgrade} from '../../lib/freestyle/nanoEveryR26Upgrade'
import { arduinoTestPads, arduinoTestPadTarget } from '../../lib/arduinoTestPadSurfacesR38'
import { previewArduinoTestPads, saveArduinoTestPadCopy } from '../../lib/freestyle/arduinoTestPadsR38Upgrade'
import {NanoEveryR26Review} from './NanoEveryR26Review'
import {j5R21WorkspaceIssue,previewJ5R21Upgrade,persistJ5R21Adoption} from '../../lib/freestyle/j5R21Upgrade'
import {J5R21Review} from './J5R21Review'
import { encodeFreestyleShare } from '../../lib/freestyle/freestyleShare'
import { projectFileLimit } from '../../lib/freestyle/freestyleTransfer'
import { KitPartExample } from './KitPartExample'
import { isEsp32Target } from '../../lib/esp32Firmware'
import { findFreestyleSample, sampleLanguage } from '../../lib/freestyle/freestyleSampleLibrary'
import { keypadKeys } from '../../data/kitPartProfiles'
import { editParts, emptyCircuitHistory, recordCircuitEdit, takeCircuitHistory } from '../../lib/freestyle/freestyleEditHistory'
import { useAuth } from '../../lib/auth'
import { selfHostedOAuthEnabled } from '../../lib/selfHostedAuth'
import { loginPath } from '../../lib/communityStore'
const FreestyleAssemblyView = lazy(() => import('./FreestyleAssemblyView').then(m=>({default:m.FreestyleAssemblyView})))
const FunctionalAssemblyView = lazy(() => import('../builder/FunctionalAssemblyView').then(m=>({default:m.FunctionalAssemblyView})))
function BenchControlsUnavailable() {
  return <p role="status">Chưa tải được bảng mô phỏng này. Kiểm tra kết nối rồi tải lại Bàn lắp.</p>
}

const unavailableBenchControls = () => ({ default: BenchControlsUnavailable })

const FreestyleSpiceControls = lazy(() => import('./FreestyleSpiceControls').then(module => ({ default: module.FreestyleSpiceControls }), unavailableBenchControls))
const R4CircuitControls = lazy(() => import('../learning/CatalogR4Lab').then(module => ({ default: module.R4CircuitControls }), unavailableBenchControls))
const R5CircuitControls = lazy(() => import('../learning/CatalogR5Lab').then(module => ({ default: module.R5CircuitControls }), unavailableBenchControls))
const Esp32UsbDialog = lazy(() => import('./Esp32UsbDialog').then(m => ({default:m.Esp32UsbDialog})))
type PartExplorer = typeof import('../CatalogPartExplorer')['CatalogPartExplorer']

/**
 * Bàn lắp mạch tự do (2026-11-14): Chọn board → Thêm linh kiện → Viết code & Chạy.
 * Tái dùng BreadboardEditor (CircuitDocV2), SignalFlowPanel và các engine chạy code của dự án.
 */
type Step = 'board' | 'parts' | 'code' | 'observe'
type View = 'breadboard' | 'schematic' | '3d' | 'wave'
import { WorkbenchTabs } from '../WorkbenchTabs'
import { circuitIssues, sketchIssue, type CircuitIssue } from '../../lib/freestyle/circuitIssues'
import { benchRunState } from '../../lib/freestyle/benchRunState'
import { checkSketch } from '../../lib/sketchInterpreter'
import { BenchNextStep, CircuitIssuesPanel } from './CircuitIssuesPanel'
import { ExercisePanel } from './ExercisePanel'
import { NetListPanel } from './NetListPanel'
import { BuildCheckDialog } from './BuildCheckDialog'
import { TeacherLessonDialog } from './TeacherLessonDialog'
import { benchExercises, exerciseBoard, startExercise, type BenchExercise } from '../../lib/freestyle/benchExercises'
import { beginProgress, readDone, readExercise, saveExercise, type ExerciseProgress } from '../../lib/freestyle/exerciseProgress'
import { describePoint, listBenchNets } from '../../lib/freestyle/benchNets'
import { PopoverMenu } from '../PopoverMenu'
import { wireEndpointLabel } from '../../lib/breadboardDiagram'
import '../../styles/bench-desk.css'
import '../../styles/bench-layout.css'

type PendingWire = {
  endpoint: CircuitEndpointV2
  proof?: { kind: 'j5'; token: object | undefined; choice?: J5ContactChoiceR21 }
    | { kind: 'nano'; identity: string | undefined; view: View }
}
const steps: Array<{ id: Step; label: string; name: string }> = [
  { id: 'board', label: 'Board', name: 'Chọn board' },
  { id: 'parts', label: 'Linh kiện', name: 'Thêm linh kiện' },
  { id: 'code', label: 'Code', name: 'Viết code & Chạy' },
  { id: 'observe', label: 'Quan sát', name: 'Quan sát' },
]
const MAX_SERIAL = 8_000
const rows = 'abcdefghij'
const selectableBoards = [...freestyleBoards.map(board=>board.id==='stm32-nucleo-f401re'?getFreestyleBoard('stm32-nucleo'):board), ...c49R2Profiles
  .filter(profile => !freestyleBoards.some(board => board.id === profile.workspaceBoardId))
  .map(profile => getFreestyleBoard(profile.workspaceBoardId))]
for (const profile of benchBoardProfiles) if (!selectableBoards.some(board => getBenchBoardProfile(board.id)?.id === profile.id)) selectableBoards.push(getFreestyleBoard(profile.id))

function loadDraft(storageKey: string): {raw:string; workspace:FreestyleWorkspace|null}|null {
  try { const raw=getBrowserStorage('localStorage').getItem(storageKey);return raw?{raw,workspace:parseFreestyleWorkspace(raw)}:null } catch { return null }
}

type BenchProps = {
  variant?: 'home' | 'full'
  initialWorkspace?: FreestyleWorkspace
  readOnly?: boolean
  storageKey?: string
  onCopy?: () => void
}

function draftSummary({ boardId, doc, updatedAt }: FreestyleWorkspace) {
  const saved = new Date(updatedAt), parts = doc.parts.filter(part => part.type !== 'board').length
  return ` Lưu ${Number.isNaN(saved.getTime()) || saved.getTime() < 86_400_000 ? 'không rõ lúc nào' : saved.toLocaleString('vi-VN')}: ${boardId ? getFreestyleBoard(boardId).short : 'chưa chọn board'}, ${parts} linh kiện, ${doc.wires.length} dây.`
}

export function FreestyleBench({ variant = 'home', initialWorkspace, readOnly = false, storageKey = FREESTYLE_STORAGE_KEY, onCopy }: BenchProps) {
  const auth = useAuth()
  const [usbOpen, setUsbOpen] = useState(false)
  const [editorHistory, setEditorHistory] = useState(emptyCircuitHistory)
  const [selection, setSelection] = useState<string[]>([])
  const [inspectedPartId, setInspectedPartId] = useState<string | null>(null)
  const [boardFeatureSelection, setBoardFeatureSelection] = useState<BoardFeatureSelection | null>(null)
  const [shortcutHelp, setShortcutHelp] = useState(false)
  const [draft] = useState(() => readOnly ? null : loadDraft(storageKey))
  const [workspace, setWorkspace] = useState<FreestyleWorkspace>(() => initialWorkspace ?? (variant==='full' && typeof window!=='undefined' && new URLSearchParams(window.location.search).get('resume')==='1' && draft?.workspace ? draft.workspace : blankFreestyleWorkspace()))
  const dedicatedDraft = storageKey !== FREESTYLE_STORAGE_KEY && Boolean(draft?.workspace)
  const saveAllowed=useRef(dedicatedDraft && !readOnly), saveAttempted=useRef(dedicatedDraft)
  const lastSavedRaw = useRef(draft?.raw ?? null)
  const firstSaveEffect = useRef(true)
  const [mappingReviewed,setMappingReviewed] = useState(false)
  const reviewSaveState = useRef<{allowed:boolean;attempted:boolean}|null>(null)
  const [started,setStarted]=useState(()=>Boolean(initialWorkspace) || (variant==='full' && typeof window!=='undefined' && new URLSearchParams(window.location.search).get('resume')==='1' && Boolean(draft?.workspace)))
  const rootRef=useRef<HTMLElement>(null),expandButton=useRef<HTMLButtonElement>(null)
  const workbarRef = useRef<HTMLDivElement>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const codeEditorRef = useRef<HTMLTextAreaElement>(null)
  const selectedPartRef = useRef<HTMLDivElement>(null)
  const boardPointer = useRef(false)
  const [view,setView]=useState<View>('breadboard')
  const [functional3D,setFunctional3D]=useState(false)
  const [panelOpen,setPanelOpen]=useState(readOnly || !started)
  const [diagramRevision,setDiagramRevision]=useState(0)
  const [expanded,setExpanded]=useState(false)
  const [shelf, setShelf] = useState<'board' | 'parts'>('board')
  const [instrument, setInstrument] = useState<'closed' | 'trace' | 'serial' | 'nets'>('closed')
  const [tallInstrument, setTallInstrument] = useState(false)
  const [shelfCollapsed, setShelfCollapsed] = useState(false)
  const [mobilePanel, setMobilePanel] = useState<'shelf' | 'code'>()
  const technical = variant === 'full' || expanded
  const [exercise, setExercise] = useState<ExerciseProgress | undefined>(() => variant === 'full' && !readOnly ? readExercise(getBrowserStorage('localStorage')) : undefined)
  const [exercisesDone, setExercisesDone] = useState<ReadonlySet<string>>(() => readDone(getBrowserStorage('localStorage')))
  const [exercisesOpen, setExercisesOpen] = useState(false)
  const [buildCheckOpen, setBuildCheckOpen] = useState(false)
  const [lessonMakerOpen, setLessonMakerOpen] = useState(false)
  const [runningLine, setRunningLine] = useState<number>()
  useEffect(()=>{if(expanded)rootRef.current?.focus()},[expanded])
  const [preparing,setPreparing]=useState(false)
  const generation=useRef(0)
  // Capture identity changes only when trace clears; Stop/error retain cursor timestamps.
  const traceCapture=useRef(0)
  const traceRef=useRef<TraceSample[]>([])
  const [trace,setTrace]=useState<TraceSample[]>([])
  const [tracePopout, setTracePopout] = useState(false)
  const { boardId, doc: storedDoc, pinMap, language, code } = workspace
  const legacyC3 = boardId === XIAO_C3 && Boolean(xiaoC3DocIssue(storedDoc,boardId))
  const legacyS3=boardId===XIAO_S3&&Boolean(xiaoS3DocIssue(storedDoc,boardId))
  const s3Review=workspace.xiaoS3Upgrade?.state==='review'
  const auxiliaryReview=workspace.xiaoC3AuxUpgrade?.state==='review'
  const auxiliaryPresent=hasR6Auxiliary(storedDoc.parts.find(part=>part.type==='board')?.boardProfile)
  const arduinoReview=workspace.arduinoR8Upgrade?.state==='review'
  const annularReview=workspace.arduinoR11Upgrade?.state==='review'
  const j5Review=workspace.j5R21Upgrade?.state==='review'
  const [r38Preview, setR38Preview] = useState<ReturnType<typeof previewArduinoTestPads>>()
  const nanoReview=workspace.nanoEveryR26Upgrade?.state==='review'
  const mappingReview = nanoReview || j5Review || s3Review || workspace.xiaoC3Upgrade?.state === 'review' || auxiliaryReview || arduinoReview || annularReview
  const j5PresentationIssue=j5WireContactFacesIssue(workspace)
  const mappingBlocked = nanoEveryR26WorkspaceIssue(workspace) ?? j5R21WorkspaceIssue(workspace) ?? j5PresentationIssue ?? xiaoS3WorkspaceIssue(workspace) ?? xiaoC3WorkspaceIssue(workspace) ?? xiaoC3AuxWorkspaceIssue(workspace) ?? arduinoR8WorkspaceIssue(workspace) ?? arduinoR11WorkspaceIssue(workspace)
  const mappingRows = boardId === XIAO_C3 && workspace.xiaoC3Upgrade ? xiaoC3ContactReview(workspace) : []
  // View-only upgrade until an explicit edit. The saved legacy draft is not rewritten on open.
  const doc = useMemo(() => boardId ? withBoardPinProfile(storedDoc, boardId, freestylePresentation(boardId, pinMap, storedDoc).pinAnchors) : storedDoc, [storedDoc, boardId, pinMap])
  const netIndex = useMemo(() => createNetIndexV2(doc), [doc])
  // Selection and hover do not change the board or circuit projection.
  const benchPresentation = useMemo(() => boardId ? freestylePresentation(boardId, pinMap, doc) : undefined, [boardId, pinMap, doc])
  const j5BoardPart=doc.parts.find(part=>part.type==='board')
  const j5Live=useJ5GeometryR21(!mappingBlocked&&j5BoardPart?.boardProfile&&hasJ5R21(boardId,j5BoardPart.boardProfile)&&(view==='breadboard'||view==='3d')?{
    partId:j5BoardPart.id,boardId,assetUrl:freestylePresentation(boardId,pinMap,doc).model.assetUrl,view,
    identity:JSON.stringify([workspace.identity,j5BoardPart.boardProfile,j5BoardPart.mount,j5BoardPart.boardSeat])
  }:undefined)

  const board = getFreestyleBoard(boardId)
  const fit = getC49Fit(boardId)
  const r2Profile = getC49R2Profile(boardId)
  const seatSupported = Boolean(fit) && doc.breadboards[0]?.spec === C49_SPEC
  const boardSeat = boardC49SeatOf(doc.parts.find(part => part.type === 'board'), doc.breadboards[0]?.spec)
  const nanoActive=hasNanoEveryR26(boardId,j5BoardPart?.boardProfile)
  const nanoIdentity=nanoActive?JSON.stringify([workspace.identity?.id,j5BoardPart?.id,j5BoardPart?.boardSeat,j5BoardPart?.mount,benchPresentation?.model.assetUrl]):undefined
  const nanoGeometry=useNanoEveryR26Geometry(nanoActive&&view==='breadboard'?benchPresentation?.model.assetUrl:undefined,nanoIdentity)
  const nanoScene=useRef<{identity:string;canReach:(partId:string,pinId:string)=>boolean}|undefined>(undefined)
  const registerNanoScene=useCallback((canReach:(partId:string,pinId:string)=>boolean)=>{
    if(!nanoIdentity)return
    const registration={identity:nanoIdentity,canReach}
    nanoScene.current=registration
    return ()=>{if(nanoScene.current===registration)nanoScene.current=undefined}
  },[nanoIdentity])
  function canReachNanoPad(partId:string,pinId:string){
    if(!nanoActive||nanoReview||boardSeat||j5BoardPart?.id!==partId)return false
    if(view==='breadboard')return Boolean(nanoGeometry.geometry&&benchPresentation?.topView)
    return view==='3d'&&nanoScene.current?.identity===nanoIdentity&&Boolean(nanoScene.current?.canReach(partId,pinId))
  }
  const seatR2 = isC49VersionedSeat(boardSeat)
  const seatName = boardId === 'esp32-devkit' ? 'ESP32' : board.name
  const firstSeatColumn = fit?.allowedFirstColumnsInclusive[0] ?? 0
  const lastSeatColumn = fit?.allowedFirstColumnsInclusive[1] ?? 0
  const seatJumpers = boardSeat && c49DemoJumperHoles(c49Position(boardSeat))
  const [seatColumn, setSeatColumn] = useState<string | null>(null)
  const pickingSeat = seatSupported && seatColumn !== null
  const candidateColumn = Number(seatColumn)
  const validSeatColumn = pickingSeat && Number.isInteger(candidateColumn)
    && candidateColumn >= firstSeatColumn && candidateColumn <= lastSeatColumn
  // R4 uses its own modeled signal controller, not the generic MCU runtime.
  const virtualR4 = !boardId && !readOnly
    && doc.parts.some(part => part.id === 'controller' && part.type === r4ControllerType)
    && doc.parts.some(part => part.id === 'ic' && getR4PartByType(part.type))
  const [step, setStep] = useState<Step>(readOnly ? 'code' : started ? 'parts' : 'board')
  const activeSteps = readOnly ? steps.filter(item => item.id === 'code' || item.id === 'observe')
    : getA12Board(boardId) && !seatR2 ? steps.filter(item => item.id !== 'code' && item.id !== 'observe') : steps
  const [tools, setTools] = useState<LocalTools | null>(null)
  const [toolsChecked, setToolsChecked] = useState(false)
  const [running, setRunning] = useState(false)
  const [status, setStatus] = useState('')
  const [error, setError] = useState<{ message: string; line?: number }>()
  const [pins, setPins] = useState<Record<number, LivePinState>>()
  const [serial, setSerial] = useState('')
  const serialEventsRef = useRef(createSerialEvents())
  const [serialEntries, setSerialEntries] = useState<SerialEntry[]>([])
  const serialPlotRef = useRef(createSerialPlot())
  const [serialPlot, setSerialPlot] = useState(serialPlotRef.current)
  const [serialPlotOpen, setSerialPlotOpen] = useState(false)
  const [simMs, setSimMs] = useState(0)
  const [clockRatio, setClockRatio] = useState<number | null>(null)
  const [controls, setControls] = useState<ControlState>({})
  const [importedBootrom, setImportedBootrom] = useState<ArrayBuffer>()
  const [bootromMessage, setBootromMessage] = useState('')
  const bootromRequest = useRef(0)
  const [notice, setNotice] = useState('')
  const [a2Sample, setA2Sample] = useState<A2Sample>()
  const [shareUrl, setShareUrl] = useState('')
  const [shareOnline, setShareOnline] = useState(false)
  const [shareName, setShareName] = useState('')
  const [shareBusy, setShareBusy] = useState(false)
  const shareSourceId = useRef('')
  const [shareStatus, setShareStatus] = useState('')
  const [selectedPartId, setSelectedPartId] = useState<string | null>(null)
  const [selectedWireId, setSelectedWireId] = useState<string | null>(null)
  const [wireHistory, setWireHistory] = useState<WireHistoryEntry[]>([])
  const draftImportRequest = useRef(0)
  const [pendingWire, setPendingWire] = useState<PendingWire | null>(null)
  const wireProof = pendingWire?.proof
  const staleWireProof = wireProof?.kind === 'j5' ? wireProof.token !== j5Live.token
    : wireProof?.kind === 'nano' && (wireProof.identity !== nanoIdentity || wireProof.view !== view)
  const pendingEndpoint = staleWireProof ? null : pendingWire?.endpoint ?? null
  const pendingJ5Choice = wireProof?.kind === 'j5' ? wireProof.choice : undefined
  useEffect(() => {
    if (staleWireProof) setPendingWire(null)
  }, [staleWireProof])
  const [inspectedEndpointKey, setInspectedEndpointKey] = useState('')
  const inspectedNet = inspectedEndpointKey ? netIndex.netOf(inspectedEndpointKey) : undefined
  const highlightedNet = inspectedNet && (inspectedNet.wireIds.size || inspectedNet.endpoints.size > 1 || inspectedNet.holes.size > 1)
    ? inspectedNet : undefined
  const inspectEndpoint = useCallback((key: string) => {
    setInspectedEndpointKey(key)
    if (key) setBoardFeatureSelection(null)
  }, [])
  const inspectBoardFeature = useCallback((selection: BoardFeatureSelection | null) => {
    setBoardFeatureSelection(selection)
    if (selection) setInspectedEndpointKey('')
  }, [])
  const [movingPartId, setMovingPartId] = useState<string | null>(null)
  const [sampleId, setSampleId] = useState<FreestyleSampleId>(workspace.sampleId ?? 'blink')
  const [runOptionsOpen, setRunOptionsOpen] = useState(false)
  const [samplesOpen, setSamplesOpen] = useState(false)
  // Phones hide the sample picker once a circuit is on the bench; a pick from the explorer brings it back.
  const [samplePicked, setSamplePicked] = useState(false)
  const pendingTemplate = useRef(0)
  useEffect(() => () => { pendingTemplate.current++ }, [workspace, sampleId])
  const candidate = templateFor(boardId, workspace.sampleId)
  const activeTemplate = candidate && benchPresentation?.boardProfile && matchesTemplate(candidate, pinMap, benchPresentation.boardProfile)
    ? candidate : undefined
  const compactS3Reference = boardId === XIAO_S3 && (Boolean(activeTemplate) || view==='3d') && !legacyS3
    && !s3Review && !mappingBlocked && !workspace.xiaoS3Upgrade
  const s3ReferenceNotes = 'Sửa lệch hàng 0,635 mm và căn dọc 0,0905 mm. Vị trí lỗ breadboard và ID/net chân giữ nguyên. PCB/STEP khác độ dày và đường kính lỗ; chưa xác minh cùng revision sản xuất.'
  const downloadS3Original = () => downloadRawOriginal(
    workspace.xiaoS3Upgrade?.originalRaw ?? lastSavedRaw.current ?? JSON.stringify(workspace), 'mach-mo-xiao-s3-original.json',
  )

  // Check asynchronous source bytes before archiving or updating. Superseded
  // requests, subsequent edits and unmounts cannot replace the active draft.
  function withCheckedTemplate(target: FreestyleWorkspace | undefined, commit: () => void) {
    const request = ++pendingTemplate.current
    const template = target && templateFor(target.boardId, target.sampleId)
    if (!template) { commit(); return }
    setNotice('Đang kiểm tra mô hình R1…')
    void verifyTemplateAsset(template).then(verified => {
      if (request !== pendingTemplate.current) return
      if (!verified) { setNotice(templateBlocked); return }
      setNotice('')
      commit()
    })
  }
  const selectedSamplePlan = useMemo(() => prepareFreestyleSample(boardId, sampleId), [boardId, sampleId])
  const sampleBuildBlocked = mappingBlocked ?? selectedSamplePlan.support.reason
  const activeSampleSupport = useMemo(() => workspace.sampleId && doc.wires.length
    ? inspectFreestyleSample(workspace, doc) : undefined, [workspace, doc])
  const [toolsOpen, setToolsOpen] = useState(false)
  const [draftsOpen,setDraftsOpen]=useState(false)
  const [sessionOnly,setSessionOnly]=useState(false)
  const [saveConflict,setSaveConflict]=useState(false)
  const [recovery,setRecovery]=useState<DraftRecovery|null>(null)
  const [partFilter, setPartFilter] = useState('')
  const controllerRef = useRef<RuntimeController | null>(null)
  const [coupledFrame, setCoupledFrame] = useState<CoupledFrame>()
  const [coupledMode, setCoupledMode] = useState(false)
  const latestFrame = useRef<{ pins: Record<number, LivePinState>; serial: string; simMs: number; coupled?: CoupledFrame; line?: number } | null>(null)
  const sentInputs = useRef('')

  const [hostedTools, setHostedTools] = useState<LocalTools | null>(null)
  const [checkingHosted, setCheckingHosted] = useState(false)
  const [hostedMessage, setHostedMessage] = useState('')
  const compilerRequest = useRef<AbortController | null>(null)
  const useLocalRuntime = !readOnly || language === 'micropython'
  useEffect(() => {
    if (!useLocalRuntime) return
    let alive = true
    void detectLocalTools().then(result => { if (alive) { setTools(result); setToolsChecked(true) } })
    return () => { alive = false }
  }, [useLocalRuntime])
  useEffect(() => () => {generation.current++;compilerRequest.current?.abort();controllerRef.current?.stop()}, [])
  // Lưu ngay mỗi lần đổi để nút "Mở toàn màn hình" luôn mang theo mạch mới nhất.
  useEffect(() => {
    if(firstSaveEffect.current){firstSaveEffect.current=false;return}
    if(!saveAllowed.current || mappingBlocked)return
    try {
      const storage = getBrowserStorage('localStorage')
      if (storage.getItem(storageKey) !== lastSavedRaw.current) {
        saveAllowed.current = false
        setSessionOnly(true)
        setSaveConflict(true)
        setNotice('Bản nháp đã đổi ở tab khác. Chọn bản muốn giữ ở đầu bàn lắp; chưa bản nào bị ghi đè.')
        return
      }
      const raw = JSON.stringify(workspace)
      // One unsavable state must not end saving: the next valid edit is stored again.
      const issues: DraftIssue[] = []
      if (!parseFreestyleWorkspace(raw, issue => issues.push(issue))) {
        setSessionOnly(true)
        setNotice(`Chưa lưu được thay đổi này: ${describeDraftIssue(issues)} Bản lưu trước được giữ nguyên.`)
        return
      }
      storage.setItem(storageKey, raw)
      lastSavedRaw.current = raw
      const volatile=isVolatileStorage(storage)
      setSessionOnly(volatile)
      if(volatile)setNotice('Trình duyệt chặn lưu dữ liệu. Công việc chỉ được giữ trong phiên; hãy tải bản nháp trước khi đóng.')
    } catch { setSessionOnly(true);setNotice('Chưa lưu được vào trình duyệt. Mạch vẫn còn trong phiên; bản lưu trước được giữ nếu thao tác ghi thất bại.') }
  }, [workspace])
  // Gộp khung trạng thái từ engine (tới ~60 lần/s) thành ~12 lần/s cho giao diện.
  useEffect(() => {
    if (!running) return
    // Measure progress as seen by the learner, including worker and scheduling
    // costs. Start a fresh window after leaving the tab or starting a new run.
    let anchor: { wall: number; sim: number } | undefined
    const resetClock = () => {
      anchor = undefined
      setClockRatio(null)
      if (!document.hidden) publishBufferedFrame()
    }
    document.addEventListener('visibilitychange', resetClock)
    const timer = setInterval(() => {
      publishBufferedFrame()
      const sim = latestFrame.current?.simMs
      if (document.hidden || sim === undefined || !Number.isFinite(sim)) return
      const wall = performance.now()
      if (!anchor || sim < anchor.sim) {
        anchor = { wall, sim }
        setClockRatio(null)
      } else if (wall - anchor.wall >= 1500) {
        setClockRatio((sim - anchor.sim) / (wall - anchor.wall))
        anchor = { wall, sim }
      }
    }, 80)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', resetClock)
    }
  }, [running])

  const usesPeripheralModel = language === 'cpp' && doc.parts.some(part => peripheralTypes.has(part.type))
  const a10Board = getActiveA10Board(boardId, doc)
  const a11Board = getActiveA11Board(boardId, doc)
  const a12Board = getActiveA12Board(boardId, doc)
  const canRequestHostedCompiler = !a10Board && !seatR2 && !usesPeripheralModel && !readOnly && Boolean(boardId) && board.realEngine === 'avr' && language === 'cpp'
  const hostedActive = canRequestHostedCompiler && Boolean(hostedTools?.boards.includes(boardId))
  const engine = chooseEngine(boardId, language, usesPeripheralModel || seatR2 ? null : hostedActive ? hostedTools : useLocalRuntime ? tools : null, Boolean(importedBootrom))

  async function toggleHostedCompiler(wanted: boolean) {
    setHostedMessage('')
    if (!wanted) { setHostedTools(null); return }
    setCheckingHosted(true)
    const available = await detectHostedArduinoTools()
    setCheckingHosted(false)
    if (available?.boards.includes(boardId)) setHostedTools(available)
    else setHostedMessage('Máy chủ chưa biên dịch được board này. Bạn vẫn có thể chạy mô phỏng trong trình duyệt.')
  }
  const evaluation = useMemo(() => evaluateFreestyleCircuit(doc, pinMap, running ? pins : undefined, controls, boardId, netIndex),
    [doc, pinMap, pins, controls, running, boardId, netIndex])
  const controlSpecs = useMemo(() => controlsFor(doc), [doc])
  const releaseMomentary = () => setControls(current=>{const pressed=controlSpecs.filter(spec=>spec.kind==='press' && current[spec.partId]);return pressed.length?{...current,...Object.fromEntries(pressed.map(spec=>[spec.partId,false]))}:current})
  useEffect(()=>{window.addEventListener('blur',releaseMomentary);return()=>window.removeEventListener('blur',releaseMomentary)},[controlSpecs])
  useEffect(()=>{releaseMomentary()},[view,boardId])

  // Đẩy mức đầu vào của mạch (nút, biến trở…) vào firmware khi thay đổi.
  useEffect(() => {
    const controller = controllerRef.current
    if (!controller || !running) return
    if (controller.setCircuitStimuli) {
      const key = JSON.stringify(controls)
      if (key !== sentInputs.current) { sentInputs.current = key; controller.setCircuitStimuli(controls) }
      return
    }
    // A floating net can only be resolved after setup configures the pin mode.
    const inputs = evaluation.inputs.filter(input => input.source !== 'hở mạch' || pins?.[input.pin])
    const key = JSON.stringify([inputs, evaluation.peripherals])
    if (key === sentInputs.current) return
    sentInputs.current = key
    controller.setPeripherals?.(evaluation.peripherals)
    for (const input of inputs) {
      controller.setDigital(input.pin, input.digital)
      controller.setAnalog(input.pin, input.analog)
    }
  }, [evaluation.inputs, evaluation.peripherals, pins, running, controls])

  function update(patch: Partial<FreestyleWorkspace>, options: { wireAction?: boolean; renderOnly?: boolean; historyReplay?: boolean; generatedSampleRefresh?: boolean } = {}) {
    if (readOnly) return false
    if((nanoReview||j5Review)&&patch.version!==1){setNotice(mappingBlocked!);return false}
    if(j5PresentationIssue&&patch.version!==1){setNotice(j5PresentationIssue);return false}
    // Source proof is queried live at commit, never copied from a previous view.
    if(patch.version!==1&&(patch.doc||Object.hasOwn(patch,'wireContactFaces'))){
      try{
        const nextDoc=patch.doc??doc,nextFaces=Object.hasOwn(patch,'wireContactFaces')?patch.wireContactFaces:reconcileJ5WireContactFaces(workspace.wireContactFaces,doc,nextDoc)
        const issue=nanoEveryR26WireEditIssue(doc,nextDoc,canReachNanoPad)??j5VerifiedWireEditIssue({...workspace,doc},nextDoc,nextFaces,j5Live.get)
        if(issue){setNotice(issue);return false}
      }catch{setNotice('J5: không thể đổi dây với metadata mặt tiếp xúc hiện tại. Dữ liệu gốc được giữ.');return false}
    }
    if ((legacyC3||legacyS3) && !patch.version) {setNotice(mappingBlocked!);return false}
    if (mappingReview) {
      setMappingReviewed(false)
      if(patch.version===1){
        if(!archiveBeforeReplace())return
        reviewSaveState.current=null
        try{
          const storage=getBrowserStorage('localStorage')
          saveAllowed.current=!isVolatileStorage(storage) && storage.getItem(storageKey)===lastSavedRaw.current
          saveAttempted.current=true
          if(!saveAllowed.current)setSessionOnly(true)
        }catch{saveAllowed.current=false;saveAttempted.current=true;setSessionOnly(true)}
      }
    }
    pendingTemplate.current++
    draftImportRequest.current++
    if (!options.historyReplay) {
      if (patch.boardId!==undefined || patch.code!==undefined && !options.generatedSampleRefresh || patch.language!==undefined) {
        setEditorHistory(emptyCircuitHistory())
        setSelection([])
      }
      else if ((patch.doc && patch.doc!==doc) || (patch.pinMap && patch.pinMap!==pinMap) || Object.hasOwn(patch,'wireLayout') || Object.hasOwn(patch,'wireContactFaces')) setEditorHistory(previous => recordCircuitEdit(previous,workspace))
    }
    if (!options.wireAction && (patch.doc || patch.boardId !== undefined)) setWireHistory([])
    if (patch.boardId !== undefined) {
      setInspectedEndpointKey('')
      setInspectedPartId(null)
      setBoardFeatureSelection(null)
    }
    if (!options.renderOnly) {
      traceCapture.current++
      setTracePopout(false)
      stop();setCoupledMode(false);setCoupledFrame(undefined);setPins(undefined);setSerial('');setSimMs(0);setError(undefined);setStatus('');traceRef.current=[];setTrace([]);latestFrame.current=null;setPendingWire(null);setMovingPartId(null)
      serialPlotRef.current = createSerialPlot();setSerialPlot(serialPlotRef.current)
      serialEventsRef.current = createSerialEvents();setSerialEntries([])
    }
    if(!mappingReview && !saveAttempted.current){
      saveAttempted.current=true
      try {
        const storage=getBrowserStorage('localStorage'), old=storage.getItem(storageKey)
        if (old !== lastSavedRaw.current) { setSaveConflict(true); throw Error('previous draft changed') }
        if(old&&!archiveFreestyleReplacement(storage,old).ok)throw Error('backup failed')
        saveAllowed.current=true
        if(old&&draft?.workspace?.doc.wires.length)setNotice('Mạch lần trước vẫn được giữ trong Thao tác › Bản nháp.')
      }catch{setSessionOnly(true);setNotice('Chưa sao lưu được nháp cũ. Bàn mới chỉ dùng trong phiên; nháp cũ chưa bị ghi đè.')}
    }
    setStarted(true);setWorkspace(current=>applyFreestyleWorkspaceUpdate(current,patch))
    return true
  }
  const updateDoc = (next: CircuitDocV2) => update({ doc: next })
  function dropMountedParts(next: CircuitDocV2, ids: string[]) {
    if (!updateDoc(next)) return false
    selectParts(ids)
    setNotice('Đã di chuyển ' + (ids.length === 1 ? ids[0] : ids.length + ' linh kiện') + ' và giữ kết nối.')
    return true
  }

  function changePartValue(id: string, value: CircuitDocV2['parts'][number]['value']) {
    const result = setPartValue(doc, id, value)
    if (result.doc === doc) {
      setNotice((result.issues.find(issue => issue.severity === 'error') ?? result.issues[0])?.message ?? 'Không thể đổi trị số.')
      return false
    }
    return updateDoc(result.doc) === true
  }

  function selectParts(ids: string[]) {
    setSelection(ids)
    setSelectedPartId(ids.at(-1) ?? null)
    setSelectedWireId(null)
    setInspectedPartId(null)
    setInspectedEndpointKey('')
  }

  function choosePart(id: string, extend = false) {
    if (!extend) { selectParts([id]); return }
    const current = selection.length ? selection : selectedPartId ? [selectedPartId] : []
    selectParts(current.includes(id) ? current.filter(item=>item!==id) : [...current,id])
  }

  function selectAssemblyWire(id: string) {
    selectParts([])
    selectBenchWire(id)
  }

  function selectBenchWire(id: string) {
    inspectEndpoint('')
    inspectBoardFeature(null)
    setSelectedWireId(id)
  }

  function removeBenchWire(id: string) {
    if (updateWireDoc(removeWire(doc, id).doc)) setSelectedWireId(null)
  }

  function changeBenchWireRole(id: string, role: NonNullable<CircuitDocV2['wires'][number]['role']>) {
    updateWireDoc(setWireRole(doc, id, role).doc)
  }

  function replayCircuit(direction: 'undo' | 'redo') {
    const result = takeCircuitHistory(editorHistory,workspace,direction)
    if (!result) return
    const restoredSeat = result.entry.doc.parts.find(part => part.boardSeat)?.boardSeat
    const mapped = result.entry.pinMap ?? (isC49VersionedSeat(restoredSeat) && restoredSeat ? { ...pinMap, ledOut: restoredSeat.pinMap.ledOut } : pinMap)
    const pristineSample = workspace.sampleId && code === sampleCode(workspace.sampleId, boardId, language, pinMap)
    const restoredCode = pristineSample && result.entry.sampleId ? sampleCode(result.entry.sampleId, boardId, language, mapped) : undefined
    const sameMapping = SIGNAL_PINS.every(signal => mapped[signal] === pinMap[signal])
    if(!update({ ...result.entry, doc: updateC49PinMap(result.entry.doc, mapped), pinMap: mapped, ...(restoredCode !== undefined ? { code: restoredCode } : {}) }, {historyReplay:true,renderOnly:result.entry.doc===storedDoc && sameMapping}))return
    setEditorHistory(result.history)
    selectParts([])
    setSelectedWireId(null);setPendingWire(null);setWireHistory([])
    setSeatColumn(null)
    setMovingPartId(null)
    setNotice(direction==='undo'?'Đã hoàn tác thay đổi mạch.':'Đã làm lại thay đổi mạch.')
  }

  function changeSelected(action: Parameters<typeof editParts>[2]) {
    const ids = selection.length ? selection : selectedPartId ? [selectedPartId] : []
    const result = editParts(doc,ids,action)
    if (result.error) { setNotice(result.error); return }
    if (result.doc===doc) return
    if (updateDoc(result.doc)) {
      setMovingPartId(null)
      selectParts(result.ids)
    }
  }

  function benchKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.defaultPrevented || (event.target instanceof Element && event.target.closest('dialog[open]'))) return
    if (expanded && event.key==='Escape') { event.preventDefault();setExpanded(false);expandButton.current?.focus();return }
    if (expanded && event.key==='Tab') {
      const controls = [...event.currentTarget.querySelectorAll<HTMLElement | SVGElement>(
        'button, a[href], input, select, textarea, summary:first-of-type, [tabindex]',
      )]
      const isTabStop = (control: HTMLElement | SVGElement) => control.tabIndex >= 0 && !control.matches(':disabled') &&
        !control.closest('[inert], details:not([open]) > :not(summary:first-of-type)') &&
        control.getClientRects().length > 0 && getComputedStyle(control).visibility === 'visible'
      const ordered = event.shiftKey ? controls : controls.reverse()
      const boundary = ordered.find(isTabStop)
      if (document.activeElement === boundary || (event.shiftKey && document.activeElement === event.currentTarget)) {
        const oppositeBoundary = ordered.reverse().find(isTabStop)
        if (oppositeBoundary) {
          event.preventDefault()
          oppositeBoundary.focus()
          return
        }
      }
    }
    if (readOnly || event.altKey || (event.target instanceof Element && event.target.closest('input,textarea,select,[contenteditable="true"]'))) return
    const key=event.key.toLowerCase(), mod=event.ctrlKey||event.metaKey
    if (mod && key==='z') { event.preventDefault();replayCircuit(event.shiftKey?'redo':'undo');return }
    if (mod && key==='d' && selectedPartId) { event.preventDefault();changeSelected('duplicate');return }
    if (mod) return
    if (key==='?') { event.preventDefault();setShortcutHelp(previous=>!previous);return }
    if (key==='delete' && selectedWireId) { event.preventDefault();removeBenchWire(selectedWireId);return }
    if (!selectedPartId) return
    if (key==='delete'||key==='r') { event.preventDefault();changeSelected(key==='delete'?'remove':'rotate');return }
    const directions: Record<string,{column:number;row:number}> = {arrowleft:{column:-1,row:0},arrowright:{column:1,row:0},arrowup:{column:0,row:-1},arrowdown:{column:0,row:1}}
    const direction = directions[key]
    if (direction) {
      event.preventDefault()
      const reversed = !breadboardRowsInView(doc.breadboards[0]?.spec).startsWith('a')
      changeSelected(reversed ? {...direction,row:-direction.row} : direction)
    }
  }

  async function createShare() {
    setShareUrl('')
    setShareStatus('')
    try {
      const target = new URL('/app/lab/freestyle', window.location.origin)
      target.hash = await encodeFreestyleShare(workspace)
      setShareUrl(target.href)
    } catch (reason) {
      setShareStatus(reason instanceof Error ? reason.message : 'Chưa tạo được liên kết mạch.')
    }
  }

  async function createOnlineShare() {
    setShareBusy(true)
    setShareUrl('')
    setShareStatus('')
    try {
      const { shareFreestyle } = await import('../../lib/onlineProjects')
      shareSourceId.current ||= crypto.randomUUID()
      const result = await shareFreestyle(shareName.trim(), shareSourceId.current, workspace)
      setShareUrl(new URL('/s/' + result.code, window.location.origin).href)
    } catch (reason) {
      setShareStatus(reason instanceof Error ? reason.message : 'Chưa tạo được link online.')
    } finally { setShareBusy(false) }
  }

  function updateWireDoc(next: CircuitDocV2,nextFaces?:J5WireContactFaces) {
    const faces=arguments.length>1?nextFaces:reconcileJ5WireContactFaces(workspace.wireContactFaces,doc,next)
    if ((next === doc || JSON.stringify(next.wires) === JSON.stringify(doc.wires))&&JSON.stringify(faces)===JSON.stringify(workspace.wireContactFaces)) return false
    const issue=j5R21WorkspaceIssue(workspace)??j5PresentationIssue??j5VerifiedWireEditIssue({...workspace,doc},next,faces,j5Live.get)
    if(issue){setNotice(issue);return false}
    if(!update({doc:next,wireContactFaces:faces},{wireAction:true}))return false
    setWireHistory(current => pushWireHistory(current, doc, workspace.wireLayout,workspace.wireContactFaces))
    return true
  }

  function facesForEdit(next:CircuitDocV2,id:string,choices:Partial<Record<'from'|'to',J5ContactChoiceR21>>){
    return j5FacesForWireEdit(workspace.wireContactFaces,doc,next,id,choices)
  }

  function editBenchWireEndpoint(id: string, end: 'from' | 'to', endpoint: CircuitEndpointV2, choice?: J5ContactChoiceR21) {
    const wire = doc.wires.find(item => item.id === id)
    const fixedEnd = wire?.[end === 'from' ? 'to' : 'from']
    if (fixedEnd && wireContactId(fixedEnd) === wireContactId(endpoint)) {
      setNotice('Hai đầu dây cần cắm vào hai điểm khác nhau. Chọn điểm mới để đổi đầu dây.')
      return false
    }
    const result = editWireEndpoint(doc, id, end, endpoint)
    if (result.doc === doc && !choice) {
      setNotice((result.issues.find(issue => issue.severity === 'error') ?? result.issues[0])?.message ?? 'Không thể chuyển đầu dây.')
      return false
    }
    if (!updateWireDoc(result.doc, facesForEdit(result.doc, id, choice ? { [end]: choice } : {}))) return false
    setPendingWire(null)
    setNotice(`Đã chuyển đầu dây ${id}.`)
    return true
  }

  function changeWireBend(id: string, bend: WireBend | null) {
    if (!doc.wires.some(wire => wire.id === id)) return
    if (JSON.stringify(workspace.wireLayout?.[id] ?? null) === JSON.stringify(bend)) return
    const wireLayout = { ...workspace.wireLayout }
    if (bend) wireLayout[id] = bend
    else delete wireLayout[id]
    if(!update({ wireLayout: readWireLayout(wireLayout, doc.wires) }, { wireAction: true, renderOnly: true }))return
    setWireHistory(current => pushWireHistory(current, doc, workspace.wireLayout,workspace.wireContactFaces))
  }

  function undoWire() {
    const previous = wireHistory.at(-1)
    if (!previous) return
    const renderOnly = previous.doc === doc
    if(!update({ ...(renderOnly ? {} : { doc: previous.doc }), wireLayout: previous.wireLayout,wireContactFaces:previous.wireContactFaces }, { wireAction: true, renderOnly }))return
    setWireHistory(current => current.slice(0, -1))
    setSelectedWireId(null);setPendingWire(null)
    setNotice('Đã hoàn tác thao tác dây gần nhất. Code giữ nguyên. Lịch sử tối đa 30 thao tác trong phiên này.')
  }

  function openRestored(restored: FreestyleWorkspace, message: string) {
    if (!archiveBeforeReplace() || !update({ ...restored, wireLayout: restored.wireLayout })) return false
    setSelectedWireId(null);setSelectedPartId(null);setView('breadboard');setStep('parts');setPanelOpen(false)
    setNotice(message)
    return true
  }

  function changeExercise(next: ExerciseProgress | undefined) {
    setExercise(next)
    const storage = getBrowserStorage('localStorage')
    saveExercise(storage, next)
    setExercisesDone(readDone(storage))
  }
  function beginExercise(next: BenchExercise) {
    if (mappingBlocked) { setNotice(mappingBlocked); return }
    const board = 'workspace' in next.start ? next.start.workspace.boardId : exerciseBoard(next, exercise?.boardId || boardId)
    stop()
    if (!openRestored(startExercise(next, board), `Đã mở bài “${next.title}”.`)) return
    setControls({})
    setDiagramRevision(value => value + 1)
    changeExercise(beginProgress(next, board))
    setExercisesOpen(true);setPanelOpen(true);setInstrument('closed');setShelfCollapsed(true);setMobilePanel('code');setStep('code')
  }
  // A prediction is compared only after the learner has watched the circuit run.
  useEffect(() => {
    if (running && simMs >= 1000 && exercise && !exercise.compared && (!exercise.exercise.predict || exercise.prediction !== undefined)) changeExercise({ ...exercise, compared: true })
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running, simMs, exercise])

  /** Both versions stay on this device: whichever one is not chosen becomes an older draft. */
  function resolveSaveConflict(keep: 'this' | 'other') {
    try {
      const storage = getBrowserStorage('localStorage'), other = storage.getItem(storageKey)
      if (isVolatileStorage(storage)) throw Error('volatile storage')
      if (other && !archiveFreestyleReplacement(storage, other).ok) throw Error('archive failed')
      if (keep === 'other') {
        const reading = other ? readFreestyleDraft(other) : undefined
        if (!reading) { setNotice('Tab kia đã xóa bản nháp. Giữ mạch của tab này để lưu lại.'); return }
        if (reading.status !== 'valid') { setRecovery({ name: 'Bản nháp của tab khác', raw: other!, reading }); return }
        if (!archiveBeforeReplace()) return
        lastSavedRaw.current = other;saveAllowed.current = true;saveAttempted.current = true
        openRestored(reading.workspace, 'Đã mở bản của tab kia. Mạch của tab này nằm trong Bản nháp.')
      } else {
        const raw = JSON.stringify(workspace), issues: DraftIssue[] = []
        if (!parseFreestyleWorkspace(raw, issue => issues.push(issue))) { setNotice(`Chưa lưu được mạch này: ${describeDraftIssue(issues)}`); return }
        storage.setItem(storageKey, raw)
        lastSavedRaw.current = raw;saveAllowed.current = true;saveAttempted.current = true
        setNotice('Đã lưu mạch của tab này. Bản của tab kia nằm trong Bản nháp.')
      }
      setSaveConflict(false);setSessionOnly(false)
    } catch { setNotice('Chưa sao lưu được cả hai bản nên chưa thay đổi gì. Mở Bản nháp để tải mạch đang mở.') }
  }

  async function importDraft(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0]
    event.currentTarget.value = ''
    if (!file) return
    const request = ++draftImportRequest.current
    if (file.size > projectFileLimit) { setNotice('File nháp quá lớn (tối đa 2 MiB). Mạch hiện tại được giữ.'); return }
    try {
      const text = await file.text()
      if (draftImportRequest.current !== request) return
      const reading = readFreestyleDraft(text)
      if (reading.status !== 'valid') {
        setNotice(`Không đọc được file nháp. Mạch hiện tại được giữ. ${describeDraftIssue(reading.issues)}`)
        setRecovery({ name: file.name, raw: text, reading })
        return
      }
      openRestored(reading.workspace, 'Đã nhập bản nháp cùng đường đi dây. Công việc trước đó đã được sao lưu trên máy này.')
    } catch { if (draftImportRequest.current === request) setNotice('Không đọc được file nháp. Mạch hiện tại được giữ.') }
  }

  function publishBufferedFrame() {
    const frame=latestFrame.current
    if(!frame)return
    setPins(frame.pins);setSimMs(frame.simMs);setTrace(traceRef.current);setRunningLine(frame.line)
    setCoupledFrame(frame.coupled)
    setSerialPlot(serialPlotRef.current)
    setSerialEntries(serialEventsRef.current.entries)
    if(frame.serial){const chunk=frame.serial;frame.serial='';setSerial(current=>(current+chunk).slice(-MAX_SERIAL))}
  }
  const downloadedRaw = useRef('')
  function archiveBeforeReplace(previous = workspace, originalRaw?: string): boolean {
    if (!previous.doc.parts.some(part => part.type !== 'board') && !previous.doc.wires.length && !previous.code.trim()) return true
    try {
      const storage=getBrowserStorage('localStorage')
      if(previous.nanoEveryR26Upgrade?.state==='review'&&(isVolatileStorage(storage)||!archiveFreestyleReplacement(storage,previous.nanoEveryR26Upgrade.originalRaw).ok)){
        setSessionOnly(true);setNotice('Chưa sao lưu được bản gốc Nano Every. Tải bản gốc trước khi đổi bàn.');return false
      }
      if(previous.xiaoS3Upgrade?.state==='review'&&(isVolatileStorage(storage)||!preserveXiaoS3ReviewOriginal(storage,previous))){setSessionOnly(true);setNotice('Chưa sao lưu được bản gốc R13. Tải dữ liệu trước khi đổi bàn.');return false}
      if(previous.xiaoC3AuxUpgrade?.state==='review' && (isVolatileStorage(storage)||!preserveXiaoC3AuxReviewOriginal(storage,previous))){setSessionOnly(true);setNotice('Chưa sao lưu được bản gốc R6. Tải dữ liệu trước khi đổi bàn.');return false}
      if(previous.arduinoR8Upgrade?.state==='review'&&(isVolatileStorage(storage)||!preserveArduinoR8ReviewOriginal(storage,previous))){setSessionOnly(true);setNotice('Chưa sao lưu được bản gốc R8. Tải dữ liệu trước khi đổi bàn.');return false}
      if(previous.arduinoR11Upgrade?.state==='review'&&(isVolatileStorage(storage)||!preserveArduinoR11ReviewOriginal(storage,previous))){setSessionOnly(true);setNotice('Chưa sao lưu được bản gốc R11. Tải dữ liệu trước khi đổi bàn.');return false}
      if(previous.xiaoC3Upgrade?.state==='review' && (isVolatileStorage(storage) || !preserveXiaoC3ReviewOriginal(storage,previous))){
        setSessionOnly(true);setNotice('Chưa sao lưu được dữ liệu gốc của phiên rà soát R5. Tải dữ liệu gốc và bản sao trước khi đổi bàn.');return false
      }
      const archived = archiveFreestyleReplacement(storage, originalRaw ?? JSON.stringify(previous))
      if (archived.ok) return true
      // The learner already holds a file of exactly this work.
      if (downloadedRaw.current && downloadedRaw.current === JSON.stringify(previous)) return true
      if ('reason' in archived && archived.reason === 'archive-limit') {
        setDraftsOpen(true)
        setNotice('Đã tới giới hạn lưu bản cũ. Sao lưu rồi xóa một bản cũ để tiếp tục thay mạch.')
        return false
      }
    } catch { if (downloadedRaw.current && downloadedRaw.current === JSON.stringify(previous)) return true }
    setSessionOnly(true);setNotice('Chưa sao lưu được công việc hiện tại nên chưa thay mạch. Mở Bản nháp để tải file trước.')
    return false
  }
  function currentDraftForReview(): string {
    const currentRaw = JSON.stringify(workspace)
    const savedRaw = lastSavedRaw.current
    const saved = savedRaw && parseFreestyleWorkspace(savedRaw)
    const current = saved && parseFreestyleWorkspace(currentRaw)
    // Preserve the original file bytes only if the entire open draft still matches.
    return saved && current && JSON.stringify(saved) === JSON.stringify(current) ? savedRaw : currentRaw
  }
  function beginMappingReview() {
    stop()
    const result=previewXiaoC3Upgrade(workspace,currentDraftForReview())
    if(!result.workspace){setNotice(result.error!);return}
    reviewSaveState.current={allowed:saveAllowed.current,attempted:saveAttempted.current}
    saveAllowed.current=false
    setWorkspace(result.workspace);setMappingReviewed(false);setEditorHistory(emptyCircuitHistory());setWireHistory([])
    setView('breadboard');setNotice('Đang sửa bản sao R5 trong phiên. Bản gốc chưa đổi; chưa chạy hoặc tự lưu cho tới khi chấp nhận.')
  }
  function beginS3Review(){
    stop()
    const result=previewXiaoS3Upgrade(workspace,currentDraftForReview())
    if(!result.workspace){setNotice(result.error!);return}
    reviewSaveState.current={allowed:saveAllowed.current,attempted:saveAttempted.current};saveAllowed.current=false
    setWorkspace(result.workspace);setMappingReviewed(false);setEditorHistory(emptyCircuitHistory());setWireHistory([]);setView('breadboard')
    setNotice('Bản sao R13 đang rà soát; bản gốc chưa đổi, chưa tự lưu hoặc chạy.')
  }
  function beginAuxiliaryReview(){
    stop()
    const result=previewXiaoC3AuxUpgrade(workspace,currentDraftForReview())
    if(!result.workspace){setNotice(result.error!);return}
    reviewSaveState.current={allowed:saveAllowed.current,attempted:saveAttempted.current};saveAllowed.current=false
    setWorkspace(result.workspace);setMappingReviewed(false);setEditorHistory(emptyCircuitHistory());setWireHistory([]);setView('breadboard')
    setNotice('Bản sao R6 đang rà soát; bản R5 gốc và dây vẫn giữ nguyên, chưa tự lưu hoặc chạy.')
  }
  function cancelMappingReview() {
    const recovery=nanoReview?workspace.nanoEveryR26Upgrade:j5Review?workspace.j5R21Upgrade:s3Review?workspace.xiaoS3Upgrade:annularReview?workspace.arduinoR11Upgrade:arduinoReview?workspace.arduinoR8Upgrade:auxiliaryReview?workspace.xiaoC3AuxUpgrade:workspace.xiaoC3Upgrade
    const original=recovery && parseFreestyleWorkspace(recovery.originalRaw)
    if(!original){setNotice('Chưa đọc được bản gốc; hãy tải dữ liệu gốc trước khi đóng.');return}
    stop()
    if(nanoReview||j5Review){
      // Cancel is a session transition, even after importing another review.
      // A later deliberate edit may archive/re-enable saving through update().
      saveAllowed.current=false;saveAttempted.current=false;reviewSaveState.current=null
      setSessionOnly(true)
    }else{saveAllowed.current=reviewSaveState.current?.allowed??false;saveAttempted.current=reviewSaveState.current?.attempted??false}
    setWorkspace(original);setMappingReviewed(false);setEditorHistory(emptyCircuitHistory());setWireHistory([])
    setNotice(nanoReview?'Đã mở lại bản gốc Nano Every trong phiên.':j5Review?'Đã mở bản gốc J5 trong phiên; bản đang lưu không bị ghi đè.':s3Review?'Đã hủy bản sao R13; dữ liệu gốc được giữ nguyên.':annularReview?'Đã hủy bản sao R11; dữ liệu gốc được giữ nguyên.':arduinoReview?'Đã hủy bản sao R8; dữ liệu gốc được giữ nguyên.':auxiliaryReview?'Đã hủy bản sao R6; bản R5 gốc được giữ nguyên.':'Đã hủy bản sao R5; bản gốc được giữ nguyên.')
  }
  function adoptMappingReview() {
    let result:ReturnType<typeof persistXiaoC3Adoption>
    try{
      const storage=getBrowserStorage('localStorage')
      if(isVolatileStorage(storage)){setSessionOnly(true);setNotice('Trình duyệt chặn lưu dữ liệu: bản sao chỉ còn trong phiên rà soát. Tải bản nháp trước khi đóng; chưa chấp nhận hoặc ghi đè bản gốc.');return}
      result=nanoReview?persistNanoEveryR26Adoption(storage,storageKey,lastSavedRaw.current,workspace,mappingReviewed):j5Review?persistJ5R21Adoption(storage,storageKey,lastSavedRaw.current,workspace,mappingReviewed):s3Review?persistXiaoS3Adoption(storage,storageKey,lastSavedRaw.current,workspace,mappingReviewed):annularReview?persistArduinoR11Adoption(storage,storageKey,lastSavedRaw.current,workspace,mappingReviewed):arduinoReview?persistArduinoR8Adoption(storage,storageKey,lastSavedRaw.current,workspace,mappingReviewed):auxiliaryReview?persistXiaoC3AuxAdoption(storage,storageKey,lastSavedRaw.current,workspace,mappingReviewed):persistXiaoC3Adoption(storage,storageKey,lastSavedRaw.current,workspace,mappingReviewed)
    }catch{setNotice('Bộ nhớ trình duyệt không khả dụng. Bản gốc và phiên rà soát vẫn được giữ; hãy tải tệp.');return}
    if(!result.workspace || !result.raw){setNotice(result.error!);return}
    lastSavedRaw.current=result.raw;saveAllowed.current=true;saveAttempted.current=true
    setWorkspace(result.workspace);setMappingReviewed(false);setEditorHistory(emptyCircuitHistory());setWireHistory([]);setSessionOnly(false)
    setNotice('Đã chấp nhận bản sao có định danh mới. Dữ liệu gốc còn trong bản sao và kho Bản nháp; lưu trên trình duyệt này, có thể bị xóa bởi trình duyệt.')
  }
  function downloadMappingOriginal() {
    downloadRawOriginal(workspace.xiaoC3Upgrade?.originalRaw ?? lastSavedRaw.current ?? JSON.stringify(workspace))
  }
  function downloadAuxiliaryOriginal(){downloadRawOriginal(workspace.xiaoC3AuxUpgrade?.originalRaw ?? JSON.stringify(workspace))}
  const testPadUpgradeTarget = arduinoTestPadTarget(workspace.boardId)
  const testPadRevision = testPadUpgradeTarget?.revision
  function beginR38Copy() {
    const candidate = previewArduinoTestPads(workspace, lastSavedRaw.current)
    if (candidate.error) {
      setNotice(candidate.error)
      return
    }
    setR38Preview(candidate)
  }

  function confirmR38Copy() {
    if (!r38Preview) return
    const storage = getBrowserStorage('localStorage')
    if (isVolatileStorage(storage)) {
      setNotice('Trình duyệt chưa cho lưu dữ liệu. Bản nháp gốc vẫn được giữ nguyên.')
      return
    }
    const result = saveArduinoTestPadCopy(storage, storageKey, r38Preview, workspace)
    if (!result.workspace || !result.raw) {
      setNotice(result.error ?? ('Chưa lưu được bản sao ' + testPadRevision + '.'))
      return
    }
    stop()
    lastSavedRaw.current = result.raw
    saveAllowed.current = true
    saveAttempted.current = true
    setWorkspace(result.workspace)
    setR38Preview(undefined)
    setEditorHistory(emptyCircuitHistory())
    setWireHistory([])
    setSessionOnly(false)
    setPendingWire(null)
    setInspectedEndpointKey('')
    setBoardFeatureSelection(null)
    setView('breadboard')
    setNotice('Đã lưu bản sao ' + testPadRevision + ' với định danh mới. Bản gốc còn trong Bản nháp của trình duyệt này.')
  }
  function beginArduinoR8Review(){
    stop()
    const result=previewArduinoR8Upgrade(workspace,currentDraftForReview())
    if(!result.workspace){setNotice(result.error!);return}
    reviewSaveState.current={allowed:saveAllowed.current,attempted:saveAttempted.current};saveAllowed.current=false
    setWorkspace(result.workspace);setMappingReviewed(false);setEditorHistory(emptyCircuitHistory());setWireHistory([]);setView('breadboard')
    setNotice('Bản sao R8 đang rà soát; chưa tự lưu hay chạy. Bộ chân và dữ liệu gốc được giữ riêng.')
  }
  function beginArduinoR11Review(){
    stop()
    const result=previewArduinoR11Upgrade(workspace,currentDraftForReview())
    if(!result.workspace){setNotice(result.error!);return}
    reviewSaveState.current={allowed:saveAllowed.current,attempted:saveAttempted.current};saveAllowed.current=false
    setWorkspace(result.workspace);setMappingReviewed(false);setEditorHistory(emptyCircuitHistory());setWireHistory([]);setView('breadboard')
    setNotice('Bản sao R11 đang rà soát; dữ liệu gốc, bộ chân R8 và dây được giữ nguyên, chưa tự lưu hay chạy.')
  }
  function beginNanoEveryReview(){
    stop()
    const result=previewNanoEveryR26Upgrade(workspace,currentDraftForReview())
    if(!result.workspace){setNotice(result.error!);return}
    reviewSaveState.current={allowed:saveAllowed.current,attempted:saveAttempted.current}
    saveAllowed.current=false
    setWorkspace(result.workspace);setMappingReviewed(false);setEditorHistory(emptyCircuitHistory());setWireHistory([]);setView('breadboard')
  }
  function beginJ5R21Review(){
    stop()
    const result=previewJ5R21Upgrade(workspace,currentDraftForReview())
    if(!result.workspace){setNotice(result.error!);return}
    reviewSaveState.current={allowed:saveAllowed.current,attempted:saveAttempted.current};saveAllowed.current=false
    setWorkspace(result.workspace);setMappingReviewed(false);setEditorHistory(emptyCircuitHistory());setWireHistory([]);setView('breadboard')
    setNotice('Bản sao J5 R21 đang rà soát; chưa tự lưu, nối dây mới hoặc chạy. Bản gốc giữ nguyên.')
  }
  function downloadRawOriginal(raw:string,fileName='mach-mo-xiao-c3-original.json') {
    const url=URL.createObjectURL(new Blob([raw],{type:'application/json'}))
    const anchor=document.createElement('a');anchor.href=url;anchor.download=fileName;anchor.click();setTimeout(()=>URL.revokeObjectURL(url),1000)
  }
  function setBreadboard(spec: BreadboardSpec) {
    setSeatColumn(null)
    if (doc.breadboards[0]?.spec === spec) return
    const reuse = canChangeFreestyleBreadboard(doc)
    if (!reuse && !archiveBeforeReplace()) return
    stop()
    setCoupledFrame(undefined)
    setSelectedWireId(null); setSelectedPartId(null); setInspectedEndpointKey(''); setPendingWire(null); setMovingPartId(null)
    if (reuse) updateDoc(withFreestyleBreadboard(doc,spec))
    else {
      const next = blankFreestyleWorkspace()
      update({...next,doc:withFreestyleBreadboard(next.doc,spec)})
    }
    setStep('parts'); setView('breadboard')
    setNotice(reuse ? 'Đã chọn breadboard.' : 'Đã sao lưu mạch cũ và mở mạch mới với breadboard đã chọn.')
  }
  function stop() {
    publishBufferedFrame()
    if (running || preparing) setStatus(preparing ? 'Đã hủy chuẩn bị.' : 'Đã dừng mô phỏng.')
    generation.current++;setPreparing(false)
    compilerRequest.current?.abort()
    compilerRequest.current = null
    controllerRef.current?.stop()
    controllerRef.current = null
    setRunning(false)
  }

  async function run(wired?: CoupledHexRun) {
    stop()
    const j5Issue=boardContactRuntimeIssue(doc)
    if(j5Issue){setNotice(j5Issue);return}
    const seatIssue=c49RoleBindingIssue(doc,boardId)
    if(seatIssue){setNotice(seatIssue);return}
    if(mappingBlocked){setNotice(mappingBlocked);return}
    if (board.inspectionOnly) { setNotice(board.limitation); return }
    if (!boardId || (!wired && !code.trim())) return
    if (!wired && !seatR2) {
      const reason = activeSampleSupport?.runReason ?? freestyleOrdinaryRuntimeIssue(boardId)
      if (reason) { setNotice(reason); return }
    }
    if (!seatR2 && (getA6Board(boardId) || getA7Board(boardId) || getA8Board(boardId)
      || boardId === 'stm32-nucleo-l476rg' || boardId === 'esp32-devkitm-1'
      || getActiveA9Board(boardId, doc) || getActiveA10Board(boardId, doc) || a11Board || getA12Board(boardId))) return
    setCoupledMode(Boolean(wired))
    setCoupledFrame(undefined)
    const runId=generation.current
    setTracePopout(false)
    traceCapture.current++
    setPreparing(true);traceRef.current=[];setTrace([])
    setError(undefined)
    setSerial('')
    serialPlotRef.current = createSerialPlot();setSerialPlot(serialPlotRef.current)
    serialEventsRef.current = createSerialEvents();setSerialEntries([])
    setSimMs(0)
    setClockRatio(null)
    setPins(undefined)
    sentInputs.current = ''
    latestFrame.current = { pins: {}, serial: '', simMs: 0 }
    setStatus('Đang chuẩn bị…')
    // Shared Arduino code stays in the browser's restricted interpreter until copied explicitly.
    const checked = wired || usesPeripheralModel || seatR2 ? null : hostedActive ? hostedTools : !useLocalRuntime ? null : toolsChecked ? tools : await detectLocalTools()
    if(runId!==generation.current)return
    let active = true
    const request = new AbortController()
    compilerRequest.current = request
    const startingCircuit = evaluateFreestyleCircuit(doc, pinMap, undefined, controls, boardId, netIndex)
    const controller = await startFreestyleRun({
      boardId, language, code, tools: checked, signal: request.signal,circuit:doc,workspace,
      inputs: startingCircuit.inputs.filter(input => input.source !== 'hở mạch'),
      peripherals: startingCircuit.peripherals,
      bootrom: importedBootrom,
      wired: wired ? { ...wired, stimuli: controls } : undefined,
      onFrame: frame => {
        if(runId!==generation.current)return
        traceRef.current=appendTrace(traceRef.current,frame)
        serialPlotRef.current = appendSerialPlot(serialPlotRef.current, frame.serial)
        serialEventsRef.current = appendSerialEvents(serialEventsRef.current, frame.serial, frame.simulatedMilliseconds)
        const latest = latestFrame.current ?? { pins: {}, serial: '', simMs: 0 }
        latestFrame.current = { pins: frame.pins, serial: (latest.serial + frame.serial).slice(-MAX_SERIAL), simMs: frame.simulatedMilliseconds, coupled: frame.coupled, line: frame.line }
      },
      onStatus: value=>{if(runId===generation.current)setStatus(value)},
      onError: (message, line) => { if(runId!==generation.current)return;publishBufferedFrame();active=false;generation.current++;setError({message,...(line?{line}:{})});setRunning(false);setPreparing(false);setStatus('Lượt chạy đã dừng do lỗi.');controllerRef.current?.stop();controllerRef.current=null },
      onStopped: reason => { if (!active || runId!==generation.current) return; publishBufferedFrame();active = false; setStatus(reason); setRunning(false) },
    })
    if(runId!==generation.current){controller?.stop();return}
    compilerRequest.current = null
    setPreparing(false)
    if (!controller) { setRunning(false); return }
    controllerRef.current = controller
    setRunning(true)
    // On a phone only one pane shows, and the learner wants to see the circuit react.
    if (technical && window.matchMedia('(max-width: 900px)').matches) openPocket('circuit')
    else setStep('observe')
  }

  function openFixture(fixtureParam: string) {
    const a1 = fixtureParam.startsWith('a1-') ? getA1UnoFixture(fixtureParam) : undefined
    const r4 = getR4CircuitFixture(fixtureParam)
    const r5 = getR5CircuitFixture(fixtureParam)
    const chosenA1 = a1 && buildA1UnoFixture(a1)
    const chosenA2 = fixtureParam === a2FixtureId ? buildA2C3Fixture() : undefined
    const chosenA3 = canOpenFirmwareFixture() ? buildA3Fixture(fixtureParam) : undefined
    const chosenA4 = canOpenFirmwareFixture() ? buildA4Fixture(fixtureParam) : undefined
    const chosenA5 = canOpenFirmwareFixture() ? buildA5Fixture(fixtureParam) : undefined
    const chosenA6 = canOpenFirmwareFixture() ? buildA6Fixture(fixtureParam) : undefined
    const chosenA7 = canOpenFirmwareFixture() ? buildA7Fixture(fixtureParam) : undefined
    const chosenA8 = canOpenFirmwareFixture() ? buildA8Fixture(fixtureParam) : undefined
    const chosenA9 = canOpenFirmwareFixture() ? buildA9Fixture(fixtureParam) : undefined
    const chosenA10 = canOpenFirmwareFixture() ? buildA10Fixture(fixtureParam) : undefined
    const chosenA11 = canOpenFirmwareFixture() ? buildA11Fixture(fixtureParam) : undefined
    const chosenA12 = canOpenFirmwareFixture() ? buildA12Fixture(fixtureParam) : undefined
    const fixedFirmware = chosenA12 ?? chosenA11 ?? chosenA10 ?? chosenA9 ?? chosenA8 ?? chosenA7 ?? chosenA6 ?? chosenA5 ?? chosenA4 ?? chosenA3 ?? chosenA2
    const chosen = fixedFirmware ?? chosenA1 ?? r5 ?? r4 ?? getR3CircuitFixture(fixtureParam)
    const originalDraft = chosenA12 && !started ? draft?.raw : undefined
    if (chosen && archiveBeforeReplace(started ? workspace : draft?.workspace ?? workspace, originalDraft)) {
      stop()
      setSelectedPartId(chosenA12 ? a12ButtonId : chosenA11 ? a11ButtonId : chosenA10 ? a10ButtonId : chosenA9 ? a9ButtonId : chosenA8 ? a8ButtonId : chosenA7 ? a7ButtonId : chosenA6 ? a6ButtonId : chosenA5 ? a5ButtonId : chosenA4 ? a4ButtonId : chosenA3 ? a3ButtonId : chosenA2 ? a2ButtonId : chosenA1 ? 'a1-device' : 'ic')
      setSelectedWireId(null)
      setControls(chosenA1?.controls ?? {})
      const firmwareFixture = fixedFirmware ?? chosenA1
      update({ ...blankFreestyleWorkspace(), doc: chosen.doc, boardId: fixedFirmware?.boardId ?? (chosenA1 ? a1BoardId : ''), code: '', wireLayout: undefined, sampleId: undefined,
        ...(firmwareFixture ? { pinMap: firmwareFixture.pinMap, language: 'cpp' as const } : {}) })
      revealMobileCircuit()
      setView('schematic')
      if (chosenA12 || (!firmwareFixture && chosen === r4)) setStep('parts')
      if (chosenA1) { setStep('code'); setPanelOpen(true); setShelfCollapsed(false) }
      if (fixedFirmware) setPanelOpen(false)
      setNotice(chosenA12 ? 'Đã mở mạch mẫu A12.' : chosenA11 ? 'Đã mở mạch firmware A11.' : chosenA10 ? 'Đã mở mạch firmware A10.' : chosenA9 ? 'Đã mở mạch firmware A9.' : chosenA8 ? 'Đã mở mạch firmware A8.' : chosenA7 ? 'Đã mở mạch firmware A7.' : chosenA6 ? 'Đã mở mạch firmware A6.' : chosenA5 ? 'Đã mở mạch firmware A5.' : chosenA4 ? 'Đã mở mạch firmware A4.' : chosenA3 ? 'Đã mở mạch firmware A3.' : chosenA2 ? 'Đã mở mạch ESP32-C3 A2.' : chosenA1 ? 'Đã mở mạch thử A1. Mở firmware Uno trong phần firmware HEX để chạy cùng mạch.'
        : r5 ? 'Đã mở mạch thử R5. Chọn kích thích để đo trên mạch.' : r4 ? 'Đã mở mạch thử R4. Dùng bộ điều khiển ảo để xem giao dịch qua mạch đang lắp.' : 'Đã mở mạch thử R3. Chọn “Phân tích DC mạch đang lắp” để đo.')
    } else if (!chosen) {
      setNotice('Không tìm thấy mạch mẫu trong liên kết. Chọn một mạch trong danh mục hoặc mở bản nháp.')
    }
  }

  // Apply catalog links once. A sample link selects the preset without changing the circuit.
  const [searchParams, setSearchParams] = useSearchParams()
  const intentApplied = useRef(false)
  useEffect(() => {
    if (intentApplied.current || initialWorkspace || readOnly) return
    const boardParam = searchParams.get('board')
    const partParam = searchParams.get('part')
    const sampleParam = searchParams.get('sample')
    const breadboardParam = searchParams.get('breadboard')
    const fixtureParam = searchParams.get('fixture')
    const exerciseParam = searchParams.get('exercise')
    if (!boardParam && !partParam && !sampleParam && !breadboardParam && !fixtureParam && exerciseParam === null) return
    intentApplied.current = true
    if (exerciseParam !== null && variant === 'full') {
      const wanted = benchExercises.find(item => item.id === exerciseParam)
      if (wanted) beginExercise(wanted)
      else { setExercisesOpen(true);setPanelOpen(true);setMobilePanel('code') }
      const next = new URLSearchParams(searchParams)
      next.delete('exercise')
      setSearchParams(next, { replace: true })
      return
    }
    if (fixtureParam) {
      openFixture(fixtureParam)
      const next = new URLSearchParams(searchParams)
      next.delete('fixture')
      setSearchParams(next, { replace: true })
      return
    }
    if (breadboardParam) {
      const profile = getR2cBreadboard(breadboardParam)
      if (profile) setBreadboard(profile.spec)
      const next = new URLSearchParams(searchParams)
      next.delete('breadboard')
      setSearchParams(next,{replace:true})
      return
    }
    if (sampleParam) {
      const preset = findFreestyleSample(sampleParam)
      if (preset) setSampleId(preset.id)
    }
    let intended=workspace,changed=false
    let swapTarget: FreestyleWorkspace | undefined
    if(boardParam){
      const requestedBoard = getBenchBoardId(boardParam)
      const canonicalBoard = requestedBoard === 'stm32-nucleo-f401re' ? 'stm32-nucleo' : requestedBoard
      if (canonicalBoard) {
        const sampleSwap = mappingBlocked && canonicalBoard !== intended.boardId ? { reason: mappingBlocked } : planSampleBoardSwap(intended, canonicalBoard)
        if (sampleSwap?.reason) setNotice(sampleSwap.reason)
        else {
          swapTarget = sampleSwap?.workspace
          const selected = swapTarget ?? workspaceWithLatestFreestyleBoard(intended, canonicalBoard)
          if (selected !== intended) { intended = selected; changed = true }
          setStep('board')
        }
      }
      else setNotice(`Board ${boardParam.slice(0,100)} chưa có trên bàn tự do; không đổi mạch hiện tại.`)
    }
    const canonicalPart = partParam && (placeableParts.some(item=>item.id===partParam) ? partParam : getFreestylePartId(partParam))
    if(canonicalPart){
      const mountingDoc=isBreadboardPart(canonicalPart)&&!intended.doc.breadboards.length?{...intended.doc,breadboards:createEmptyFreestyleDoc().breadboards}:intended.doc
      const added=placePart(mountingDoc,canonicalPart)
      if(added.partId){intended={...intended,doc:added.doc,sampleId:undefined};changed=true;setSelectedPartId(added.partId);setStep('parts')}
      else setNotice(added.error??'Chưa thêm được linh kiện.')
    }
    if (changed) withCheckedTemplate(swapTarget, () => {
      if (boardParam && workspace.boardId && !archiveBeforeReplace()) return
      update(intended)
      revealMobileCircuit()
    })
    const next = new URLSearchParams(searchParams)
    next.delete('board'); next.delete('part'); next.delete('sample')
    setSearchParams(next, { replace: true })
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams])

  function revealMobileCircuit() {
    if (!panelOpen || !window.matchMedia('(max-width: 767px)').matches) return false
    setView('breadboard')
    setTracePopout(false)
    setPanelOpen(false)
    requestAnimationFrame(() => {
      stageRef.current?.focus({ preventScroll: true })
      workbarRef.current?.scrollIntoView({ block: 'start' })
    })
    return true
  }

  function chooseBoard(nextId: string, reveal: boolean) {
    setSeatColumn(null)
    if (boardId && boardId !== nextId && (getFreestyleBoard(nextId).inspectionOnly && doc.wires.length || doc.parts.some(part => part.boardProfile && doc.wires.some(wire => [wire.from, wire.to].some(end => end.kind === 'pin' && end.partId === part.id && !Object.hasOwn(part.boardProfile!.aliases,end.pinId)))))) {
      setNotice('Mạch đang có dây theo chân vật lý của board này. Lưu bản nháp rồi mở bàn trống để đổi board; dây hiện tại được giữ nguyên.'); return
    }
    if (mappingBlocked && nextId !== boardId) { setNotice(mappingBlocked); return }
    const sampleSwap = planSampleBoardSwap(workspace,nextId)
    if (sampleSwap?.reason) { setNotice(sampleSwap.reason); return }
    withCheckedTemplate(sampleSwap?.workspace, () => {
      if(boardId && boardId!==nextId && !archiveBeforeReplace())return
      const next=sampleSwap?.workspace ?? workspaceWithLatestFreestyleBoard(workspace,nextId)
      if(next!==workspace)update(next)
      if (reveal) {
        if (window.matchMedia('(max-width: 767px)').matches) setStep('parts')
        revealMobileCircuit()
      }
      if(!next.sampleId && code.trim())setNotice('Đã giữ nguyên code tự viết và dây nối. Kiểm tra lại ngôn ngữ, số chân và giới hạn của board mới trước khi chạy.')
    })
  }

  function loadSample(id: FreestyleSampleId) {
    if (mappingBlocked) { setNotice(mappingBlocked); return }
    const selected = id === sampleId ? selectedSamplePlan : prepareFreestyleSample(boardId, id)
    if (!selected.support.canOpen || !selected.workspace) {
      setNotice(selected.support.reason ?? 'Mẫu này chưa dùng được trên board đang chọn.')
      return
    }
    const newSample = selected.workspace
    withCheckedTemplate(newSample, () => {
      if(!archiveBeforeReplace())return
      const nextLanguage = sampleLanguage(id, language)
      if (!update({ ...newSample, language: nextLanguage, code: sampleCode(id, boardId, nextLanguage, newSample.pinMap) })) return
      setControls({})
      selectParts([])
      setDiagramRevision(value => value + 1)
      revealMobileCircuit()
      if (technical) setShelfCollapsed(true)
      setView(selected.support.initialView)
      setNotice(`Đã mở mẫu “${findFreestyleSample(id)?.title}”.`)
    })
  }

  function chooseLanguage(next: FreestyleLanguage) {
    stop()
    const sample=workspace.sampleId && code===sampleCode(workspace.sampleId,boardId,language,pinMap) ? workspace.sampleId : undefined
    if (sample && sampleLanguage(sample,next)!==next) { setNotice('Mạch mẫu này có sketch Arduino C++. Mở bàn mới để viết chương trình MicroPython.'); return }
    update({ language: next, ...(sample?{code:sampleCode(sample,boardId,next,pinMap)}:{}) })
  }

  function setPin(signal: SignalPin, pin: number) {
    if (pinMap[signal] === pin) return
    const nextPinMap = { ...pinMap, [signal]: pin }
    if (!boardSeat) {
      const moved = boardId ? rebindBoardSignal(doc, boardId, nextPinMap, signal) : doc
      if (!moved) { setNotice(`${pinDisplayName(boardId, pin)} chưa có vị trí chân được duyệt trên board này. Chân cũ được giữ.`); return }
      update({ pinMap: nextPinMap, ...(moved === doc ? {} : { doc: moved }) })
      return
    }
    const nextDoc = updateC49PinMap(doc, nextPinMap)
    if (nextDoc === doc) { setNotice('Chân này không có trên mẫu ESP32 đang cắm.'); return }
    update({ pinMap: nextPinMap, doc: nextDoc })
  }

  function startBoardSeat() {
    setPendingWire(null)
    setMovingPartId(null)
    setInspectedEndpointKey('')
    setSeatColumn(String(boardSeat?.column ?? fit?.defaultColumn ?? ''))
    setView('breadboard')
  }

  function applyBoardSeat(column: number | null) {
    if(column!==null&&nanoActive&&doc.wires.some(wire=>[wire.from,wire.to].some(end=>
      end.kind==='pin'&&end.partId===j5BoardPart?.id&&nanoEveryR26Contact(boardId,end.pinId,j5BoardPart.boardProfile)))){
      setNotice('Tháo dây ở pad mặt dưới Nano Every trước khi cắm board lên breadboard.')
      return
    }
    const result = changeC49BoardSeat(workspace, column)
    if (result.error) { setNotice(result.error); return }
    setSeatColumn(null)
    setInspectedEndpointKey('')
    if (result.doc !== doc) update({ doc: result.doc, ...(result.pinMap ? { pinMap: result.pinMap } : {}), ...(result.code !== undefined ? { code: result.code } : {}) }, {generatedSampleRefresh:result.code !== undefined})
    revealMobileCircuit()
    if (column === null) { setNotice('Đã tháo board. Dây và linh kiện trên breadboard được giữ lại.'); return }
    const jumpers = c49DemoJumperHoles({ boardId, column })
    const codeNotice = result.pinMap ? result.code !== undefined
      ? ' Code mẫu đã cập nhật theo chân LED đang cắm.'
      : ` Chân LED đã đổi từ ${pinMap.ledOut} sang ${result.pinMap.ledOut}; code của bạn được giữ nguyên. Kiểm tra chân xuất trong code trước khi chạy.` : ''
    setNotice(`Đã cắm ${seatName}. Nối ${jumpers.label} tại ${jumpers.output} và GND tại ${jumpers.ground}.${codeNotice}`)
  }

  function addPart(type: string, at?: { col: number; row: number }) {
    const mountingDoc=isBreadboardPart(type)&&!doc.breadboards.length?{...doc,breadboards:createEmptyFreestyleDoc().breadboards}:doc
    const result = placePart(mountingDoc, type, at)
    if (!result.partId) { setNotice(result.error ?? 'Không thêm được linh kiện.'); return false }
    selectParts([result.partId])
    const label = placeableParts.find(part => part.id === type)?.label ?? type
    setNotice(result.separate
      ? `Đã đặt ${label} cạnh breadboard vì chưa có vị trí cắm phù hợp. Chọn chân để nối dây trực tiếp.`
      : `Đã thêm ${label}. Chọn chân đầu rồi chọn điểm đích hoặc kéo dây giữa hai điểm.`)
    update({ doc: result.doc, sampleId: undefined })
    return true
  }

  function dropPart(event: DragEvent<HTMLDivElement>) {
    const type = event.dataTransfer.getData('application/x-machmo-part')
    if (!type) return
    event.preventDefault()
    const target = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement | SVGElement>('[data-circuit-endpoint]')
    const hole = parseHole(target?.getAttribute('data-circuit-endpoint') ?? '',doc.breadboards[0]?.spec)
    addPart(type, hole?.kind === 'grid' ? { col: hole.column, row: rows.indexOf(hole.row) } : undefined)
  }

  function beginMovePart(id: string, targetView: 'breadboard' | '3d' = 'breadboard') {
    selectParts([id])
    setPendingWire(null)
    setInspectedEndpointKey('')
    setSeatColumn(null)
    setMovingPartId(id)
    if (targetView === '3d') {
      setTracePopout(false)
      setPanelOpen(false)
    } else if (!revealMobileCircuit()) {
      setView('breadboard')
      setTracePopout(false)
      requestAnimationFrame(() => stageRef.current?.focus({ preventScroll: true }))
    }
    setNotice(`Chọn một lỗ breadboard để chuyển ${id} tới đó.`)
  }

  function cancelMove() {
    setSeatColumn(null)
    setMovingPartId(null)
    setNotice('Đã hủy di chuyển.')
  }

  function placeMovingPart(holeId: string) {
    if (!movingPartId) return
    const hole = parseHole(holeId, doc.breadboards[0]?.spec)
    if (hole?.kind !== 'grid') {
      setNotice('Chọn lỗ trong vùng a–j của breadboard để chuyển linh kiện.')
      return
    }
    if (boardSeat && c49HoleCovered(boardSeat, hole)) {
      setNotice('Lỗ này nằm dưới board. Chọn lỗ trống bên ngoài thân board.')
      return
    }
    const result = movePart(doc, movingPartId, { col: hole.column, row: rows.indexOf(hole.row) })
    if (result.error) {
      setNotice(result.error)
      return
    }
    if (updateDoc(result.doc)) {
      setMovingPartId(null)
      setNotice(`Đã chuyển ${movingPartId} tới ${hole.column}${hole.row}.`)
    }
  }

  function removeSelectedPart(id: string) {
    updateDoc(removePartAndWires(doc, id))
    selectParts([])
    setInspectedEndpointKey('')
    setNotice(`Đã xóa ${id} và các dây nối trực tiếp vào linh kiện.`)
  }

  function cancelPendingWire() {
    if (pendingEndpoint) setNotice('Đã hủy nối dây.')
    setPendingWire(null)
  }

  function wireContactId(endpoint: CircuitEndpointV2): string {
    if (endpoint.kind === 'pin' && endpoint.partId === j5BoardPart?.id) {
      const pinId = j5BoardPart.boardProfile?.aliases[endpoint.pinId]
      if (pinId) return circuitEndpointId({ ...endpoint, pinId })
    }
    return circuitEndpointId(endpoint)
  }

  function selectEndpoint(endpoint: CircuitEndpointV2, choice?: J5ContactChoiceR21, use: 'start-wire' | 'inspect' = 'start-wire') {
    if(nanoReview){
      inspectEndpoint(endpoint.kind==='pin'?`${endpoint.partId}:${endpoint.pinId}`:endpoint.holeId)
      return true
    }
    if(legacyC3||legacyS3){inspectEndpoint(endpoint.kind==='pin'?`${endpoint.partId}:${endpoint.pinId}`:endpoint.holeId);return}
    if (pickingSeat) {
      const hole = endpoint.kind === 'hole' ? parseHole(endpoint.holeId, C49_SPEC) : null
      if (hole?.kind === 'grid' && hole.row === fit?.terminalRows[0]
        && hole.column >= firstSeatColumn && hole.column <= lastSeatColumn) setSeatColumn(String(hole.column))
      else setNotice(`Chọn lỗ hàng ${fit?.terminalRows[0]} trong cột ${firstSeatColumn}–${lastSeatColumn}, hoặc nhập cột đầu trong bảng Linh kiện.`)
      return true
    }
    const nanoPad=endpoint.kind==='pin'&&endpoint.partId===j5BoardPart?.id&&nanoEveryR26Contact(boardId,endpoint.pinId,j5BoardPart.boardProfile)
    const connectionIssue = endpoint.kind === 'pin'
      ? boardPinConnectionIssue(doc.parts.find(part => part.id === endpoint.partId), endpoint.pinId)
        ?? (nanoPad&&!canReachNanoPad(endpoint.partId,endpoint.pinId)?'Pad mặt dưới chưa tiếp cận được. Kiểm tra model đã tải và breadboard không che pad.':undefined)
      : undefined
    if (connectionIssue) {
      setPendingWire(null)
      inspectEndpoint(endpoint.kind === 'pin' ? endpoint.partId + ':' + endpoint.pinId : endpoint.holeId)
      if (endpoint.kind === 'pin') { setSelectedPartId(endpoint.partId); setSelection([endpoint.partId]) }
      setNotice(connectionIssue)
      return true
    }
    if (boardSeat && endpoint.kind === 'pin' && endpoint.partId === 'board') {
      const contact = c49Contacts(c49Position(boardSeat)).find(({ id }) => id === endpoint.pinId)
      if (contact) {
        setPendingWire(null)
        const pinLabel = freestylePresentation(boardId, pinMap, doc).model.pins.find(pin => pin.id === contact.id)?.label ?? contact.fallbackLabel ?? contact.id
        inspectEndpoint(`board:${contact.id}`)
        setNotice(contact.exposedHoleId
          ? `${pinLabel} đã cắm tại ${contact.holeId.slice(4)}. Nối jumper vào lỗ ${contact.exposedHoleId.slice(4)}.`
          : `${pinLabel} đã cắm tại ${contact.holeId.slice(4)}. Hàng này nằm sát mép breadboard.`)
        return true
      }
    }
    if (boardSeat && endpoint.kind === 'hole') {
      const hole = parseHole(endpoint.holeId, C49_SPEC)
      if (hole?.kind === 'grid' && c49HoleCovered(boardSeat, hole)) {
        setNotice('Lỗ này nằm dưới board. Chọn lỗ trống bên ngoài thân board.')
        return true
      }
    }
    if (movingPartId) {
      placeMovingPart(endpoint.kind === 'hole' ? endpoint.holeId : '')
      return true
    }
    if (use === 'start-wire') {
      const proof: PendingWire['proof'] = isJ5R21Endpoint(doc, endpoint) ? { kind: 'j5', token: j5Live.token, choice }
        : nanoPad ? { kind: 'nano', identity: nanoIdentity, view } : undefined
      setPendingWire({ endpoint, proof })
    }
    inspectEndpoint(endpoint.kind === 'pin' ? `${endpoint.partId}:${endpoint.pinId}` : endpoint.holeId)
    if (endpoint.kind === 'pin') {
      setSelectedPartId(endpoint.partId)
      setSelection([endpoint.partId])
    }
  }

  function resolve3DWireEndpoint(key: string, choice?: J5ContactChoiceR21, editing = false): CircuitEndpointV2 | undefined {
    const separator = key.lastIndexOf(':')
    const endpoint: CircuitEndpointV2 = key.startsWith('bb1:') ? { kind: 'hole', holeId: key } : { kind: 'pin', partId: key.slice(0, separator), pinId: key.slice(separator + 1) }
    if (endpoint.kind === 'pin') {
      const part = doc.parts.find(part => part.id === endpoint.partId)
      const connectionIssue = boardPinConnectionIssue(part, endpoint.pinId)
      if (connectionIssue) {
        if (editing) setNotice(connectionIssue)
        else selectEndpoint(endpoint, choice)
        return
      }
      if (editing && nanoEveryR26Contact(boardId, endpoint.pinId, part?.boardProfile) && !canReachNanoPad(endpoint.partId, endpoint.pinId)) {
        setNotice('Pad mặt dưới chưa tiếp cận được. Kiểm tra model đã tải và breadboard không che pad.')
        return
      }
      if (boardSeat && endpoint.partId === 'board') {
        const contact = c49Contacts(c49Position(boardSeat)).find(pin => pin.id === endpoint.pinId)
        if (contact?.exposedHoleId) return { kind: 'hole', holeId: contact.exposedHoleId }
        if (contact) {
          setNotice('Chân đã cắm và chưa có lỗ jumper trống ở hàng này.')
          return
        }
      }
    } else if (boardSeat) {
      const hole = parseHole(endpoint.holeId, C49_SPEC)
      if (hole?.kind === 'grid' && c49HoleCovered(boardSeat, hole)) {
        setNotice('Lỗ này nằm dưới board. Chọn lỗ trống bên ngoài thân board.')
        return
      }
    }
    return endpoint
  }

  function edit3DWireEndpoint(id: string, end: 'from' | 'to', key: string, choice?: J5ContactChoiceR21) {
    const endpoint = resolve3DWireEndpoint(key, choice, true)
    return endpoint ? editBenchWireEndpoint(id, end, endpoint, choice) : false
  }

  function connect3D(key: string,choice?:J5ContactChoiceR21) {
    if(staleWireProof){setNotice('Góc xem tiếp điểm đã đổi. Chọn lại đầu dây trong chế độ xem hiện tại.');setPendingWire(null);return}
    if(legacyC3||legacyS3){setNotice(mappingBlocked!);return}
    const endpoint = resolve3DWireEndpoint(key, choice)
    if (!endpoint) return
    if (!pendingEndpoint) { if (!selectEndpoint(endpoint,choice)) setNotice('Đã chọn đầu dây. Chọn chân hoặc lỗ đích.'); return }
    if (wireContactId(pendingEndpoint) === wireContactId(endpoint)) {
      cancelPendingWire()
      return
    }
    const candidate = addFreestyleWire(doc,pendingEndpoint,endpoint,'signal')
    const wire = candidate === doc ? undefined : candidate.wires.at(-1)
    if (!wire) { setNotice('Không thể nối hai điểm này.'); return }
    const result = addWire(doc,wire)
    if (result.doc === doc) { setNotice(result.issues.find(issue=>issue.severity==='error')?.message ?? 'Không thể nối dây.'); return }
    if(!updateWireDoc(result.doc,facesForEdit(result.doc,wire.id,{from:pendingJ5Choice,to:choice})))return
    setPendingWire(null); setSelectedWireId(wire.id); setNotice(`Đã nối ${wire.id} trong 3D.`)
  }

  const selectedPart = doc.parts.find(part => part.id === selectedPartId)
  const selectedDefinition = componentRegistry.find(item => item.id === selectedPart?.type)
  const catalogPart = selectedPart && getCatalogPart(selectedPart.type)
  const productRoute = useProductRoute()
  const showPartDetails = Boolean(catalogPart && step === 'parts' && panelOpen)
  const [PartDetails, setPartDetails] = useState<PartExplorer | null>()
  useEffect(() => {
    if (!showPartDetails || PartDetails !== undefined) return
    let current = true
    void import('../CatalogPartExplorer').then(
      ({ CatalogPartExplorer }) => { if (current) setPartDetails(() => CatalogPartExplorer) },
      () => { if (current) setPartDetails(null) },
    )
    return () => { current = false }
  }, [showPartDetails, PartDetails])
  const wiredSignals = useMemo(() => SIGNAL_PINS.filter(signal => signal === 'ledOut' || signal === 'input' ||
    (netIndex.netOf(`board:${signal}`)?.wireIds.size ?? 0) > 0), [netIndex])

  const wireSignals = useMemo(() => {
    const map = new Map<string, WireSignalLabel>()
    if (!running) return map
    for (const wire of doc.wires) {
      const from = wire.from.kind === 'pin' ? `${wire.from.partId}:${wire.from.pinId}` : wire.from.holeId
      const key = netIndex.netOf(from)?.key
      if (coupledMode) {
        if (!key || !coupledFrame) continue
        const value = coupledFrame.levels[key] ?? 'Z'
        const tone = value === 5 ? 'high' : value === 0 ? 'low' : 'other'
        map.set(wire.id, { text: typeof value === 'number' ? value.toFixed(2) + ' V (ảo)' : value, tone, flowing: false })
        continue
      }
      const level = key ? evaluation.netLevels.get(key) : undefined
      if (!level || level.level === 'divider' || level.level === 'float') continue
      if (level.rail) map.set(wire.id, { text: level.rail === 'gnd' ? 'GND' : 'VCC', tone: level.rail === 'gnd' ? 'ground' : 'power', flowing: false })
      else map.set(wire.id, { text: level.pwm !== undefined ? `PWM ${Math.round(level.pwm * 100)}%` : level.level === 'high' ? 'HIGH' : 'LOW', tone: level.level === 'high' ? 'high' : 'low', flowing: level.level === 'high' })
    }
    return map
  }, [doc, netIndex, evaluation.netLevels, running, coupledMode, coupledFrame])

  const [r4Leds, setR4Leds] = useState<{ doc: typeof doc; lit: string[] }>()
  const activeR4 = r4Leds?.doc===doc ? r4Leds.lit : undefined
  const a2Open = isA2FixtureOpen(boardId, doc)
  const a3Board = getActiveA3Board(boardId, doc)
  const a4Board = getActiveA4Board(boardId, doc)
  const a5Board = getActiveA5Board(boardId, doc)
  const a6Board = getActiveA6Board(boardId, doc)
  const a7Board = getActiveA7Board(boardId, doc)
  const a8Board = getActiveA8Board(boardId, doc)
  const a9Board = getActiveA9Board(boardId, doc)
  const localFixture = a3Board || a4Board || a5Board || a6Board || a7Board || a8Board || a9Board || a10Board || a11Board
  const isFixedFirmwareFixture = !seatR2 && (a2Open || Boolean(localFixture || a12Board))
  const a6OnlyBoard = Boolean(getA6Board(boardId))
  const fixedFixtureStage = a11Board ? 'A11' : a10Board ? 'A10' : a9Board ? 'A9' : a8Board ? 'A8' : a7Board ? 'A7' : a6Board ? 'A6' : a5Board ? 'A5' : a4Board ? 'A4' : a3Board ? 'A3' : 'A2'
  const fixtureButton = a11Board ? a11ButtonId : a10Board ? a10ButtonId : a9Board ? a9ButtonId : a8Board ? a8ButtonId : a7Board ? a7ButtonId : a6Board ? a6ButtonId : a5Board ? a5ButtonId : a4Board ? a4ButtonId : a3Board ? a3ButtonId : a2ButtonId
  const fixtureLed = a2Sample?.outputHigh && isFixedFirmwareFixture
    ? (a11Board ? a11LedId : a10Board ? a10LedId : a9Board ? a9LedId : a8Board ? a8LedId : a7Board ? a7LedId : a6Board ? a6LedId : a5Board ? a5LedId : a4Board ? a4LedId : a3Board ? a3LedId : a2LedId) : undefined
  const litOnStage = useMemo(() => new Set([...(coupledMode ? (coupledFrame?.litParts ?? []) : evaluation.litPartIds), ...(activeR4 ?? []), ...(fixtureLed ? [fixtureLed] : [])]),
    [coupledMode, coupledFrame, evaluation.litPartIds, activeR4, fixtureLed])
  const r4ActiveKeys = useMemo(() => new Set([...(activeR4 ?? []), ...(fixtureLed ? [fixtureLed] : [])]
    .flatMap(id => [id + ':anode', id + ':cathode'])), [activeR4, fixtureLed])
  const legend: FlowLegendEntry[] = useMemo(() => [...wireSignals.entries()].filter(([, label]) => label.tone === 'high' || label.tone === 'low').slice(0, 8).map(([wireId, label]) => ({ wireId, label: `${wireId} · ${label.text}`, signal: label.tone === 'high' ? 'high' : 'low', direction: 'none' })), [wireSignals])
  const outputPins = pins ? Object.entries(pins).filter(([, state]) => state.mode === 'output').map(([pin, state]) => ({ pin: Number(pin), ...state })).sort((a, b) => a.pin - b.pin) : []
  const lineCount = code.split('\n').length
  const motorProtection = useMemo(() => getMotorProtection(doc, netIndex), [doc, netIndex])
  const visibleParts = placeableParts.filter(part => !partFilter || `${part.label} ${part.category}`.toLowerCase().includes(partFilter.toLowerCase()))
  const preferredTracePins = wiredSignals.map(role => pinMap[role])
  if (pendingEndpoint?.kind === 'pin' && doc.parts.some(part => part.id === pendingEndpoint.partId && part.type === 'board')) {
    const role = SIGNAL_PINS.find(pin => pin === pendingEndpoint.pinId)
    if (role) preferredTracePins.unshift(pinMap[role])
  }
  const HeadingTag = variant === 'full' ? 'h1' : 'h2'
  const hasR3Analog = doc.parts.some(part => getR3PartByType(part.type))
  const hasR4 = doc.parts.some(part => getR4PartByType(part.type))
  const hasR5 = doc.parts.some(part => getR5PartByType(part.type))
  const canShowFunctional3D=hasR3Analog || hasR4 || hasR5
  const activeSample = findFreestyleSample(workspace.sampleId)
  const guideCircuit = useMemo(() => {
    const describeEndpoint = (endpoint: CircuitEndpointV2) => {
      if (endpoint.kind === 'hole') {
        const hole = parseHole(endpoint.holeId, doc.breadboards[0]?.spec)
        if (!hole) return 'Lỗ breadboard chưa xác định'
        if (hole.kind === 'grid') return `Breadboard lỗ ${hole.column}${hole.row}`
        return `Breadboard ray ${hole.rail.startsWith('T') ? 'trên' : 'dưới'} ${hole.rail.endsWith('+') ? '+' : '−'}, lỗ ${hole.hole}`
      }
      const part = doc.parts.find(item => item.id === endpoint.partId)
      if (!part) return 'Đầu nối chưa xác định'
      const pin = boardPartPins(part).find(item => item.id === endpoint.pinId)?.label
      if (part.type === 'board') return `Board ${benchPresentation?.pinLabels[endpoint.pinId] ?? pin ?? 'chân chưa xác định'}`
      const definition = componentRegistry.find(item => item.id === part.type)
      const label = part.type === 'resistor' ? 'Điện trở' : definition?.label ?? 'Linh kiện'
      return `${label} ${pin ?? 'chân chưa xác định'}`
    }
    return {
      parts: doc.parts.filter(part => part.type !== 'board').length,
      wires: doc.wires.length,
      connections: doc.wires.slice(0, 6).map(wire => `${describeEndpoint(wire.from)} ↔ ${describeEndpoint(wire.to)}`),
    }
  }, [doc, benchPresentation])
  const oldEsp32Sample = boardId === 'esp32-devkit' && pinMap.input >= 34
    && (workspace.sampleId === 'button-led' || workspace.sampleId === 'keypad-five' || workspace.sampleId === 'dht-demo')
  const pythonAvailable = Boolean(importedBootrom || useLocalRuntime && tools?.rp2040Bootrom)
  const runInterlock = mappingBlocked ?? c49RoleBindingIssue(doc,boardId) ?? boardContactRuntimeIssue(doc)
  const runBlockedReason = runInterlock ?? (!boardId ? canShowFunctional3D && doc.parts.length ? 'Mạch này không cần board. Dùng các nút thử ngay trên mạch để xem kết quả.' : 'Chọn board trước khi chạy hoặc dựng mạch mẫu.'
    : board.inspectionOnly ? board.limitation
    : activeTemplate ? templateLimit
    : seatR2 && !isFixedFirmwareFixture ? (code.trim() ? '' : 'Viết code Arduino C++ để chạy mạch LED.')
    : getA8Board(boardId) && !canOpenFirmwareFixture() ? 'Địa chỉ web này chưa có firmware mẫu cho UNO R4. Bạn vẫn lắp và xem được sơ đồ.'
    : getA7Board(boardId) && !canOpenFirmwareFixture() ? 'Địa chỉ web này chưa có firmware mẫu cho STM32. Bạn vẫn lắp và xem được sơ đồ.'
    : a6OnlyBoard && !canOpenFirmwareFixture() ? 'Địa chỉ web này chưa có firmware mẫu cho RP2350. Bạn vẫn lắp và xem được sơ đồ.'
    : getA12Board(boardId) ? 'Board này chạy bằng mạch mẫu nút và LED có bảng đo DC.'
    : isFixedFirmwareFixture ? `Dùng nút Chạy firmware trong mạch mẫu ${fixedFixtureStage}.`
    : boardId === a2BoardId ? 'Board này chạy bằng mạch firmware mẫu (ESP32-C3).'
    : getA3Board(boardId) ? 'Board này chạy bằng mạch firmware mẫu (ESP32 RISC-V).'
    : boardId === 'esp32-devkitm-1' ? 'Board này chạy bằng mạch firmware mẫu (ESP32).'
    : boardId === 'stm32-nucleo-l476rg' ? 'Board này chạy bằng mạch firmware mẫu (STM32).'
    : getA8Board(boardId) ? 'Board này chạy bằng mạch firmware mẫu (RA4M1).'
    : getA7Board(boardId) ? 'Board này chạy bằng mạch firmware mẫu (STM32).'
    : a6OnlyBoard ? 'Board này chạy bằng mạch firmware mẫu (RP2350).'
    : activeSampleSupport?.runReason ? activeSampleSupport.runReason
    : freestyleOrdinaryRuntimeIssue(boardId) ? (firmwareChoices(boardId, canOpenFirmwareFixture()).length
      ? 'Board này chạy bằng mạch firmware mẫu.'
      : 'Địa chỉ web này chưa chạy được code trên board này. Bạn vẫn lắp dây và xem được sơ đồ.')
    : !code.trim() ? 'Viết code hoặc dựng mạch mẫu để chạy.'
    : checkingHosted && canRequestHostedCompiler ? 'Đang kiểm tra máy chủ biên dịch.'
    : language === 'micropython' && !pythonAvailable ? engine.note : '')
  const readyToRun = running || preparing || !runBlockedReason

  const capability = runCapability({
    boardId, engine, coupled: coupledMode,
    hasUnoFixture: boardId === a1BoardId && Boolean(getA1UnoFixtureFromDoc(doc)),
    fixedStage: isFixedFirmwareFixture && !mappingBlocked && (!localFixture && !a12Board || canOpenFirmwareFixture())
      ? a12Board ? 'A12' : fixedFixtureStage : undefined,
    benchMode: virtualR4 ? 'r4' : !boardId && hasR5 ? 'r5' : !boardId && hasR3Analog ? 'r3' : undefined,
    blocked: runBlockedReason, interlock: runInterlock ?? undefined,
    needsCode: runBlockedReason === 'Viết code hoặc dựng mạch mẫu để chạy.' || runBlockedReason === 'Viết code Arduino C++ để chạy mạch LED.',
  })
  const runtimeLabel = capability.label
  const meterPinLabel = useCallback((pinId: string) => {
    if (pinId === 'gnd') return 'GND'
    if (pinId === 'v5') return '5V'
    if (pinId === 'vcc') return `Nguồn ${board.logic}`
    const signal = SIGNAL_PINS.find(role => role === pinId)
    return signal && pinMap[signal] >= 0 ? pinDisplayName(boardId, pinMap[signal]) : pinId
  }, [board.logic, boardId, pinMap])
  const evidenceId = `bench:${workspace.identity?.id ?? workspace.sampleId ?? 'tu-do'}`
  const evidenceResult = running && !coupledMode && !a12Board ? [
    ...evaluation.outputs.map(output => `${output.partId}: ${output.kind === 'led' ? output.on ? 'sáng' : 'tắt'
      : output.kind === 'buzzer' ? output.on ? 'đang kêu' : 'im'
      : output.kind === 'motor' ? output.direction ? `quay ${Math.round(output.speed * 100)}%` : 'dừng'
      : output.kind === 'servo' ? output.angle === undefined ? 'chưa nhận xung' : `${output.angle}°`
      : output.kind === 'rgb' ? `RGB ${output.color.map(value => Math.round(value * 100)).join('/')}%` : `đoạn ${output.lit.join(', ') || 'không'}`}`),
    `Chân ra: ${outputPins.map(pin => `${pinDisplayName(boardId, pin.pin)} ${pin.pwm !== undefined ? `PWM ${Math.round(pin.pwm * 100)}%` : pin.level ? 'HIGH' : 'LOW'}`).join(', ') || 'chưa có'}`,
    ...(serialEntries.length ? [`Serial: ${serialEntries[serialEntries.length - 1].text.trim().slice(0, 120)}`] : []),
    `lúc ${(simMs / 1000).toFixed(2)} s`,
  ].join(' · ') : null
  const fixtureLinks = !readOnly && started && !sessionOnly && !runInterlock && !mappingReview && !legacyS3 && !legacyC3
    && !isFixedFirmwareFixture && !running && !preparing && !shareBusy && !seatR2
    ? firmwareChoices(boardId, canOpenFirmwareFixture()) : []
  const firmwareSampleLink = runBlockedReason.startsWith('Board này chạy bằng mạch') && fixtureLinks.length === 1 ? fixtureLinks[0] : undefined
  /** Swaps to a firmware sample only when the current draft is safely stored first. */
  function switchToFirmwareSample(id: string) {
    if (!fixtureLinks.some(f => f.id === id)) return
    setRunOptionsOpen(false)
    const storage = getBrowserStorage('localStorage')
    let saved = false
    try { saved = !isVolatileStorage(storage) && storage.getItem(storageKey) === lastSavedRaw.current } catch { /* retain the original */ }
    if (!saved) {
      setNotice('Bản nháp chưa lưu hoặc đã thay đổi. Tải bản sao trước khi đổi mạch.')
      return
    }
    openFixture(id)
  }
  const serialPlotVisible = panelOpen && step === 'observe' && serialPlotOpen
  const connectionWarnings = coupledMode ? evaluation.topologyWarnings : evaluation.warnings
  const [issuesOpen, setIssuesOpen] = useState(false)
  // Firmware fixtures have their own wiring check; the rules here read the learner's sketch.
  const issues = useMemo(() => isFixedFirmwareFixture ? [] : circuitIssues({ doc, boardId, pinMap, code, language, netIndex,
    ownCode: !virtualR4 && !coupledMode, evaluation: { warnings: connectionWarnings } }),
  [isFixedFirmwareFixture, doc, boardId, pinMap, code, language, netIndex, virtualR4, coupledMode, connectionWarnings])
  // The code is checked while it is typed, so "ready" is never shown for a sketch that cannot start.
  const deferredCode = useDeferredValue(code)
  const sketchProblem = useMemo(() => boardId && language === 'cpp' && deferredCode.trim() && engine.engine === 'interpreter' && !isFixedFirmwareFixture && !coupledMode && !virtualR4
    ? checkSketch(deferredCode) : undefined, [boardId, language, deferredCode, engine.engine, isFixedFirmwareFixture, coupledMode, virtualR4])
  const codeIssue = useMemo(() => sketchIssue(sketchProblem ?? error), [sketchProblem, error])
  const allIssues = useMemo(() => codeIssue ? [codeIssue, ...issues] : issues, [codeIssue, issues])
  const benchState = benchRunState({ hasBoard: Boolean(boardId), hasParts: doc.parts.some(part => part.type !== 'board'), running, preparing,
    blocked: runBlockedReason, unsupported: Boolean(board.inspectionOnly || activeTemplate || runBlockedReason.startsWith('Địa chỉ web này chưa có')),
    codeIssue, issues, finished: Boolean(pins) && !running })
  const benchNets = useMemo(() => technical && instrument === 'nets' ? listBenchNets(doc, netIndex, benchState.readings === 'live' ? evaluation : undefined, meterPinLabel) : [],
    [technical, instrument, doc, netIndex, benchState.readings, evaluation, meterPinLabel])
  const pointReading = inspectedNet && inspectedEndpointKey && !isFixedFirmwareFixture && !virtualR4
    ? describePoint({ net: inspectedNet.key, evaluation, readings: benchState.readings, coupled: coupledMode }) : undefined
  const nextStep = pendingEndpoint ? `Đang nối từ ${wireEndpointLabel(pendingEndpoint, doc)}. Chọn điểm thứ hai.`
    : movingPartId ? 'Chọn vị trí mới cho linh kiện.' : benchState.text
  /** Brings the exact pin or code line into view and moves focus there. */
  function locateIssue(issue: CircuitIssue) {
    setIssuesOpen(false)
    const phone = window.matchMedia('(max-width: 900px)').matches
    const line = issue.line
    if (line !== undefined) {
      if (phone) openPocket('code'); else setStep('code')
      setPanelOpen(true)
      requestAnimationFrame(() => {
        const editor = codeEditorRef.current
        if (!editor) return
        const lines = code.split('\n'), start = lines.slice(0, line - 1).join('\n').length + (line > 1 ? 1 : 0)
        editor.focus({ preventScroll: true })
        editor.setSelectionRange(start, start + (lines[line - 1]?.length ?? 0))
        editor.closest('.freestyle-editor')?.querySelectorAll('.freestyle-gutter > span')[line - 1]?.scrollIntoView({ block: 'center', inline: 'nearest' })
      })
      return
    }
    const endpoint = issue.endpoints[0]
    setView('breadboard')
    if (phone) openPocket('circuit')
    stageRef.current?.scrollTo({ top: 0 })
    inspectEndpoint(endpoint)
    setNotice(`Đang chỉ ${endpoint.startsWith('board:') && meterPinLabel(endpoint.slice(6)) || endpoint.replace(':', ' · ')}. ${issue.fix}`)
    requestAnimationFrame(() => {
      const target = stageRef.current?.querySelector<SVGElement>(`[data-circuit-endpoint="${CSS.escape(endpoint)}"]`)
      target?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
      target?.focus({ preventScroll: true })
    })
  }
  // Contact-revision notes stay folded unless the learner must decide something to continue.
  const boardNotesNeedAction = Boolean(mappingBlocked || mappingReview || j5Review || j5PresentationIssue || auxiliaryReview || nanoReview || r38Preview || nanoGeometry.state === 'unavailable' || j5Live.state === 'unavailable')
  const showTracePopout = tracePopout && view !== 'wave' && trace.length > 0 && !serialPlotVisible
  useEffect(() => {
    if (step === 'board' || step === 'parts') setShelf(step)
    if (technical && step === 'observe' && !a12Board) setInstrument(current => current === 'trace' ? current : 'serial')
  }, [step, technical, a12Board])
  // Parts and boards need the left list; code and readings do not, so the circuit gets that width back.
  function showStep(id: Step) {
    setStep(id)
    if (technical) setShelfCollapsed(id === 'code' || id === 'observe')
  }
  const mobilePane = instrument !== 'closed' ? 'measure' : !panelOpen ? 'circuit' :
    mobilePanel ?? (readOnly ? 'code' : boardId || started ? 'circuit' : 'shelf')
  function openPocket(pane: 'circuit' | 'shelf' | 'code' | 'measure') {
    if (pane === 'measure') { setInstrument('serial'); setStep('observe'); return }
    setInstrument('closed')
    if (pane === 'circuit') { setPanelOpen(false); return }
    setPanelOpen(true)
    setMobilePanel(pane)
    setStep(pane === 'code' ? 'code' : shelf)
  }

  // Keep the canvas visible on laptop-height viewports for fixed firmware boards.
  // Active recovery actions remain expanded and unmodified.
  const compactFixtureCanvas = isFixedFirmwareFixture && !mappingBlocked && !j5Review && !j5PresentationIssue
    && !auxiliaryReview && !mappingReview && (boardId === XIAO_C3 || boardId === 'esp32-c3-devkitm-1'
      || boardId === 'esp32-c6-devkitc-1' || boardId === 'esp32-h2-devkitm-1')
  const fixtureJ5Review = <J5R21Review workspace={workspace} readOnly={readOnly} reviewed={mappingReviewed} onReviewed={setMappingReviewed} onBegin={beginJ5R21Review} onCancel={cancelMappingReview} onAdopt={adoptMappingReview} onDownload={()=>downloadRawOriginal(workspace.j5R21Upgrade?.originalRaw??JSON.stringify(workspace),'mach-mo-j5-original.json')}/>
  const fixtureJ5Status = j5Live.state!=='inactive'&&<p className="freestyle-note" role="status" data-j5-live-geometry={j5Live.state}>J5: {j5Live.state==='ready'?'đã xác minh hình học đúng view hiện tại':j5Live.state==='loading'?'đang xác minh hình học':'chưa có hình học sẵn sàng; giữ nguyên mạch'}{j5Live.state==='unavailable'&&view==='breadboard'&&<button type="button" className="freestyle-button" onClick={j5Live.retry}>Thử tải lại tiếp điểm J5</button>}</p>
  const fixtureR6Review = boardId===XIAO_C3&&!legacyC3&&workspace.xiaoC3Upgrade?.state!=='review'&&<section className="freestyle-mapping-review" aria-label="Tiếp điểm mặt dưới XIAO C3 R6">
      <h3>{auxiliaryReview?'Rà soát bản sao R6':auxiliaryPresent?'R6 · 22 tiếp điểm trong phạm vi nguồn':'R5 · 14 chân chính'}</h3>
      <p>R6 thêm 8 tiếp điểm đồng mặt dưới; không thêm chân cắm breadboard, GPIO hoặc mô hình sạc/reset. VBAT và EN chưa có thực thi nguồn/reset. Sơ đồ Value=DNP không xóa phần đồng có trong CAD.</p>
      {!auxiliaryPresent&&!readOnly&&<button className="freestyle-button" onClick={beginAuxiliaryReview}>Tạo bản sao R6 để rà soát 8 tiếp điểm</button>}
      {workspace.xiaoC3AuxUpgrade&&<><button className="freestyle-button" onClick={downloadAuxiliaryOriginal}>Tải dữ liệu gốc R6</button><details open={auxiliaryReview}><summary>8 tiếp điểm: nguồn và net trước / sau</summary><div className="freestyle-mapping-table"><table><thead><tr><th>Tiếp điểm</th><th>Net / mặt / tọa độ mm</th><th>Net trước</th><th>Net bản sao</th></tr></thead><tbody>{xiaoC3AuxContactReview(workspace).map(row=><tr key={row.id}><th>{row.label}</th><td>{row.net} · mặt dưới · {row.anchorMm.join(', ')}</td><td>{row.beforeNet}</td><td>{row.afterNet}</td></tr>)}</tbody></table></div></details></>}
      {auxiliaryReview&&!readOnly&&<><p>Chỉ sửa bản sao trong phiên; tải bản nháp để giữ trước khi tải lại trang. Bản gốc R5 và dữ liệu khôi phục trước đó được giữ riêng.</p><label><input type="checkbox" checked={mappingReviewed} onChange={event=>setMappingReviewed(event.target.checked)}/> Tôi đã rà soát 8 tiếp điểm, các net và giới hạn VBAT/EN.</label><button className="freestyle-button" onClick={cancelMappingReview}>Hủy bản sao R6</button><button className="freestyle-button" disabled={!mappingReviewed} onClick={adoptMappingReview}>Chấp nhận và lưu bản sao R6</button></>}
    </section>
  const fixtureControls = !readOnly && !mappingBlocked && !a12Board && isFixedFirmwareFixture && (!localFixture || canOpenFirmwareFixture()) && <A2C3Controls key={boardId}
          doc={doc} boardId={boardId} pinMap={pinMap} a3={a3Board} a4={a4Board} a5={a5Board} a6={a6Board} a7={a7Board} a8={a8Board} a9={a9Board} a10={a10Board} a11={a11Board}
          pressed={controls[fixtureButton] === true} onSample={setA2Sample} />
  const nav = <div className={technical ? "tw-free-nav" : "tw-inline-nav"}>
    {technical && <button className="freestyle-button tw-return-circuit" type="button" aria-pressed={mobilePane === 'circuit'} onClick={() => openPocket('circuit')}>Mạch</button>}
    <div className="freestyle-steps" role="tablist" aria-label="Bảng thao tác mạch">
      {activeSteps.map((item, index) => <button key={item.id} id={`freestyle-step-${item.id}`} type="button" role="tab" aria-label={readOnly && item.id === 'code' ? undefined : item.name} aria-selected={step === item.id} aria-controls={item.id==='observe'?'freestyle-observe-panel':'freestyle-step-panel'} tabIndex={step === item.id ? 0 : -1} onClick={() => { if (technical) { setInstrument(item.id === 'observe' ? 'serial' : 'closed'); setMobilePanel(item.id === 'code' ? 'code' : 'shelf') };showStep(item.id);setPanelOpen(true) }} onKeyDown={event => {
        const delta = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0
        if (!delta) return
        event.preventDefault()
        const next = activeSteps[(index + delta + activeSteps.length) % activeSteps.length]
        if (technical) { setInstrument(next.id === 'observe' ? 'serial' : 'closed'); setMobilePanel(next.id === 'code' ? 'code' : 'shelf') }
        showStep(next.id);setPanelOpen(true)
        document.getElementById(`freestyle-step-${next.id}`)?.focus()
      }}><span className="freestyle-step-index" aria-hidden="true" data-index={index + 1} />{readOnly && item.id === 'code' ? 'Xem code' : item.label}</button>)}
    </div></div>
  return <section className={`freestyle-bench freestyle-${variant}${technical?' tw-freestyle':''}${expanded?' is-expanded':''}${panelOpen?'':' panel-closed'}${draft&&!started?' has-draft':''}${!compactFixtureCanvas && (boardId===XIAO_C3||boardId===XIAO_S3||r8Target(boardId)||boardId==='arduino-nano-every'||Boolean(getJ5R21Target(boardId))||j5Review||Boolean(j5PresentationIssue))?' has-mapping-review':''}`} data-compact-fixture={compactFixtureCanvas ? boardId : undefined} ref={rootRef} tabIndex={-1} role={expanded?'dialog':undefined} aria-modal={expanded?true:undefined} onKeyDown={benchKeyDown} data-view={view} data-step={step} data-tw-mobile={mobilePane} data-tw-shelf-collapsed={shelfCollapsed || undefined} data-tw-instrument={instrument} data-tw-tall={tallInstrument || undefined} aria-labelledby="freestyle-title">
    <GuideContextBridge snapshot={{owner:"freestyle",priority:70,lesson:activeSample?.title??"Mạch tự do",board:boardId?{id:boardId,name:board.name}:undefined,part:selectedPart&&selectedDefinition?{id:selectedPart.id,type:selectedPart.type,name:selectedPart.type==="resistor"?"Điện trở":selectedDefinition.label,summary:selectedDefinition.explanation,pins:selectedDefinition.pins.map(pin=>pin.label),note:selectedDefinition.safetyNotes}:undefined,circuit:guideCircuit,status:running?"Runtime đang chạy":status||"Chưa chạy",issues:[...(error?[error.message]:[]),...evaluation.warnings].slice(0,3)}} />
    <div className="bench-bars" data-empty={samplePicked || !doc.parts.some(part => part.type !== 'board') || undefined}>
    <header className="freestyle-head">
      <div className="freestyle-title">
        <p className="eyebrow">BÀN LẮP MẠCH TỰ DO</p>
        <HeadingTag id="freestyle-title">{readOnly ? 'Mạch chia sẻ · chỉ đọc' : virtualR4 ? 'Mạch mẫu dùng bộ điều khiển ảo' : 'Tự lắp mạch, tự viết code, bấm Chạy'}</HeadingTag>
        {!doc.parts.length&&notice&&<p className="freestyle-notice" role="status">{notice}</p>}
        {saveConflict&&<div className="freestyle-save-status freestyle-save-conflict" role="group" aria-label="Bản nháp đã đổi ở tab khác"><p role="status">Chưa lưu vào trình duyệt vì bản nháp đã đổi ở tab khác. Cả hai bản đều được giữ.</p>
          <button type="button" className="freestyle-button" onClick={()=>resolveSaveConflict('this')}>Lưu mạch của tab này</button><button type="button" className="freestyle-button" onClick={()=>resolveSaveConflict('other')}>Mở bản của tab kia</button></div>}
        {sessionOnly&&!saveConflict&&<p className="freestyle-save-status" role="status">Chưa lưu vào trình duyệt · công việc trong phiên vẫn được giữ. Hãy tải bản nháp để sao lưu.</p>}
      </div>
      <div className="freestyle-head-actions">
        {readOnly ? <button type="button" className="freestyle-button freestyle-copy-action" onClick={onCopy}>Mở bản sao để sửa</button> : <>
        {isFixedFirmwareFixture ? <span className="freestyle-note">Mạch firmware đang mở · {board.name}</span> : !virtualR4 && <><label className="freestyle-sample">Mạch mẫu
          <select value={sampleId} onChange={event => setSampleId(event.target.value as FreestyleSampleId)}>{[...new Set(freestyleSamples.map(sample=>sample.level))].map(level=><optgroup label={level} key={level}>{freestyleSamples.filter(sample=>sample.level===level).map(sample => <option key={sample.id} value={sample.id}>{sample.title}</option>)}</optgroup>)}</select>
        </label>
        <button type="button" className="freestyle-button" disabled={Boolean(sampleBuildBlocked) || !selectedSamplePlan.support.canOpen}
          aria-describedby={sampleBuildBlocked ? 'freestyle-sample-help' : undefined} onClick={() => { setSamplePicked(false); loadSample(sampleId) }}>
          {selectedSamplePlan.support.canOpen && selectedSamplePlan.support.initialView === 'schematic' ? 'Mở sơ đồ mẫu' : 'Dựng mạch mẫu'}
        </button>
        {sampleBuildBlocked && <small id="freestyle-sample-help" className="freestyle-note" aria-live="polite">{sampleBuildBlocked}</small>}</>}
        <PopoverMenu closeOnAction label="Mạch &amp; tệp" className="freestyle-extra-trigger">
        <button type="button" aria-haspopup="dialog" disabled={isFixedFirmwareFixture} onClick={() => setSamplesOpen(true)}>Khám phá mạch mẫu</button>
        <button type="button" onClick={() => { if(!archiveBeforeReplace())return;setControls({});setSampleId('blink');setSelectedPartId(null);setSelectedWireId(null);update(blankFreestyleWorkspace());setMobilePanel('shelf');setStep('board');setView('breadboard');setPanelOpen(true);setNotice('Bàn mới trống. Chọn board hoặc thêm breadboard để bắt đầu.') }}>Bàn trống</button>
        <button type="button" onClick={() => setDraftsOpen(true)}>Bản nháp</button>
        <label className="freestyle-import-draft">Nhập bản nháp<input type="file" accept=".json,application/json" aria-label="Nhập bản nháp từ file" onChange={importDraft} /></label>
        {technical && <button type="button" onClick={() => { setExercisesOpen(true);setPanelOpen(true);setInstrument('closed');setMobilePanel('code');setStep('code') }}>Bài tập trên bàn</button>}
        <button type="button" aria-haspopup="dialog" disabled={!boardId || isFixedFirmwareFixture} onClick={() => setBuildCheckOpen(true)}>Kiểm tra trước khi lắp thật</button>
        {technical && <button type="button" aria-haspopup="dialog" disabled={!boardId || isFixedFirmwareFixture} onClick={() => setLessonMakerOpen(true)}>Tạo bài từ mạch này</button>}
        <button type="button" onClick={() => setToolsOpen(true)}>Công cụ</button>
        <button type="button" onClick={() => requestGuideOpen(CURRENT_CIRCUIT_QUESTION)}>Hỏi Mở về mạch này</button>
        <button type="button" disabled={!boardId || shareBusy} aria-describedby={!boardId ? 'freestyle-share-help' : undefined} onClick={() => void createShare()}>Chia sẻ mạch</button>
        {selfHostedOAuthEnabled && <button type="button" disabled={!boardId}
          aria-expanded={shareOnline} aria-describedby={!boardId ? 'freestyle-share-help' : undefined} onClick={() => setShareOnline(value => !value)}>Chia sẻ online</button>}
        {!boardId && <small id="freestyle-share-help" className="freestyle-note">{virtualR4 ? 'Mạch ảo chưa có liên kết chia sẻ; có thể tải bản nháp.' : 'Chọn board trước khi chia sẻ mạch.'}</small>}
        <button type="button" disabled={!wireHistory.length} onClick={undoWire}>Hoàn tác dây</button>
        {selectedPart && selectedPart.type!=='board' && <button type="button" onClick={()=>changeSelected('duplicate')}>Nhân bản linh kiện đang chọn</button>}
        <button type="button" aria-expanded={shortcutHelp} onClick={()=>setShortcutHelp(!shortcutHelp)}>Phím tắt</button>
        {variant === 'home' && (sessionOnly ? <button type="button" className="phone-only" onClick={() => setExpanded(true)}>Mở toàn màn hình</button> : <Link className="phone-only" to={started ? '/build/freestyle?resume=1' : '/build/freestyle'}>Mở toàn màn hình</Link>)}
        </PopoverMenu>
        </>}
        {variant === 'home' ? sessionOnly ? <button className="freestyle-button freestyle-exit-action" onClick={()=>setExpanded(true)}>Mở toàn màn hình <span aria-hidden="true">↗</span></button> : <Link className="freestyle-button freestyle-exit-action" to={started?'/build/freestyle?resume=1':'/build/freestyle'}>Mở toàn màn hình <span aria-hidden="true">↗</span></Link> : <Link className="freestyle-button freestyle-exit-action" to="/">Về trang chủ</Link>}
      </div>
    </header>
    {!technical && nav}

    <div className="freestyle-workbar" ref={workbarRef}>
      <div className="freestyle-work-actions"><button className="freestyle-button tw-shelf-toggle" aria-expanded={technical ? !shelfCollapsed : panelOpen} onClick={()=>technical ? setShelfCollapsed(value => !value) : setPanelOpen(!panelOpen)}>{technical ? 'Linh kiện' : panelOpen ? 'Ẩn bảng thao tác' : 'Mở bảng thao tác'}</button><button ref={expandButton} className="freestyle-button" aria-pressed={expanded} onClick={()=>setExpanded(!expanded)}>{expanded?'Thu gọn bàn':'Mở rộng bàn'}</button>
        {!readOnly && <button type="button" className="mm-run-capability" data-run-capability={capability.label}
          aria-haspopup="dialog" aria-label={'Cách chạy mạch: ' + capability.label} title={capability.detail}
          onClick={() => setRunOptionsOpen(true)}>{capability.label} ▾</button>}
        {!virtualR4 && <button type="button" disabled={!readyToRun} aria-describedby={runBlockedReason ? "freestyle-run-help" : undefined} className={`freestyle-run-button ${running?'is-running':''}`} onClick={running||preparing?stop:() => void run()}>{running||preparing?'■ Dừng':'▶ Chạy'}</button>}</div>
      <div className="freestyle-view-tabs" role="group" aria-label="Chế độ xem mạch">
        {([['breadboard','Lắp mạch 2D','2D'],['schematic','Sơ đồ (Schematic)','Sơ đồ'],['3d','Lắp mạch 3D','3D'],['wave','Dạng sóng','Dạng sóng']] as const).map(([id,label,short]) =>
          <button key={id} aria-label={label} aria-pressed={technical && id === 'wave' ? instrument === 'trace' : view === id} onClick={() => {
            if (technical && id === 'wave') {
              setTracePopout(false)
              setInstrument(current => current === 'trace' ? 'closed' : 'trace')
              return
            }
            if (technical && window.matchMedia('(max-width: 900px)').matches) setInstrument('closed')
            if (id !== view && movingPartId) cancelMove()
            setTracePopout(false)
            setView(id)
            if (!technical || window.matchMedia('(max-width: 900px)').matches) setPanelOpen(false)
          }}>{short}</button>)}
      </div>
        {doc.parts.filter(part => ['dht11', 'dht22-bare', 'ultrasonic'].includes(part.type)).map(part => {
          const fields = part.type === 'ultrasonic' ? ['distance'] as const : ['temperature', 'humidity'] as const
          return <div className="freestyle-card freestyle-input-dock" role="group" key={part.id} aria-label={part.type === 'dht11' ? 'Đầu vào DHT11' : part.type === 'dht22-bare' ? 'Đầu vào DHT22' : 'Đầu vào HC-SR04'}>
            {fields.map(field => {
              const control = peripheralControls[field]
              const { min, max, step } = field === 'distance'
                ? { ...control, step: 1 }
                : dhtStimulusLimits[part.type === 'dht11' ? 'dht11' : 'dht22'][field]
              const value = Math.max(min, Math.min(max, peripheralValue(controls, part.id, field)))
              return <label key={field} className="freestyle-slider">{control.label} · {value} {control.unit}<input aria-label={control.label} type="range" min={min} max={max} step={step} value={value} onChange={event => setControls(current => ({ ...current, [part.id + ':' + field]: Number(event.target.value) }))} /></label>
            })}
          </div>
        })}
        {!a12Board && controlSpecs.length > 0 && <div className="freestyle-card freestyle-input-dock"><h3>Đầu vào</h3>{controlSpecs.map(spec => {
          if (spec.kind === 'slider') {
            const value = typeof controls[spec.partId] === 'number' ? Number(controls[spec.partId]) : 0.5
            return <label key={spec.partId} className="freestyle-slider">{spec.label} · {Math.round(value * 100)} %<input type="range" min={0} max={100} value={Math.round(value * 100)} onChange={event => setControls(current => ({ ...current, [spec.partId]: Number(event.target.value) / 100 }))} /></label>
          }
          if (spec.kind === 'toggle') return <label key={spec.partId} className="freestyle-toggle"><input type="checkbox" checked={Boolean(controls[spec.partId])} onChange={event => setControls(current => ({ ...current, [spec.partId]: event.target.checked }))} />{spec.label}</label>
          if (spec.kind === 'keypad') return <label key={spec.partId}>{spec.label}<select value={typeof controls[spec.partId] === 'number' ? String(controls[spec.partId]) : ''} onChange={event => setControls(current => ({ ...current, [spec.partId]: event.target.value === '' ? false : Number(event.target.value) }))}>
            <option value="">Thả tất cả</option>{keypadKeys.map((key,index)=><option key={key} value={index}>{key}</option>)}
          </select></label>
          const press = (pressed: boolean) => setControls(current => ({ ...current, [spec.partId]: pressed }))
          return <button key={spec.partId} type="button" className="freestyle-press" aria-pressed={Boolean(controls[spec.partId])} onPointerDown={() => press(true)} onPointerUp={() => press(false)} onPointerLeave={() => press(false)} onPointerCancel={() => press(false)} onBlur={() => press(false)} onKeyDown={event => { if (event.key === ' ' || event.key === 'Enter') { event.preventDefault(); press(true) } }} onKeyUp={() => press(false)}>{spec.label}</button>
        })}</div>}
      {!readOnly && <div className="freestyle-wire-actions" aria-label="Bản nháp và thao tác dây" role="group">
        <button type="button" className="freestyle-button" aria-label="Hoàn tác mạch" title="Hoàn tác (Ctrl+Z)" disabled={!editorHistory.past.length} onClick={()=>replayCircuit('undo')}><span aria-hidden="true">↶</span></button>
        <button type="button" className="freestyle-button" aria-label="Làm lại mạch" title="Làm lại (Ctrl+Shift+Z)" disabled={!editorHistory.future.length} onClick={()=>replayCircuit('redo')}><span aria-hidden="true">↷</span></button>
      </div>}
      {shortcutHelp && <p className="freestyle-note" role="note">Shift + chọn hoặc Shift + kéo vùng để chọn nhiều. Ctrl/Cmd + Z hoàn tác, thêm Shift để làm lại. Ctrl/Cmd + D nhân bản linh kiện. Delete xóa; R xoay 180°; mũi tên di chuyển một lỗ; ? mở bảng này.</p>}
    </div>
    </div>
    {!readOnly && shareOnline && <div className="freestyle-card freestyle-share-link">
      {auth.status === 'signed-in' ? <form onSubmit={event => { event.preventDefault(); if (!shareBusy) void createOnlineShare() }}>
        <label>Tên mạch chia sẻ<input required value={shareName} maxLength={80} onChange={event => setShareName(event.target.value)} /></label>
        <p>Toàn bộ mạch và code sẽ được lưu trên tài khoản. Ai có link đều mở được. Bạn có thể thu hồi link trong Projects.</p>
        <button className="freestyle-button" disabled={!boardId || !shareName.trim() || shareBusy}>{shareBusy ? 'Đang lưu…' : 'Tạo link ngắn'}</button>
      </form> : <Link to={loginPath(location.pathname, location.pathname)}>Đăng nhập để tạo link online</Link>}
    </div>}
    {!readOnly && (shareUrl || shareStatus) && <div className="freestyle-card freestyle-share-link">
      {shareUrl && <>
        <label>Liên kết chỉ đọc<input readOnly value={shareUrl} onFocus={event => event.currentTarget.select()} /></label>
        <button type="button" className="freestyle-button" onClick={async () => {
          try { await navigator.clipboard.writeText(shareUrl); setShareStatus('Đã sao chép liên kết mạch.') }
          catch { setShareStatus('Chọn liên kết rồi sao chép bằng bàn phím.') }
        }}>Sao chép liên kết</button>
      </>}
      {shareStatus && <p role="status">{shareStatus}</p>}
    </div>}

    {draft && !started && <div className="freestyle-draft" role="status"><span>{draft.workspace?'Có một bản nháp đã lưu trên máy này. Bàn hiện tại bắt đầu trống.' + draftSummary(draft.workspace):'Bản lưu cũ chưa đọc được; dữ liệu gốc được giữ nguyên.'}</span>{!draft.workspace&&<button type="button" className="freestyle-button" onClick={()=>{const reading=readFreestyleDraft(draft.raw);if(reading.status!=='valid')setRecovery({name:'Bản lưu trên máy này',raw:draft.raw,reading})}}>Xem lý do và khôi phục</button>}{draft.workspace&&<button className="freestyle-button" onClick={()=>{stop();setWorkspace(draft.workspace!);setStarted(true);setNotice('Đã mở bản nháp, giữ nguyên mạch và code.');setStep('parts');setView('breadboard');setPanelOpen(false);if(exercise)setExercisesOpen(true)}}>Mở bản nháp đã lưu</button>}</div>}
    <div className="bench-task">
    {technical && nav}
    {!readOnly && <BenchNextStep state={benchState} text={nextStep} onLocate={locateIssue} count={allIssues.length} open={issuesOpen} onCancelWire={pendingEndpoint ? cancelPendingWire : undefined}
      action={firmwareSampleLink && { label: 'Mở mạch firmware mẫu', run: () => switchToFirmwareSample(firmwareSampleLink.id) }}
      onToggleIssues={() => setIssuesOpen(value => !value)} />}
    <CircuitIssuesPanel issues={allIssues} open={issuesOpen} onOpenChange={setIssuesOpen} onLocate={locateIssue} />
    </div>
    <details className="bench-board-notes" open={boardNotesNeedAction || undefined} data-action={boardNotesNeedAction || undefined}>
      <summary>Chi tiết tiếp điểm board</summary>
    {j5PresentationIssue&&<div className="freestyle-draft" role="alert"><p>{j5PresentationIssue} Mạch và dây được giữ nguyên; phiên này chỉ xem để khôi phục.</p><button type="button" className="freestyle-button" onClick={()=>downloadRawOriginal(lastSavedRaw.current??JSON.stringify(workspace),'mach-mo-j5-presentation-recovery.json')}>Tải dữ liệu gốc J5</button></div>}
    {j5Review&&<div className="freestyle-draft" role="status"><p>{j5R21WorkspaceIssue(workspace)}</p><button type="button" className="freestyle-button" onClick={()=>downloadRawOriginal(workspace.j5R21Upgrade!.originalRaw,'mach-mo-j5-original.json')}>Tải bản gốc trước nâng cấp J5</button></div>}
    {nanoGeometry.state!=='inactive'&&<p className="freestyle-note" role="status" data-nanoevery-r26-geometry={nanoGeometry.state}>{nanoGeometry.state==='ready'?'Đã tải tám pad mặt dưới Nano Every.':nanoGeometry.state==='loading'?'Đang tải pad Nano Every…':'Chưa tải được pad Nano Every.'}{nanoGeometry.state==='unavailable'&&<button type="button" className="freestyle-button" onClick={nanoGeometry.retry}>Thử tải lại pad Nano Every</button>}</p>}
    {!readOnly && !mappingBlocked && testPadUpgradeTarget
      && !arduinoTestPads(workspace.boardId, workspace.doc.parts.find(part => part.type === 'board')?.boardProfile).length &&
      <aside className="freestyle-warning" aria-label={'Tiếp điểm ' + (testPadRevision === 'R38' ? 'Arduino R38' : 'Adafruit R39')}>
        {r38Preview?.workspace?.boardId === workspace.boardId ? <>
          <p>Bản sao sẽ có {testPadUpgradeTarget.pins.length} pad {testPadRevision}. {workspace.doc.wires.length} dây hiện có được giữ nguyên.</p>
          <details><summary>Xem các pad sẽ thêm</summary>
            <ul>{testPadUpgradeTarget.pins.map(pad =>
              <li key={pad.id}>{pad.reference} · {pad.side === 'front' ? 'Mặt trên' : 'Mặt dưới'} · {pad.net ?? 'Chỉ tra cứu'}</li>)}</ul>
          </details>
          <button type="button" className="freestyle-button" onClick={confirmR38Copy}>Lưu bản sao {testPadRevision}</button>
          <button type="button" className="freestyle-button" onClick={() => setR38Preview(undefined)}>Hủy xem trước</button>
        </> : <button type="button" className="freestyle-button" onClick={beginR38Copy}>Xem trước bản sao với pad {testPadRevision}</button>}
      </aside>}
    <NanoEveryR26Review workspace={workspace} compactReady={view==='3d' && !mappingBlocked} readOnly={readOnly} reviewed={mappingReviewed} onReviewed={setMappingReviewed} onBegin={beginNanoEveryReview} onCancel={cancelMappingReview} onAdopt={adoptMappingReview} onDownload={()=>downloadRawOriginal(workspace.nanoEveryR26Upgrade!.originalRaw,'mach-mo-nano-every-original.json')}/>
    {!compactFixtureCanvas && fixtureJ5Status}
    {!compactFixtureCanvas && fixtureJ5Review}
    <ArduinoR8Review workspace={workspace} readOnly={readOnly} reviewed={mappingReviewed} onReviewed={setMappingReviewed} onBegin={beginArduinoR8Review} onCancel={cancelMappingReview} onAdopt={adoptMappingReview} onDownload={()=>downloadRawOriginal(workspace.arduinoR8Upgrade?.originalRaw??JSON.stringify(workspace),'mach-mo-arduino-r8-original.json')}/>
    <ArduinoR11Review workspace={workspace} readOnly={readOnly} reviewed={mappingReviewed} onReviewed={setMappingReviewed} onBegin={beginArduinoR11Review} onCancel={cancelMappingReview} onAdopt={adoptMappingReview} onDownload={()=>downloadRawOriginal(workspace.arduinoR11Upgrade?.originalRaw??JSON.stringify(workspace),'mach-mo-arduino-r11-original.json')}/>
    {compactS3Reference && <section className="freestyle-mapping-review freestyle-contact-summary" aria-label="Rà soát ánh xạ XIAO S3 R13">
      <div className="freestyle-contact-state">
        <h3>XIAO S3 · mapping tham chiếu R13</h3>
        <p>14 tâm chân tham chiếu; chưa kiểm chứng kit thật.</p>
      </div>
      <button type="button" className="freestyle-button" onClick={downloadS3Original}>Tải dữ liệu gốc R13</button>
      <details className="freestyle-contact-details">
        <summary>Chi tiết R13</summary>
        <div className="freestyle-contact-detail-body"><p>{s3ReferenceNotes}</p></div>
      </details>
    </section>}
    {boardId===XIAO_S3&&!compactS3Reference&&<section className="freestyle-mapping-review" aria-label="Rà soát ánh xạ XIAO S3 R13">
      <h3>{legacyS3?'Bản nháp dùng ánh xạ XIAO S3 cũ':s3Review?'Rà soát bản sao XIAO S3 R13':workspace.xiaoS3Upgrade?'Bản sao XIAO S3 R13 đã chấp nhận':'XIAO S3 · mapping tham chiếu R13'}</h3>
      <p>{mappingBlocked??'14 tâm chân theo R13; đây là hình học tham chiếu, chưa kiểm chứng kit thật.'}</p>
      <p>{s3ReferenceNotes}</p>
      <button className="freestyle-button" onClick={downloadS3Original}>Tải dữ liệu gốc R13</button>
      {legacyS3&&!readOnly&&<button className="freestyle-button" onClick={beginS3Review}>Tạo bản sao R13 để rà soát</button>}
      {workspace.xiaoS3Upgrade&&<details open={s3Review}><summary>14 chân: vị trí và net trước / sau</summary><div className="freestyle-mapping-table"><table><thead><tr><th>Pin</th><th>Trước (mm)</th><th>R13 (mm)</th><th>Lỗ trước / sau</th><th>Net trước / sau</th></tr></thead><tbody>{xiaoS3ContactReview(workspace).map(row=><tr key={row.id}><th>{row.label} · {row.id}</th><td>{row.oldAnchor.join(', ')}</td><td>{row.newAnchor.join(', ')}</td><td>{row.oldHole??'Board rời'} / {row.newHole??'Board rời'}</td><td>{row.beforeNet} / {row.afterNet}</td></tr>)}</tbody></table></div></details>}
      {s3Review&&!readOnly&&<><p>Bản sao chỉ trong phiên cho tới khi chấp nhận; tải tệp để giữ công việc trước khi tải lại trang.</p><label><input type="checkbox" checked={mappingReviewed} onChange={event=>setMappingReviewed(event.target.checked)}/> Tôi đã rà soát 14 chân, net và vị trí cắm R13.</label><button className="freestyle-button" onClick={cancelMappingReview}>Hủy bản sao R13</button><button className="freestyle-button" disabled={!mappingReviewed} onClick={adoptMappingReview}>Chấp nhận và lưu bản sao R13</button></>}
    </section>}
    {!compactFixtureCanvas && fixtureR6Review}
    {boardId === XIAO_C3 && (legacyC3 || workspace.xiaoC3Upgrade) && <section className="freestyle-mapping-review" aria-label="Rà soát ánh xạ XIAO C3 R5">
      <h3>{legacyC3?'Bản nháp dùng ánh xạ XIAO C3 cũ':mappingReview?'Rà soát bản sao XIAO C3 R5':'Bản sao XIAO C3 R5 đã chấp nhận'}</h3>
      <p>{mappingBlocked ?? 'Chân đã theo R5 từ CAD v1.3; chưa kiểm chứng trên kit vật lý.'}</p>
      <p>GND đúng ở 13b khi cột đầu là 8; 9b là D8. Dây theo pin ID giữ nguyên nghĩa; dây theo lỗ giữ nguyên vị trí và cần nối lại nếu net đã đổi.</p>
      <button className="freestyle-button" onClick={downloadMappingOriginal}>Tải dữ liệu gốc</button>
      {legacyC3 && !readOnly && <button className="freestyle-button" onClick={beginMappingReview}>Tạo bản sao R5 để rà soát</button>}
      {workspace.identity && <p>Bản sao {workspace.identity.id} · revision {workspace.identity.revision}</p>}
      {mappingRows.length>0 && <details open={mappingReview}><summary>14 chân: trước / sau và các net bị ảnh hưởng</summary><div className="freestyle-mapping-table"><table><thead><tr><th>Pin</th><th>Trước</th><th>R5</th><th>Net trước</th><th>Net hiện tại</th></tr></thead><tbody>{mappingRows.map(row=><tr key={row.id}><th>{row.label} · {row.id}</th><td>{row.oldHole??row.oldAnchor.join(', ')}</td><td>{row.newHole??row.newAnchor.join(', ')}</td><td>{row.beforeNet}</td><td>{row.afterNet}</td></tr>)}</tbody></table></div></details>}
      {mappingReview && !auxiliaryReview && !readOnly && <><p>Sửa/nối lại dây trên bàn bên dưới. Bản sao chưa tự lưu; tải bản nháp để giữ phiên rà soát. Tải lại trang sẽ mở bản đã lưu trước đó.</p><label><input type="checkbox" checked={mappingReviewed} onChange={event=>setMappingReviewed(event.target.checked)}/> Tôi đã rà soát 14 chân, các net trước/sau và nối lại dây cần thiết.</label><button className="freestyle-button" onClick={cancelMappingReview}>Hủy bản sao R5</button><button className="freestyle-button" disabled={!mappingReviewed} onClick={adoptMappingReview}>Chấp nhận và lưu bản sao R5</button></>}
    </section>}
    </details>
    <div className="freestyle-layout">
      <div id="freestyle-step-panel" role="tabpanel" aria-labelledby={`freestyle-step-${step}`} className="freestyle-panel" hidden={!technical && step==='observe'}>
        <div className="tw-free-shelf workbench-scroll" aria-label="Board và linh kiện">
        {technical && <div className="tw-shelf-rail"><button type="button" onClick={() => setShelfCollapsed(false)}>Mở kệ</button></div>}
        {(technical ? shelf === 'board' : step === 'board') && <div className="freestyle-board-step">
          <fieldset className="freestyle-board-list">
            <legend>Board / MCU</legend>
            {a2Open && <p className="freestyle-note">ESP32-C3-DevKitM-1 · 3,3 V · Mạch A2</p>}
            {a10Board && <p className="freestyle-note">{a10Board.name} · 5 V · Mạch A10</p>}
            {a11Board && <p className="freestyle-note">{a11Board.name} · 3,3 V · Mạch A11</p>}
            {a9Board && <p className="freestyle-note">{a9Board.name} · 3,3 V · Mạch A9</p>}
            {a8Board && <p className="freestyle-note">{a8Board.name} · 5 V · Mạch A8</p>}
            {a7Board && <p className="freestyle-note">{a7Board.name} · 3,3 V · Mạch A7</p>}
            {a6Board && <p className="freestyle-note">{a6Board.name} · 3,3 V · Mạch A6</p>}
            {a5Board && <p className="freestyle-note">{a5Board.name} · 3,3 V · Mạch A5</p>}
            {a4Board && <p className="freestyle-note">{a4Board.name} · 3,3 V · Mạch A4</p>}
            {a3Board && <p className="freestyle-note">{a3Board.name} · 3,3 V · Mạch A3</p>}
            <p className="freestyle-hint"><span className="freestyle-board-help">Danh sách này chỉ gồm board dùng được với bàn tự do. </span><Link to="/boards">Mở đầy đủ thư viện board</Link><span className="freestyle-board-help"> để xem các mạch firmware riêng và giới hạn từng mẫu.</span></p>
            {selectableBoards.map(item => <label key={item.id} className={item.id === boardId ? 'is-selected' : ''}
              onPointerDown={() => { boardPointer.current = true }} onPointerCancel={() => { boardPointer.current = false }} onKeyDown={() => { boardPointer.current = false }}>
              <input type="radio" name="freestyle-board" value={item.id} checked={item.id === boardId} onClick={() => { if(item.id===boardId&&boardPointer.current){boardPointer.current=false;revealMobileCircuit()} }} onChange={() => {
                const reveal = boardPointer.current
                boardPointer.current = false
                chooseBoard(item.id, reveal)
              }} />
              <span><strong>{item.name}</strong><small>{item.logic}<span className="freestyle-engine-caption"> · {chooseEngine(item.id, 'cpp', useLocalRuntime ? tools : null).label}</span></small></span>
            </label>)}
          </fieldset>
          {boardId && <><button type="button" className="freestyle-button" onClick={() => setStep('parts')}>Tiếp theo: Thêm linh kiện</button><div className="freestyle-pinmap">
            <h3>Chân board dùng trong mạch</h3>
            {activeTemplate ? <>{activeTemplate.roles.map(role => <p key={role}>{templatePinLabel(activeTemplate, role)}</p>)}</> :
            <p>{seatR2 ? "Mạch thử trên #239 dùng chân LED và GND theo cấu hình board." : "Dây nối vào chân GPIO LED, GPIO IN… của board. Chọn số chân thật tương ứng trong code."}</p>}
            {(seatR2 || activeTemplate ? [] : wiredSignals).map(signal => {
              const choices = availablePins(boardId, signal)
              return <label key={signal}>{SIGNAL_PIN_LABELS[signal]}
                <select value={pinMap[signal]} onChange={event => setPin(signal, Number(event.target.value))}>
                  {!choices.includes(pinMap[signal]) && <option value={pinMap[signal]} disabled>{pinDisplayName(boardId, pinMap[signal])} · bản cũ, chọn chân khác</option>}
                  {choices.map(pin => <option key={pin} value={pin}>{pinDisplayName(boardId, pin)}</option>)}
                </select>
              </label>
            })}
          </div>
          {!activeTemplate && <p className="freestyle-note">{board.limitation}</p>}</>}
        </div>}

        {(technical ? shelf === 'parts' : step === 'parts') && <div className="freestyle-parts-step">
          {!doc.breadboards.length && <button type="button" className="freestyle-button" onClick={()=>setBreadboard(LEGACY_BREADBOARD)}>Thêm breadboard</button>}
          <label className="freestyle-filter">Mẫu breadboard
            <select value={doc.breadboards[0]?.spec ?? ''} disabled={readOnly || running || preparing}
              onChange={event=>{if(isBreadboardSpec(event.target.value)) setBreadboard(event.target.value)}}>
              <option value="" disabled>Chọn breadboard</option>
              <option value={LEGACY_BREADBOARD}>Breadboard 400 điểm</option>
              {r2cBreadboards.map(profile=><option key={profile.spec} value={profile.spec}>Adafruit {profile.pid} · {profile.pointCount} điểm</option>)}
            </select>
          </label>
          {!canChangeFreestyleBreadboard(doc) && <p className="freestyle-hint">Chọn mẫu khác sẽ sao lưu bản nháp và mở mạch mới.</p>}
          {!readOnly && seatSupported && <div className="freestyle-selected" role="group" aria-label={`Cắm ${seatName} lên Adafruit #239`}>
            {boardSeat && seatJumpers && <p>Đã cắm {r2Profile?.contacts.length ?? 30} chân tại cột {boardSeat.column}. Nối {seatJumpers.label} tại {seatJumpers.output} và GND tại {seatJumpers.ground}.</p>}
            {r2Profile?.header.mode === "add-male" && <p className="freestyle-hint">Cấu hình cắm dùng hai dãy header đực đã gắn.</p>}
            {pickingSeat ? <>
              <label className="freestyle-filter">Cột đầu của {seatName}
                <input type="number" min={firstSeatColumn} max={lastSeatColumn} value={seatColumn} onChange={event => setSeatColumn(event.target.value)} />
              </label>
              <p className="freestyle-hint">Chọn cột {firstSeatColumn}–{lastSeatColumn} hoặc bấm lỗ hàng {fit?.terminalRows[0]} trên mạch 2D. USB hướng về phía cột nhỏ.</p>
              <div className="freestyle-selected-actions">
                <button type="button" disabled={!validSeatColumn || running || preparing} onClick={() => applyBoardSeat(candidateColumn)}>Xác nhận cắm {seatName}</button>
                <button type="button" onClick={() => setSeatColumn(null)}>Hủy đặt {seatName}</button>
              </div>
            </> : <div className="freestyle-selected-actions">
              <button type="button" disabled={running || preparing} onClick={startBoardSeat}>{boardSeat ? `Dời ${seatName}` : 'Cắm lên breadboard'}</button>
              {boardSeat && <button type="button" disabled={running || preparing} onClick={() => applyBoardSeat(null)}>Tháo {seatName} khỏi breadboard</button>}
            </div>}
          </div>}
          {getR2cBreadboard(doc.breadboards[0]?.spec) && <BreadboardContinuity doc={doc} disabled={running || preparing} />}
          <label className="freestyle-filter">Tìm linh kiện<input type="search" value={partFilter} onChange={event => setPartFilter(event.target.value)} placeholder="LED, nút, biến trở…" /></label>
          <p className="freestyle-hint">Kéo linh kiện thả vào một lỗ breadboard, hoặc bấm “Thêm” để tự đặt chỗ trống.</p>
          <ul className="freestyle-library" aria-label="Thư viện linh kiện">
            {visibleParts.map(part => <li key={part.id} draggable onDragStart={event => { event.dataTransfer.setData('application/x-machmo-part', part.id); event.dataTransfer.effectAllowed = 'copy' }}>
              <span aria-hidden="true" className="freestyle-part-emoji">{part.emoji}</span>
              <span className="freestyle-part-name">{part.label}<small>{part.category}</small></span>
              <button type="button" onClick={() => { if (addPart(part.id)) revealMobileCircuit() }} aria-label={`Thêm ${part.label}`}>Thêm</button>
            </li>)}
          </ul>
          {selectedPart && selectedPart.type !== 'board' && <div className="freestyle-selected" ref={selectedPartRef} tabIndex={-1} aria-label={`Linh kiện đang chọn ${selectedPart.id}`}>
            <h3>{selectedDefinition?.label ?? selectedPart.type} <code>{selectedPart.id}</code></h3>
            <p>{selectedDefinition?.safetyNotes}</p>
            {catalogPart && (PartDetails ? <PartDetails key={'catalog:' + selectedPart.id} id={selectedPart.type}
              /* The bench runs R4/R5 parts on the real wiring; a second datasheet panel would answer for another circuit. */
              includePractice={catalogPart.revision !== 'R4' && catalogPart.revision !== 'R5'}
              pinId={inspectedEndpointKey.startsWith(selectedPart.id + ':') ? inspectedEndpointKey.slice(selectedPart.id.length + 1) : undefined}
              onPinSelect={id => inspectEndpoint(selectedPart.id + ':' + id)}
              describeNet={id => {
                const net = netIndex.netOf(selectedPart.id + ':' + id)
                if (!net || (!net.wireIds.size && net.endpoints.size < 2)) return 'Chưa nối dây'
                const value = coupledMode && coupledFrame ? coupledFrame.levels[net.key] ?? 'Z' : undefined
                const signal = typeof value === 'number' ? value.toFixed(2) + ' V (ảo)' : value
                return 'Net ' + net.key + (signal === undefined ? '' : ' · ' + signal)
              }} /> : showPartDetails && (PartDetails === null ? <div>
                <p role="status">Không tải được chi tiết linh kiện.</p>
                <Link className="freestyle-button" target="_blank" rel="noopener"
                  to={productRoute('/components?' + new URLSearchParams({ q: catalogPart.mpn }))}>Tra cứu trong tab mới</Link>
              </div> : <p role="status">Đang tải chi tiết linh kiện…</p>))}
            <KitPartExample key={selectedPart.id} type={selectedPart.type}
              keypadIndex={typeof controls[selectedPart.id] === 'number' ? Number(controls[selectedPart.id]) : undefined}
              onKeypad={index => setControls(current => {
                const next = { ...current }
                if (index === undefined) delete next[selectedPart.id]
                else next[selectedPart.id] = index
                return next
              })} />
            <div className="freestyle-selected-actions">
              {selectedPart.mount.kind === 'breadboard' && <button type="button" aria-pressed={movingPartId === selectedPart.id} onClick={() => {
                if (movingPartId === selectedPart.id) cancelMove()
                else beginMovePart(selectedPart.id)
              }}>Di chuyển</button>}
              {selectedPart.mount.kind === 'breadboard' && <button type="button" onClick={() => { const result = rotatePart(doc, selectedPart.id); if (result.error) setNotice(result.error); else updateDoc(result.doc) }}>Xoay 180°</button>}
              <button type="button" onClick={() => removeSelectedPart(selectedPart.id)}>Xóa linh kiện</button>
            </div>
          </div>}
        </div>}

        </div>
        <div className="tw-free-inspector workbench-scroll" role="group" aria-label="Code và thuộc tính">
          {technical && exercisesOpen && !readOnly && <ExercisePanel progress={exercise} done={exercisesDone} workspace={workspace} running={running || preparing} canRun={readyToRun}
            onStart={beginExercise} onChange={changeExercise} onClose={() => { changeExercise(undefined);setExercisesOpen(false) }} onRun={() => void run()} onTeach={() => setLessonMakerOpen(true)} />}
          {technical && step !== 'code' && <div className="tw-free-overview">
            <h3>{boardId ? board.name : virtualR4 ? 'Điều khiển mạch R4' : 'Bàn lắp mạch'}</h3>
            <p>{doc.parts.length} linh kiện · {doc.wires.length} dây. {virtualR4 ? 'Dùng các nút thử trên mạch.' : status || 'Chưa chạy.'}</p>
            {usesPeripheralModel && <p className="freestyle-note">Ngoại vi chạy với Arduino C++ trong trình thông dịch. Kết quả lấy từ mô hình giáo dục.</p>}
            {selectedDefinition && <details><summary>{selectedDefinition.label} · lưu ý</summary><p>{selectedDefinition.safetyNotes}</p></details>}
            {error && <p role="status">{error.message}</p>}
            {connectionWarnings.length > 0 && <details><summary>{connectionWarnings.length} cảnh báo kết nối</summary>{connectionWarnings.map(warning=><p key={warning}>{warning}</p>)}</details>}
          </div>}
        {step === 'code' && a6Board && <p className="freestyle-note">A6 dùng ELF C có sẵn. Bấm “Chạy firmware” trong mạch mẫu để theo dõi UART0 và GPIO.</p>}
        {step === 'code' && a7Board && <p className="freestyle-note">Bấm “Chạy firmware” trong mạch mẫu A7 để theo dõi USART2 và GPIO.</p>}
        {step === 'code' && a8Board && <p className="freestyle-note">Bấm “Chạy firmware” trong mạch mẫu A8 để theo dõi SCI2 và GPIO.</p>}
        {step === 'code' && a9Board && <p className="freestyle-note">Bấm “Chạy firmware” trong mạch mẫu A9 để theo dõi UART và GPIO.</p>}
        {step === 'code' && a10Board && <p className="freestyle-note">Bấm “Chạy firmware” trong mạch mẫu A10 để theo dõi UART và GPIO.</p>}
        {step === 'code' && a11Board && <p className="freestyle-note">Bấm “Chạy firmware” trong mạch mẫu A11 để theo dõi UART và GPIO.</p>}
        {((technical && !virtualR4) || step === 'code') && !a6Board && !a7Board && !a8Board && !a9Board && !a10Board && !a11Board && !a12Board && <div className="freestyle-code-step">
          <div className="freestyle-code-toolbar">
            {!readOnly && !a5Board && board.languages.length > 1 && <label>Ngôn ngữ<select value={language} onChange={event => chooseLanguage(event.target.value as FreestyleLanguage)}>{board.languages.map(item => <option key={item} value={item} disabled={item === 'micropython' && !pythonAvailable}>{item === 'micropython' ? pythonAvailable ? 'MicroPython' : 'MicroPython · cần boot ROM' : 'Arduino C++'}</option>)}</select></label>}
            {!a5Board && board.languages.includes('micropython') && !tools?.rp2040Bootrom && <div className="freestyle-card">
              <label>Boot ROM RP2040 B2 <input type="file" accept=".elf,.bin" onChange={async event => {
                const file = event.target.files?.[0]
                event.target.value = ''
                if (!file) return
                const request = ++bootromRequest.current
                setBootromMessage('Đang kiểm tra SHA-256…')
                try {
                  const rom = await importRp2040Bootrom(file)
                  if (bootromRequest.current !== request) return
                  setImportedBootrom(rom)
                  setBootromMessage('Đã xác minh boot ROM B2. Bạn có thể chọn MicroPython.')
                } catch (error) {
                  if (bootromRequest.current === request) setBootromMessage(error instanceof Error ? error.message : 'Không đọc được boot ROM.')
                }
              }} /></label>
              <p>Chọn bản boot ROM bạn có quyền chạy trên trình giả lập. Tệp chỉ nằm trong bộ nhớ của tab này.</p>
              {bootromMessage && <p role="status">{bootromMessage}</p>}
            </div>}
            {canRequestHostedCompiler && <label>
              <input type="checkbox" checked={hostedActive || checkingHosted} disabled={checkingHosted || running || preparing}
                onChange={event => void toggleHostedCompiler(event.currentTarget.checked)} />
              Biên dịch trên máy chủ
            </label>}
            <span className="freestyle-code-board">{boardId?board.short:virtualR4?'Bộ điều khiển ảo R4':'Chưa chọn board'} · {language === 'micropython' ? 'MicroPython' : 'Arduino C++'}</span>
            {!readOnly && !a4Board && isEsp32Target(boardId) && <button type="button" className="freestyle-button" onClick={() => setUsbOpen(true)}>Nạp mẫu qua USB</button>}
          </div>
          {canRequestHostedCompiler && <p className="freestyle-note" aria-live="polite">
            {checkingHosted ? 'Đang kiểm tra máy chủ…' : hostedMessage}
          </p>}
          {!readOnly && boardId === 'arduino-uno-r3' && <CoupledFirmwareControls doc={doc} pinMap={pinMap} boardId={boardId} busy={running || preparing} onRun={wired => void run(wired)} />}
          {!readOnly && boardId === 'arduino-uno-r3' && doc.parts.some(part => ['pcf8574-r2b','mcp23017-r2b','24lc256-r2b','ads1115-r2b','tca9548a-r2b','mcp4921-r2b'].includes(part.type)) && <R2bCircuitControls doc={doc} pinMap={pinMap} busy={running || preparing} />}
          {!readOnly && !mappingBlocked && !hasR3Analog && doc.parts.some(part => ['1n4148-r1','2n3904-r1','tmp36-r1','lm358-r2b','lm393-r2b'].includes(part.type)) && <Suspense fallback={<p role="status">Đang mở phép đo SPICE…</p>}>
            <FreestyleSpiceControls doc={doc} logicLevel={board.logic} enabled={!running && !preparing && !sessionOnly} />
          </Suspense>}
          <div className="freestyle-editor">
            <pre className="freestyle-gutter" aria-hidden="true">{Array.from({ length: lineCount }, (_, index) => <span key={index} className={codeIssue?.line === index + 1 ? 'is-error' : running && runningLine === index + 1 ? 'is-running-line' : undefined}>{index + 1}</span>)}</pre>
            <textarea ref={codeEditorRef} readOnly={readOnly || legacyC3 || j5Review || nanoReview || Boolean(j5PresentationIssue)} value={code} spellCheck={false} wrap="off" rows={lineCount + 1} aria-label={language === 'micropython' ? 'Mã nguồn MicroPython' : 'Mã nguồn Arduino C++'} aria-invalid={codeIssue ? true : undefined} aria-describedby={error ? 'freestyle-error' : undefined} onChange={event => { update({ code: event.target.value, sampleId:undefined }); setError(undefined) }} />
          </div>
        </div>}
        </div>
      </div>

      <div className="freestyle-stage workbench-scroll" ref={stageRef} tabIndex={-1} aria-label="Mạch đang lắp" onDragOver={event => { if (!readOnly && event.dataTransfer.types.includes('application/x-machmo-part')) event.preventDefault() }} onDrop={readOnly ? undefined : dropPart}>
        {notice && doc.parts.length > 0 && view !== 'breadboard' && <p className="freestyle-notice" role="status">{notice}</p>}
        {oldEsp32Sample && <p className="freestyle-note" role="note">Mẫu lưu cũ dùng chân từ GPIO34 trở lên. Các chân này không có kéo lên nội và chỉ nhận tín hiệu. Chọn lại đúng mạch mẫu rồi bấm “Dựng mạch mẫu” để dùng GPIO19.</p>}
        {runBlockedReason && !coupledMode && !virtualR4 && <p id="freestyle-run-help" className={readOnly ? 'freestyle-note' : 'sr-only'}>{runBlockedReason}</p>}
        {coupledMode && coupledFrame?.unstable && <p className="freestyle-note" role="status">Phản hồi tổ hợp chưa ổn định.</p>}
        <details className="freestyle-3d-tools" data-active={view==='3d'} open={view==='3d' ? undefined : true}>
          <summary>{fixtureControls ? `Chạy firmware mẫu ${fixedFixtureStage} · xem kết quả` : a12Board && !readOnly && canOpenFirmwareFixture() ? "Mở phép đo A12" : "Đo và hướng dẫn"}</summary>
          <div className="freestyle-3d-tools-content">
        {!readOnly && a12Board && canOpenFirmwareFixture() && <A12CircuitControls key={boardId} doc={doc} pinMap={pinMap} board={a12Board} />}
        {compactFixtureCanvas && (boardId === XIAO_C3 || Boolean(getJ5R21Target(boardId))) && <details className="freestyle-fixture-details" open={j5Live.state === 'unavailable' || undefined}>
          <summary>Tiếp điểm mở rộng · giới hạn phần cứng</summary>
          {fixtureJ5Status}
          {getJ5R21Target(boardId) && fixtureJ5Review}
          {fixtureR6Review}
        </details>}
        {compactFixtureCanvas && view!=='3d' ? <details className="freestyle-fixture-details">
          <summary>Chạy firmware mẫu {fixedFixtureStage}</summary>
          {fixtureControls}
        </details> : fixtureControls}
        {coupledMode && coupledFrame && <R2bBusTrace events={coupledFrame.bus} issues={coupledFrame.busIssues} />}
        {coupledMode && coupledFrame && <p className="freestyle-note" data-coupled-events={coupledFrame.events}>
          AVR8js cùng mạch số · {coupledFrame.events} lượt giải net · {coupledFrame.litParts.length} LED sáng.
          {' '}{coupledFrame.unstable ? 'Phản hồi tổ hợp chưa ổn định.' : ''}
        </p>}
        {!readOnly && !mappingBlocked && hasR5 && <Suspense fallback={<p role="status">Đang mở điều khiển linh kiện…</p>}>
          <R5CircuitControls doc={doc} selectedId={selectedPartId} />
        </Suspense>}
        {!readOnly && !mappingBlocked && hasR4 && <Suspense fallback={<p role="status">Đang mở điều khiển linh kiện…</p>}>
          <R4CircuitControls doc={doc} selectedId={selectedPartId} onLeds={(doc,lit)=>setR4Leds({doc,lit})} />
        </Suspense>}
        {!readOnly && !mappingBlocked && hasR3Analog && <Suspense fallback={<p role="status">Đang mở phép đo SPICE…</p>}>
          <FreestyleSpiceControls doc={doc} logicLevel={board.logic} enabled={!running && !preparing && !sessionOnly} />
        </Suspense>}
          </div>
        </details>
        {view==='3d' && canShowFunctional3D && <button type="button" className="freestyle-button functional-assembly-toggle" aria-pressed={functional3D}
          onClick={()=>{if (pendingEndpoint) cancelPendingWire();if (movingPartId) cancelMove();setFunctional3D(current=>!current)}}>
          {functional3D ? 'Về mô hình lắp mạch' : 'Sơ đồ chức năng 3D'}
        </button>}
        {workspace.sampleId === 'motor' && <p className="freestyle-note" role="note">{motorProtection.independentSupply && motorProtection.commonGround && motorProtection.flyback ? 'Mạch này có nguồn tải lý tưởng riêng, GND chung và diode mắc ngược song song motor.' : 'Bản nháp motor này chưa có đủ nguồn tải riêng, GND chung hoặc diode đúng chiều. Mạch đang được giữ nguyên. Hãy tải bản nháp trước khi chọn “Dựng mạch mẫu” để dùng mẫu mới.'} Hoạt cảnh chỉ minh họa đóng/ngắt; chưa tính dòng tải, sụt áp, xung ngược, nhiệt hoặc chọn định mức linh kiện thật.</p>}
        {!readOnly && !panelOpen && !pendingEndpoint && selectedPart && selectedPart.type !== 'board' && <button type="button" className="freestyle-button freestyle-reopen-selection" onClick={() => {
          setStep('parts')
          if (technical) setMobilePanel('shelf')
          setPanelOpen(true)
          requestAnimationFrame(() => selectedPartRef.current?.focus())
        }}>Xem linh kiện {selectedDefinition?.label ?? selectedPart.type}</button>}
        {!doc.parts.length&&!doc.breadboards.length&&view!=='wave' ? <div className="freestyle-blank"><span aria-hidden="true">＋</span><h3>Bàn của bạn, bắt đầu từ trống</h3><p>Chọn board, thêm breadboard và linh kiện; tự nối dây và viết code. Không có mạch nào được dựng sẵn.</p><button className="freestyle-run-button" onClick={()=>{setMobilePanel('shelf');setStep('board');setPanelOpen(true)}}>Chọn board</button><button className="freestyle-button" onClick={()=>{const bb=createEmptyFreestyleDoc();updateDoc({...doc,breadboards:bb.breadboards});setStep('parts');setPanelOpen(true)}}>Thêm breadboard</button></div> : view==='3d' ? <Suspense fallback={<p>Đang mở cảnh 3D…</p>}>{functional3D && canShowFunctional3D ? <FunctionalAssemblyView doc={doc}/> : <FreestyleAssemblyView key={boardId} highlightedNet={highlightedNet} boardFeatureSelection={boardFeatureSelection} onSelectBoardFeature={inspectBoardFeature} inspectedPartId={inspectedPartId} onInspectPart={setInspectedPartId} onChangePartValue={readOnly ? undefined : changePartValue} moveSelection={new Set(selection)} onDropParts={readOnly || legacyC3 || legacyS3 || nanoReview ? undefined : dropMountedParts} movePartControls={readOnly || legacyC3 || legacyS3 || nanoReview ? undefined : { partId: movingPartId, begin: id => beginMovePart(id, '3d'), place: placeMovingPart, cancel: cancelMove }} wireContactFaces={workspace.wireContactFaces} registerJ5Geometry={j5Live.register3D} registerNanoScene={registerNanoScene} onJ5GeometryChange={j5Live.changed3D} doc={doc} boardId={boardId} pinMap={pinMap} selectedPartId={selectedPartId} selectedEndpointKey={inspectedEndpointKey} pendingEndpoint={pendingEndpoint} onCancelPending={cancelPendingWire} onInspectEndpoint={inspectEndpoint} onConnectEndpoint={readOnly || legacyC3 || legacyS3 || j5Review || nanoReview || Boolean(j5PresentationIssue) ? undefined : connect3D} wireNotice={notice} wireSignals={wireSignals} selectedWireId={selectedWireId} onSelectWire={selectAssemblyWire} onRemoveWire={readOnly ? undefined : removeBenchWire} onSetWireRole={readOnly ? undefined : changeBenchWireRole} onEditWireEndpoint={readOnly || legacyC3 || legacyS3 || nanoReview ? undefined : edit3DWireEndpoint} litPartIds={litOnStage} onSelectPart={choosePart}/>}</Suspense> : view==='wave' ? <FreestyleWaveform captureKey={traceCapture.current} preferredPins={preferredTracePins} samples={trace} boardId={boardId} source={runtimeLabel} running={running}/> : view==='schematic' ? <><p className="freestyle-note">{boardId?board.name:'Chưa chọn board'} · {activeTemplate ? activeTemplate.roles.map(role => templatePinLabel(activeTemplate, role)).join(' · ') : wiredSignals.map(role=>`${SIGNAL_PIN_LABELS[role]} = ${a7Board || a8Board || a9Board || a12Board ? freestylePresentation(boardId,pinMap,doc).pinLabels[role] : a6Board || a5Board ? 'GP' + pinMap[role] : a4Board ? (role === 'ledOut' ? a4Board.led.label : a4Board.button.label) + ' / GPIO' + pinMap[role] : pinDisplayName(boardId,pinMap[role])}`).join(' · ')}</p><CircuitSchematicV2 doc={doc} activeKeys={r4ActiveKeys} boardLabel={boardId?board.short:undefined} boardPinLabels={boardId?freestylePresentation(boardId,pinMap,doc).pinLabels:undefined} selectedKey={selectedPartId} selectedWireId={selectedWireId} selectedEndpointKey={inspectedEndpointKey} highlightedNetKey={highlightedNet?.key} onSelectEndpoint={inspectEndpoint} onSelectPart={choosePart} onSelectWire={selectAssemblyWire} onSelectNet={inspectEndpoint}/></> : <BreadboardEditor
          key={diagramRevision}
          compact
          inspectPartBodies
          readOnly={readOnly || legacyC3 || j5Review || nanoReview || Boolean(j5PresentationIssue)}
          presentation={benchPresentation}
          doc={doc}
          netIndex={netIndex}
          wireLayout={workspace.wireLayout}
          j5Geometry={j5Live.binding}
          nanoGeometryReady={Boolean(nanoGeometry.geometry)}
          j5Context={j5Live.token}
          wireContactFaces={workspace.wireContactFaces}
          onWireBendChange={changeWireBend}
          selectedWireId={selectedWireId}
          selectedPartId={selectedPartId}
          selectedPartIds={new Set(selection)}
          partInspection={{ partId: inspectedPartId, onChange: setInspectedPartId }}
          boardFeatureSelection={boardFeatureSelection}
          onSelectBoardFeature={inspectBoardFeature}
          onSelectParts={readOnly ? undefined : selectParts}
          pendingEndpoint={pendingEndpoint}
          deskTools={technical ? {} : undefined} pendingWireControls={{ j5Choice: pendingJ5Choice, cancel: cancelPendingWire }}
          selectedEndpointKey={inspectedEndpointKey}
          highlightedNetKey={highlightedNet?.key}
          onInspectEndpoint={inspectEndpoint}
          onSelectEndpoint={selectEndpoint}
          onSelectPart={(id,extend) => choosePart(id,!readOnly&&extend)}
          movingPart={pickingSeat || Boolean(movingPartId)}
          seatPreview={validSeatColumn ? candidateColumn : undefined}
          onMovePart={beginMovePart}
          onDropParts={legacyS3 ? undefined : dropMountedParts}
          onCancelMove={cancelMove}
          onRemovePart={removeSelectedPart}
          onSelectWire={selectBenchWire}
          onCommitWire={(from, to, role,choices={}) => {
            const draft = addFreestyleWire(doc, from, to, role)
            const wire = draft === doc ? undefined : draft.wires.at(-1)
            if (!wire) { setNotice('Lỗ không có trên mẫu breadboard.'); return false }
            const result = addWire(doc, wire)
            if (result.doc === doc) { setNotice((result.issues.find(issue=>issue.severity==='error')??result.issues[0])?.message ?? 'Không thể nối hai điểm này.'); return false }
            if(!updateWireDoc(result.doc,facesForEdit(result.doc,wire.id,choices)))return false
            setPendingWire(null)
            setSelectedWireId(wire.id)
            setNotice(`Đã nối ${wire.id}.`)
            return true
          }}
          onEditWireEndpoint={editBenchWireEndpoint}
          onChangePartValue={changePartValue}
          onSetWireRole={changeBenchWireRole}
          onRemoveWire={removeBenchWire}
          notice={notice}
          activeWireIds={running ? evaluation.activeWireIds : new Set()}
          litPartIds={litOnStage}
          wireSignals={wireSignals}
        />}
        {activeSampleSupport && <details className="freestyle-note" data-sample-compatibility aria-label="Mức hỗ trợ của mạch mẫu">
          <summary>Mẫu này chạy được đến đâu</summary>
          <p>2D {activeSampleSupport.drawn2d}/{activeSampleSupport.wires} · 3D {activeSampleSupport.drawn3d}/{activeSampleSupport.wires} dây{activeSampleSupport.canRun ? ' · Logic giáo dục' : ' · Xem giới hạn'}</p>
          {activeSampleSupport.runReason && <p>{activeSampleSupport.runReason}</p>}
          {activeSampleSupport.details.length > 0 && <ul>{activeSampleSupport.details.slice(0, 12).map(detail => <li key={detail}>{detail}</li>)}</ul>}
          <p>Số dây hiển thị là kiểm tra hình học, không phải kết quả đo trên board thật.</p>
        </details>}
        {activeSample && <details className="freestyle-note">
          <summary>{activeSample.title} · Cách kiểm tra</summary>
          <p>{running ? 'Đang chạy. Mở ô quan sát bên dưới để theo dõi kết quả.' : activeSampleSupport?.runReason ? 'Đối chiếu sơ đồ và đọc mục Mức hỗ trợ. Cách đo dưới đây áp dụng cho board có trình chạy tương ứng.' : activeSample.observe}</p>
          <p><strong>Thử tiếp</strong> {activeSample.challenge}</p>
          <button type="button" className="freestyle-button" onClick={() => {
            if (activeSample.instrument === 'observe') {
              setStep('observe')
              setPanelOpen(true)
              requestAnimationFrame(() => rootRef.current?.querySelector<HTMLElement>('#freestyle-observe-panel')?.focus())
            } else {
              setView(activeSample.instrument)
              setTracePopout(false)
            }
          }}>{activeSample.instrument === 'observe' ? 'Mở Quan sát' : activeSample.instrument === 'wave' ? 'Mở Dạng sóng' : 'Mở mạch 2D'}</button>
        </details>}
        {!technical && view!=='wave' && trace.length>0 && !showTracePopout && <details className="freestyle-trace-dock"><summary>Dạng sóng đã thu · {trace.length} mẫu</summary><FreestyleWaveform captureKey={traceCapture.current} preferredPins={preferredTracePins} samples={trace} boardId={boardId} source={runtimeLabel} running={running}/></details>}
      </div>

      <div className="tw-free-instruments" data-open={technical && instrument !== 'closed'}>
        {technical && instrument !== 'closed' && <div className="tw-drawer-head">
          <WorkbenchTabs label="Thiết bị đo" value={instrument} options={[
            ...(!a12Board ? [{ id: 'serial' as const, label: 'Serial và kết quả' }] : []), { id: 'trace' as const, label: 'Tín hiệu GPIO' }, { id: 'nets' as const, label: 'Điểm nối' },
          ]} onChange={setInstrument} />
          <p className="bench-readings" data-readings={benchState.readings}>{benchState.readings === 'none' ? 'Chưa có số đo. Bấm Chạy để đo.' : <>
            {benchState.readings === 'previous' && <b>Lượt trước: </b>}
            {[...evaluation.outputs.flatMap(output => output.kind === 'led' ? [`${output.partId} ${output.on ? 'sáng' : 'tắt'}`] : output.kind === 'buzzer' ? [`${output.partId} ${output.on ? 'kêu' : 'im'}`] : []).slice(0, 3),
              ...outputPins.slice(0, 3).map(pin => `${pinDisplayName(boardId, pin.pin)} ${pin.pwm !== undefined ? `PWM ${Math.round(pin.pwm * 100)}%` : pin.level ? 'HIGH' : 'LOW'}`)].join(' · ') || 'Chưa có đầu ra.'}
          </>}</p>
          <button className="freestyle-button tw-drawer-wide" type="button" aria-pressed={tallInstrument} onClick={() => setTallInstrument(value => !value)}>Tăng chiều cao</button>
          <button className="freestyle-button" type="button" onClick={() => setInstrument('closed')}>Thu gọn</button>
        </div>}
        {technical && instrument === 'nets' && <div className="tw-free-trace workbench-scroll">
          {pointReading && <p className="bench-point" role="status"><strong>{inspectedEndpointKey.startsWith('board:') ? meterPinLabel(inspectedEndpointKey.slice(6)) ?? inspectedEndpointKey : inspectedEndpointKey.replace(':', ' · ')}: {pointReading.value}</strong><span>{pointReading.source}</span></p>}
          <NetListPanel nets={benchNets} selectedKey={highlightedNet?.key} showLevels={benchState.readings === 'live'} onPick={key => {
            inspectEndpoint(key === inspectedEndpointKey ? '' : key)
            // The part follows the point, so all three views mark the same one.
            const partId = key.split(':')[0]
            if (doc.parts.some(part => part.id === partId)) { setSelectedPartId(partId); setSelection([partId]) }
          }} />
        </div>}
        {technical && instrument === 'trace' && <div className="tw-free-trace workbench-scroll">
          <FreestyleWaveform captureKey={traceCapture.current} preferredPins={preferredTracePins} samples={trace} boardId={boardId} source={runtimeLabel} running={running}/>
        </div>}
      <div id="freestyle-observe-panel" role="tabpanel" aria-labelledby="freestyle-step-observe" className="freestyle-observe" hidden={(technical ? instrument!=='serial' : step!=='observe') || Boolean(a12Board)} tabIndex={-1} aria-label="Chạy và quan sát">
        <div className="freestyle-run">
          <button type="button" className={`freestyle-run-button ${running ? 'is-running' : ''}`} disabled={!readyToRun} onClick={running||preparing ? stop : () => void run()}>{running||preparing ? '■ Dừng' : '▶ Chạy'}</button>
          <div className="freestyle-engine">
            <strong>{runtimeLabel}</strong>
            <span aria-live={running ? 'off' : 'polite'}>{running ? `${(simMs / 1000).toFixed(2)} s mô phỏng` : status || 'Chưa chạy'}</span>
          </div>
        </div>
        {running && clockRatio !== null && <p className="freestyle-engine-note freestyle-clock-ratio">
          {clockRatio.toFixed(2).replace('.', ',')}× thời gian thực
          {clockRatio < 0.9 && ' · Mạch chạy chậm hơn đồng hồ thực. Khi đổi tab, trình duyệt có thể giảm tốc độ.'}
        </p>}
        <details className="freestyle-engine-note"><summary>Cách mô phỏng này hoạt động</summary><p>{capability.detail}</p></details>
        {running && status && <p className="freestyle-status" role="status">{status}</p>}
        {error && <p id="freestyle-error" className="freestyle-error" role="alert">{error.line ? `Dòng ${error.line}: ` : ''}{error.message}</p>}



        <div className="freestyle-card">
          <h3>Kết quả trên mạch</h3>
          {!coupledMode && evaluation.outputs.length === 0 && <p className="freestyle-empty">Thêm LED, buzzer hoặc động cơ để thấy kết quả.</p>}
          {coupledMode && coupledFrame?.dataEdges?.length ? <details>
            <summary>Timeline DATA · {coupledFrame.dataEdges.length} mức logic gần nhất</summary>
            <ol>{coupledFrame.dataEdges.slice(-12).map(edge => <li key={edge.partId + ':' + edge.timeUs}>
              {edge.timeUs} µs · {edge.level ? 'HIGH' : 'LOW'}
            </li>)}</ol>
          </details> : null}
          <ul className="freestyle-outputs">{coupledMode ? doc.parts.filter(part => part.type === "led").map(part => {
            const on = coupledFrame?.litParts.includes(part.id) ?? false
            return <li key={part.id} data-part={part.id} className={on ? "is-on" : ""}><span className="freestyle-led" aria-hidden="true" />{part.id}: {on ? "sáng" : "tắt"}</li>
          }) : evaluation.outputs.map(output => {
            if (output.kind === 'led') return <li key={output.partId} data-part={output.partId} className={output.on ? 'is-on' : ''}><span className="freestyle-led" style={{ ['--brightness' as string]: String(output.brightness) }} aria-hidden="true" />{output.partId}: {output.on ? `sáng${output.brightness < 1 ? ` ${Math.round(output.brightness * 100)} %` : ''}` : 'tắt'}</li>
            if (output.kind === 'rgb') return <li key={output.partId}><span className="freestyle-led" style={{ background: `rgb(${output.color.map(value => Math.round(value * 255)).join(',')})` }} aria-hidden="true" />{output.partId}: R{Math.round(output.color[0] * 100)} G{Math.round(output.color[1] * 100)} B{Math.round(output.color[2] * 100)} %</li>
            if (output.kind === 'motor') return <li key={output.partId} className={output.direction ? 'is-on' : ''}><span className={`freestyle-motor ${output.direction ? 'is-spinning' : ''}`} style={{ ['--speed' as string]: String(output.speed || 0.01) }} aria-hidden="true">⚙</span>{output.partId}: {output.direction === 0 ? 'đứng yên' : `quay ${output.direction > 0 ? 'thuận' : 'ngược'} ${Math.round(output.speed * 100)} %`}</li>
            if (output.kind === 'buzzer') return <li key={output.partId} className={output.on ? 'is-on' : ''}><span aria-hidden="true">{output.on ? '♪' : '·'}</span>{output.partId}: {output.on ? 'đang kêu' : 'im'}</li>
            if (output.kind === 'servo') return <li key={output.partId}><span aria-hidden="true">⟳</span>{output.partId}: {output.angle === undefined ? 'chưa nhận xung servo' : `${output.angle}°`}</li>
            return <li key={output.partId}><span aria-hidden="true">▥</span>{output.partId}: đoạn sáng {output.lit.join(', ') || 'không'}</li>
          })}</ul>
          {coupledMode && coupledFrame?.segments && <ul className="freestyle-outputs">
            {Object.entries(coupledFrame.segments).map(([id, segments]) => <li key={id}>LED 7 đoạn · {segments.length ? segments.join(', ') : 'Tắt'}</li>)}
          </ul>}
          {outputPins.length > 0 && benchState.readings !== 'none' && <p className="freestyle-pins" data-readings={benchState.readings}>{benchState.readings === 'previous' ? 'Lượt chạy trước, đã dừng · ' : ''}Chân OUTPUT: {outputPins.map(pin => `${pinDisplayName(boardId, pin.pin)} ${pin.pwm !== undefined ? `PWM ${Math.round(pin.pwm * 100)}%` : pin.level ? 'HIGH' : 'LOW'}`).join(' · ')}</p>}
        </div>

        {!coupledMode && !a12Board && <BenchMeter doc={doc} netIndex={netIndex} evaluation={evaluation} logicVolts={board.logic.startsWith('5') ? 5 : 3.3}
          running={running} selected={inspectedEndpointKey} boardPinLabel={meterPinLabel} />}
        <LearningEvidenceCard key={evidenceId} id={evidenceId} title={activeSample ? `Bàn tự do · ${activeSample.title}` : 'Bàn tự do'} board={boardId ? board.name : ''}
          result={evidenceResult} source={runtimeLabel} waiting="Chạy mạch trước, rồi ghi kết quả." />

        <div className="freestyle-card freestyle-serial-card">
          <h3>Serial Monitor</h3>
          <pre className="freestyle-serial" aria-label="Đầu ra Serial" tabIndex={0}>{serial || 'Chưa có dữ liệu Serial.'}</pre>
          <SerialSender running={running} onSend={text => controllerRef.current?.sendSerial?.(text) ?? 0}
            unavailable={engine.engine === 'interpreter' && !coupledMode ? undefined : 'Trình chạy firmware này chưa nhận dữ liệu gửi vào Serial. Trình chạy C++ trên web thì nhận.'} />
          <SerialPlotter state={serialPlot} source={runtimeLabel} expanded={serialPlotOpen} onToggle={() => {
            if (!serialPlotOpen) setTracePopout(false)
            setSerialPlotOpen(!serialPlotOpen)
          }} />
        </div>
        {!coupledMode && <SignalFlowPanel code={code} serial={serialEntries} legend={legend} running={running} illustrative={false} />}
        <p className="freestyle-disclaimer">Kết quả là mô phỏng logic trên máy tính, không phải đo trên mạch thật.</p>
      </div>
      </div>
    </div>
    {showTracePopout && <aside className="freestyle-wave-popout" role="region" aria-label="Cửa sổ dạng sóng" onKeyDown={event => {
      if (event.key === 'Escape') { event.stopPropagation(); setTracePopout(false) }
    }}>
      <div className="freestyle-wave-popout-bar"><strong>Tín hiệu vừa thu</strong>
        {running && <button className="freestyle-button" type="button" aria-label="Dừng mô phỏng từ dạng sóng" onClick={stop}>Dừng</button>}
        <button className="freestyle-button" type="button" onClick={() => setTracePopout(false)}>Đóng dạng sóng</button>
      </div>
      <FreestyleWaveform captureKey={traceCapture.current} preferredPins={preferredTracePins} samples={trace} boardId={boardId} source={runtimeLabel} running={running} />
    </aside>}
    {usbOpen && !a4Board && isEsp32Target(boardId) && <Suspense fallback={<p role="status">Đang mở bảng USB…</p>}><Esp32UsbDialog board={boardId} code={code} lesson={workspace.sampleId} onClose={() => setUsbOpen(false)} /></Suspense>}
    {runOptionsOpen && !readOnly && <RunOptions capability={capability} initialSample={activeSample?.id ?? sampleId}
      fixtures={fixtureLinks} onClose={() => setRunOptionsOpen(false)}
      onFixture={switchToFirmwareSample} />}
    <FreestyleDraftsDialog onBackup={raw => { downloadedRaw.current = raw }} current={workspace} open={draftsOpen} onClose={()=>setDraftsOpen(false)} onRestore={restored=>{
      if (!archiveBeforeReplace() || !update(restored)) return
      selectParts([])
      setDraftsOpen(false)
      setView('breadboard')
      setStep('parts')
      setPanelOpen(false)
      setNotice('Đã khôi phục bản nháp; công việc trước đó được sao lưu.')
    }}
      drawing={view === 'breadboard' || view === 'schematic' ? {kind:view, get:()=>stageRef.current?.querySelector<SVGSVGElement>(view === 'breadboard' ? '.breadboard-diagram-svg' : '.circuit-schematic-svg') ?? null} : undefined} />
    {recovery && <DraftRecoveryDialog recovery={recovery} onClose={() => setRecovery(null)}
      onOpen={restored => { if (openRestored(restored, 'Đã mở bản khôi phục. Tệp gốc không bị thay đổi.')) setRecovery(null) }}
      onUseCode={rescued => {
        if (!archiveBeforeReplace() || !update({ code: rescued, sampleId: undefined })) return
        setRecovery(null);setStep('code');setPanelOpen(true);setMobilePanel('code')
        setNotice('Đã đưa code vào bàn đang mở. Mạch trên bàn giữ nguyên; kiểm tra lại số chân trước khi chạy.')
      }} />}
    {samplesOpen && <FreestyleSampleExplorer boardName={boardId ? board.name : undefined} selectedId={sampleId} support={selectedSamplePlan.support} onSelect={id => { setSampleId(id); setSamplePicked(true) }} onClose={() => setSamplesOpen(false)} />}
    {buildCheckOpen && <BuildCheckDialog workspace={workspace} onClose={() => setBuildCheckOpen(false)} onLocate={endpoint => { setView('breadboard');inspectEndpoint(endpoint);if (technical) setInstrument('nets');stageRef.current?.focus({ preventScroll: true }) }} />}
    {lessonMakerOpen && <TeacherLessonDialog workspace={workspace} onClose={() => setLessonMakerOpen(false)} onPreview={lesson => { setLessonMakerOpen(false);beginExercise(lesson) }} />}
    <FreestyleToolsDrawer open={toolsOpen} onClose={() => setToolsOpen(false)} />
  </section>
}
