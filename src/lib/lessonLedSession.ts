import { validateCircuitDoc, type CircuitDocV2 } from './circuitDocV2'
import { V4_WORKSPACE_KEY, V5_WORKSPACE_KEY, readWorkspace, saveWorkspaceV5, type CircuitWorkspaceV5 } from './circuitStorageV5'
import { getBrowserStorage, isVolatileStorage } from './workspaceStorage'

type EditableState = { circuit: CircuitDocV2; code: string; codeMode: 'blocks' | 'cpp' }
const storage = () => getBrowserStorage('sessionStorage')
const lessonKey = (exercise: boolean) => 'machmo-led-lesson-session-v1-' + (exercise ? 'ground' : 'sample')
const valid = (value: unknown): value is EditableState => {
  if (!value || typeof value !== 'object') return false
  const data = value as EditableState
  return (data.codeMode === 'blocks' || data.codeMode === 'cpp') && typeof data.code === 'string'
    && data.code.length <= 50_000 && data.circuit?.lessonId === 'blink'
    && !validateCircuitDoc(data.circuit).some(item => item.severity === 'error')
}
export function restoreLedLesson(exercise: boolean) {
  try {
    const previous = JSON.parse(storage().getItem(lessonKey(exercise)) ?? 'null')
    return valid(previous) ? previous : undefined
  } catch { return undefined }
}
export function rememberLedLesson(exercise: boolean, draft: EditableState): boolean {
  try {
    if (!valid(draft)) return false
    const store = storage()
    store.setItem(lessonKey(exercise), JSON.stringify(draft))
    return !isVolatileStorage(store)
  } catch { return false }
}

export const isLedHandoffId = (value: string | null): value is string => value !== null && /^[a-f0-9]{32}$/.test(value)
export const ledHandoffScope = (id: string) => 'machmo-guided-led-handoff-v1-' + id
export function resolveLedHandoff(id: string) {
  if (!isLedHandoffId(id)) return undefined
  try {
    const state = readWorkspace({ getItem: key => key === V5_WORKSPACE_KEY ? storage().getItem(ledHandoffScope(id)) : null })
    return state.status === 'v5' && state.value.boardId === 'esp32-devkit' && state.value.lessonId === 'blink' && state.value.circuit.lessonId === 'blink'
      ? state.value
      : undefined
  } catch { return undefined }
}
function envelope(circuit: CircuitDocV2, code: string, projectName?: string): CircuitWorkspaceV5 {
  return {
    schemaVersion: 5, circuit, boardId: 'esp32-devkit', lessonId: 'blink',
    workspaceFields: { code, codeMode: 'cpp', ...(projectName ? { projectName } : {}) },
    layout: Object.fromEntries(circuit.parts.map((part, index) => [part.id, { x: 20 + (index % 4) * 95, y: 20 + Math.floor(index / 4) * 95 }])),
    source: { key: V4_WORKSPACE_KEY, schemaVersion: 4 }, updatedAt: Date.now(),
  }
}

/** Initialize an isolated existing builder v5 workspace; never overwrite another draft or create a library item. */
export function createLedHandoff(circuit: CircuitDocV2, code: string): { id: string } | { reason: string } {
  try {
    const store = storage()
    if (isVolatileStorage(store)) return { reason: 'Bộ nhớ phiên không khả dụng. Mạch hiện tại vẫn ở trong bài.' }
    if (!valid({ circuit, code, codeMode: 'cpp' })) return { reason: 'Phòng theo bài chưa đọc được mạch này. Bản gốc không thay đổi.' }
    const id = crypto.randomUUID().replaceAll('-', '')
    const key = ledHandoffScope(id)
    if (store.getItem(key) !== null) return { reason: 'Không tạo được phiên riêng; hãy thử lại.' }
    const result = saveWorkspaceV5({ setItem: (name, value) => {
      if (name !== V5_WORKSPACE_KEY) throw new Error('invalid v5 destination')
      store.setItem(key, value)
    } }, envelope(circuit, code))
    return result.status === 'saved' ? { id } : { reason: result.reason }
  } catch { return { reason: 'Không thể mở phiên riêng. Mạch và code hiện tại vẫn ở trong bài.' } }
}
const ledProjectPrefix = 'machmo-led-project-v1-'
export type SavedLedProject = { id: string; name: string; savedAt: number; circuit: CircuitDocV2; code: string; workspace: CircuitWorkspaceV5 }

/** Separate from legacy project records, because a v4 project cannot preserve these breadboard holes. */
export function saveLedProject(name: string, circuit: CircuitDocV2, code: string): { id: string } | { reason: string } {
  try {
    const title = name.trim()
    if (!title || title.length > 80) return { reason: 'Nhập tên dự án từ 1 đến 80 ký tự.' }
    const store = getBrowserStorage('localStorage')
    if (isVolatileStorage(store)) return { reason: 'Không truy cập được bộ nhớ dự án. Phiên hiện tại không bị thay đổi.' }
    const stored = Array.from({ length: store.length }, (_, i) => store.key(i)).filter(key => key?.startsWith(ledProjectPrefix)).length
    if (stored >= 30) return { reason: 'Đã có 30 bản chụp LED trên thiết bị này. Phiên hiện tại không bị ghi đè.' }
    if (!valid({ circuit, code, codeMode: 'cpp' })) return { reason: 'Dữ liệu mạch hoặc code chưa hợp lệ để lưu. Phiên hiện tại không bị thay đổi.' }
    const id = crypto.randomUUID().replaceAll('-', '')
    const key = ledProjectPrefix + id
    if (store.getItem(key) !== null) return { reason: 'Không tạo được bản sao mới. Hãy thử lại.' }
    const saved = saveWorkspaceV5({ setItem: (slot, data) => {
      if (slot !== V5_WORKSPACE_KEY) throw new Error('invalid project slot')
      store.setItem(key, data)
    } }, envelope(circuit, code, title))
    return saved.status === 'saved' ? { id } : { reason: saved.reason }
  } catch { return { reason: 'Không còn đủ bộ nhớ để lưu. Phiên hiện tại không bị thay đổi.' } }
}
export function listLedProjects(): SavedLedProject[] {
  try {
    const store = getBrowserStorage('localStorage')
    return Array.from({ length: store.length }, (_, index) => store.key(index)).flatMap(key => {
      if (!key?.startsWith(ledProjectPrefix)) return []
      const id = key.slice(ledProjectPrefix.length)
      if (!isLedHandoffId(id)) return []
      try {
        const saved = readWorkspace({ getItem: name => name === V5_WORKSPACE_KEY ? store.getItem(key) : null })
        if (saved.status !== 'v5' || saved.value.boardId !== 'esp32-devkit' || saved.value.lessonId !== 'blink') return []
        const { workspaceFields: { projectName, code }, circuit, updatedAt } = saved.value
        return typeof projectName === 'string' && projectName.trim() !== '' && projectName.length <= 80
          && typeof code === 'string' && code.length <= 50_000 && circuit.lessonId === 'blink'
          ? [{ id, name: projectName, circuit, code, savedAt: updatedAt, workspace: saved.value }] : []
      } catch { return [] }
    }).sort((a, b) => b.savedAt - a.savedAt)
  } catch { return [] }
}
