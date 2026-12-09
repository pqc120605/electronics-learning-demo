import { arduinoTestPads, arduinoTestPadTarget, testPadScopeForBoard } from '../arduinoTestPadSurfacesR38'
import { withBoardPinProfile } from '../boardCircuitPins'
import { parseFreestyleWorkspace, type FreestyleWorkspace } from './freestyleCircuit'
import { archiveFreestyle } from './freestyleDrafts'
import { freestylePresentation } from './freestylePresentation'
import { projectFileLimit } from './freestyleTransfer'

type BoardDraftStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
type Preview = {
  workspace?: FreestyleWorkspace
  snapshot?: string
  expectedSavedRaw?: string | null
  error?: string
}

export function previewArduinoTestPads(current: FreestyleWorkspace, expectedSavedRaw: string | null): Preview {
  const snapshot = JSON.stringify(current)
  const original = snapshot.length <= projectFileLimit ? parseFreestyleWorkspace(snapshot) : null
  const board = original?.doc.parts.find(part => part.type === 'board')
  const target = original && arduinoTestPadTarget(original.boardId)
  const revision = target?.revision ?? 'R38/R39'
  if (!original || !board || !target
    || original.doc.parts.filter(part => part.type === 'board').length !== 1
    || arduinoTestPads(original.boardId, board.boardProfile).length) {
    return { error: `Bản nháp này chưa đủ dữ liệu để tạo bản sao ${revision} hoặc đã dùng ${revision}.` }
  }
  const anchors = freestylePresentation(original.boardId, original.pinMap, original.doc).pinAnchors
  const doc = withBoardPinProfile(original.doc, original.boardId, anchors, { ...board.boardProfile, ...testPadScopeForBoard(original.boardId) })
  const workspace = { ...original, doc, identity: { id: crypto.randomUUID(), revision: 1 }, updatedAt: new Date().toISOString() }
  if (doc === original.doc || !parseFreestyleWorkspace(JSON.stringify(workspace))) {
    return { error: `Chưa xác minh được bản sao ${revision}. Bản gốc vẫn được giữ nguyên.` }
  }
  return { workspace, snapshot, expectedSavedRaw }
}

export function saveArduinoTestPadCopy(storage: BoardDraftStorage, key: string, preview: Preview, current: FreestyleWorkspace) {
  const { workspace, snapshot, expectedSavedRaw } = preview
  const revision = arduinoTestPadTarget(current.boardId)?.revision ?? 'R38/R39'
  if (!workspace || !snapshot || expectedSavedRaw === undefined || JSON.stringify(current) !== snapshot) {
    return { error: `Bản nháp đã thay đổi. Hãy mở lại phần xem trước ${revision}.` }
  }
  const raw = JSON.stringify(workspace)
  if (!parseFreestyleWorkspace(raw)) return { error: 'Bản sao ' + revision + ' chưa hợp lệ.' }
  const stored = expectedSavedRaw === null ? null : parseFreestyleWorkspace(expectedSavedRaw)
  const copySource = stored && JSON.stringify(stored) === JSON.stringify(parseFreestyleWorkspace(snapshot))
    ? expectedSavedRaw! : snapshot
  let wrote = false
  try {
    if (storage.getItem(key) !== expectedSavedRaw) return { error: `Bản nháp đã thay đổi ở tab khác. Chưa ghi bản sao ${revision}.` }
    const archive = archiveFreestyle(storage, copySource)
    if (!archive.ok) return { error: `Chưa sao lưu được bản gốc. Chưa ghi bản sao ${revision}.` }
    if (expectedSavedRaw !== null && expectedSavedRaw !== copySource && !archiveFreestyle(storage, expectedSavedRaw).ok) {
      return { error: `Chưa sao lưu được bản đang lưu trên trình duyệt. Chưa ghi bản sao ${revision}.` }
    }
    if (storage.getItem(key) !== expectedSavedRaw) return { error: `Bản nháp đã thay đổi trong lúc sao lưu. Chưa ghi bản sao ${revision}.` }
    wrote = true
    storage.setItem(key, raw)
    if (storage.getItem(key) !== raw) throw Error(`Không đọc lại được bản sao ${revision}`)
    return { workspace, raw, archiveKey: archive.key }
  } catch {
    try {
      if (wrote && storage.getItem(key) === raw) {
        if (expectedSavedRaw === null) storage.removeItem(key)
        else storage.setItem(key, expectedSavedRaw)
      }
    } catch { /* Keep the separate recovery archive. */ }
    return { error: `Chưa xác minh được bản sao ${revision} trên trình duyệt. Kiểm tra bản gốc trong Bản nháp.` }
  }
}
