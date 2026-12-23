import { useMemo, useState } from 'react'
import { componentRegistry } from '../../data/componentRegistry'
import {lessonBoardPresentation} from '../../lib/lessonBoardPresentation'
import {getSimulationTarget} from '../../data/simulationTargets'
import { esp32DevkitModel } from '../../data/esp32DevkitModel'
import { getBoardModelEvidence } from '../../data/boardModelSources'
import { addWire, editWireEndpoint, removeWire, setWireRole } from '../../lib/circuitDocEdits'
import { createNetIndexV2 } from '../../lib/circuitNetsV2'
import { canonicalLessonEndpoint, inspectLessonLed, lessonBoardPins, lessonConnectionIssue, LESSON_GND, LESSON_RETURN_HOLE } from '../../lib/lessonLedCircuit'
import { circuitEndpointId, type CircuitDocV2, type CircuitEndpointV2 } from '../../lib/circuitDocV2'
import { BreadboardEditor } from '../builder/BreadboardEditor'
import { CircuitSchematicV2 } from '../builder/CircuitSchematicV2'
import './LessonCircuitWorkspace.css'

export type LessonCircuitAction = { kind: 'pinMode' | 'write' | 'delay'; pin: number; value?: 'HIGH' | 'LOW'; previousLedLit?: boolean; line?: number }
export type LessonCircuitFlow = { wireIds: Set<string>; activeKeys: Set<string>; complete: boolean; label: string; level: 'HIGH' | 'LOW' | null }

export function isLessonCircuitConnected(doc: CircuitDocV2): boolean {
  return inspectLessonLed(doc).kind === 'ok'
}

/** Educational code-to-topology mapping. It highlights declared nets, never voltage/current. */
export function getLessonCircuitFlow(doc: CircuitDocV2, action: LessonCircuitAction | null): LessonCircuitFlow {
  const empty = (label: string): LessonCircuitFlow => ({ wireIds: new Set(), activeKeys: new Set(), complete: false, label, level: null })
  if (!action) return empty('Chưa có dòng lệnh được chọn.')
  if (action.pin !== 23) return empty(`GPIO ${action.pin} chưa có ánh xạ đường mạch trong bài này.`)
  if (action.kind === 'pinMode') return empty('Cấu hình GPIO 23 là OUTPUT; chưa có lệnh đặt mức.')
  const level = action.kind === 'write' ? action.value : action.previousLedLit ? 'HIGH' : 'LOW'
  if (!level) return empty('Đang chờ; chưa có mức đầu ra để biểu diễn.')
  const index = createNetIndexV2(doc)
  const source = index.netOf('board-1:ledOut')
  const reversed = !!source?.endpoints.has('res-1:b')
  const resistorOut = index.netOf(reversed ? 'res-1:a' : 'res-1:b')
  const ground = index.netOf('led-1:cathode')
  const outputConnected = Boolean(source?.endpoints.has(reversed ? 'res-1:b' : 'res-1:a'))
  const ledConnected = Boolean(resistorOut?.endpoints.has('led-1:anode'))
  const groundConnected = Boolean(ground?.endpoints.has('board-1:gnd'))
  if (!source || !outputConnected || !resistorOut || !ledConnected || !ground || !groundConnected) {
    const wires = new Set(source?.wireIds ?? [])
    return { wireIds: wires, activeKeys: new Set(source?.endpoints ?? []), complete: false, level, label: `GPIO 23 = ${level}; đường đi chưa khép kín theo các net hiện tại.` }
  }
  const nets = [source, resistorOut, ground]
  return {
    wireIds: new Set(nets.flatMap(net => [...net.wireIds])),
    activeKeys: new Set(nets.flatMap(net => [...net.endpoints])),
    complete: true,
    level,
    label: `GPIO 23 = ${level} · đường khai báo đi qua điện trở, LED và GND. Đây là trace bài học, không phải dòng điện hay điện áp đã giải.`
  }
}

type Props = {
  doc: CircuitDocV2
  onDocChange?: (doc: CircuitDocV2) => void
  wiringIssue?: string
  groundTask?: boolean
  canRepairAtRail?: boolean
  nextStep?: () => void
  tryGround?: () => void
  measureGround?: () => void
  activeAction: LessonCircuitAction | null
  selectedPartId: string
  onSelectPart: (partId: string) => void
  onSelectFeature?: (featureId: string) => void
}

type InfoTab = 'overview' | 'pins' | 'example' | 'specs'

import { GuideContextBridge } from '../guide/GuideContext'

export function LessonCircuitWorkspace({ doc: initialDoc, onDocChange, wiringIssue, groundTask = false, canRepairAtRail = false, nextStep, tryGround, measureGround, activeAction, selectedPartId, onSelectPart, onSelectFeature = () => {} }: Props) {
  const [localDoc, setDoc] = useState(() => structuredClone(initialDoc))
  const doc = onDocChange ? initialDoc : localDoc
  const [view, setView] = useState<'breadboard' | 'schematic'>('breadboard')
  const [infoTab, setInfoTab] = useState<InfoTab>('overview')
  const [selectedWireId, setSelectedWireId] = useState<string | null>(null)
  const [pendingEndpoint, setPendingEndpoint] = useState<CircuitEndpointV2 | null>(null)
  const [notice, setNotice] = useState('')
  const [history, setHistory] = useState<CircuitDocV2[]>([])
  const diagnosis = useMemo(() => inspectLessonLed(doc), [doc])
  const fixturePins = useMemo(() => {
    const { aliases, unavailable } = lessonBoardPins(doc)
    return { hidden: new Set(aliases.keys()), diagramHidden: new Set([...aliases.keys(), ...unavailable.keys()]), unavailable }
  }, [doc.parts, doc.lessonId])
  const critical = diagnosis.kind === 'power-short' || diagnosis.kind === 'short'
  const [probeKey, setProbeKey] = useState('')
  const nets = useMemo(() => createNetIndexV2(doc), [doc])
  const cathode = nets.netOf('led-1:cathode')
  const sourceNet = probeKey ? nets.netOf(probeKey) : undefined
  const markedNet = critical ? diagnosis.net : sourceNet ?? (groundTask && diagnosis.missingReturn ? cathode : undefined)
  const pendingGnd = pendingEndpoint && circuitEndpointId(pendingEndpoint) === circuitEndpointId(LESSON_GND)
  const [featureId, setFeatureId] = useState(esp32DevkitModel.features[0]?.id ?? '')
  const flow = useMemo(() => {
    const step = getLessonCircuitFlow(doc, activeAction)
    if (step.complete && wiringIssue) return { ...step, complete: false, label: wiringIssue }
    return step
  }, [doc, activeAction, wiringIssue])
  const part = doc.parts.find(item => item.id === selectedPartId) ?? doc.parts[0]
  const definition = componentRegistry.find(item => item.id === part?.type)
  const feature = esp32DevkitModel.features.find(item => item.id === featureId)
  const connected = !wiringIssue && diagnosis.kind === 'ok'
  const litPartIds = useMemo(() => new Set(connected && flow.complete && flow.level === 'HIGH' ? ['led-1'] : []), [connected, flow])

  function update(result: { doc: CircuitDocV2; issues: Array<{ severity: string; message: string }> }) {
    const error = result.issues.find(issue => issue.severity === 'error')
    if (error) { setNotice(error.message); setPendingEndpoint(null); return false }
    setProbeKey('')
    setHistory(current => [...current.slice(-19), doc])
    setPendingEndpoint(null)
    if (onDocChange) onDocChange(result.doc)
    else setDoc(result.doc)
    setNotice('Đã cập nhật mạch trong bài.')
    return true
  }

  function commitWire(from: CircuitEndpointV2, to: CircuitEndpointV2) {
    const issue = lessonConnectionIssue(doc, from, to)
    if (issue) { setNotice(issue); setPendingEndpoint(null); return false }
    const id = 'lesson-' + Date.now() + '-' + (doc.wires.length + 1)
    const assistedReturn = canRepairAtRail && [from,to].some(e => circuitEndpointId(e) === circuitEndpointId(LESSON_GND))
      && [from,to].some(e => circuitEndpointId(e) === circuitEndpointId(LESSON_RETURN_HOLE))
    return update(addWire(doc, { id, from: canonicalLessonEndpoint(doc, from), to: canonicalLessonEndpoint(doc, to), role: assistedReturn ? 'ground' : 'signal' }))
  }

  function changeWireEnd(id: string, end: 'from' | 'to', endpoint: CircuitEndpointV2) {
    const wire = doc.wires.find(item => item.id === id)
    if (!wire) return false
    const issue = lessonConnectionIssue(doc, endpoint, wire[end === 'from' ? 'to' : 'from'])
    if (issue) { setNotice(issue); return false }
    return update(editWireEndpoint(doc, id, end, canonicalLessonEndpoint(doc, endpoint)))
  }

  function undo() {
    const previous = history.at(-1)
    if (!previous) return
    setProbeKey('')
    setHistory(history.slice(0, -1))
    setPendingEndpoint(null)
    setSelectedWireId(null)
    if (onDocChange) onDocChange(previous)
    else setDoc(previous)
    setNotice('Đã hoàn tác thay đổi cuối.')
  }

  return <section className="lesson-circuit-workspace mm-keep-light" aria-label="Mạch bài học dùng CircuitDocV2">
    <GuideContextBridge snapshot={{owner:"lesson-circuit",priority:90,lesson:"Bài LED nhập môn",board:{id:"esp32-devkit",name:"ESP32 DevKit V1 · tham chiếu bài học",reference:true},part:part&&definition?{id:part.id,type:part.type,name:part.type==="resistor"?"Điện trở":definition.label,summary:definition.explanation,pins:definition.pins.map(pin=>pin.label),note:definition.safetyNotes}:undefined,status:activeAction?"Trace bài học đang hiển thị":"Chưa chạy trace",issues:connected?[]:["Đường GPIO → điện trở → LED → GND của bài chưa nối đủ."]}} />
    {critical && <div className="lab-fault lab-wire-safety" role="alert">
      <strong>{diagnosis.message}</strong>
      {history.length > 0 && <button type="button" onClick={undo}>Hoàn tác dây cuối</button>}
    </div>}
    {groundTask && !critical && <div className="lab-task lab-ground-task">
      <div className="lesson-return-reading" role="status">
        <strong>{connected ? 'Đường nối khớp mẫu.' : wiringIssue || diagnosis.message}</strong>
        {connected ? <span>Chân ngắn LED đã nối về GND. Kiểm tra nhịp GPIO.</span>
          : diagnosis.missingReturn && <span>{canRepairAtRail
            ? 'Ray âm chưa nối GND. GPIO vẫn có thể phát xung khi LED tắt.'
            : 'Kiểm tra lại dây ở chân ngắn và ray âm trước khi nối GND.'}</span>}
      </div>
      {canRepairAtRail && <div className="lab-trigger">
        <button type="button" aria-pressed={!!pendingGnd} onClick={() => { setProbeKey(''); setPendingEndpoint(LESSON_GND) }}>1. Chọn GND</button>
        <button type="button" className="button-primary" disabled={!pendingGnd} onClick={() => commitWire(LESSON_GND, LESSON_RETURN_HOLE)}>2. Ray âm trên · lỗ 2</button>
      </div>}
      {connected && <button type="button" onClick={nextStep}>Tiếp: Chỉnh code →</button>}
      {measureGround && (connected || diagnosis.missingReturn) &&
        <button type="button" className="lesson-return-action" onClick={measureGround}>{connected ? 'Kiểm tra lại GPIO' : 'Đo thử GPIO'} · 6 s</button>}
    </div>}
    <div className="lesson-circuit-heading"><div><p className="eyebrow">MẠCH BÀI HỌC · CÙNG MỘT TOPOLOGY</p><h3>Lắp dây, sơ đồ và đường lệnh</h3></div>{tryGround && <button type="button" className="lesson-return-action" onClick={tryGround}>Thử sửa lỗi GND</button>}<span>{doc.parts.length} linh kiện · {doc.wires.length} dây</span></div>
    <div className="lesson-circuit-layout">
      <div className="lesson-circuit-main">
        <div className="lesson-circuit-view-tabs" role="tablist" aria-label="Chế độ xem mạch bài học">
          <button type="button" role="tab" aria-selected={view === 'breadboard'} onClick={() => setView('breadboard')}>Breadboard và dây</button>
          <button type="button" role="tab" aria-selected={view === 'schematic'} onClick={() => setView('schematic')}>Schematic</button>
        </div>
        {view === 'breadboard'
          ? <BreadboardEditor onDropParts={(next,ids) => {
            if (!update({doc:next,issues:[]})) return false
            setSelectedWireId(null)
            onSelectPart(ids[0])
            return true
          }} deskTools={{ undo: critical ? undefined : undo, canUndo: history.length > 0,
            undoMove: history.at(-1)?.parts.some((p,i) => JSON.stringify(p.mount) !== JSON.stringify(doc.parts[i]?.mount)) }} presentation={lessonBoardPresentation(getSimulationTarget('esp32-devkit'),'blink')} doc={doc} selectedWireId={selectedWireId} pendingEndpoint={pendingEndpoint} pendingWireControls={{cancel: () => setPendingEndpoint(null)}} fixturePins={fixturePins} activeWireIds={flow.wireIds} netIndex={nets} selectedEndpointKey={probeKey} onProbeEndpoint={critical ? undefined : setProbeKey} highlightedNetKey={markedNet?.key} traceLevel={flow.level} litPartIds={litPartIds} onSelectEndpoint={(endpoint, _choice, use) => { if (use === 'start-wire') { setProbeKey(''); setPendingEndpoint(endpoint) }; if (endpoint.kind === 'pin') onSelectPart(endpoint.partId) }} onSelectWire={setSelectedWireId} onCommitWire={commitWire} onEditWireEndpoint={changeWireEnd} onSetWireRole={(id, role) => update(setWireRole(doc, id, role))} onRemoveWire={id => update(removeWire(doc, id))} notice={notice} />
          : <CircuitSchematicV2 doc={doc} highlightedNetKey={markedNet?.key} selectedEndpointKey={probeKey} onSelectNet={critical ? undefined : setProbeKey} onSelectEndpoint={critical ? undefined : setProbeKey} selectedKey={selectedPartId} selectedWireId={selectedWireId} activeKeys={critical ? diagnosis.net?.endpoints : flow.activeKeys} onSelectPart={onSelectPart} onSelectWire={setSelectedWireId} />}
        {fixturePins.unavailable.size > 0 && <p className="lab-pin-unavailable">{[...fixturePins.unavailable.values()].join(' ')}</p>}
        <div className={`lesson-signal-flow ${flow.complete ? 'is-complete' : ''}`} role="status" aria-live="polite">
          <strong>Luồng theo dòng code đang chọn</strong><p>{flow.label}</p>
          <ol><li className={flow.complete ? 'flow-step-done' : ''}>GPIO 23 · đầu ra trong bài</li><li className={flow.complete ? 'flow-step-done' : ''}>Điện trở R1 · 220 Ω trong fixture giáo dục</li><li className={flow.complete ? 'flow-step-done' : ''}>LED → GND</li></ol>
          <small>Trace logic của bài học; không tính dòng/áp và không xác nhận mạch vật lý.</small>
        </div>
      </div>
      <details className="tw-lesson-part-details"><summary>Thuộc tính board và linh kiện</summary><aside className="lesson-circuit-inspector" aria-label="Thông tin linh kiện và board">
        <div className="lesson-circuit-part-list" role="group" aria-label="Chọn linh kiện trong sơ đồ">{doc.parts.map(item => <button key={item.id} type="button" aria-pressed={item.id === selectedPartId} onClick={() => onSelectPart(item.id)}>{componentRegistry.find(entry => entry.id === item.type)?.label ?? item.type}<small>{item.id}</small></button>)}</div>
        <div className="lesson-info-tabs" role="tablist" aria-label="Thông tin linh kiện"><button role="tab" aria-selected={infoTab === 'overview'} onClick={() => setInfoTab('overview')}>Tổng quan</button><button role="tab" aria-selected={infoTab === 'pins'} onClick={() => setInfoTab('pins')}>Chân</button><button role="tab" aria-selected={infoTab === 'example'} onClick={() => setInfoTab('example')}>Trong bài</button><button role="tab" aria-selected={infoTab === 'specs'} onClick={() => setInfoTab('specs')}>Thông số</button></div>
        {infoTab === 'overview' && <div><h4>{definition?.label ?? part?.type ?? 'Linh kiện'}</h4><p>{definition?.explanation ?? 'Chưa có mô tả registry.'}</p><p className="lesson-circuit-safety"><strong>Lưu ý:</strong> {definition?.safetyNotes ?? 'Chưa có dữ liệu an toàn.'}</p></div>}
        {infoTab === 'pins' && <div><h4>Chân và net đã khai báo</h4><ul>{(definition?.pins ?? []).map(pin => <li key={pin.id}><code>{part?.id}:{pin.id}</code> · {pin.label} · {pin.electricalType}</li>)}</ul></div>}
        {infoTab === 'example' && <div><h4>Board: khối chức năng</h4><label>Chọn khối board<select aria-label="Chọn khối chức năng board" value={featureId} onChange={event => { setFeatureId(event.target.value); onSelectFeature(event.target.value) }}>{esp32DevkitModel.features.map(item => <option key={item.id} value={item.id}>{item.designator ? `${item.designator} · ` : ''}{item.name}</option>)}</select></label><p>{feature?.technicalRole}</p><p>{feature?.connection}</p><small>{feature?.roleEvidence === 'source-backed' ? 'Vai trò có nguồn theo hồ sơ board.' : 'Chi tiết có thể chưa được xác minh trên mọi board clone.'}</small></div>}
        {infoTab === 'specs' && <div><h4>Nguồn và giới hạn dữ liệu</h4><p>{definition?.sourceRefs.length ? definition.sourceRefs.join(' · ') : 'Registry chưa ghim datasheet/revision cho linh kiện này.'}</p><p>{part?.value?.ohm !== undefined ? `Giá trị fixture: ${part.value.ohm} Ω.` : part?.value?.label ?? 'Không có thông số định mức được khai báo.'}</p><small>{part?.geometrySource === 'cad' ? 'Geometry source: CAD' : part?.geometrySource === 'parametric' ? 'Geometry source: tham số' : 'Geometry chưa được xác minh cho đúng linh kiện/revision.'}</small>{part?.type === 'board' && (() => { const evidence = getBoardModelEvidence(esp32DevkitModel.id); return evidence ? <p className="lesson-circuit-source"><strong>{evidence.revision}</strong> · {evidence.confidenceNote} <a href={evidence.sourceUrl} target="_blank" rel="noreferrer">Nguồn model ↗</a></p> : <p className="lesson-circuit-source">Chưa có hồ sơ nguồn của model board này.</p> })()}</div>}
        <p className="lesson-circuit-persistence">Chỉnh sửa ở đây chỉ giữ trong phiên hiện tại; không ghi đè bản nháp của bạn.</p>
      </aside></details>
    </div>
    <div className="lesson-circuit-check" role="status"><strong>{critical ? 'Có nối tắt trong sơ đồ' : connected ? 'Đường mạch mẫu đang nối theo các net kỳ vọng' : 'Đường mạch chưa đủ kết nối theo các net kỳ vọng'}</strong>{!critical && <span>{wiringIssue || 'Đây là đối chiếu dây, chưa phải kiểm chứng mạch điện thật.'}</span>}</div>
  </section>
}
