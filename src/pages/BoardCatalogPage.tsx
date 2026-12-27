import {BoardCadPadTable} from '../components/board/BoardCadPadTable'
import { lazy, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { boards } from '../data/boards'
import { getBoardCapability } from '../data/boardCapabilityRegistry'
import { BoardComparison } from '../components/BoardComparison'
import { BoardProfile } from '../components/board/BoardProfile'
import { BoardViewer } from '../components/board/BoardViewer'
import { BoardModelEvidencePanel } from '../components/board/BoardModelEvidencePanel'
import { BoardPinoutExplorer } from '../components/board/BoardPinoutExplorer'
import { BoardAuxConnectors } from '../components/board/BoardAuxConnectors'
import { boardFeatureDisplayName, boardFeatureUsefulText } from '../lib/boardInspectionPresentation'
import { getAnchoredAuxPins, getBoardAuxConnectors } from '../lib/boardAuxConnectors'
import {isNanoEveryR26Pin,nanoEveryR26Target} from '../lib/nanoEveryUsbTestpointsR26'
import { a2BoardId, a2FixtureId } from '../lib/freestyle/a2C3Fixture'
import { canOpenFirmwareFixture } from '../lib/freestyle/firmwareDelivery'
import { getA3Board } from '../lib/freestyle/a3EspProfiles'
import { getA4Board } from '../lib/freestyle/a4EspProfiles'
import { getA5Board } from '../lib/freestyle/a5PicoProfiles'
import { getA6Board } from '../lib/freestyle/a6PicoProfiles'
import { getA7Board } from '../lib/freestyle/a7Stm32Profiles'
import { getA8Board } from '../lib/freestyle/a8Ra4m1Profiles'
import { getA9Board } from '../lib/freestyle/a9Stm32Profiles'
import { getA10Board } from '../lib/freestyle/a10AvrRuntime'
import { getA11Board } from '../lib/freestyle/a11EspRuntime'
import { getA12Board } from '../lib/freestyle/a12Profiles'
import type { BoardModelManifest } from '../components/board/boardSceneTypes'
import { boardFeatureById, type BoardInspectionFeature } from '../lib/boardInspection'
import { getBoardModelEvidence } from '../data/boardModelSources'
import { simulationTargets } from '../data/simulationTargets'
import { CapabilityLegend } from '../components/CapabilityBadge'
import { BoardCatalogMedia } from '../components/board/BoardCatalogMedia'
import { getBoardReferenceDiagram, getBoardPinoutSource } from '../lib/boardCatalogMedia'
import { useProductRoute } from '../lib/useProductRoute'
import { getBenchBoardId, getCatalogBoardId } from '../lib/catalogPracticeLinks'
import { boardWebSupport } from '../lib/freestyle/runCapability'
import { getBoardCatalogView, resolveBoardLink } from '../lib/boardCatalogView'
import { formatBoardModelStats, getBoardModelStats } from '../lib/boardFeatureEvidence'
import { getDefaultBoardFeatureId } from '../lib/boardSelection'
import { getCadViewerDownloadLabel } from '../lib/boardModelDownload'
import { getDocumentedPinForNet } from '../lib/boardPadPinout'
import { canExploreBoardPinout } from '../lib/boardPinoutPresentation'
import { keepCatalogScroll, matchesCatalogSearch, useUrlText } from '../lib/catalogSearch'
import { getBoardTopView } from '../lib/boardTopView'
import { boardCatalogModelIds as cadBoardIds, loadBoardInspectionForAsset, loadLatestBoardCatalogModel } from '../lib/boardCatalogModels'
import { getPartitionedArduinoAsset, hasSourcePrimitiveModel } from '../lib/sourcePrimitiveInspection'
import { isXiaoC3ReferenceBoard } from '../lib/xiaoC3SwitchReferenceR33'
import { getAdditionalSourcePadLookup } from '../lib/sourceBoardInspection'
import {getJ5R21Target} from '../lib/j5MeasurementContactsR21'
import './BoardCatalogPage.css'

const BoardTopInspector = lazy(() => import('../components/board/BoardTopInspector'))
const Pcb2DViewer = lazy(() => import('../components/pcb/Pcb2DViewer').then(({ Pcb2DViewer }) => ({ default: Pcb2DViewer })))
const knownBoardIds = new Set(boards.map((board) => board.id))
const labBoardIds = new Set(simulationTargets.map((target) => target.boardId))

import { GuideContextBridge } from '../components/guide/GuideContext'

/** Everything a learner may type: name, chip, radio, bus or voltage. "Không có Bluetooth" must not match "bluetooth". */
function boardSearchText(board: (typeof boards)[number]) {
  const facts = [board.id, board.name, board.mcu, board.revision, board.description, board.logicLevel, board.interfaceSummary, board.bestFor]
    .filter(Boolean).join(' ').replace(/không có [^.,;]*/giu, ' ')
  const wireless = /wi\p{Pd}fi/iu.test(facts) ? ' wifi' : ''
  const riscv = /ESP32-(C3|C6|H2)/i.test(facts) ? ' risc-v riscv' : ''
  return `${facts}${wireless}${riscv} ${board.logicLevel?.replace(/\s+/g, '') ?? ''}`
}

const boardFamilies = ['Tất cả', 'ESP', 'Arduino', 'STM32', 'Raspberry Pi']

export function BoardCatalogPage() {
  const productRoute = useProductRoute()
  const [searchParams, setSearchParams] = useSearchParams()
  // Filters live in the URL, so going into a board and back keeps them.
  const family = boardFamilies.find(item => item === searchParams.get('family')) ?? 'Tất cả'
  const runsOnly = searchParams.get('runs') === '1'
  const setFilters = (changes: { q?: string; family?: string; runs?: string }) => setSearchParams(current => {
    const next = new URLSearchParams(current)
    for (const [key, value] of Object.entries(changes)) { if (value && value !== 'Tất cả') next.set(key, value); else next.delete(key) }
    return next
  }, { replace: true })
  const [query, setQuery] = useUrlText(searchParams.get('q') ?? '', q => setFilters({ q }))
  const [compare, setCompare] = useState<string[]>([])
  const [hoveredCadFeatureId, setHoveredCadFeatureId] = useState('')
  const [loadedModel, setLoadedModel] = useState<{ boardId: string; attempt: number; manifest?: BoardModelManifest; inspectionFeatures?: BoardInspectionFeature[] }>()
  const [inspectionAttempt, setInspectionAttempt] = useState(0)
  const headingRef = useRef<HTMLHeadingElement>(null)
  const filtered = useMemo(() => boards.filter((board) => {
    const text = boardSearchText(board)
    return (family === 'Tất cả' || board.platform === family) && (!runsOnly || boardWebSupport(getBenchBoardId(board.id)) === 'Chạy được trên web') && matchesCatalogSearch(text, query)
  }), [family, query, runsOnly])
  const selected = boards.filter((board) => compare.includes(board.id))
  const requestedBoardId = searchParams.get('board')
  const isDetail = Boolean(requestedBoardId || searchParams.get('view') || searchParams.get('feature') || searchParams.get('pin'))
  const catalogHref = productRoute('/boards?' + new URLSearchParams({ ...(query && { q: query }), ...(family !== 'Tất cả' && { family }), ...(runsOnly && { runs: '1' }) })).replace(/\?$/, '')
  useLayoutEffect(() => isDetail ? undefined : keepCatalogScroll('boards'), [isDetail])
  const link = resolveBoardLink(requestedBoardId && getCatalogBoardId(requestedBoardId, knownBoardIds), knownBoardIds, cadBoardIds, 'esp32-devkit')
  const activeBoard = boards.find((board) => board.id === link.boardId)!
  const activeFreestyleBoardId = getBenchBoardId(activeBoard.id)
  const loadModel = isDetail && cadBoardIds.has(link.boardId)
  const loadedBoard = loadedModel?.boardId === link.boardId ? loadedModel : undefined
  const baseManifest = loadedBoard?.manifest
  const manifest = useMemo(() => {
    if (!baseManifest?.pinPicking) return baseManifest
    const existingIds = new Set(baseManifest.pins.map(pin => pin.id))
    const auxiliaryPins = getAnchoredAuxPins(activeBoard.id, activeBoard.revision ?? activeBoard.name)
      .filter(pin => !existingIds.has(pin.id))
    return auxiliaryPins.length ? { ...baseManifest, pins: [...baseManifest.pins, ...auxiliaryPins] } : baseManifest
  }, [activeBoard.id, activeBoard.name, activeBoard.revision, baseManifest])
  const auxGroups = useMemo(() => {
    const groups=getBoardAuxConnectors(activeBoard.id),target=getJ5R21Target(activeBoard.id)
    if(activeBoard.id===nanoEveryR26Target.boardId&&baseManifest){
      const contacts=baseManifest.pins.filter(pin=>isNanoEveryR26Pin(pin.id))
      if(contacts.length===2)return [...groups,{
        id:'USB-TP',title:'Testpoint USB mặt dưới',source:groups.find(group=>group.id==='J2')?.source??'',
        note:'Hai pad hàn thụ động nối với đường USB của SAMD11 theo Gerber và IPC của Nano Every V4.0.',
        pins:contacts.map(pin=>({id:pin.id,label:pin.label,role:'passive' as const,netName:pin.netName,anchor:pin.anchor})),
      }]
    }
    if(!target||!baseManifest?.pins.some(pin=>pin.id==='aux-j5-1'))return groups
    return groups.map(group=>group.id!=='J5'?group:{...group,title:'J5 · Hai tiếp điểm hàn R21',
      note:'Hai pad hàn thụ động theo PCB/schematic nguồn: chưa có model đầu cắm hoặc shunt. Không tự nối hai net hay cấp nguồn; chưa mô phỏng đường nguồn nội bộ hoặc đo dòng. Mạch A3 lịch sử giữ nguyên cấu hình riêng. Chưa kiểm chứng board thật.',
      pins:target.contacts.map(contact=>({id:contact.id,number:contact.pad,label:contact.sourceNet,role:'passive' as const,netName:contact.sourceNet,anchor:contact.logicalAnchorMm.map(v=>v/1000) as [number,number,number]}))})
  }, [activeBoard.id,baseManifest])
  const modelLoadFailed = loadedModel?.boardId === link.boardId && !manifest
  useEffect(() => {
    if (!loadModel) return
    const boardId = link.boardId
    let active = true
    const request = new AbortController()
    void loadLatestBoardCatalogModel(boardId).then(async manifest => {
      if (!manifest || (!getPartitionedArduinoAsset(manifest.assetUrl) && !hasSourcePrimitiveModel(manifest.assetUrl)
        && !isXiaoC3ReferenceBoard(manifest))) return { manifest }
      const inspected = await loadBoardInspectionForAsset(boardId, manifest.assetUrl, request.signal, undefined, manifest).catch(() => undefined)
      return inspected?.model.assetUrl === manifest.assetUrl
        ? { manifest: inspected.model, inspectionFeatures: inspected.features }
        : { manifest }
    }).then(result => {
      if (!active) return
      setLoadedModel({ boardId, attempt: inspectionAttempt, ...result })
    }, () => { if (active) setLoadedModel({ boardId, attempt: inspectionAttempt }) })
    return () => { active = false; request.abort() }
  }, [link.boardId, loadModel, inspectionAttempt])
  const inspectionRetrying = loadedModel?.boardId === activeBoard.id && loadedModel.attempt !== inspectionAttempt
  const topView = getBoardTopView(activeBoard.id)
  const firmwareAvailable = canOpenFirmwareFixture()
  const a9Board = getA9Board(activeBoard.id)
  const a10Board = getA10Board(activeBoard.id)
  const a11Board = getA11Board(activeBoard.id)
  const a12Board = getA12Board(activeBoard.id)
  // Blue Pill coordinates apply to the approved educational reconstruction.
  const bluePillTopMatches = a9Board && topView?.assetSha256 === a9Board.boardEvidence.model.sha256
    && topView.imageSha256 === a9Board.boardEvidence.topView.sha256
  const hasTopInspector = (manifest?.pinPicking === true || activeBoard.id === 'esp32-devkit')
    && (activeBoard.id !== 'stm32-blue-pill-f103' || bluePillTopMatches)
  const diagram = getBoardReferenceDiagram(activeBoard)
  const pinoutSource = getBoardPinoutSource(activeBoard)
  const requestedView = searchParams.get('view')
  const canView3D = cadBoardIds.has(activeBoard.id)
  const canViewCopper = getBoardCatalogView(activeBoard.id, '2d') === '2d'
  const activeView = requestedView === 'top' && topView ? 'top'
    : requestedView === '2d' && canViewCopper ? '2d'
    : canView3D && (requestedView === '3d' || (!requestedView && searchParams.has('feature'))) ? '3d'
    : requestedView === 'pins' || (!requestedView && searchParams.has('pin')) ? 'pins'
    : 'overview'
  const featureById = (id: string | null) => manifest && boardFeatureById(manifest.features, id)
  const requestedFeatureId = searchParams.get('feature')
  const requestedPinId = searchParams.get('pin')
  const requestedFeature = featureById(requestedFeatureId)
  const activeFeature = requestedFeature ?? featureById(getDefaultBoardFeatureId(activeBoard.id)) ?? manifest?.features[0]
  const selectedPinId = manifest?.pins.find(pin => pin.id === requestedPinId)?.id ?? ''
  // Resolve deep links only after the current board manifest is available. Loading or a
  // failed fetch is not proof that an identifier is missing.
  const canResolveLink = link.status !== 'unknown' && Boolean(manifest) && !inspectionRetrying
  const missingPinLink = canResolveLink && Boolean(requestedPinId && !selectedPinId)
  const missingFeatureLink = canResolveLink && Boolean(requestedFeatureId && !requestedFeature)
  const linkIssues = link.status === 'unknown' ? ['Không tìm thấy board trong liên kết; đang hiện board tham chiếu.'] : [
    ...(missingPinLink ? ['Không tìm thấy chân trong liên kết này.'] : []),
    ...(missingFeatureLink ? ['Không tìm thấy linh kiện PCB trong liên kết này.'] : []),
  ]
  const selectedSceneId = searchParams.get('scene') === 'assembly' && manifest?.scenes.some(scene => scene.id === 'assembly') ? 'assembly' : 'pcb'
  const shownFeature = featureById(hoveredCadFeatureId) ?? activeFeature
  const evidence = getBoardModelEvidence(activeBoard.id)
  const documentedPinMap = useMemo(() => getBoardCapability(activeBoard.id, manifest?.pins).pinMap, [activeBoard.id, manifest?.pins])
  const a3Board = getA3Board(activeBoard.id)
  const a4Board = getA4Board(activeBoard.id)
  const a5Board = getA5Board(activeBoard.id)
  const a6Board = getA6Board(activeBoard.id)
  const a7Board = getA7Board(activeBoard.id)
  const a8Board = getA8Board(activeBoard.id)
  const firmwareSample = ([['A9', a9Board], ['A10', a10Board], ['A12', a12Board], ['A11', a11Board], ['A8', a8Board], ['A7', a7Board], ['A6', a6Board], ['A5', a5Board], ['A4', a4Board]] as const)
    .flatMap(([stage, item]) => item ? [[stage, item.fixtureId]] : [])[0]
    ?? (activeBoard.id === a2BoardId ? ['A2', a2FixtureId] : a3Board && ['A3', a3Board.fixtureId])
  useEffect(() => { setHoveredCadFeatureId('') }, [link.boardId, selectedSceneId])
  useEffect(() => {
    if (!isDetail) return
    window.scrollTo(0, 0)
    headingRef.current?.focus({ preventScroll: true })
  }, [isDetail, link.boardId])
  const updateQuery = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(searchParams)
    for (const [key, value] of Object.entries(changes)) { if (value === null) next.delete(key); else next.set(key, value) }
    setSearchParams(next, { replace: true })
  }
  const toggle = (id: string) => setCompare((current) => current.includes(id) ? current.filter((item) => item !== id) : current.length < 3 ? [...current, id] : current)
  const detailViews = [
    { id: 'overview', label: 'Tổng quan', visible: true },
    { id: 'pins', label: 'Chân và linh kiện', visible: true },
    { id: 'top', label: 'Mặt board 2D', visible: Boolean(topView) },
    { id: '3d', label: 'PCB 3D', visible: canView3D },
    { id: '2d', label: 'Lớp đồng PCB 2D', visible: canViewCopper },
  ]

  return <div className="catalog-page board-library">
    {isDetail && <GuideContextBridge snapshot={{ owner: 'board-library', priority: 60,
      board: { id: activeBoard.id, name: activeBoard.name, reference: link.status === 'unknown' },
      part: activeFeature ? { id: activeFeature.id, type: 'board-feature', name: activeFeature.name, summary: activeFeature.plainDescription,
        pins: selectedPinId ? [selectedPinId] : [], note: activeFeature.safetyNote } : undefined,
      status: activeBoard.modelNote ?? activeBoard.description,
      issues: linkIssues }} />}
    {isDetail ? <section className="catalog-page-section board-detail-section">
      <Link className="board-catalog-back" to={catalogHref}>← Quay lại thư viện board</Link>
      <section className="board-cad-viewer" aria-labelledby="board-cad-viewer-title">
        {link.status === 'unknown' && <p className="board-reference-warning board-link-notice" role="status">Không tìm thấy board trong liên kết. Trang đang hiện {activeBoard.name}.</p>}
        {missingPinLink && <p className="board-reference-warning board-link-notice" role="status">Không tìm thấy chân trong liên kết này. <button type="button" onClick={() => updateQuery({ pin: null })}>Bỏ chân khỏi liên kết</button></p>}
        {missingFeatureLink && <p className="board-reference-warning board-link-notice" role="status">Không tìm thấy linh kiện PCB trong liên kết này. <button type="button" onClick={() => updateQuery({ feature: null })}>Bỏ linh kiện khỏi liên kết</button></p>}
        <div className="board-cad-viewer-heading">
          <div>
            <h1 id="board-cad-viewer-title" ref={headingRef} tabIndex={-1}>{canView3D ? `Khám phá ${activeBoard.name}` : `Hồ sơ ${activeBoard.name}`}</h1>
            <p>{activeBoard.description}</p>
          </div>
          <div className="board-cad-viewer-actions">
              {activeBoard.id === 'esp32-devkit' && <Link className="button-primary" to={productRoute('/learn/esp32-led?board=esp32-devkit&exercise=ground&step=wiring')}>Nối dây cuối cho LED →</Link>}
            {activeFreestyleBoardId && <Link className="board-freestyle-link"
              to={productRoute(`/build/freestyle?board=${encodeURIComponent(activeFreestyleBoardId)}`)}>Lắp thử {activeBoard.name} ↗</Link>}
            {firmwareSample && firmwareAvailable && <Link className="board-freestyle-link"
              to={productRoute(`/build/freestyle?fixture=${firmwareSample[1]}`)}>Mở mạch nút nhấn và LED<span className="sr-only"> {firmwareSample[0]}</span> ↗</Link>}
            {labBoardIds.has(activeBoard.id) && <Link className="board-source-link" to={productRoute(`/build?board=${encodeURIComponent(activeBoard.id)}`)}>Học theo bài ↗</Link>}
          </div>
        </div>
        <div className="catalog-filters board-cad-view-tabs" role="group" aria-label="Chọn cách xem board">
          {detailViews.filter(view => view.visible).map(view => <button key={view.id} type="button"
            className={activeView === view.id ? 'catalog-filter-active' : ''}
            aria-pressed={activeView === view.id} onClick={() => updateQuery({ view: view.id })}>{view.label}</button>)}
        </div>
        {baseManifest?.sourceInspectionUnavailable && <div className="board-cad-viewer-note">
          <span role="status">{inspectionRetrying ? 'Đang thử tải lại dữ liệu tra cứu…' : 'Đang dùng dữ liệu có sẵn của board. Phần tra cứu bổ sung chưa tải được.'}</span>
          <button type="button" className="button-secondary" disabled={inspectionRetrying}
            onClick={() => setInspectionAttempt(attempt => attempt + 1)}>Thử tải lại dữ liệu tra cứu</button>
        </div>}
        <BoardAuxConnectors key={activeBoard.id} groups={auxGroups} onPick={pin => updateQuery({ pin, view: activeView === '3d' ? '3d' : 'top' })} />
        {activeView === 'overview' && <>
          <div className="board-catalog-overview">
            <BoardCatalogMedia key={activeBoard.id} board={activeBoard} />
            <div className="board-catalog-specs">
              <dl>
                <div><dt>Vi điều khiển</dt><dd>{activeBoard.mcu ?? 'Xem tài liệu hãng'}</dd></div>
                <div><dt>Mức logic</dt><dd>{activeBoard.logicLevel ?? 'Xem tài liệu hãng'}</dd></div>
                {activeBoard.interfaceSummary && <div><dt>Ngoại vi và giao tiếp</dt><dd>{activeBoard.interfaceSummary}</dd></div>}
                {activeBoard.revision && <div><dt>Phiên bản tham chiếu</dt><dd>{activeBoard.revision}</dd></div>}
              </dl>
              {activeBoard.sourceUrl && <a href={activeBoard.sourceUrl} target="_blank" rel="noreferrer">Mở tài liệu hãng ↗</a>}
              <button type="button" className="button-secondary" onClick={() => updateQuery({ view: 'pins' })}>Xem chân và linh kiện</button>
            </div>
          </div>
          <details className="board-catalog-source-details"><summary>Hồ sơ, ảnh tham khảo và nguồn</summary>
            <BoardProfile key={activeBoard.id} board={activeBoard} headerPins={manifest?.pins} />
            <div className="board-profile-evidence"><BoardModelEvidencePanel evidence={evidence} /></div>
          </details>
        </>}
        {activeView === 'pins' && <div className="board-catalog-pins">
          {diagram && <section aria-label={diagram.label}>
            <BoardCatalogMedia key={diagram.src} board={activeBoard} image={diagram} />
            <a href={diagram.src} target="_blank" rel="noreferrer">Mở hình ở kích thước đầy đủ ↗</a>
            {diagram.sourceUrl && <> · <a href={diagram.sourceUrl} target="_blank" rel="noreferrer">{diagram.sourceLabel ?? 'Hướng dẫn của hãng'} ↗</a></>}
          </section>}
          {manifest?.pins.length ? <BoardPinoutExplorer pins={manifest.pins} selectedPinId={selectedPinId}
            onSelectPin={pin => updateQuery({ pin })} evidence={manifest.pinoutEvidence}
            coordinatePicking={manifest.pinPicking === true} standalone />
            : !diagram && <p>Tra sơ đồ và tên chân trong tài liệu nguồn bên dưới. Trang chưa có bảng chân tương tác cho board này.</p>}
          {pinoutSource && <p><a href={pinoutSource} target="_blank" rel="noreferrer">Xem sơ đồ chân trong tài liệu hãng ↗</a></p>}
          {manifest && activeFeature && <details className="board-catalog-features">
            <summary>Tra linh kiện trên PCB</summary>
            <label>Chọn linh kiện <select value={activeFeature.id} onChange={event => updateQuery({ feature: event.target.value })}>
              {manifest.features.map(feature => <option key={feature.id} value={feature.id}>{feature.name}</option>)}
            </select></label>
            <p>{boardFeatureUsefulText(activeFeature.plainDescription)}</p>
            <p>{boardFeatureUsefulText(activeFeature.technicalRole)}</p>
          </details>}
          {!diagram && <BoardProfile key={activeBoard.id} board={activeBoard} />}
        </div>}
        {activeView === '2d' && <Suspense fallback={<p role="status">Đang tải lớp đồng PCB…</p>}>
          <Pcb2DViewer key={activeBoard.id} boardId={activeBoard.id} />
        </Suspense>}
        {activeView === 'top' && topView && manifest && <>
          <Suspense fallback={<p role="status">Đang tải mặt board 2D…</p>}>
            <BoardTopInspector key={activeBoard.id} top={topView} assetUrl={manifest.assetUrl} pins={hasTopInspector ? manifest.pins : []}
              inspectionFeatures={loadedBoard?.inspectionFeatures}
              selectedPinId={selectedPinId} evidence={manifest.pinoutEvidence}
              featureRef={searchParams.get('part') ?? activeFeature?.designator ?? activeFeature?.id} onSelectPin={pin => updateQuery({ pin: pin || null })}
              onSelectComponent={ref => updateQuery({ part: ref || null, feature: manifest.features.find(feature => feature.id === ref || feature.designator === ref)?.id ?? null, pin: null })} />
          </Suspense>
          {!hasTopInspector && <div className="board-catalog-pins">
            <button type="button" className="button-secondary" onClick={() => updateQuery({ view: 'pins' })}>Tra tên và chức năng chân</button>
          </div>}
        </>}
        {activeView === '3d' && manifest && activeFeature && shownFeature && <>
          <div className="board-cad-interactive" onPointerLeave={()=>setHoveredCadFeatureId('')} onBlur={event=>{if(!event.currentTarget.contains(event.relatedTarget))setHoveredCadFeatureId('')}}><BoardViewer key={activeBoard.id} manifest={manifest} selectedSceneId={selectedSceneId} onSelectScene={scene => updateQuery({ scene: scene === 'pcb' ? null : scene })} selectedFeatureId={activeFeature.id} highlightedFeatureIds={[]} onSelectFeature={(featureId) => updateQuery({ feature: featureId, part: null })} onHoverFeature={(id,origin)=>{if(id||origin==='surface')setHoveredCadFeatureId(id)}} selectedPinId={selectedPinId} onSelectPin={(pinId) => updateQuery({ pin: pinId })} /><section className="board-cad-details" style={{minWidth:0}} aria-live={hoveredCadFeatureId ? 'off' : 'polite'}>{canExploreBoardPinout(manifest) && <BoardPinoutExplorer pins={manifest.pins} selectedPinId={selectedPinId} onSelectPin={(pinId) => updateQuery({ pin: pinId })} evidence={manifest.pinoutEvidence} coordinatePicking={manifest.pinPicking === true} />}<p className="eyebrow">{hoveredCadFeatureId ? 'ĐANG DI CHUỘT LÊN' : 'LINH KIỆN ĐANG CHỌN'}</p><h3>{boardFeatureDisplayName(shownFeature)}</h3>{[...new Set([shownFeature.plainDescription, shownFeature.technicalRole, shownFeature.connection].map(boardFeatureUsefulText))].filter(text => text && text !== shownFeature.name).map(text => <p key={text}>{text}</p>)}{!getAdditionalSourcePadLookup(shownFeature, activeBoard.id) && shownFeature.cadFootprint?.pads && shownFeature.cadFootprint.pads.length > 0 && <details className="board-pad-net-details"><summary>Pad và net · {shownFeature.cadFootprint.pads.length} pad</summary><div className="board-pad-net-scroll"><table><caption>Pad và net · {activeBoard.name}</caption><thead><tr><th scope="col">Pad</th><th scope="col">Net</th><th scope="col">Tên chân</th></tr></thead><tbody>{shownFeature.cadFootprint.pads.map((pad, index) => { const pinout = getDocumentedPinForNet(pad.net, documentedPinMap); return <tr key={`${pad.number}-${index}`}><th scope="row">{pad.number}</th><td>{pad.net ?? 'Chưa gán net'}</td><td>{pinout?.label ?? '—'}</td></tr> })}</tbody></table></div></details>}<BoardCadPadTable feature={shownFeature} boardId={activeBoard.id}/>{boardFeatureUsefulText(shownFeature.safetyNote) && <p className="board-cad-caveat">{boardFeatureUsefulText(shownFeature.safetyNote)}</p>}<BoardModelEvidencePanel evidence={evidence} /></section></div>
          <div className="board-cad-viewer-note"><span>{selectedSceneId === 'assembly' ? 'Mạch LED minh họa · không phải bài mô phỏng đang chạy' : 'Mô hình 3D của board'}</span><span>{formatBoardModelStats(getBoardModelStats(manifest))}</span></div>
          <div className="board-catalog-download">
            {activeBoard.cadDownloadUrl && <a href={activeBoard.cadDownloadUrl} download>{activeBoard.cadDownloadLabel ?? 'Tải CAD STEP'} ↓</a>}
            {activeBoard.cadViewerUrl && activeBoard.cadViewerUrl !== activeBoard.cadDownloadUrl &&
              <a href={activeBoard.cadViewerUrl} download>{getCadViewerDownloadLabel(activeBoard.cadViewerUrl)} ↓</a>}
          </div>
        </>}
        {loadModel && !manifest && activeView !== 'overview' && activeView !== '2d' &&
          <p className="board-cad-viewer-note" role="status">{modelLoadFailed ? 'Không tải được dữ liệu board. Hãy tải lại trang để thử lại.' : 'Đang tải dữ liệu board…'}</p>}
      </section>
    </section> : <>
      <section className="catalog-page-heading">
        <h1>Thư viện board</h1>
        <p>Tìm board theo vi điều khiển, xem hình, tra chân và so sánh trước khi lắp mạch.</p>
        <div className="catalog-actions">
          <Link className="button-primary" to={productRoute('/build')}>Lắp mạch theo bài ↗</Link>
          <Link to={productRoute('/components')}>Xem kho linh kiện →</Link>
            <Link to={productRoute('/components?lab=motion')}>Mô hình &amp; tín hiệu →</Link>
        </div>
      </section>
      <section className="catalog-page-section board-gallery-section">
        <div className="catalog-controls" id="lab-board-filters">
          <label className="catalog-search"><span aria-hidden="true">⌕</span><input type="search" value={query}
            onChange={event => setQuery(event.target.value)} placeholder="Tìm board hoặc MCU…" aria-label="Tìm board hoặc vi điều khiển" /></label>
          <div className="catalog-filters" role="group" aria-label="Lọc họ board">
            {boardFamilies.map(item => <button type="button" key={item} aria-pressed={family === item}
              className={family === item ? 'catalog-filter-active' : ''} onClick={() => setFilters({ family: item })}>{item}</button>)}
          </div>
          <label className="parts-practice-filter"><input type="checkbox" checked={runsOnly} onChange={event => setFilters({ runs: event.target.checked ? '1' : '' })} /> Chạy được trên web</label>
          {(query || runsOnly || family !== 'Tất cả') && <button className="catalog-reset" type="button" onClick={() => { setQuery(''); setFilters({ q: '', family: '', runs: '' }) }}>Xóa bộ lọc</button>}
        </div>
        <p className="catalog-hint" aria-live="polite">{filtered.length}/{boards.length} board. {compare.length ? `${compare.length}/3 board được chọn để so sánh.` : 'Chọn tối đa ba board để so sánh.'}</p>
        {selected.length > 0 && <div className="lab-board-picks">
          <span>{selected.map(item => item.name).join(' · ')}</span>
          <a href="#lab-compare">Xem bảng so sánh</a>
        </div>}
        <div className="board-list">{filtered.map(board => {
          const freestyleBoardId = getBenchBoardId(board.id)
          const href = productRoute('/boards?' + new URLSearchParams({ ...(query && { q: query }), ...(family !== 'Tất cả' && { family }), ...(runsOnly && { runs: '1' }), board: board.id }))
          return <article className="board-card" key={board.id}>
            <Link className="board-card-link" to={href}>
              <BoardCatalogMedia board={board} thumbnail />
              <h2>{board.name}</h2>
            </Link>
            <p>{[board.mcu, board.logicLevel].filter(Boolean).join(' · ')}</p>
            <p className="board-card-support">{boardWebSupport(freestyleBoardId)}</p>
            <div className="board-card-actions">
              {freestyleBoardId && <Link className="board-freestyle-link" aria-label={`Lắp thử ${board.name}`}
                to={productRoute(`/build/freestyle?board=${encodeURIComponent(freestyleBoardId)}`)}>Lắp thử ↗</Link>}
              <label className="compare-checkbox"><input type="checkbox" checked={compare.includes(board.id)}
                disabled={!compare.includes(board.id) && compare.length >= 3} onChange={() => toggle(board.id)}
                aria-label={`So sánh ${board.name}`} /><span>So sánh</span></label>
            </div>
          </article>
        })}</div>
        {!filtered.length && <p className="catalog-empty">Không tìm thấy board. Hãy đổi từ khóa hoặc xóa bộ lọc.</p>}
        <div id="lab-compare">
          {selected.length > 0 && <><a className="lab-refine" href="#lab-board-filters">↑ Quay lại chọn board</a>
          <BoardComparison boards={selected} onRemove={toggle} onClear={() => setCompare([])} /></>}
        </div>
        <CapabilityLegend ids={['cad-reference', 'model-not-available']} title="Cách đọc trạng thái model board" />
      </section>
    </>}
  </div>
}
