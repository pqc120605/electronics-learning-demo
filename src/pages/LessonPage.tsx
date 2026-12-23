import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import { removeWire } from '../lib/circuitDocEdits'
import { canRepairLessonReturn, inspectLessonLed } from '../lib/lessonLedCircuit'
import { createLedHandoff, rememberLedLesson, restoreLedLesson } from '../lib/lessonLedSession'
import { captureBlink, LessonScope, PhysicalChecklist, LessonDiagnostics, ledWiringIssue, type LessonSample } from '../components/LabJourney'
import { ComponentDetails } from '../components/ComponentDetails'
import { LearningActivity } from '../components/LearningActivity'
import { BoardViewer } from '../components/board/BoardViewer'
import { BoardModelEvidencePanel } from '../components/board/BoardModelEvidencePanel'
import { PinFlowExplorer } from '../components/board/PinFlowExplorer'
import {BoardCadPadTable} from '../components/board/BoardCadPadTable'
import type {BoardModelManifest} from '../components/board/boardSceneTypes'
import {loadLessonBoardInspection} from '../lib/lessonBoardInspection'
import { esp32DevkitModel } from '../data/esp32DevkitModel'
import { arduinoBoardModels } from '../data/arduinoBoardModels'
import { raspberryPiBoardModels } from '../data/raspberryPiBoardModels'
import { communityBoardModels } from '../data/communityBoardModels'
import { adafruitBoardModels } from '../data/adafruitBoardModels'
import { seeedBoardModels } from '../data/seeedBoardModels'
import { espressifBoardModels } from '../data/espressifBoardModels'
import { esp32LedLesson } from '../data/lessons'
import { trackEvent, trackPageView } from '../lib/analytics'
import { BlockCodeWorkspace } from '../components/lesson/BlockCodeWorkspace'
import { CppPracticeEditor } from '../components/lesson/CppPracticeEditor'
import { ProgramFlowPlayer } from '../components/lesson/ProgramFlowPlayer'
import { generateLedCpp, getProgramActions, starterLedProgram, type LedProgramIr } from '../lib/lessonProgramIr'
import { parseSupportedArduinoSubset } from '../lib/parseSupportedArduinoSubset'
import { getDefaultBoardFeatureId } from '../lib/boardSelection'
import { getBoardModelEvidence } from '../data/boardModelSources'
import { boards } from '../data/boards'
import { getBoardPracticeRoute } from '../lib/lessonPreflight'
import { getKnownChecklistItems, readLessonChecklist, recordLessonOpened, saveLessonChecklist, shouldRecordLessonVisit } from '../lib/learningProgress'
import { curriculumLessons } from '../data/curriculumSchema'
import { getLessonEntryRoute, getNextLessonId } from '../data/learningPath'
import { useProductRoute } from '../lib/useProductRoute'
import { CapabilityBadge } from '../components/CapabilityBadge'
import { LessonProgressToggle } from '../components/LessonProgressToggle'
import { useLearningProgress } from '../lib/useLearningProgress'
import { getLessonCircuitDoc } from '../data/lessonCircuitDocs'
import { LessonCircuitWorkspace, type LessonCircuitAction } from '../components/lesson/LessonCircuitWorkspace'

import {LessonBoardChooser, LessonNavigation} from '../components/lesson/LessonBoardChooser'
import {resolveLessonBoardChoice} from '../lib/lessonBoardSelection'

const stepIds = ['prepare', 'board', 'wiring', 'code', 'measure', 'check', 'physical'] as const
type LessonTabId = typeof stepIds[number]

export function LessonPage() {
 const [params,setParams]=useSearchParams()
 const route=useProductRoute(),choice=resolveLessonBoardChoice(params.get('board'))
 if(choice.kind!=='selected')return <LessonBoardChooser lessonId="blink" requestedId={params.get('board')} onChoose={board=>{const next=new URLSearchParams(params);next.set('board',board);setParams(next)}}/>
 if(choice.target.boardId!=='esp32-devkit')return <Navigate replace to={route(`/learn/blink?board=${encodeURIComponent(choice.target.boardId)}`)}/>
 return <SelectedEsp32LessonPage key={params.get('exercise') === 'ground' ? 'ground' : 'sample'} />
}
function SelectedEsp32LessonPage() {
  const productRoute = useProductRoute()
  const navigate = useNavigate()
  const learningProgress = useLearningProgress()
  const lesson = esp32LedLesson
  const [searchParams, setSearchParams] = useSearchParams()
  const groundExercise = searchParams.get('exercise') === 'ground'
  const [restored] = useState(() => restoreLedLesson(groundExercise))
  const [handoffFailure, setHandoffFailure] = useState('')
  const [limitedPersistence, setLimitedPersistence] = useState(false)
  const requestedBoardId = searchParams.get('referenceBoard') ?? searchParams.get('board')
  const availableBoards = useMemo(() => [...arduinoBoardModels, ...raspberryPiBoardModels, ...communityBoardModels, ...adafruitBoardModels, ...seeedBoardModels, ...espressifBoardModels], [])
  const initialBoardId = requestedBoardId === 'esp32-devkit' || requestedBoardId === esp32DevkitModel.id ? esp32DevkitModel.id : availableBoards.some((board) => board.id === requestedBoardId) ? requestedBoardId! : esp32DevkitModel.id
  const [selectedPartId, setSelectedPartId] = useState('esp32')
  const [selectedFeatureId, setSelectedFeatureId] = useState(() => getDefaultBoardFeatureId(initialBoardId))
  const [hoveredFeatureId, setHoveredFeatureId] = useState('')
  const [selectedPinId, setSelectedPinId] = useState('')
  const [selectedSceneId, setSelectedSceneId] = useState<'pcb' | 'assembly'>('assembly')
  const [selectedBoardId, setSelectedBoardId] = useState(initialBoardId)
  const rawBoard = selectedBoardId === esp32DevkitModel.id ? esp32DevkitModel : availableBoards.find((board) => board.id === selectedBoardId) ?? esp32DevkitModel
  const [boardInspection,setBoardInspection]=useState<{source:BoardModelManifest;model?:BoardModelManifest;failed?:boolean}>()
  const [inspectionRetry,setInspectionRetry]=useState(0)
  const inspectionReady=boardInspection?.source===rawBoard&&Boolean(boardInspection.model)
  const inspectionFailed=boardInspection?.source===rawBoard&&boardInspection.failed
  const activeBoard=inspectionReady?boardInspection!.model!:rawBoard
  const isEsp32Board = activeBoard.id === esp32DevkitModel.id
  const requestedWithoutModel = requestedBoardId && requestedBoardId !== 'esp32-devkit' && requestedBoardId !== esp32DevkitModel.id && !availableBoards.some((board) => board.id === requestedBoardId)
  const requestedBoardProfile = requestedWithoutModel ? boards.find((board) => board.id === requestedBoardId) : undefined
  const recordVisit = shouldRecordLessonVisit(searchParams.get('board'))
  const [activeFlowId, setActiveFlowId] = useState('power')
  const [activeStepIndex, setActiveStepIndex] = useState(0)
  const [wiringNotes, setWiringNotes] = useState(false)
  const [measureSample, setMeasureSample] = useState<LessonSample>()
  const [quickCaptureId, setQuickCaptureId] = useState(0)
  const [copyStatus, setCopyStatus] = useState<'idle' | 'copied' | 'unavailable'>('idle')
  const [checkedItems, setCheckedItems] = useState<string[]>(() => readLessonChecklist('blink'))
  const [blinkInterval, setBlinkInterval] = useState(500)
  const [simulationPlaying, setSimulationPlaying] = useState(false)
  const [ledLit, setLedLit] = useState(false)
  const [codeMode, setCodeMode] = useState<'blocks' | 'cpp'>(restored?.codeMode ?? 'blocks')
  const [lessonProgram, setLessonProgram] = useState<LedProgramIr>(() => {
    const parsed = restored?.codeMode === 'blocks' ? parseSupportedArduinoSubset(restored.code) : undefined
    return parsed?.ok ? parsed.program : structuredClone(starterLedProgram)
  })
  const [codeDraft, setCodeDraft] = useState(restored?.code ?? generateLedCpp(starterLedProgram))
  const [programFlowIndex, setProgramFlowIndex] = useState(0)
  const [programFlowPlaying, setProgramFlowPlaying] = useState(false)
  const lessonTab = stepIds.find(id => id === searchParams.get('step')) ?? 'prepare'
  function setLessonTab(id: LessonTabId) {
    const next = new URLSearchParams(searchParams)
    next.set('step', id)
    setSearchParams(next, { replace: true, preventScrollReset: true })
  }
  const [sessionDoc, setSessionDoc] = useState(() => {
    if (restored) return restored.circuit
    const doc = getLessonCircuitDoc('blink')
    return doc && groundExercise ? removeWire(doc, 'w-rail-to-gnd').doc : doc
  })
  const canRepairAtRail = useMemo(() => !!(groundExercise && sessionDoc && canRepairLessonReturn(sessionDoc)), [groundExercise, sessionDoc])
  const wiringIssue = useMemo(() => sessionDoc ? ledWiringIssue(sessionDoc) : 'Không tìm thấy mạch mẫu.', [sessionDoc])
  function changePreviewInterval(value: number) {
    setBlinkInterval(value)
    if (codeMode !== 'blocks') return
    const next = { ...lessonProgram, loop: lessonProgram.loop.map(action => action.kind === 'delay' ? { ...action, milliseconds: value } : action) }
    setLessonProgram(next)
    setCodeDraft(generateLedCpp(next))
    setProgramFlowIndex(0)
  }
  const previousLessonTab = useRef(lessonTab)
  const parsedCode = useMemo(() => parseSupportedArduinoSubset(codeDraft), [codeDraft])
  const activeFlowProgram = codeMode === 'blocks' ? lessonProgram : parsedCode.ok ? parsedCode.program : null
  const activeProgramActions = activeFlowProgram ? getProgramActions(activeFlowProgram) : []
  const activeProgramAction = activeProgramActions[programFlowIndex]?.action
  const activeLessonCircuitAction: LessonCircuitAction | null = activeProgramAction ? {
    kind: activeProgramAction.kind,
    pin: 'pin' in activeProgramAction ? activeProgramAction.pin : activeFlowProgram?.pin ?? 23,
    ...(activeProgramAction.kind === 'write' ? { value: activeProgramAction.value } : {}),
    previousLedLit: activeProgramActions[programFlowIndex]?.ledLit,
    ...(activeProgramAction.line === undefined ? {} : { line: activeProgramAction.line }),
  } : null
  const flowCodeLine = activeProgramActions[programFlowIndex]?.action.line
  const codeFailureMessage = parsedCode.ok ? '' : `Dòng ${parsedCode.line}: ${parsedCode.message}`
  const interactiveCode = codeMode === 'blocks' ? generateLedCpp(lessonProgram) : codeDraft
  const codeIssue = codeFailureMessage || (activeFlowProgram?.pin !== 23 ? 'Code dùng GPIO ' + activeFlowProgram?.pin + ' nhưng bài dùng GPIO 23.' : '')
  const capture = measureSample?.code === interactiveCode ? measureSample.capture : undefined
  const guidedSample = productRoute('/build?lesson=blink&guided=1&board=esp32-devkit')
  useEffect(() => {
    if (sessionDoc) setLimitedPersistence(!rememberLedLesson(groundExercise, { circuit: sessionDoc, code: interactiveCode, codeMode }))
  }, [sessionDoc, interactiveCode, codeMode, groundExercise])
  function openCurrentCircuit() {
    if (!sessionDoc) { setHandoffFailure('Chưa tìm thấy mạch bài này.'); return }
    const { kind } = inspectLessonLed(sessionDoc)
    if (kind === 'power-short' || kind === 'short') {
      setHandoffFailure('Mạch đang nối tắt; hãy sửa dây trước khi chuyển.')
      return
    }
    if (!rememberLedLesson(groundExercise, { circuit: sessionDoc, code: interactiveCode, codeMode })) {
      setHandoffFailure('Không giữ được mạch và code khi rời trang. Hãy ở lại hoặc chủ động mở phòng theo bài.')
      return
    }
    const next = createLedHandoff(sessionDoc, interactiveCode)
    if ('reason' in next) { setHandoffFailure(next.reason); return }
    navigate(guidedSample + '&ledHandoff=' + next.id)
  }
  const selectedPart = useMemo(
    () => lesson.parts.find((part) => part.id === selectedPartId) ?? lesson.parts[0],
    [lesson.parts, selectedPartId],
  )
  const activeStep = lesson.steps[activeStepIndex]
  const nextLesson = curriculumLessons.find((item) => item.id === getNextLessonId('blink'))
  const activeBoardName = boards.find((board) => board.id === activeBoard.id)?.name ?? 'board tham chiếu'
  const selectedFeature = activeBoard.features.find((feature) => feature.id === selectedFeatureId)
  const hoveredFeature = activeBoard.features.find((feature) => feature.id === hoveredFeatureId)
  const selectedPin = activeBoard.pins.find((pin) => pin.id === selectedPinId)
  const partFeatureIds: Record<string, string[]> = {
    esp32: ['wroom-module', 'pin-headers'], breadboard: ['breadboard'], led: ['external-led'],
    resistor: ['external-resistor'], jumper: ['jumper-wires'],
  }
  const highlightedFeatureIds = [
    ...activeStep.focusParts.flatMap((partId) => partFeatureIds[partId] ?? []),
    ...(activeFlowId === 'led' ? ['external-resistor', 'external-led', 'jumper-wires'] : []),
  ]

  useEffect(()=>{
    const request=new AbortController()
    setBoardInspection({source:rawBoard})
    void loadLessonBoardInspection(rawBoard,request.signal).then(model=>{
      if(!request.signal.aborted)setBoardInspection({source:rawBoard,model})
    }).catch(()=>{if(!request.signal.aborted)setBoardInspection({source:rawBoard,failed:true})})
    return()=>request.abort()
  },[rawBoard,inspectionRetry])

  useEffect(() => {
    if (!simulationPlaying) {
      setLedLit(false)
      return
    }

    let nextLit = true
    setLedLit(true)
    const timer = window.setInterval(() => {
      nextLit = !nextLit
      setLedLit(nextLit)
    }, blinkInterval)
    return () => window.clearInterval(timer)
  }, [blinkInterval, simulationPlaying])

  useEffect(() => {
    if (!isEsp32Board || !activeProgramAction || activeProgramAction.kind === 'delay') return
    const pin = activeBoard.pins.find((candidate) => candidate.gpio === activeProgramAction.pin)
    if (pin) setSelectedPinId(pin.id)
  }, [activeBoard, activeProgramAction, isEsp32Board])

  useEffect(() => {
    trackPageView('lesson_open')
  }, [])

  useEffect(() => {
    if (recordVisit) recordLessonOpened('blink')
  }, [recordVisit])

  useEffect(() => {
    saveLessonChecklist('blink', checkedItems)
  }, [checkedItems])

  useEffect(() => {
    const nextBoardId = !requestedBoardId ? undefined : availableBoards.find((board) => board.id === requestedBoardId)?.id ?? esp32DevkitModel.id
    if (nextBoardId && nextBoardId !== selectedBoardId) {
      setSelectedBoardId(nextBoardId)
      setSelectedSceneId('pcb')
      setSelectedPinId('')
      setHoveredFeatureId('')
      setSelectedFeatureId(getDefaultBoardFeatureId(nextBoardId))
    }
  }, [requestedBoardId, selectedBoardId, availableBoards])

  useEffect(() => {
    if (previousLessonTab.current === lessonTab) return
    previousLessonTab.current = lessonTab
    const panel = document.querySelector<HTMLElement>('.lesson-panel-body > [role="tabpanel"]:not([hidden])')
    panel?.closest<HTMLElement>('.lesson-panel-body')?.scrollTo({ top: 0 })
    if (!panel || window.matchMedia('(prefers-reduced-motion: reduce)').matches || typeof panel.animate !== 'function') return
    panel.animate([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: 220, easing: 'cubic-bezier(.2,.7,.2,1)' })
  }, [lessonTab])

  async function copyCode() {
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard unavailable')
      await navigator.clipboard.writeText(interactiveCode)
      trackEvent('code_copy', undefined, { lessonId: 'blink' })
      setCopyStatus('copied')
      window.setTimeout(() => setCopyStatus('idle'), 2200)
    } catch {
      setCopyStatus('unavailable')
    }
  }

  function toggleChecklist(item: string) {
    setCheckedItems((current) => current.includes(item)
      ? current.filter((checked) => checked !== item)
      : [...current, item])
  }

  function selectPart(partId: string) {
    setSelectedPinId('')
    setSelectedPartId(partId)
    trackEvent('component_select', partId, { lessonId: 'blink' })
    if (!isEsp32Board) return
    const feature = esp32DevkitModel.features.find((item) => item.relatedLessonPartIds.includes(partId) && (!['led', 'resistor', 'breadboard', 'jumper'].includes(partId) || item.id === partFeatureIds[partId]?.[0]))
    setSelectedFeatureId(feature?.id ?? '')
    if (partId !== 'esp32') setSelectedSceneId('assembly')
  }

  function selectFeature(featureId: string) {
    setSelectedPinId('')
    setSelectedFeatureId(featureId)
    if (['breadboard', 'external-led', 'external-resistor', 'jumper-wires'].includes(featureId)) setSelectedSceneId('assembly')
    const feature = activeBoard.features.find((item) => item.id === featureId)
    const relatedPartId = feature?.relatedLessonPartIds[0]
    if (relatedPartId) setSelectedPartId(relatedPartId)
  }

  function selectPin(pinId: string) {
    setHoveredFeatureId('')
    setSelectedPinId(pinId)
    setSelectedFeatureId('pin-headers')
  }

  function selectFlow(flowId: string) {
    setActiveFlowId(flowId)
    if (flowId === 'led') setSelectedSceneId('assembly')
  }

  const lessonTabs: { id: LessonTabId; label: string; panelId: string }[] = [
    { id: 'prepare', label: 'Chuẩn bị', panelId: 'lesson-parts' },
    { id: 'board', label: 'Board và pinout', panelId: 'lesson-board' },
    { id: 'wiring', label: 'Lắp mạch', panelId: 'lesson-wiring' },
    { id: 'code', label: 'Code', panelId: 'lesson-code' },
    { id: 'measure', label: 'Đo xung', panelId: 'lesson-measure' },
    { id: 'check', label: 'Kiểm tra', panelId: 'lesson-check' },
    { id: 'physical', label: 'Lắp thật', panelId: 'lesson-physical' },
  ]
  const lessonTabIndex = lessonTabs.findIndex((tab) => tab.id === lessonTab)
  function focusLessonTab(index: number) {
    const next = lessonTabs[(index + lessonTabs.length) % lessonTabs.length]
    setLessonTab(next.id)
    window.requestAnimationFrame(() => document.getElementById(`lesson-tab-${next.id}`)?.focus())
  }
  const lessonCircuitDoc = isEsp32Board ? sessionDoc : undefined

  return (
    <div className="lesson-page lesson-studio mm-fit technical-workbench tw-lesson" data-lab-step={lessonTab} data-ground-task={groundExercise || undefined} data-tw-wiring-notes={wiringNotes || undefined}>
      <header className="tw-lesson-bar">
      <details className="tw-lesson-settings"><summary aria-label="Bài học và board"><span className="tw-handoff-long">Bài học và board</span><span className="tw-handoff-short">Board</span></summary>
      <LessonNavigation lessonId="blink" boardId="esp32-devkit"/>
      <div className="lesson-breadcrumb"><Link to={productRoute('/')}>Bắt đầu học</Link><span>/</span><span>ESP32</span><span>/</span><span>Đèn LED</span><Link className="lesson-builder-link" to={productRoute('/build?board=esp32-devkit')}>Chọn bài khác ↗</Link></div>
      </details>
      <section className="lesson-heading">
        <div>
          <p className="eyebrow"><span className="eyebrow-line" /> DỰ ÁN NHẬP MÔN · {lesson.estimatedMinutes} PHÚT</p>
          <h1>{lesson.title}</h1>
          <p className="lesson-intro">Một mạch đơn giản để thấy code có thể điều khiển linh kiện thật như thế nào.</p>
        </div>
        <div className="lesson-level"><span className="level-icon" aria-hidden="true">✳</span><span>{lesson.audience}<strong>Không cần kinh nghiệm trước</strong></span></div>
      </section>

      <section className="lesson-brief" aria-label="Tóm tắt bài học">
        <dl>
          <div><dt>Board của bài</dt><dd>ESP32 DevKit V1 · GPIO 23</dd></div>
          <div><dt>Thời lượng</dt><dd>{lesson.estimatedMinutes} phút</dd></div>
          <div><dt>Mức mô phỏng</dt><dd><CapabilityBadge id="behavior-simulation" /></dd></div>
        </dl>
        <button type="button" className="button-primary tw-lesson-handoff" aria-label="Tiếp tục mạch này trong phòng thử" onClick={openCurrentCircuit}><span className="tw-handoff-long">Tiếp tục mạch này trong phòng thử</span><span className="tw-handoff-short">Phòng thử</span> <span aria-hidden="true">↗</span></button>
        {limitedPersistence && <small role="status">Không lưu được giữa các lần mở. Mạch vẫn ở trang này.</small>}
        {handoffFailure && <p className="lab-fault" role="alert">{handoffFailure} <Link to={guidedSample}>Mở phòng theo bài, không chuyển mạch ↗</Link></p>}
      </section>
      </header>
      {!isEsp32Board && <p className="board-reference-warning lesson-board-notice" role="status">Bạn đang xem {activeBoardName} ở chế độ tham khảo. Bài LED, bảng nối chân, code và mô phỏng dưới đây vẫn dành cho ESP32 DevKit V1. <Link to={productRoute(`/boards?board=${activeBoard.id}`)}>Xem hồ sơ board này</Link>{getBoardPracticeRoute(activeBoard.id) && <>{' · '}<Link to={productRoute(getBoardPracticeRoute(activeBoard.id)!)}>Thực hành bài LED trên board này</Link></>}</p>}
      {requestedWithoutModel && <p className="board-reference-warning lesson-board-notice" role="status">{requestedBoardProfile ? `${requestedBoardProfile.name} chưa có mô hình 3D, nên trang đang hiện ESP32 DevKit V1.` : 'Không tìm thấy board trong liên kết, nên trang đang hiện ESP32 DevKit V1.'}{requestedBoardProfile && <> <Link to={productRoute(`/boards?board=${requestedBoardProfile.id}`)}>Xem hồ sơ tra cứu</Link></>}</p>}

      <div className="lesson-studio-body">
        <section className="lesson-stage" data-ground-missing={canRepairAtRail && lessonTab === 'wiring' || undefined} aria-label="Mạch và chương trình của bài">
          {lessonCircuitDoc
            ? <LessonCircuitWorkspace doc={lessonCircuitDoc} onDocChange={setSessionDoc} wiringIssue={wiringIssue} groundTask={groundExercise && lessonTab === 'wiring'} canRepairAtRail={canRepairAtRail}
                tryGround={!groundExercise && lessonTab === 'wiring' && !limitedPersistence
                  ? () => navigate(productRoute('/learn/esp32-led?board=esp32-devkit&exercise=ground&step=wiring')) : undefined}
                measureGround={() => {
                  setMeasureSample({ code: interactiveCode, capture: captureBlink(interactiveCode, 6) })
                  setQuickCaptureId(n => n + 1)
                  setLessonTab('measure')
                }} nextStep={() => setLessonTab('code')} activeAction={activeLessonCircuitAction} selectedPartId={selectedPartId === 'esp32' ? 'board-1' : selectedPartId === 'resistor' ? 'res-1' : selectedPartId === 'led' ? 'led-1' : selectedPartId === 'breadboard' ? 'bb-1' : 'board-1'} onSelectPart={id => { const next = id === 'board-1' ? 'esp32' : id === 'res-1' ? 'resistor' : id === 'led-1' ? 'led' : id === 'bb-1' ? 'breadboard' : id; selectPart(next) }} onSelectFeature={selectFeature} />
            : <p className="board-reference-warning">Mạch bài học chỉ có cho ESP32 DevKit V1. Mở tab “Board và pinout” để khám phá board tham chiếu.</p>}
          <details className="tw-lesson-flow"><summary>Xem luồng lệnh từng bước</summary><ProgramFlowPlayer program={isEsp32Board && !wiringIssue && activeFlowProgram?.pin === 23 ? activeFlowProgram : null} activeIndex={programFlowIndex} onActiveIndex={setProgramFlowIndex} playing={programFlowPlaying} onPlaying={setProgramFlowPlaying} onUnsupported={!isEsp32Board ? 'Chọn lại ESP32 DevKit V1 để xem luồng.' : wiringIssue || codeFailureMessage || 'Chân khai báo chưa khớp GPIO 23 của bài LED.'} /></details>
        </section>

        <div className="lesson-panel">
          <div className="lesson-studio-tabs" role="tablist" aria-label="Các phần của bài">
            {lessonTabs.map((tab, index) => <button key={tab.id} id={`lesson-tab-${tab.id}`} type="button" role="tab" aria-selected={lessonTab === tab.id} aria-controls={tab.panelId} tabIndex={lessonTab === tab.id ? 0 : -1} onClick={() => setLessonTab(tab.id)} onKeyDown={(event) => { if (event.key === 'ArrowRight') { event.preventDefault(); focusLessonTab(index + 1) } else if (event.key === 'ArrowLeft') { event.preventDefault(); focusLessonTab(index - 1) } else if (event.key === 'Home') { event.preventDefault(); focusLessonTab(0) } else if (event.key === 'End') { event.preventDefault(); focusLessonTab(lessonTabs.length - 1) } }}><span className="lesson-tab-index" aria-hidden="true">{String(index + 1).padStart(2, '0')}</span>{tab.label}</button>)}
          </div>
          <div className="lesson-panel-body">
            <section className="lesson-section parts-section" id="lesson-parts" role="tabpanel" aria-labelledby="lesson-tab-prepare" hidden={lessonTab !== 'prepare'}>
              <div className="lesson-objectives">
                <div className="objective-title"><span className="objective-mark">✓</span><h2>Sau bài này, bạn sẽ biết</h2></div>
                <div className="objective-list">{lesson.objectives.map((objective, index) => <p key={objective}><span>0{index + 1}</span>{objective}</p>)}</div>
              </div>
              <div className="lesson-section-heading"><div><p className="eyebrow">CHUẨN BỊ</p><h2>Những thứ bạn cần</h2></div><span className="small-count">{lesson.parts.length} linh kiện</span></div>
              <div className="setup-requirements"><strong>Để nạp và chạy bài học, chuẩn bị thêm:</strong><span>Máy tính</span><span>Cáp USB truyền dữ liệu</span><span>Arduino IDE</span></div>
              <div className="parts-list">{lesson.parts.map((part, index) => <button className={`part-row ${selectedPart.id === part.id ? 'part-row-active' : ''}`} key={part.id} type="button" aria-pressed={selectedPart.id === part.id} onClick={() => selectPart(part.id)}>
                <span className="part-index">0{index + 1}</span><span className={`part-swatch swatch-${part.id}`} aria-hidden="true">{part.id === 'led' ? '●' : part.id === 'resistor' ? '⌁' : part.id === 'jumper' ? '╱' : part.id === 'breadboard' ? '▦' : '▤'}</span><span className="part-name">{part.name}<small>{part.technicalRole}</small></span><span className="part-view">{part.id === 'esp32' && isEsp32Board ? 'Xem trên PCB ↗' : 'Dùng ở bước lắp mạch'}</span>
              </button>)}</div>
              <p className="power-warning"><span>!</span> Chưa cắm cáp USB trong khi lắp mạch. Luôn rút nguồn trước khi thay dây.</p>
            </section>

            <section className="lesson-section wiring-section" id="lesson-wiring" role="tabpanel" aria-labelledby="lesson-tab-wiring" hidden={lessonTab !== 'wiring'}>
              <div className="lesson-section-heading"><div><p className="eyebrow">LẮP TỪNG BƯỚC</p><h2>Nối mạch theo thứ tự</h2></div><p>Làm chậm và kiểm tra từng kết nối trước khi cấp nguồn.</p></div>
              <div className="wiring-layout">
                <ol className="step-list">{lesson.steps.map((step, index) => <li key={step.title} className={activeStepIndex === index ? 'step-row-active' : ''}><span className="step-number">{String(index + 1).padStart(2, '0')}</span><button type="button" aria-current={activeStepIndex === index ? 'step' : undefined} onClick={() => setActiveStepIndex(index)}><h3>{step.title}</h3><p>{step.description}</p></button></li>)}</ol>
                <section className="pin-map"><p className="pin-map-label">BẢNG NỐI CHÂN</p><h3>Hai kết nối chính</h3>{lesson.pinMap.map((connection) => <div className="pin-connection" key={connection.from}><span>{connection.from}</span><i aria-hidden="true">↓</i><strong>{connection.to}</strong></div>)}<p className="pin-tip">Điện trở có thể đặt trước hoặc sau LED, miễn là mắc nối tiếp trong cùng một đường dòng điện.</p></section>
              </div>
            </section>

            <section className="lesson-section circuit-section" id="lesson-board" role="tabpanel" aria-labelledby="lesson-tab-board" hidden={lessonTab !== 'board'}>
              <div className="lesson-section-heading"><div><p className="eyebrow">KHÁM PHÁ MẠCH 3D</p><h2 id="circuit-heading">{isEsp32Board ? 'Mỗi linh kiện giữ một vai trò' : 'Khám phá PCB theo CAD tham chiếu'}</h2></div><p>{isEsp32Board ? 'Chọn trực tiếp một bộ phận trên mô hình hoặc trong danh sách.' : 'Xoay mô hình CAD tham chiếu; chọn khối chức năng bên dưới để đọc giải thích.'}</p></div>
              <div className="active-step-note"><span className="active-step-count">BƯỚC {String(activeStepIndex + 1).padStart(2, '0')} / {String(lesson.steps.length).padStart(2, '0')}</span><div><strong>{activeStep.title}</strong><p>{activeStep.description}</p></div><div className="step-switcher"><button type="button" onClick={() => setActiveStepIndex((step) => Math.max(0, step - 1))} disabled={activeStepIndex === 0}>Trước</button><button type="button" onClick={() => setActiveStepIndex((step) => Math.min(lesson.steps.length - 1, step + 1))} disabled={activeStepIndex === lesson.steps.length - 1}>Tiếp theo <span aria-hidden="true">→</span></button></div></div>
              {isEsp32Board && <div className="blink-lab" role="group" aria-label="Bàn thử nhịp nhấp nháy LED">
                <div className="blink-lab-copy"><span className="blink-lab-icon" aria-hidden="true">◉</span><div><strong>Thử đổi nhịp đèn</strong><p>Đây là nhịp minh họa, không đo tín hiệu. {codeMode === 'blocks' ? 'Đổi thanh trượt để đặt lại mọi khối chờ cùng giá trị.' : 'Code C++ của bạn không đổi.'}</p></div></div>
                <label className="blink-range">Mỗi trạng thái kéo dài <output htmlFor="blink-interval">{blinkInterval} ms</output><input id="blink-interval" aria-label="Thời gian mỗi trạng thái LED" type="range" min="200" max="1200" step="100" value={blinkInterval} onChange={(event) => changePreviewInterval(Number(event.target.value))} /></label>
                <button className="blink-toggle" type="button" aria-pressed={simulationPlaying} onClick={() => setSimulationPlaying((playing) => !playing)}>{simulationPlaying ? 'Dừng thử' : 'Chạy thử'}</button>
                <span className={`blink-state ${simulationPlaying ? 'blink-state-running' : ''}`} aria-label={simulationPlaying ? (ledLit ? 'LED đang sáng' : 'LED đang tắt') : 'Đang dừng'}><i />{simulationPlaying ? (ledLit ? 'LED đang sáng' : 'LED đang tắt') : 'Đang dừng'}</span>
                <p className="blink-lab-note">Minh họa: chỉ mô phỏng nhịp bật/tắt bằng hình ảnh; không chạy firmware hay tính toán điện.</p>
              </div>}
              <div className="board-catalog-picker"><label htmlFor="board-model-select">BOARD ĐANG KHÁM PHÁ</label><select id="board-model-select" value={selectedBoardId} onChange={(event) => { const id = event.target.value; setSelectedBoardId(id); const next = new URLSearchParams(searchParams); next.set('referenceBoard', id); setSearchParams(next, { replace: true }); setSelectedSceneId('pcb'); setSelectedPinId(''); setHoveredFeatureId(''); setSelectedFeatureId(getDefaultBoardFeatureId(id)) }}><option value={esp32DevkitModel.id}>ESP32 DevKit V1 · 30 chân</option>{arduinoBoardModels.map((board) => <option key={board.id} value={board.id}>{board.id === 'arduino-uno-r3' ? 'Arduino Uno R3' : board.id === 'arduino-nano-classic' ? 'Arduino Nano classic' : 'Arduino Mega 2560 R3'}</option>)}{raspberryPiBoardModels.map((board) => <option key={board.id} value={board.id}>{board.id === 'raspberry-pi-pico-w' ? 'Raspberry Pi Pico W' : board.id === 'raspberry-pi-pico-2-h' ? 'Raspberry Pi Pico 2 H' : board.id === 'raspberry-pi-pico-2' ? 'Raspberry Pi Pico 2' : 'Raspberry Pi Pico'}</option>)}{adafruitBoardModels.map((board) => <option key={board.id} value={board.id}>{board.id === 'adafruit-qtpy-esp32-c3-5405' ? 'Adafruit QT Py ESP32-C3 · #5405' : board.id === 'adafruit-feather-esp32-s3-tft-5483' ? 'Adafruit Feather ESP32-S3 TFT · #5483' : 'Adafruit Feather ESP32-S3 · #5323'}</option>)}{seeedBoardModels.map((board) => <option key={board.id} value={board.id}>{board.id === 'seeed-xiao-esp32c3' ? 'Seeed Studio XIAO ESP32-C3 · v1.3' : 'Seeed Studio XIAO ESP32-S3 · bản thường'}</option>)}{espressifBoardModels.map((board) => <option key={board.id} value={board.id}>Espressif ESP32-S3-DevKitC-1 · V1.1</option>)}</select><span>Board tham chiếu để khám phá linh kiện; bài LED và code bên dưới vẫn dành cho ESP32.</span></div>
              {!isEsp32Board && <p className="board-reference-warning">Bạn đang xem {activeBoard.id.startsWith('raspberry-pi-') ? 'mô hình CAD Raspberry Pi' : activeBoard.id.startsWith('stm32-') ? 'mô hình CAD STM32' : activeBoard.id.startsWith('adafruit-') ? 'mô hình CAD Adafruit' : activeBoard.id.startsWith('seeed-') ? 'mô hình CAD Seeed Studio' : activeBoard.id === 'esp32-s3-devkitc-1' ? 'mô hình CAD tham chiếu Espressif' : 'mô hình CAD Arduino'} ở chế độ tham khảo. Board, sơ đồ đấu nối, mô phỏng LED và code của bài học bên dưới không tự chuyển theo board này.</p>}
              {!inspectionReady&&<p role={inspectionFailed?'alert':'status'}>{inspectionFailed?<>Chưa tải được dữ liệu đúng phiên bản board. Bài LED, code và bản nháp vẫn được giữ. <button type="button" onClick={()=>setInspectionRetry(value=>value+1)}>Thử lại dữ liệu board</button></>:'Đang tải chân và thông tin của đúng phiên bản board…'}</p>}
              {lessonTab === 'board' && inspectionReady && <div className="interactive-circuit">
                <BoardViewer manifest={activeBoard} selectedSceneId={isEsp32Board ? selectedSceneId : 'pcb'} onSelectScene={setSelectedSceneId} selectedFeatureId={selectedFeatureId} highlightedFeatureIds={isEsp32Board ? [...highlightedFeatureIds, ...(activeProgramActions[programFlowIndex]?.featureIds ?? [])] : []} onSelectFeature={selectFeature} onHoverFeature={setHoveredFeatureId} selectedPinId={selectedPinId} onSelectPin={selectPin} />
                <div style={{minWidth:0}}><ComponentDetails part={hoveredFeature ?? selectedPin ?? selectedFeature ?? (isEsp32Board ? selectedPart : activeBoard.features[0])} referenceBoard={!isEsp32Board} /><BoardCadPadTable feature={hoveredFeature??(!selectedPin?selectedFeature:undefined)} boardId={activeBoard.id}/></div>
              </div>}
              <BoardModelEvidencePanel evidence={getBoardModelEvidence(activeBoard.id)} />
              {inspectionReady && activeBoard.pins.length > 0 && <PinFlowExplorer manifest={activeBoard} selectedPinId={selectedPinId} onSelectPin={selectPin} activeFlowId={activeFlowId} onSelectFlow={selectFlow} />}
              <div className="board-assumption"><span>BOARD TRONG BÀI</span><p>{lesson.boardAssumption}</p></div>
            </section>

            <section className="lesson-section code-section" id="lesson-code" role="tabpanel" aria-labelledby="lesson-tab-code" hidden={lessonTab !== 'code'}>
              <div className="lesson-section-heading"><div><p className="eyebrow">GIỜ ĐẾN LƯỢT CODE</p><h2>Chương trình làm đèn nhấp nháy</h2></div><p>Chọn cách viết phù hợp: ráp khối cho người mới hoặc tự thực hành C++. Dòng đang chạy hiện trên mạch bên trái.</p></div>
              <div className="lab-task"><strong>Đo tín hiệu từ code đang mở</strong> Chạy luồng để xem từng lệnh, hoặc chuyển sang Đo xung để chạy trình thông dịch.
                <button type="button" onClick={() => setLessonTab('measure')}>Đến phép đo GPIO 23 →</button>
              </div>
              <div className="lesson-code-tabs" role="group" aria-label="Chọn cách lập trình"><button type="button" aria-pressed={codeMode === 'blocks'} className={codeMode === 'blocks' ? 'lesson-code-tab-active' : ''} disabled={codeMode === 'cpp' && !parsedCode.ok} title={codeMode === 'cpp' && !parsedCode.ok ? 'Sửa cú pháp chưa hỗ trợ hoặc khôi phục mẫu trước khi chuyển sang khối.' : undefined} onClick={() => { if (parsedCode.ok) { setLessonProgram(parsedCode.program); setCodeMode('blocks'); setProgramFlowIndex(0) } }}>Khối lệnh · bắt đầu dễ</button><button type="button" aria-pressed={codeMode === 'cpp'} className={codeMode === 'cpp' ? 'lesson-code-tab-active' : ''} onClick={() => setCodeMode('cpp')}>Tự viết code C++</button></div>
              {codeMode === 'blocks' ? <BlockCodeWorkspace program={lessonProgram} onChange={(program) => { setLessonProgram(program); setCodeDraft(generateLedCpp(program)); setProgramFlowIndex(0) }} activeActionIndex={programFlowIndex} onActiveAction={setProgramFlowIndex} /> : <CppPracticeEditor source={codeDraft} onSource={setCodeDraft} activeLine={flowCodeLine} onImport={(program) => { setLessonProgram(program); setCodeDraft(generateLedCpp(program)); setCodeMode('blocks'); setProgramFlowIndex(0) }} onActiveLine={(line) => { if (activeFlowProgram) { const match = activeProgramActions.findIndex((item) => item.action.line === line); if (match >= 0) setProgramFlowIndex(match) } }} />}
              {codeMode === 'cpp' && !parsedCode.ok && <p className="flow-code-warning" role="status">{codeFailureMessage} Code vẫn được giữ nguyên; hãy sửa dòng này hoặc khôi phục ví dụ để bật luồng.</p>}
              <div className="code-card">
                <div className="code-topbar"><span><i /><i /><i /> <b>esp32_led.ino</b></span><button type="button" onClick={copyCode}>{copyStatus === 'copied' ? 'Đã sao chép ✓' : 'Sao chép code ⧉'}</button></div>
                <pre><code>{interactiveCode}</code></pre>
                {copyStatus === 'unavailable' && <p className="copy-message" role="status">Trình duyệt chưa cho phép sao chép tự động. Bạn có thể bôi đen code rồi sao chép thủ công.</p>}
              </div>
              <details><summary>Giải thích code mẫu ban đầu</summary><div className="code-explanations">{lesson.codeExplanations.map((item, index) => <article key={item.code}><code>{item.code}</code><p><span>{String(index + 1).padStart(2, '0')}</span>{item.explanation}</p></article>)}</div></details>
              <section className="upload-note"><span aria-hidden="true">↗</span><p><strong>Nạp chương trình</strong>Chọn “ESP32 Dev Module” trong Arduino IDE. Board có thể cần nhấn giữ nút BOOT trong lúc bắt đầu nạp.</p></section>
            </section>

            <section className="lesson-section" id="lesson-measure" role="tabpanel" aria-labelledby="lesson-tab-measure" hidden={lessonTab !== 'measure'}>
              {isEsp32Board
                ? <LessonScope key={quickCaptureId} source={interactiveCode} issue={wiringIssue} edit={() => setLessonTab('code')} wire={() => setLessonTab('wiring')} next={() => setLessonTab('check')} sample={measureSample} onSample={setMeasureSample} />
                : <p>Chọn lại ESP32 DevKit V1 trong “Board và pinout” để đo đúng theo mạch mẫu.</p>}
            </section>
            <section className="lesson-section" id="lesson-physical" role="tabpanel" aria-labelledby="lesson-tab-physical" hidden={lessonTab !== 'physical'}>
              <PhysicalChecklist issue={wiringIssue} code={codeIssue} capture={capture} />
              <div className="finish-layout"><div className="checklist">{lesson.verificationChecklist.map((item) => <label className="check-item" key={item}><input type="checkbox" checked={checkedItems.includes(item)} onChange={() => toggleChecklist(item)} /><span className="custom-check" aria-hidden="true">✓</span><span>{item}</span></label>)}</div></div>
            </section>
            <section className="lesson-section finish-section" id="lesson-check" role="tabpanel" aria-labelledby="lesson-tab-check" hidden={lessonTab !== 'check'}>
              <div className="lesson-section-heading"><div><p className="eyebrow">KIỂM TRA KẾT QUẢ</p><h2>Đèn đã nhấp nháy chưa?</h2></div><span className="check-progress">{getKnownChecklistItems(checkedItems, lesson.verificationChecklist).length}/{lesson.verificationChecklist.length} đã kiểm tra</span></div>
              {isEsp32Board && <LessonDiagnostics wiring={wiringIssue} code={codeIssue} capture={capture} />}
              <div className="lab-trigger">
                <button type="button" onClick={() => setLessonTab(wiringIssue ? 'wiring' : codeIssue ? 'code' : 'measure')}>{wiringIssue ? 'Xem lại dây' : codeIssue ? 'Sửa GPIO / code' : 'Đo nhịp GPIO'}</button>
              </div>
              <div className="finish-layout"><section className="trouble-card"><p className="eyebrow">NẾU CHƯA CHẠY</p><h3>Thử kiểm tra những điểm này</h3>{lesson.troubleshooting.map((item) => <details key={item.symptom}><summary>{item.symptom}</summary><p>{item.check}</p></details>)}</section></div>
              <section className="lesson-end"><span>✳</span><div><strong>Hoàn thành bài LED</strong><p>Đối chiếu dây, code và kết quả rồi xem lưu ý lắp thật.</p></div><LessonProgressToggle lessonId="blink" />{nextLesson && <Link to={productRoute(getLessonEntryRoute(nextLesson,'esp32-devkit'))}>Bài tiếp theo: {nextLesson.title} <span aria-hidden="true">→</span></Link>}</section>
              <LearningActivity attempts={learningProgress.simulationAttempts} lessonId="blink" routeFor={productRoute} />
            </section>
          </div>
        </div>
      </div>

      <nav className="lesson-studio-dock" aria-label="Chuyển phần bài học">
        {lessonTab === 'wiring' && <button type="button" className="tw-lesson-notes-toggle" aria-pressed={wiringNotes} aria-controls="lesson-wiring" onClick={() => setWiringNotes(value => !value)}>{wiringNotes ? 'Về mạch' : 'Bảng nối chân'}</button>}
        <button type="button" onClick={() => setLessonTab(lessonTabs[Math.max(0, lessonTabIndex - 1)].id)} disabled={lessonTabIndex === 0}><span aria-hidden="true">←</span> {lessonTabIndex > 0 ? lessonTabs[lessonTabIndex - 1].label : 'Trước'}</button>
        <span className="lesson-dock-step" aria-live="polite">Phần {lessonTabIndex + 1}/{lessonTabs.length} · {lessonTabs[lessonTabIndex].label}</span>
        <span className="lesson-dock-spacer" />
        {lessonTabIndex < lessonTabs.length - 1
          ? <button className="lesson-dock-primary" type="button" onClick={() => setLessonTab(lessonTabs[lessonTabIndex + 1].id)}>Tiếp: {lessonTabs[lessonTabIndex + 1].label} <span aria-hidden="true">→</span></button>
          : nextLesson ? <Link className="lesson-dock-primary" to={productRoute(getLessonEntryRoute(nextLesson,'esp32-devkit'))}>Bài tiếp theo: {nextLesson.title} <span aria-hidden="true">→</span></Link> : null}
      </nav>
    </div>
  )
}
