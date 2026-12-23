import { builderLessons, getLessonBoardSupport, type BuilderLessonId } from '../data/builderLessons'
import { simulationTargets } from '../data/simulationTargets'
import { analogBlockOrder, type AnalogBlockId } from '../components/lesson/AnalogBlockWorkspace'
import { inputBranchBlockOrder, type InputBranchBlockId } from '../components/lesson/InputBranchBlockWorkspace'
import { circuitEndpointId, validateCircuitDoc, type CircuitDocV2 } from './circuitDocV2'
import { V4_WORKSPACE_KEY, type CircuitWorkspaceV5 } from './circuitStorageV5'
import { lessonBoardPresentation } from './lessonBoardPresentation'
import { guidedEsp32PinView, guidedEsp32PinWireIssue } from './guidedEsp32V5Pins'
import { guidedV5BoardView } from './guidedV5BoardView'
import type { LedProgramIr } from './lessonProgramIr'
import { PROJECT_IMPORT_MAX_BYTES } from './projectLimits'
import { getBrowserStorage, isVolatileStorage } from './workspaceStorage'

export const PROJECT_V5_FORMAT = 'mach-mo-project-v5'
export const PROJECT_V5_VERSION = 1
const LIBRARY_PREFIX = 'machmo-project-v5-v1-'
const SESSION_PREFIX = 'machmo-project-v5-copy-v1-'
const MAX_CODE = 200_000
const safeKey = (key: string) => !['__proto__', 'prototype', 'constructor'].includes(key)
const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value)
const shape = (value: unknown, ...keys: string[]): value is Record<string, unknown> =>
  record(value) && Object.keys(value).every(key => keys.includes(key))
const bounded = (value: unknown, max: number): value is string => typeof value === 'string' && value.length <= max
const id = (value: unknown): value is string => bounded(value, 120) && /^[a-z0-9][a-z0-9_.-]*$/i.test(value) && safeKey(value)
const identity = (value: string | null): value is string => value !== null && /^[a-f0-9]{32}$/.test(value)
const finite = (value: unknown, min: number, max: number): value is number => typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max
const integer = (value: unknown, min: number, max: number) => finite(value, min, max) && Number.isInteger(value)
const optional = (value: unknown, validate: (item: unknown) => boolean) => value === undefined || validate(value)
const mode = (value: unknown): value is CodeMode => value === 'cpp' || value === 'blocks'
type CodeMode = 'blocks' | 'cpp'
export type ProjectV5State = {
  code: string; codeMode: CodeMode; blockProgram?: LedProgramIr
  analogCppDraft?: string; analogMode?: CodeMode; analogThreshold?: number; analogBlockOrder?: AnalogBlockId[]
  branch?: { code: string; mode: CodeMode; order: InputBranchBlockId[] }
}
const stateKeys = ['code', 'codeMode', 'blockProgram', 'analogCppDraft', 'analogMode', 'analogThreshold', 'analogBlockOrder', 'branch'] as const
type PortableWorkspace = Omit<CircuitWorkspaceV5, 'workspaceFields'> & { workspaceFields: ProjectV5State }
type PinBinding = { id: string; label: string; anchorMm: readonly number[] }
type ProjectV5Board = { revision: string; usedPins: PinBinding[] }
export type ProjectBundleV5 = { format: typeof PROJECT_V5_FORMAT; version: 1; name: string; board: ProjectV5Board; workspace: PortableWorkspace }
export type SavedProjectV5 = { id: string; bundle: ProjectBundleV5 }
type V5Decode = { status: 'valid'; document: ProjectBundleV5 } | { status: 'unsupported' | 'invalid'; reason: string }
class UnsupportedV5 extends Error {}

function requireShape(condition: unknown, reason: string): asserts condition {
  if (!condition) throw new Error(reason)
}
function projectName(name: unknown): string {
  requireShape(bounded(name, 80) && name.trim() && name === name.trim() && !/[\u0000-\u001f\u007f]/u.test(name), 'Nhập tên dự án từ 1 đến 80 ký tự.')
  return name
}
function permutation(value: unknown, order: readonly string[]) {
  return Array.isArray(value) && value.length === order.length && new Set(value).size === order.length && value.every(item => order.includes(item))
}
function ledProgram(value: unknown, expectedPin: number) {
  return shape(value, 'pin', 'setup', 'loop') && value.pin === expectedPin && Array.isArray(value.setup) && Array.isArray(value.loop)
    && value.setup.length + value.loop.length <= 200 && [...value.setup, ...value.loop].every(action => {
      if (!record(action) || !optional(action.line, line => integer(line, 1, 200_000))) return false
      switch (action.kind) {
        case 'pinMode': return shape(action, 'kind', 'pin', 'line') && action.pin === expectedPin
        case 'write': return shape(action, 'kind', 'pin', 'value', 'line') && action.pin === expectedPin && (action.value === 'HIGH' || action.value === 'LOW')
        case 'delay': return shape(action, 'kind', 'milliseconds', 'line', 'pin') && optional(action.pin, pin => pin === expectedPin) && finite(action.milliseconds, 1, 2_147_483_647)
        default: return false
      }
    })
}
export function readProjectV5Fields(fields: Record<string, unknown>): Partial<ProjectV5State> {
  return Object.fromEntries(stateKeys.flatMap(key => Object.hasOwn(fields, key) && fields[key] !== undefined ? [[key, fields[key]]] : []))
}

function validateState(value: unknown, lesson: BuilderLessonId, pin: number): asserts value is ProjectV5State {
  requireShape(shape(value, ...stateKeys) && bounded(value.code, MAX_CODE) && mode(value.codeMode)
    && optional(value.blockProgram, program => ledProgram(program, pin))
    && (value.codeMode !== 'blocks' || lesson !== 'blink' || value.blockProgram !== undefined)
    && optional(value.analogCppDraft, draft => bounded(draft, MAX_CODE))
    && optional(value.analogMode, mode)
    && optional(value.analogThreshold, threshold => finite(threshold, 0, 100))
    && optional(value.analogBlockOrder, order => permutation(order, analogBlockOrder))
    && optional(value.branch, branch => ['button-led', 'ir-alert'].includes(lesson) && shape(branch, 'code', 'mode', 'order')
      && bounded(branch.code, MAX_CODE) && mode(branch.mode) && permutation(branch.order, inputBranchBlockOrder)), 'Code hoặc thiết lập khối trong tệp V5 không hợp lệ.')
}

function validateCircuitShape(value: unknown): asserts value is CircuitDocV2 {
  requireShape(shape(value, 'schema', 'lessonId', 'guidedInput', 'breadboards', 'parts', 'wires', 'openPins', 'expect') && value.schema === 2
    && optional(value.guidedInput, binding=>shape(binding,'boardId','sha256') && id(binding.boardId) && bounded(binding.sha256,64))
    && Array.isArray(value.parts) && value.parts.length > 0 && value.parts.length <= 100
    && Array.isArray(value.wires) && value.wires.length <= 500
    && Array.isArray(value.breadboards) && value.breadboards.length <= 1
    && value.breadboards.every(bb => shape(bb, 'id', 'spec', 'railSplit') && bb.id === 'bb1' && id(bb.spec) && typeof bb.railSplit === 'boolean')
    && shape(value.expect, 'partCount', 'wireCount', 'netCount', 'steps') && integer(value.expect.partCount, 1, 100)
    && integer(value.expect.wireCount, 0, 500) && integer(value.expect.netCount, 0, 5000)
    && optional(value.expect.steps, steps => Array.isArray(steps) && steps.length <= 100 && steps.every(step => bounded(step, 2000))), 'Cấu trúc mạch hoặc số lượng linh kiện/dây V5 không hợp lệ.')
  requireShape(value.parts.every(part => shape(part, 'id', 'type', 'mount', 'value', 'intentionalShort', 'geometrySource', 'boardProfile')
    && id(part.id) && id(part.type)
    && optional(part.boardProfile, profile => part.type === 'board' && shape(profile, 'version', 'boardId', 'revision', 'aliases')
      && profile.version === 1 && id(profile.boardId) && bounded(profile.revision, 150)
      && record(profile.aliases) && Object.entries(profile.aliases).every(([role, pin]) => id(role) && id(pin)))
    && (shape(part.mount, 'kind', 'lane', 'order') && part.mount.kind === 'bench' && ['left', 'right', 'bottom'].includes(String(part.mount.lane)) && integer(part.mount.order, 0, 1000)
      || shape(part.mount, 'kind', 'board', 'col', 'row', 'rotation') && part.mount.kind === 'breadboard' && part.mount.board === 'bb1'
        && integer(part.mount.col, 1, 200) && integer(part.mount.row, 0, 9) && [0, 90, 180, 270].includes(part.mount.rotation as number))
    && optional(part.value, item => shape(item, 'ohm', 'farad', 'henry', 'amp', 'label')
      && ['ohm', 'farad', 'henry', 'amp'].every(key => optional(item[key], number => finite(number, 0, 1e15)))
      && optional(item.label, label => bounded(label, 1000)))
    && optional(part.intentionalShort, flag => typeof flag === 'boolean')
    && optional(part.geometrySource, source => source === 'cad' || source === 'parametric' || source === 'unknown'))
    && value.parts.filter(part => part.type === 'board').length === 1, 'Linh kiện, vị trí hoặc cấu hình board trong tệp V5 không hợp lệ.')
  const endpoint = (item: unknown) => shape(item, 'kind', 'partId', 'pinId') && item.kind === 'pin' && id(item.partId) && id(item.pinId)
    || shape(item, 'kind', 'holeId') && item.kind === 'hole' && bounded(item.holeId, 64)
  requireShape(value.wires.every(wire => shape(wire, 'id', 'from', 'to', 'role') && id(wire.id)
    && endpoint(wire.from) && endpoint(wire.to)
    && optional(wire.role, role => role === 'power' || role === 'ground' || role === 'signal')), 'Đầu dây hoặc ID dây V5 không hợp lệ.')
  requireShape(optional(value.openPins, pins => Array.isArray(pins) && pins.length <= 2000 && pins.every(pin =>
    shape(pin, 'partId', 'pinId', 'reason') && id(pin.partId) && id(pin.pinId) && bounded(pin.reason, 1000))), 'Danh sách chân bỏ trống V5 không hợp lệ.')
}

/** Pin binding is read from the actual lesson presentation. It never invents a fallback pin. */
function currentBoard(workspace: PortableWorkspace): ProjectV5Board {
  const lesson = builderLessons.find(item => item.id === workspace.lessonId)
  const target = simulationTargets.find(item => item.boardId === workspace.boardId)
  if (!lesson || !target || !getLessonBoardSupport(target, lesson.id).supported) throw new UnsupportedV5('Board hoặc bài học V5 chưa tương thích với phiên bản này.')
  validateState(workspace.workspaceFields, lesson.id, target.codePin)
  if (workspace.circuit.guidedInput && workspace.circuit.guidedInput.boardId!==workspace.boardId) throw new UnsupportedV5('Ánh xạ nút nhấn STM32 không khớp board.')
  const lessonPresentation = lessonBoardPresentation(target, lesson.id)
  const boardPart = workspace.circuit.parts.find(part => part.type === 'board')!
  const guided = guidedV5BoardView(workspace.circuit, workspace.boardId)
  const physical = boardPart.boardProfile && (guidedEsp32PinView(workspace.circuit,lessonPresentation) ?? guided)
  if (boardPart.boardProfile && (!physical || boardPart.boardProfile.boardId!==workspace.boardId || guided?.readonlyReason))
    throw new UnsupportedV5('Cấu hình chân vật lý không khớp board/bài hoặc có đầu dây chưa xác nhận.')
  // Previously exported V5 files without source metadata keep the original pin fingerprint.
  const useLegacy = workspace.circuit.wires.every(w=>[w.from,w.to].every(end=>end.kind!=='pin' || end.partId!==boardPart.id || lessonPresentation.pinAnchors[end.pinId]))
  const presentation = physical?.presentation ?? (useLegacy ? lessonPresentation : guided?.readonlyReason ? undefined : guided?.presentation) ?? lessonPresentation
  requireShape(presentation.revision && presentation.id === target.boardId, 'Không có revision board để xác nhận.')
  const pins = new Set<string>()
  for (const { id: wireId, from, to } of workspace.circuit.wires) {
    const issue = physical && guidedEsp32PinWireIssue(physical, from, to, wireId)
    requireShape(!issue, issue || 'Dây V5 sai cấu hình chân board.')
    requireShape(circuitEndpointId(from) !== circuitEndpointId(to), 'Dây V5 không được tự nối cùng một đầu.')
    for (const end of [from, to]) if (end.kind === 'pin' && end.partId === boardPart.id) pins.add(end.pinId)
  }
  const usedPins = [...pins].sort().map(id => {
    const label = Object.hasOwn(presentation.pinLabels, id) ? presentation.pinLabels[id] : undefined
    const anchor = Object.hasOwn(presentation.pinAnchors, id) ? presentation.pinAnchors[id] : undefined
    if (!label || !anchor || anchor.length !== 3 || !anchor.every(Number.isFinite)) throw new UnsupportedV5('Một đầu nối board V5 thiếu vị trí chân trong revision đang dùng.')
    return { id, label, anchorMm: [...anchor] }
  })
  return { revision: presentation.revision, usedPins }
}
function validateWorkspace(value: unknown): asserts value is PortableWorkspace {
  requireShape(shape(value, 'schemaVersion', 'circuit', 'layout', 'boardId', 'lessonId', 'workspaceFields', 'source', 'updatedAt')
    && value.schemaVersion === 5 && id(value.boardId) && id(value.lessonId)
    && integer(value.updatedAt, 0, 8.64e15)
    && shape(value.source, 'key', 'schemaVersion') && value.source.key === V4_WORKSPACE_KEY && value.source.schemaVersion === 4, 'Dữ liệu nguồn của workspace V5 không hợp lệ.')
  validateCircuitShape(value.circuit)
  requireShape(value.lessonId === value.circuit.lessonId, 'Bài học trong workspace và mạch V5 không khớp.')
  const invalid = validateCircuitDoc(value.circuit).find(issue => issue.severity === 'error')
  if (invalid) throw new Error(invalid.message)
  const partIds = new Set(value.circuit.parts.map(part => part.id))
  requireShape(record(value.layout) && Object.entries(value.layout).every(([key, position]) => partIds.has(key)
    && shape(position, 'x', 'y') && finite(position.x, -1e6, 1e6) && finite(position.y, -1e6, 1e6)), 'Tọa độ linh kiện trong tệp V5 không hợp lệ.')
}
function validateBoard(value: unknown, expected: ProjectV5Board) {
  if (!shape(value, 'revision', 'usedPins') || value.revision !== expected.revision || !Array.isArray(value.usedPins)
    || value.usedPins.length !== expected.usedPins.length || !value.usedPins.every((pin, index) => {
      const same = expected.usedPins[index]
      return shape(pin, 'id', 'label', 'anchorMm') && pin.id === same.id && pin.label === same.label
        && Array.isArray(pin.anchorMm) && pin.anchorMm.length === 3 && pin.anchorMm.every((coordinate, axis) => coordinate === same.anchorMm[axis])
    })) throw new UnsupportedV5('Revision hoặc các chân đã nối không khớp board của phiên bản này. Bản gốc không bị thay đổi.')
}

/** Scan already valid JSON; an object key cannot be repeated (including escaped spellings). */
function rejectDuplicateKeys(text: string) {
  const stack: ({ keys: Set<string> } | null)[] = []
  const tokens = /"(?:[^"\\]|\\[\s\S])*"|[\[\]{}:]/g
  let token: RegExpExecArray | null
  let possibleKey: string | undefined
  while ((token = tokens.exec(text))) {
    const char = token[0][0]
    if (char === '{' || char === '[') {
      stack.push(char === '{' ? { keys: new Set() } : null)
      requireShape(stack.length <= 24, 'Tệp V5 có dữ liệu lồng quá sâu.')
    } else if (char === '}' || char === ']') stack.pop()
    else if (char === ':' && possibleKey) {
      const map = stack.at(-1)
      if (map) {
        const key: string = JSON.parse(possibleKey)
        requireShape(safeKey(key) && !map.keys.has(key), 'Tệp V5 chứa khóa trùng hoặc không được phép.')
        map.keys.add(key)
      }
    }
    possibleKey = char === '"' ? token[0] : undefined
  }
}

export function makeProjectBundleV5(name: string, input: CircuitWorkspaceV5): ProjectBundleV5 {
  const workspace = structuredClone({ ...input, workspaceFields: readProjectV5Fields(input.workspaceFields) })
  validateWorkspace(workspace)
  const board = currentBoard(workspace)
  return { format: PROJECT_V5_FORMAT, version: PROJECT_V5_VERSION, name: projectName(name.trim()), board, workspace }
}

export function decodeProjectV5(text: string): V5Decode | undefined {
  if (text.length > PROJECT_IMPORT_MAX_BYTES || new TextEncoder().encode(text).byteLength > PROJECT_IMPORT_MAX_BYTES) return { status: 'invalid', reason: 'Tệp project vượt giới hạn 5 MiB.' }
  try {
    const value: unknown = JSON.parse(text)
    if (!record(value) || value.format !== PROJECT_V5_FORMAT) return
    rejectDuplicateKeys(text)
    if (value.version !== PROJECT_V5_VERSION) throw new UnsupportedV5('Phiên bản tệp V5 chưa được hỗ trợ.')
    requireShape(shape(value, 'format', 'version', 'name', 'board', 'workspace'), 'Tệp V5 có trường không được hỗ trợ.')
    projectName(value.name)
    if (record(value.workspace) && value.workspace.schemaVersion !== 5) throw new UnsupportedV5('Tệp không chứa workspace đúng phiên bản V5.')
    validateWorkspace(value.workspace)
    validateBoard(value.board, currentBoard(value.workspace))
    return { status: 'valid', document: value as unknown as ProjectBundleV5 }
  } catch (error) {
    return { status: error instanceof UnsupportedV5 ? 'unsupported' : 'invalid', reason: error instanceof SyntaxError ? 'Tệp không chứa JSON hợp lệ.' : error instanceof Error ? error.message : 'Tệp V5 không hợp lệ.' }
  }
}

export function writeProjectV5File(bundle: ProjectBundleV5) {
  const raw = JSON.stringify(bundle, null, 2)
  const checked = decodeProjectV5(raw)
  if (checked?.status !== 'valid') throw new Error(checked?.reason ?? 'Không thể xuất tệp V5.')
  const name = bundle.name.replace(/[^\p{L}\p{N}-]+/gu, '-').replace(/^-+|-+$/g, '').toLowerCase() || 'mach-mo'
  return { raw, fileName: name + '.machmo-v5.json' }
}
export function downloadProjectV5(bundle: ProjectBundleV5) {
  const { raw, fileName } = writeProjectV5File(bundle)
  const url = URL.createObjectURL(new Blob([raw], { type: 'application/json;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url; link.download = fileName; link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

const library = () => getBrowserStorage('localStorage')
const sessions = () => getBrowserStorage('sessionStorage')

export function listSavedProjectsV5(storage = library()): SavedProjectV5[] {
  try {
    return Array.from({ length: storage.length }, (_, index) => storage.key(index)).flatMap(key => {
      if (!key?.startsWith(LIBRARY_PREFIX)) return []
      const id = key.slice(LIBRARY_PREFIX.length)
      if (!identity(id)) return []
      const decoded = decodeProjectV5(storage.getItem(key) ?? '')
      return decoded?.status === 'valid' ? [{ id, bundle: decoded.document }] : []
    }).sort((a, b) => b.bundle.workspace.updatedAt - a.bundle.workspace.updatedAt)
  } catch { return [] }
}

function readSavedProjectV5(id: string, storage: Storage): ProjectBundleV5 {
  const input = identity(id) ? storage.getItem(LIBRARY_PREFIX + id) : null
  const decoded = input === null ? undefined : decodeProjectV5(input)
  if (decoded?.status !== 'valid') throw new Error('Không tìm thấy bản V5 có thể đọc. Các mục khác vẫn được giữ nguyên.')
  return decoded.document
}

export function saveProjectV5Copy(name: string, bundle: ProjectBundleV5, storage = library()): SavedProjectV5 {
  if (isVolatileStorage(storage)) throw new Error('Bộ nhớ dự án đang bị chặn. Chưa có bản nào bị thay đổi.')
  const title = projectName(name.trim())
  const data = { ...bundle, name: title }
  const { raw } = writeProjectV5File(data) // Validate completely before writing any state.
  const keys = Array.from({ length: storage.length }, (_, index) => storage.key(index))
  if (keys.filter(key => key?.startsWith(LIBRARY_PREFIX)).length >= 30) throw new Error('Đã có 30 bản V5 trên thiết bị. Hãy xuất và xóa bản cũ trước.')
  const id = crypto.randomUUID().replaceAll('-', '')
  const key = LIBRARY_PREFIX + id
  if (storage.getItem(key) !== null) throw new Error('Không tạo được ID bản riêng. Hãy thử lại.')
  try { storage.setItem(key, raw) }
  catch { throw new Error('Không đủ bộ nhớ để lưu bản V5. Bản đang mở không đổi.') }
  return { id, bundle: data }
}

export function renameProjectV5(id: string, name: string, storage = library()) {
  if (isVolatileStorage(storage)) throw new Error('Bộ nhớ dự án đang bị chặn.')
  const data = { ...readSavedProjectV5(id, storage), name: projectName(name.trim()) }
  const { raw } = writeProjectV5File(data)
  storage.setItem(LIBRARY_PREFIX + id, raw)
}
export function removeProjectV5(id: string, storage = library()) {
  if (isVolatileStorage(storage)) throw new Error('Bộ nhớ dự án đang bị chặn.')
  readSavedProjectV5(id, storage)
  storage.removeItem(LIBRARY_PREFIX + id)
}

/** A read from a snapshot only creates a tab-private independent workspace; it never replaces a draft. */
export function openProjectV5Copy(bundle: ProjectBundleV5, storage = sessions()) {
  const { raw } = writeProjectV5File(bundle)
  const checked = decodeProjectV5(raw)
  if (checked?.status !== 'valid' || isVolatileStorage(storage)) throw new Error('Không thể mở bản sao V5 trong tab này.')
  const id = crypto.randomUUID().replaceAll('-', '')
  const key = SESSION_PREFIX + id
  if (storage.getItem(key) !== null) throw new Error('Không tạo được phiên riêng. Hãy thử lại.')
  const { name, workspace } = checked.document
  const envelope: CircuitWorkspaceV5 = {
    ...workspace, workspaceFields: { ...workspace.workspaceFields, projectName: name },
  }
  try { storage.setItem(key, JSON.stringify(envelope)) }
  catch { throw new Error('Không đủ bộ nhớ để mở bản sao V5 trong tab này.') }
  const params = new URLSearchParams({ lesson: workspace.lessonId, guided: '1', board: workspace.boardId, v5Copy: id })
  return '/build?' + params
}
export function resolveProjectV5Copy(id: string, boardId: string, lessonId: string | null, storage = sessions()): string | undefined {
  if (!identity(id)) return
  const key = SESSION_PREFIX + id
  try {
    const text = storage.getItem(key)
    if (!text || text.length > PROJECT_IMPORT_MAX_BYTES) return
    const envelope = JSON.parse(text) as CircuitWorkspaceV5
    if (envelope.boardId !== boardId || envelope.lessonId !== lessonId) return
    makeProjectBundleV5(String(envelope.workspaceFields.projectName ?? 'Bản sao V5'), envelope)
    return key
  } catch { return undefined }
}
