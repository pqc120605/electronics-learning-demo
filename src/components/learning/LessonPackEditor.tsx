import { useState, type ChangeEvent } from 'react'
import { Link } from 'react-router-dom'
import type { BuilderLessonId } from '../../data/builderLessons'
import { curriculumLessons } from '../../data/curriculumSchema'
import { createLessonPack, LESSON_PACK_MAX_BYTES, LESSON_PACK_STORAGE_KEY, lessonPackHandout, lessonPackLimits, parseLessonPack, serializeLessonPack, type LessonPack, type LessonPackText } from '../../lib/lessonPack'
import { resolveSimulationProvider } from '../../lib/simulationProviders'
import { useProductRoute } from '../../lib/useProductRoute'
import { backupDamagedValue, getBrowserStorage } from '../../lib/workspaceStorage'

const fields: Array<{ field: LessonPackText; label: string; rows: number }> = [
  { field: 'goal', label: 'Mục tiêu, mỗi dòng một ý', rows: 4 },
  { field: 'questions', label: 'Câu hỏi cho học sinh, mỗi dòng một câu', rows: 4 },
  { field: 'criteria', label: 'Tiêu chí đạt, mỗi dòng một ý', rows: 4 },
  { field: 'evidence', label: 'Học sinh nộp lại gì', rows: 2 },
]
const storageKey = (lessonId: string) => `${LESSON_PACK_STORAGE_KEY}:${lessonId}`

/** Null when the teacher has not changed this lesson yet. A damaged copy is moved aside, not dropped. */
function readSaved(lessonId: BuilderLessonId): LessonPack | null {
  try {
    const storage = getBrowserStorage('localStorage'), raw = storage.getItem(storageKey(lessonId))
    if (raw === null) return null
    try { return parseLessonPack(raw) } catch { backupDamagedValue(storage, storageKey(lessonId), raw); return null }
  } catch { return null }
}

function downloadText(content: string, name: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type: `${type};charset=utf-8` }))
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function LessonPackEditor({ boardId }: { boardId: string }) {
  const productRoute = useProductRoute()
  const [pack, setPack] = useState<LessonPack>(() => readSaved('blink') ?? createLessonPack('blink'))
  const [notice, setNotice] = useState('')
  const runs = resolveSimulationProvider(boardId, pack.lessonId).available
  const route = productRoute('/build?' + new URLSearchParams({ lesson: pack.lessonId, guided: '1', ...(runs ? { board: boardId } : {}) }))

  const change = (next: LessonPack, done = 'Đã lưu gói bài học trên máy này.') => {
    setPack(next)
    try { getBrowserStorage('localStorage').setItem(storageKey(next.lessonId), serializeLessonPack(next)); setNotice(done) }
    catch { setNotice('Chưa lưu được trên máy này. Hãy tải gói về để giữ nội dung.') }
  }
  const open = (lessonId: BuilderLessonId) => { setPack(readSaved(lessonId) ?? createLessonPack(lessonId)); setNotice('') }
  const reset = () => {
    if (window.confirm('Bỏ nội dung đã sửa của bài này và dùng lại nội dung gốc?')) change(createLessonPack(pack.lessonId), 'Đã dùng lại nội dung gốc.')
  }
  const importPack = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0]
    event.currentTarget.value = ''
    if (!file) return
    if (file.size > LESSON_PACK_MAX_BYTES) { setNotice('Tệp vượt giới hạn 64 kB. Chưa thay đổi gì.'); return }
    try {
      const next = parseLessonPack(await file.text())
      if (readSaved(next.lessonId) && !window.confirm(`Thay nội dung bạn đã lưu cho bài “${next.title}”?`)) return
      change(next, 'Đã mở gói bài học và lưu trên máy này.')
    } catch (error) { setNotice(`${error instanceof Error ? error.message : 'Không đọc được tệp.'} Chưa thay đổi gì.`) }
  }

  return <section className="classroom-kit-card lesson-pack" aria-labelledby="lesson-pack-title">
    <h2 id="lesson-pack-title">Gói bài học cho lớp</h2>
    <p>Chọn một bài có sẵn rồi viết mục tiêu, câu hỏi và tiêu chí của bạn. Gói lưu trên máy này; gửi tệp cho giáo viên khác hoặc in bản phát tay.</p>
    <label className="classroom-kit-field">Bài thực hành
      <select value={pack.lessonId} onChange={event => open(event.target.value as BuilderLessonId)}>
        {curriculumLessons.map(lesson => <option key={lesson.id} value={lesson.id}>{lesson.title}</option>)}
      </select>
    </label>
    <label className="classroom-kit-field">Tên hiển thị
      <input value={pack.title} maxLength={lessonPackLimits.title} onChange={event => change({ ...pack, title: event.target.value })} />
    </label>
    {fields.map(({ field, label, rows }) => <label className="classroom-kit-field" key={field}>{label}
      <textarea rows={rows} maxLength={lessonPackLimits[field]} value={pack[field]} onChange={event => change({ ...pack, [field]: event.target.value })} />
    </label>)}
    {!runs && <p>Board chính đang chọn chưa chạy được bài này. Liên kết sẽ mở bài với board mặc định.</p>}
    <div className="classroom-kit-actions">
      <button type="button" onClick={() => { downloadText('\ufeff' + lessonPackHandout(pack, window.location.origin + route), `bai-thuc-hanh-${pack.lessonId}.txt`, 'text/plain'); setNotice('Đã tạo bản phát tay.') }}>Tải bản phát tay</button>
      <button type="button" className="secondary" onClick={() => { downloadText(serializeLessonPack(pack), `goi-bai-hoc-${pack.lessonId}.json`, 'application/json'); setNotice('Đã tạo tệp gói bài học.') }}>Tải gói để chia sẻ</button>
      <label className="lesson-pack-import">Mở gói từ tệp
        <input type="file" accept=".json,application/json" onChange={event => void importPack(event)} />
      </label>
      <button type="button" className="secondary" onClick={reset}>Dùng lại nội dung gốc</button>
      <Link to={route}>Mở bài như học sinh</Link>
    </div>
    <p role="status">{notice}</p>
  </section>
}
