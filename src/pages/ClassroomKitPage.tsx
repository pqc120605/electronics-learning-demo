import { LabJump } from '../components/LabNavigator'
import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react'
import { Link } from 'react-router-dom'
import { boards } from '../data/boards'
import { componentRegistry } from '../data/componentRegistry'
import { curriculumLessons } from '../data/curriculumSchema'
import type { BuilderLessonId } from '../data/builderLessons'
import { ClassroomOnlinePanel } from '../components/ClassroomOnlinePanel'
import { LearningProgressReportImport } from '../components/learning/LearningProgressReport'
import { selfHostedOAuthEnabled } from '../lib/selfHostedAuth'
import {
  createDefaultClassroomKitBundle,
  getKitInventoryForBundle,
  parseClassroomKitImport,
  parseClassroomKitBundle,
  serializeClassroomKitBundle,
  serializeClassroomKitCsv,
  serializeClassroomKitSharePack,
  previewClassroomKitUpgrade,
  createUpdatedClassroomKitCopy,
  storeUpdatedClassroomKitCopy,
  saveClassroomKitBundle,
  assertClassroomKitPersistedBase,
  ClassroomKitStorageConflict,
  preserveClassroomKitOriginal,
  readClassroomKitOriginals,
  CLASSROOM_KIT_STORAGE_KEY,
  type ClassroomKitBundle,
} from '../lib/classroomKit'
import { LESSON_PRESET_REVISION, LESSON_PRESET_LIMITS } from '../data/lessonPresetRevision'
import { LessonPackEditor } from '../components/learning/LessonPackEditor'
import { resolveSimulationProvider } from '../lib/simulationProviders'
import './ClassroomKitPage.css'

const STORAGE_KEY = CLASSROOM_KIT_STORAGE_KEY
// The label follows what the guided lab can run, not the catalog's publishing state.
const runnableLessons = new Map(boards.map(board => [board.id, curriculumLessons.filter(lesson => resolveSimulationProvider(board.id, lesson.id).available).length]))

function readSavedState() {
  try {
    const source = window.localStorage.getItem(STORAGE_KEY)
    if (source === null) return { bundle: createDefaultClassroomKitBundle(), persistedSource: null, storageRecovery: null }
    let bundle: ClassroomKitBundle
    try {
      bundle = parseClassroomKitBundle(source)
    } catch (error) {
      return {
        bundle: createDefaultClassroomKitBundle(),
        persistedSource: source,
        storageRecovery: {
          raw: source,
          reason: error instanceof Error ? error.message : 'Không đọc được gói đã lưu.',
        },
      }
    }
    return { bundle, persistedSource: source, storageRecovery: null }
  } catch {
    return { bundle: createDefaultClassroomKitBundle(), persistedSource: undefined, storageRecovery: null }
  }
}

const kitParts: Record<string, string> = {
  'classroom-kit-setup-title': 'setup', 'classroom-kit-lessons-title': 'setup', 'lesson-pack-title': 'pack',
  'classroom-kit-inventory-title': 'tools', 'classroom-kit-safety-title': 'safety', 'kit-preset-title': 'version',
}

export function ClassroomKitPage() {
  const [initial] = useState(readSavedState)
  const [bundle, setBundle] = useState(initial.bundle)
  const [stationInput, setStationInput] = useState(String(initial.bundle.stationCount))
  const [stationError, setStationError] = useState('')
  // One part at a time on screen; print styles bring every part back.
  const [part, setPart] = useState('setup')
  const [message, setMessage] = useState('')
  const [componentToAdd, setComponentToAdd] = useState('')
  const [upgradePreview, setUpgradePreview] = useState<ReturnType<typeof previewClassroomKitUpgrade> | null>(null)
  const [upgradeChoice, setUpgradeChoice] = useState('')
  const [originals, setOriginals] = useState<string[]>(() => { try { return readClassroomKitOriginals(window.localStorage) } catch { return [] } })
  const originalRaw = useRef<string | null>(initial.persistedSource ?? null)
  const persistedBase = useRef<string | null | undefined>(initial.persistedSource)
  const conflictRef = useRef<ClassroomKitStorageConflict | null>(null)
  const [storageConflict, setStorageConflict] = useState<ClassroomKitStorageConflict | null>(null)
  const [storageRecovery, setStorageRecovery] = useState<{ raw: string; reason: string } | null>(initial.storageRecovery)
  const fileInput = useRef<HTMLInputElement>(null)
  const inventory = useMemo(
    () => getKitInventoryForBundle(bundle),
    [bundle],
  )
  const safetyNotes = useMemo(() => [...new Set(curriculumLessons.filter(lesson => bundle.lessonIds.includes(lesson.id)).flatMap(lesson => lesson.safetyNotes))], [bundle.lessonIds])
  const usedIds = new Set(inventory.map(row => row.componentId))
  if (inventory.some(row => row.bomKey?.startsWith('resistor:ohm:'))) usedIds.add('resistor')
  const remainingComponents = componentRegistry.filter(item => item.id !== 'board' && !(bundle.schemaVersion === 3 && item.id === 'resistor') && !usedIds.has(item.id))

  useEffect(() => {
    setStationInput(String(bundle.stationCount))
    setStationError('')
  }, [bundle.stationCount])

  function validateStationInput(value = stationInput) {
    const number = Number(value)
    const valid = value.trim() !== '' && Number.isInteger(number) && number >= 1 && number <= 100
    setStationError(valid ? '' : `Nhập số nguyên từ 1 đến 100 trạm. Danh sách vẫn giữ ${bundle.stationCount} trạm cho đến khi nhập hợp lệ.`)
    return valid
  }

  function pauseForStorageConflict(error: ClassroomKitStorageConflict) {
    conflictRef.current = error
    setStorageConflict(error)
    setMessage(error.message)
    // The main key stays untouched. Keep both raw versions available after reload when quota permits.
    try {
      for (const raw of [originalRaw.current, error.expectedSource, error.currentSource]) if (raw !== null) preserveClassroomKitOriginal(window.localStorage, raw)
      setOriginals(readClassroomKitOriginals(window.localStorage))
    } catch { setMessage(`${error.message} Chưa sao lưu được mọi bản gốc; hãy tải các bản nguyên trạng trước khi tải lại.`) }
  }

  useEffect(() => {
    function handleStorage(event: StorageEvent) {
      if (event.key !== STORAGE_KEY && event.key !== null) return
      try { assertClassroomKitPersistedBase(window.localStorage, persistedBase.current) }
      catch (error) { if (error instanceof ClassroomKitStorageConflict) pauseForStorageConflict(error) }
    }
    window.addEventListener('storage', handleStorage)
    return () => window.removeEventListener('storage', handleStorage)
  }, [])

  useEffect(() => {
    if (storageRecovery || conflictRef.current) return
    try {
      assertClassroomKitPersistedBase(window.localStorage, persistedBase.current)
      const serialized = serializeClassroomKitBundle(bundle)
      // Keep the exact bytes of an untouched saved plan, including legacy whitespace.
      if (persistedBase.current !== null && persistedBase.current !== undefined) {
        try { if (serializeClassroomKitBundle(parseClassroomKitBundle(persistedBase.current)) === serialized) return } catch { return }
      }
      persistedBase.current = saveClassroomKitBundle(window.localStorage, bundle, persistedBase.current, originalRaw.current ? [originalRaw.current] : [])
      setOriginals(readClassroomKitOriginals(window.localStorage))
      setMessage('Đã lưu kế hoạch trên thiết bị này.')
    } catch (error) {
      if (error instanceof ClassroomKitStorageConflict) pauseForStorageConflict(error)
      else setMessage('Không lưu được trên thiết bị này. Hãy tải gói JSON để giữ bản sao.')
    }
  }, [bundle, storageRecovery])

  function openStoredVersion() {
    try {
      // Explicit navigation preserves the tab's current candidate before replacing its in-memory state.
      if (originalRaw.current) preserveClassroomKitOriginal(window.localStorage, originalRaw.current)
      preserveClassroomKitOriginal(window.localStorage, serializeClassroomKitBundle(bundle))
      window.location.reload()
    } catch { setMessage('Chưa sao lưu được bản đang mở. Hãy tải gói JSON và các bản nguyên trạng trước khi tải lại.') }
  }

  function replaceRecoveredPlan() {
    if (!storageRecovery || conflictRef.current) return
    try {
      persistedBase.current = saveClassroomKitBundle(window.localStorage, bundle, persistedBase.current, [storageRecovery.raw])
      setOriginals(readClassroomKitOriginals(window.localStorage))
      setStorageRecovery(null)
      setMessage('Đã giữ bản gốc và lưu kế hoạch mới.')
    } catch (error) {
      if (error instanceof ClassroomKitStorageConflict) pauseForStorageConflict(error)
      else setMessage('Chưa lưu được bản sao; giữ nguyên gói cũ.')
    }
  }

  function updateBundle(patch: Partial<ClassroomKitBundle>) {
    setUpgradePreview(null)
    setBundle(current => {
      const next = { ...current, ...patch, ...(current.schemaVersion === 3 ? { planRevision: (current.planRevision ?? 1) + 1 } : {}) }
      if (next.schemaVersion === 1) delete next.variantOverrides
      return next
    })
  }

  function setQuantity(componentId: string, quantity: number) {
    const safeQuantity = Math.max(1, Math.min(9999, Math.round(quantity)))
    updateBundle({ quantityOverrides: { ...bundle.quantityOverrides, [componentId]: safeQuantity } })
  }

  function setVariantQuantity(row: (typeof inventory)[number], quantity: number) {
    if (!row.bomKey || row.value === undefined) return
    const safeQuantity = Math.max(1, Math.min(9999, Math.round(quantity)))
    updateBundle({
      schemaVersion: bundle.schemaVersion === 3 ? 3 : 2,
      variantOverrides: {
        ...bundle.variantOverrides,
        [row.bomKey]: { value: row.value, unit: 'ohm', package: row.package ?? 'unknown', quantity: safeQuantity },
      },
    })
  }

  function exportBundle() {
    if (!validateStationInput()) return
    const blob = new Blob([serializeClassroomKitBundle(bundle)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = `${bundle.title.trim().replace(/[^\p{L}\p{N}-]+/gu, '-').replace(/^-|-$/g, '') || 'mach-mo-kit'}.json`
    anchor.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    setMessage('Đã tải gói kit JSON xuống thiết bị.')
  }

  function exportCsv() {
    if (!validateStationInput()) return
    const csv = serializeClassroomKitCsv(bundle, inventory)
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = `${bundle.title.trim().replace(/[^\p{L}\p{N}-]+/gu, '-').replace(/^-|-$/g, '') || 'mach-mo-kit'}.csv`
    anchor.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    setMessage('Đã tải bảng số lượng CSV xuống thiết bị.')
  }

  function exportSharePack() {
    if (!validateStationInput()) return
    const pack = serializeClassroomKitSharePack(bundle)
    const blob = new Blob([pack], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = `${bundle.title.trim().replace(/[^\p{L}\p{N}-]+/gu, '-').replace(/^-|-$/g, '') || 'mach-mo-classroom-share'}.share.json`
    anchor.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    setMessage('Đã tải gói chia sẻ thủ công gồm bài học, board/revision, năng lực mô phỏng và lưu ý an toàn; không có dữ liệu học sinh.')
  }

  function exportUnparsedSavedBundle() {
    if (!storageRecovery) return
    const blob = new Blob([storageRecovery.raw], { type: 'application/json;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = 'mach-mo-classroom-kit-recovery.json'
    anchor.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    setMessage('Đã tải nguyên văn gói đã lưu để bạn giữ bản sao.')
  }

  async function importBundle(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0]
    event.currentTarget.value = ''
    if (!file) return
    if (file.size > 64 * 1024) {
      setMessage('Tệp vượt giới hạn 64 kB; chưa thay đổi kế hoạch hiện tại.')
      return
    }
    try {
      const raw = await file.text()
      const next = parseClassroomKitImport(raw)
      if (conflictRef.current) { setMessage('Đang có xung đột lưu. Mở bản đang lưu trước khi nhập gói.'); return }
      persistedBase.current = saveClassroomKitBundle(window.localStorage, next, persistedBase.current, [raw, ...(originalRaw.current ? [originalRaw.current] : [])])
      setOriginals(readClassroomKitOriginals(window.localStorage))
      originalRaw.current = raw
      setUpgradePreview(null)
      setStorageRecovery(null)
      setBundle(next)
      setMessage('Đã nhập gói hợp lệ. Dữ liệu chỉ nằm trên thiết bị này.')
    } catch (error) {
      if (error instanceof ClassroomKitStorageConflict) pauseForStorageConflict(error)
      else setMessage(error instanceof Error ? error.message : 'Không đọc được gói kit; kế hoạch hiện tại được giữ nguyên.')
    }
  }

  function exportOriginal(raw: string, index: number) {
    const url = URL.createObjectURL(new Blob([raw], { type: 'application/json;charset=utf-8' }))
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = `mach-mo-kit-original-${index + 1}.json`
    anchor.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  function adoptUpdatedCopy() {
    if (!upgradePreview || conflictRef.current || (upgradePreview.requiresOverrideChoice && !upgradeChoice)) return
    try {
      const next = createUpdatedClassroomKitCopy(bundle, upgradeChoice === 'leave-old' ? { kind: 'leave-old' } : upgradeChoice ? { kind: 'map', bomKey: upgradeChoice } : undefined)
      const raw = originalRaw.current ?? persistedBase.current ?? serializeClassroomKitBundle(bundle)
      // Compare the original captured base before any main-key replacement.
      persistedBase.current = storeUpdatedClassroomKitCopy(window.localStorage, raw, next, persistedBase.current)
      setOriginals(readClassroomKitOriginals(window.localStorage))
      originalRaw.current = null
      setBundle(next)
      setStorageRecovery(null)
      setUpgradePreview(null)
      setMessage('Đã tạo bản cập nhật với identity riêng. Bản gốc vẫn có thể tải xuống bên dưới.')
    } catch (error) {
      if (error instanceof ClassroomKitStorageConflict) pauseForStorageConflict(error)
      else setMessage(`Chưa tạo được bản cập nhật; kế hoạch gốc giữ nguyên. ${error instanceof Error ? error.message : 'Không lưu được bản sao.'}`)
    }
  }

  function addComponent() {
    if (!componentToAdd) return
    const component = componentRegistry.find(item => item.id === componentToAdd)
    if (!component) return
    const defaultQuantity = Math.max(1, getKitInventoryForBundle(bundle).find(row => row.componentId === component.id)?.quantity ?? 1)
    updateBundle({ quantityOverrides: { ...bundle.quantityOverrides, [component.id]: defaultQuantity } })
    setComponentToAdd('')
  }

  function toggleLesson(lessonId: BuilderLessonId, checked: boolean) {
    if (!checked && bundle.lessonIds.length === 1) {
      setMessage('Giữ lại ít nhất một bài để kế hoạch và danh sách kit luôn hợp lệ.')
      return
    }
    const lessonIds = checked
      ? [...bundle.lessonIds, lessonId]
      : bundle.lessonIds.filter(id => id !== lessonId)
    updateBundle({ lessonIds })
  }

  return (
    <div className="classroom-kit-page" data-kit-part={part}>
      <header className="classroom-kit-hero">
        <div>
          <p className="eyebrow">LỚP HỌC · CHUẨN BỊ KIT</p>
          <h1>Lên kế hoạch lớp thực hành</h1>
          {selfHostedOAuthEnabled && <ClassroomOnlinePanel bundle={bundle} />}
          <p className="classroom-kit-intro">Chọn board, bài học và số trạm để có danh sách dụng cụ.</p>
        </div>
        <p className="lab-kit-count" aria-live="polite"><strong>{bundle.stationCount} trạm</strong> · {bundle.lessonIds.length} bài · {inventory.length} loại dụng cụ</p>
        <LabJump title="Chuẩn bị lớp" current={Object.keys(kitParts).find(id => kitParts[id] === part)} onSelect={id => { if (kitParts[id]) setPart(kitParts[id]) }} items={[
          ['classroom-kit-setup-title','Thiết lập'], ['classroom-kit-lessons-title','Chọn bài'], ['lesson-pack-title','Gói bài học'],
          ['classroom-kit-inventory-title','Dụng cụ'], ['classroom-kit-safety-title','An toàn'],
          ['lab-kit-file','In, nhập và xuất'], ['kit-preset-title','Phiên bản'],
        ]} />
      </header>

      <p className="classroom-kit-status" role="status" aria-live="polite">{message || (storageRecovery ? 'Kế hoạch đang mở chưa được lưu; gói cũ được giữ nguyên.' : 'Kế hoạch kit được lưu trong trình duyệt này. Mục lớp học trực tuyến tùy chọn cần đăng nhập.')}</p>

      {storageConflict && <section className="classroom-kit-privacy" role="alert" aria-labelledby="kit-storage-conflict-title">
        <span aria-hidden="true">!</span><div>
          <strong id="kit-storage-conflict-title">Xung đột với bản lưu ở tab khác</strong>
          <p>Tự động lưu đã tạm dừng. Bản đang lưu trên thiết bị vẫn nguyên vẹn; bản đang mở và bản gốc của tab này được giữ để xuất. Hủy xem trước không tiếp tục tự động lưu. Mở bản đang lưu để bắt đầu lại trên đúng phiên bản.</p>
          <div className="classroom-kit-actions">
            {storageConflict.currentSource !== null && <button type="button" className="secondary" onClick={() => exportOriginal(storageConflict.currentSource!, 0)}>Tải bản đang lưu nguyên trạng</button>}
            {(originalRaw.current ?? storageConflict.expectedSource) !== null && <button type="button" className="secondary" onClick={() => exportOriginal((originalRaw.current ?? storageConflict.expectedSource)!, 1)}>Tải bản gốc của tab này</button>}
            <button type="button" onClick={openStoredVersion}>Mở bản đang lưu</button>
          </div>
        </div>
      </section>}

      {storageRecovery && <section className="classroom-kit-privacy" role="alert" aria-labelledby="classroom-kit-storage-recovery-title">
        <span aria-hidden="true">!</span>
        <div>
          <strong id="classroom-kit-storage-recovery-title">Gói lớp học đã lưu chưa thể mở</strong>
          <p>{storageRecovery.reason} Dữ liệu gốc vẫn được giữ nguyên; kế hoạch mặc định bên dưới chưa ghi đè lên gói cũ. Tải bản sao nguyên trạng hoặc chủ động thay thế gói đã lưu bằng kế hoạch đang mở.</p>
          <div className="classroom-kit-actions">
            <button type="button" className="secondary" onClick={exportUnparsedSavedBundle}>Tải bản sao nguyên trạng</button>
            <button type="button" onClick={replaceRecoveredPlan}>Thay gói đã lưu bằng kế hoạch mới</button>
          </div>
        </div>
      </section>}

      <div className="classroom-kit-grid" data-part="setup">
        <section className="classroom-kit-card" aria-labelledby="classroom-kit-setup-title">
          <p className="eyebrow">01 · THIẾT LẬP</p>
          <h2 id="classroom-kit-setup-title">Thông tin buổi thực hành</h2>
          <label className="classroom-kit-field">Tên kế hoạch
            <input value={bundle.title} maxLength={100} onChange={event => updateBundle({ title: event.target.value })} onBlur={event => {
              const title = event.currentTarget.value.trim()
              updateBundle({ title: title || 'Bộ thực hành Mạch Mở' })
            }} />
          </label>
          <label className="classroom-kit-field">Board chính
            <select value={bundle.boardId} onChange={event => updateBundle({ boardId: event.target.value })}>
              {boards.map(board => <option key={board.id} value={board.id}>{board.name} · {runnableLessons.get(board.id) ? `chạy được ${runnableLessons.get(board.id)} bài` : 'chỉ tham khảo'}</option>)}
            </select>
          </label>
          <label className="classroom-kit-field">Số trạm thực hành
            <input type="number" min={1} max={100} step={1} value={stationInput} aria-invalid={Boolean(stationError)} aria-describedby="kit-station-help kit-station-error" onBlur={() => validateStationInput()} onChange={event => {
              const value = event.currentTarget.value
              setStationInput(value)
              if (validateStationInput(value)) updateBundle({ stationCount: Number(value) })
            }} />
            <small id="kit-station-help">Từ 1 đến 100 trạm. Số lượng đề xuất tính cho cấu hình lớn nhất của một bài tại mỗi trạm.</small>
            <span id="kit-station-error" role={stationError ? 'alert' : undefined}>{stationError}</span>
          </label>
          <label className="classroom-kit-field">Quyền chia sẻ cấu hình do bạn tạo
            <select value={bundle.configurationLicense} onChange={event => updateBundle({ configurationLicense: event.target.value as ClassroomKitBundle['configurationLicense'] })}>
              <option value="private">Giữ riêng tư</option>
              <option value="CC-BY-SA-4.0">CC BY-SA 4.0 · cho phép chia sẻ lại có ghi công</option>
            </select>
            <small>Lựa chọn này chỉ áp dụng cho file cấu hình xuất ra, không đổi giấy phép của model, ảnh hay nội dung bài học.</small>
          </label>
        </section>

        <section className="classroom-kit-card" aria-labelledby="classroom-kit-lessons-title">
          <p className="eyebrow">02 · NỘI DUNG</p>
          <h2 id="classroom-kit-lessons-title">Chọn bài cho lớp</h2>
          <fieldset className="classroom-kit-lessons">
            <legend>Bài học cần chuẩn bị</legend>
            {curriculumLessons.map(lesson => <label className="classroom-kit-lesson" key={lesson.id}>
              <input type="checkbox" checked={bundle.lessonIds.includes(lesson.id)} onChange={event => toggleLesson(lesson.id, event.currentTarget.checked)} />
              <span><strong>{lesson.title}</strong><small>{lesson.durationMinutes} phút · {lesson.level}</small></span>
            </label>)}
          </fieldset>
        </section>
      </div>

      <div data-part="pack"><LessonPackEditor boardId={bundle.boardId} /></div>

      <section data-part="version" className="classroom-kit-card classroom-kit-preset" aria-labelledby="kit-preset-title">
        <h2 id="kit-preset-title">Revision điện trở bài học</h2>
        <p>{bundle.schemaVersion === 3 ? bundle.presetRevision : 'Legacy v1/v2 · giữ nguyên trị số chưa rõ và các override cũ'}</p>
        {bundle.schemaVersion === 3 && <p className="classroom-kit-hash">SHA-256: {bundle.configurationSHA256}<br />Kế hoạch: {bundle.planId} · revision {bundle.planRevision}</p>}
        <p>{LESSON_PRESET_LIMITS}</p>
        <p>Lưu trong trình duyệt chịu giới hạn dung lượng và chính sách xóa dữ liệu; chưa phải lưu trữ đám mây bền vững. Hãy xuất tệp để giữ bản sao.</p>
        {bundle.schemaVersion !== 3 && <div className="classroom-kit-actions"><button type="button" onClick={() => { setUpgradePreview(previewClassroomKitUpgrade(bundle)); setUpgradeChoice('') }}>Xem trước bản cập nhật</button></div>}
        {upgradePreview && <section className="classroom-kit-upgrade" role="group" aria-labelledby="kit-upgrade-title">
          <h3 id="kit-upgrade-title">Tạo bản sao theo {LESSON_PRESET_REVISION}</h3>
          <p>Bản gốc và các override vẫn được giữ riêng. Bảng so sánh hiển thị số lượng tổng trước khi gán override.</p>
          <div className="classroom-kit-table-wrap"><table>
            <caption>So sánh trị số và số lượng trước / sau</caption>
            <thead><tr><th>Linh kiện / trị số</th><th>Trước</th><th>Sau</th></tr></thead>
            <tbody>{[...new Set([...upgradePreview.before, ...upgradePreview.after].map(row => row.componentId))].map(id => {
              const before = upgradePreview.before.find(row => row.componentId === id)
              const after = upgradePreview.after.find(row => row.componentId === id)
              return <tr key={id}><th>{after?.label ?? before?.label}<small>{id}</small></th><td>{before?.quantity ?? 0}</td><td>{after?.quantity ?? 0}</td></tr>
            })}</tbody>
          </table></div>
          {upgradePreview.requiresOverrideChoice && <label className="classroom-kit-field">Override họ điện trở cũ: {upgradePreview.legacyQuantity} · cần quyết định rõ
            <select aria-label="Xử lý override điện trở cũ" value={upgradeChoice} onChange={event => setUpgradeChoice(event.target.value)}>
              <option value="">Chọn cách xử lý override chưa ánh xạ</option>
              <option value="leave-old">Để override ở bản gốc; bản sao dùng mặc định</option>
              {upgradePreview.after.filter(row => row.bomKey).map(row => <option key={row.bomKey} value={row.bomKey}>Gán riêng cho {row.label}{bundle.variantOverrides?.[row.bomKey!] ? ` (thay override ${bundle.variantOverrides[row.bomKey!].quantity} trong bản sao)` : ''}</option>)}
            </select>
          </label>}
          <div className="classroom-kit-actions">
            <button type="button" disabled={Boolean(storageConflict) || (upgradePreview.requiresOverrideChoice && !upgradeChoice)} onClick={adoptUpdatedCopy}>Tạo và dùng bản cập nhật</button>
            <button type="button" className="secondary" onClick={() => { setUpgradePreview(null); setMessage('Đã hủy cập nhật; kế hoạch và bản gốc giữ nguyên.') }}>Hủy cập nhật</button>
          </div>
        </section>}
        {originals.length > 0 && <details><summary>Bản gốc đã giữ ({originals.length})</summary><div className="classroom-kit-actions">{originals.map((raw, index) => <button key={index} type="button" className="secondary" onClick={() => exportOriginal(raw, index)}>Tải nguyên trạng bản gốc {index + 1}</button>)}</div></details>}
      </section>

      <section data-part="version" className="classroom-kit-privacy" aria-labelledby="classroom-kit-privacy-title">
        <span aria-hidden="true">i</span>
        <div><strong id="classroom-kit-privacy-title">Kế hoạch cục bộ, không chứa hồ sơ học sinh</strong>
          <p>Tệp không tự tải lên máy chủ. Lớp học trực tuyến là luồng riêng cần đăng nhập.</p>
          <details><summary>Nội dung tệp và quyền chia sẻ</summary>
            <p>Gói chia sẻ thủ công có board/revision, liên kết bài, nhãn mô phỏng, kit và lưu ý an toàn; không có tên, email, điểm số hay mã học sinh. Giấy phép chỉ áp dụng cấu hình bạn tạo, không đổi quyền ảnh, model hay nội dung có sẵn. Bài nộp trực tuyến chỉ được chia sẻ khi bạn chủ động gửi.</p>
          </details>
        </div>
      </section>

      <div data-part="pack"><LearningProgressReportImport /></div>

      <section data-part="tools" className="classroom-kit-card classroom-kit-inventory" aria-labelledby="classroom-kit-inventory-title">
        <div className="classroom-kit-section-heading">
          <div><p className="eyebrow">03 · DANH SÁCH DỤNG CỤ</p><h2 id="classroom-kit-inventory-title">Kit cần chuẩn bị</h2><p>Ước lượng cho bài có nhu cầu lớn nhất, không cộng dồn các buổi học. Bạn có thể sửa số lượng trước khi xuất.</p></div>
          <span className="classroom-kit-count">{inventory.length} loại · {bundle.stationCount} trạm</span>
        </div>
        {inventory.some(row=>row.componentId==='resistor'&&!row.bomKey)&&<p className="classroom-kit-status" role="alert">Cần xác nhận trị số điện trở trước khi mua hoặc lắp: dữ liệu của ít nhất một bài đã chọn chưa ghi đủ. Đọc sơ đồ/BOM đúng phiên bản hoặc hỏi người hướng dẫn; không tự thay mọi điện trở bằng 220 Ω. Bản xuất giữ nguyên mục “chưa rõ trị số”.</p>}{inventory.length ? <div className="classroom-kit-table-wrap"><table>
          <thead><tr><th scope="col">Linh kiện / board</th><th scope="col">Số lượng tổng</th><th scope="col">Thao tác</th></tr></thead>
          <tbody>{inventory.map(row => <tr key={row.componentId}>
            <th scope="row">{row.label}<small>{row.kind === 'board' ? boards.find(board => board.id === bundle.boardId)?.revision ?? 'Chưa ghi revision' : row.note ?? 'Linh kiện thực hành · đối chiếu đúng trị số và package'}</small></th>
            <td>{row.kind !== 'component' ? <span className="classroom-kit-fixed-quantity">{row.quantity}{row.kind === 'board' ? ' board · 1/trạm' : ' · ước lượng theo số trạm'}</span> : <label className="classroom-kit-quantity"><span className="visually-hidden">Số lượng {row.label}</span><input type="number" min={1} max={9999} step={1} value={row.quantity} onChange={event => { const value = Number(event.currentTarget.value); if (Number.isInteger(value) && value >= 1 && value <= 9999) row.bomKey ? setVariantQuantity(row, value) : setQuantity(row.componentId, value) }} /></label>}</td>
            <td>{row.kind === 'component' && <button className="classroom-kit-remove" type="button" onClick={() => {
              if (row.bomKey) {
                const variantOverrides = { ...bundle.variantOverrides }
                delete variantOverrides[row.bomKey]
                updateBundle({ schemaVersion: bundle.schemaVersion === 3 ? 3 : Object.keys(variantOverrides).length ? 2 : 1, variantOverrides })
              } else {
                const quantityOverrides = { ...bundle.quantityOverrides }
                delete quantityOverrides[row.componentId]
                updateBundle({ quantityOverrides })
              }
            }}>Dùng mặc định</button>}</td>
          </tr>)}</tbody>
        </table></div> : <p className="classroom-kit-empty">Chọn bài học để tạo danh sách kit đề xuất.</p>}
        <div className="classroom-kit-add-row">
          <label htmlFor="classroom-kit-add-component">Thêm linh kiện tùy chọn</label>
          <select id="classroom-kit-add-component" value={componentToAdd} onChange={event => setComponentToAdd(event.target.value)}>
            <option value="">Chọn từ thư viện linh kiện</option>
            {remainingComponents.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
          </select>
          <button type="button" className="secondary" disabled={!componentToAdd} onClick={addComponent}>Thêm vào kit</button>
        </div>
      </section>

      <section data-part="safety" className="classroom-kit-card classroom-kit-safety" aria-labelledby="classroom-kit-safety-title">
        <p className="eyebrow">04 · CHECKLIST TRƯỚC BUỔI HỌC</p>
        <h2 id="classroom-kit-safety-title">Lưu ý cho board và các bài đã chọn</h2>
        <ul>
          <li>Kiểm tra đúng biến thể và revision của board; tên cùng dòng sản phẩm không đảm bảo pinout hoặc linh kiện giống hệt.</li>
          <li>Ngắt nguồn trước khi thay dây. Thử một trạm trước khi phát kit cho cả lớp.</li>
          <li>Không xem mô hình CAD, kiểm tra heuristic hay SPICE analog là phép kiểm chứng phần cứng hoặc firmware.</li>
          {safetyNotes.map((note, index) => <li key={`${index}-${note}`}>{note}</li>)}
        </ul>
      </section>

      <section className="classroom-kit-card lab-kit-transfer" aria-labelledby="lab-kit-file">
        <h2 id="lab-kit-file">In, nhập và xuất kế hoạch</h2>
        <p>JSON giữ cấu hình để mở lại. CSV là danh sách dụng cụ. Kiểm tra số trạm trước khi in hoặc chia sẻ.</p>
        <div className="classroom-kit-actions">
          <button type="button" className="secondary" onClick={() => { if (validateStationInput()) window.print() }}>In phiếu chuẩn bị</button>
          <button type="button" onClick={exportBundle}>Tải gói JSON</button>
          <button type="button" className="secondary" onClick={exportSharePack}>Tải gói chia sẻ</button>
          <button type="button" className="secondary" onClick={exportCsv}>Tải danh sách CSV</button>
          <button type="button" className="secondary" onClick={() => fileInput.current?.click()}>Nhập gói</button>
          <input ref={fileInput} className="classroom-kit-file" type="file" accept=".json,.csv,application/json,text/csv" onChange={importBundle} aria-label="Chọn tệp gói kit JSON hoặc CSV để nhập" />
        </div>
      </section>

      <section className="classroom-kit-next" aria-labelledby="classroom-kit-next-title">
        <div><p className="eyebrow">BƯỚC TIẾP THEO</p><h2 id="classroom-kit-next-title">Chuẩn bị từng trạm</h2><p>Mở bài học để xem sơ đồ, cảnh 3D và lưu ý của board đã chọn. Model trong web là tài liệu tham khảo; cần đối chiếu revision và phần cứng thật trước khi lắp.</p></div>
        <Link to={`/app/learn/${encodeURIComponent(bundle.lessonIds[0])}?board=${encodeURIComponent(bundle.boardId)}`}>Mở bài học với board này <span aria-hidden="true">↗</span></Link>
      </section>
    </div>
  )
}
