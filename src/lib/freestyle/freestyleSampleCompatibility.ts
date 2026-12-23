import { buildBreadboardDiagram } from '../breadboardDiagram'
import { validateCircuitDoc, type CircuitDocV2 } from '../circuitDocV2'
import { compileSketch, sketchBoards } from '../sketchInterpreter'
import { buildSampleCircuit, freshFreestyleSampleWorkspace, sampleCode, type FreestyleWorkspace } from './freestyleCircuit'
import { matchesTemplate, templateBlocked, templateFor, templateLimit } from './freestyleTemplateContacts'
import { freestylePresentation } from './freestylePresentation'
import { freestyleAssembly } from './freestyleAssembly'
import { getFreestyleBoard, SIGNAL_PIN_LABELS, SIGNAL_PINS, type SignalPin } from './freestyleBoards'
import type { FreestyleSampleId } from './freestyleSampleLibrary'

export type SampleCompatibility = {
  wires: number
  drawn2d: number
  drawn3d: number
  canOpen: boolean
  canRun: boolean
  initialView: 'breadboard' | '3d' | 'schematic'
  reason?: string
  runReason?: string
  details: string[]
}

export function freestyleOrdinaryRuntimeIssue(boardId: string): string | undefined {
  if (!boardId || sketchBoards.some(candidate => candidate.id === boardId)) return
  return 'Chưa có trình chạy mẫu thường cho board này. Xem firmware hoặc phép đo riêng trong Thư viện Board.'
}

function denied(reason: string): SampleCompatibility {
  return { wires: 0, drawn2d: 0, drawn3d: 0, canOpen: false, canRun: false, initialView: 'schematic', reason, details: [reason] }
}

/** Inspect only the selected sample or the current circuit, never the entire
 * board/sample grid on startup. Physical mode coverage is independent from a
 * supported educational interpreter, and never evidence of a bench test. */
export function inspectFreestyleSample(workspace: FreestyleWorkspace, doc: CircuitDocV2 = workspace.doc, checkExampleCode = false): SampleCompatibility {
  const board = getFreestyleBoard(workspace.boardId)
  if (!workspace.boardId || board.id !== workspace.boardId) return denied('Chọn board có trong thư viện trước khi dựng mạch mẫu.')
  if (board.inspectionOnly) return denied(board.limitation)
  const roles = new Set<SignalPin>()
  const boardParts = new Set(doc.parts.filter(part => part.type === 'board').map(part => part.id))
  for (const wire of doc.wires) for (const endpoint of [wire.from, wire.to]) {
    if (endpoint.kind === 'pin' && boardParts.has(endpoint.partId) && SIGNAL_PINS.includes(endpoint.pinId as SignalPin)) roles.add(endpoint.pinId as SignalPin)
  }
  const missing = [...roles].filter(role => !Number.isInteger(workspace.pinMap[role]) || workspace.pinMap[role] < 0)
  const numbers = [...roles].filter(role => !missing.includes(role)).map(role => workspace.pinMap[role])
  const colliding = new Set(numbers.filter((number,index) => numbers.indexOf(number) < index))
  const problems = validateCircuitDoc(doc).filter(issue => issue.severity === 'error')
  const details = problems.map(issue => issue.message)
  const wires = doc.wires.length
  let drawn2d = 0, drawn3d = 0, hasBoardAnchors = false
  try {
    const presentation = freestylePresentation(workspace.boardId, workspace.pinMap, doc)
    const diagram = buildBreadboardDiagram(doc, presentation)
    const assembly = freestyleAssembly(doc, workspace.boardId, workspace.pinMap)
    drawn2d = diagram.wires.length
    drawn3d = Object.keys(assembly.wireEnds).length
    hasBoardAnchors = doc.wires.every(wire => [wire.from, wire.to].every(endpoint =>
      endpoint.kind !== 'pin' || !boardParts.has(endpoint.partId)
      || Boolean(presentation.pinAnchors[endpoint.pinId])))
    if (drawn2d < wires) details.push(...diagram.unroutedWires.map(wire => diagram.diagnostics.find(note => diagram.diagnosticWireIds.get(note) === wire.id) ?? `2D: chưa vẽ dây ${wire.id}.`))
    if (drawn3d < wires) details.push(...(assembly.diagnostics ?? []).map(item => '3D: ' + item.message))
  } catch {
    details.push('Không đọc được hình học nguồn. Không dự đoán vị trí chân.')
  }
  const template = templateFor(board.id, workspace.sampleId)
  const profile = doc.parts.find(part => part.type === 'board')?.boardProfile
  const invalidTemplate = template && (!profile || !matchesTemplate(template, workspace.pinMap, profile)
    || (checkExampleCode && (!wires || drawn2d !== wires || drawn3d !== wires)))
  const reason = missing.length ? 'Thiếu chân đã khai báo: ' + missing.map(role => SIGNAL_PIN_LABELS[role]).join(', ') + '.'
    : colliding.size ? 'Các vai trò của mẫu trùng GPIO ' + [...colliding].join(', ') + '.'
    : invalidTemplate ? templateBlocked
    : problems.length ? 'Đầu nối không hợp lệ cho phiên bản board này.'
    : !wires || !hasBoardAnchors ? 'Chưa có ánh xạ chân nguồn đầy đủ cho board này.'
    : undefined
  const canOpen = !reason
  const physicalLayout = wires > 0 && (drawn2d === wires || drawn3d === wires)
  // sketchBoardFor has a historical generic fallback. It is not a board-specific
  // runtime and must never be used as evidence for a newly offered sample.
  const sketch = sketchBoards.find(candidate => candidate.id === workspace.boardId)
  let runReason = reason || (!physicalLayout ? 'Chỉ xem sơ đồ; chưa có đủ hình học dây để chạy mẫu trên bàn lắp.' : undefined)
  if (template && !runReason) {
    runReason = templateLimit
    if (template.sample === 'ultrasonic') details.push(template.source.logicVolts === 5
      ? 'Nguồn 5 V lý tưởng từ board. Không xác nhận ngưỡng điện của module thật.'
      : 'Nguồn 5 V lý tưởng riêng, chung GND. Chia áp ECHO 2,2 kΩ / 3,3 kΩ: 3,0 V danh định, chưa xét dung sai.')
    if (template.sample === 'seg-display') details.push('Chỉ minh họa ba đoạn A, B, C qua ba điện trở 330 Ω.')
    if (board.id.startsWith('arduino-uno-r4-')) details.push('UNO R4: giới hạn 8 mA mỗi chân. Mẫu không kiểm chứng dòng điện thật.')
  }
  runReason ??= freestyleOrdinaryRuntimeIssue(workspace.boardId)
  if (checkExampleCode && !runReason && workspace.language === 'cpp' && sketch) {
    const compiled = compileSketch(workspace.code, sketch)
    if (!compiled.ok) runReason = 'Trình thông dịch mẫu không chạy được code hiện tại.'
  }
  return { wires, drawn2d, drawn3d, canOpen, canRun: !runReason,
    initialView: drawn2d === wires && wires > 0 ? 'breadboard' : drawn3d === wires && wires > 0 ? '3d' : 'schematic',
    reason, runReason, details: [...new Set(details)] }
}

/** Board switching never reinterprets a modified sample against another pin map. */
export function planSampleBoardSwap(current: FreestyleWorkspace, nextBoardId: string):
  { workspace?: FreestyleWorkspace; reason?: string } | undefined {
  if (!current.sampleId || !current.doc.wires.length || !current.boardId || getFreestyleBoard(nextBoardId).id === current.boardId) return
  const shape = (doc: CircuitDocV2) => JSON.stringify({
    breadboards: doc.breadboards, wires: doc.wires,
    parts: doc.parts.map(({ boardProfile: _profile, ...part }) => part),
  })
  const template = templateFor(current.boardId, current.sampleId)
  const original = template ? prepareFreestyleSample(current.boardId, current.sampleId).workspace
    : buildSampleCircuit(current.sampleId, current.boardId)
  if (!original || (template && JSON.stringify(current.doc.parts.find(part => part.type === 'board')?.boardProfile)
      !== JSON.stringify(original.doc.parts.find(part => part.type === 'board')?.boardProfile))
      || SIGNAL_PINS.some(role => current.pinMap[role] !== original.pinMap[role])
      || current.code !== sampleCode(current.sampleId, current.boardId, current.language, current.pinMap)
      || current.wireLayout || current.wireContactFaces || shape(current.doc) !== shape(original.doc)) {
    return { reason: 'Mạch mẫu đã chỉnh sửa. Lưu bản nháp rồi mở bàn trống để đổi board; mạch đang mở được giữ nguyên.' }
  }
  const next = prepareFreestyleSample(getFreestyleBoard(nextBoardId).id, current.sampleId)
  return next.support.canOpen && next.workspace ? { workspace: next.workspace }
    : { reason: `Không đổi board cho mạch mẫu này: ${next.support.reason} Lưu bản nháp rồi mở bàn trống để đổi board.` }
}

export function prepareFreestyleSample(boardId: string, id: FreestyleSampleId): { workspace?: FreestyleWorkspace; support: SampleCompatibility } {
  const board = getFreestyleBoard(boardId)
  if (!boardId || board.id !== boardId) return { support: denied('Chọn board trước khi dựng mạch mẫu.') }
  if (board.inspectionOnly) return { support: denied(board.limitation) }
  try {
    const workspace = freshFreestyleSampleWorkspace(boardId, id)
    return { workspace, support: inspectFreestyleSample(workspace, workspace.doc, true) }
  } catch (error) {
    if (error instanceof Error && error.message === templateBlocked) return { support: denied(templateBlocked) }
    return { support: denied('Không tạo được mạch mẫu cho cấu hình này; mạch đang mở được giữ nguyên.') }
  }
}
