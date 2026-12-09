import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import { curriculumLessons } from '../../data/curriculumSchema'
import { boards } from '../../data/boards'
import { readLearningProgress } from '../../lib/learningProgress'
import {
  isLearningProgressReportStale, LEARNING_PROGRESS_REPORT_MAX_BYTES,
  parseLearningProgressReport, serializeLearningProgressReport, type LearningProgressReport,
} from '../../lib/learningProgressReport'
import './LearningProgressReport.css'

const lessonTitle = (id: string) => curriculumLessons.find(lesson => lesson.id === id)?.title ?? id
const localDate = (iso: string) => new Date(iso).toLocaleString('vi-VN')

export function LearningProgressReportDownload() {
  const [message, setMessage] = useState('')
  const download = useRef<{ url: string; timer: number } | null>(null)
  useEffect(() => () => {
    if (download.current) { window.clearTimeout(download.current.timer); URL.revokeObjectURL(download.current.url) }
  }, [])

  function exportReport() {
    try {
      const raw = serializeLearningProgressReport(readLearningProgress())
      if (download.current) { window.clearTimeout(download.current.timer); URL.revokeObjectURL(download.current.url); download.current = null }
      const url = URL.createObjectURL(new Blob([raw], { type: 'application/json;charset=utf-8' }))
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = `mach-mo-tien-do-${new Date().toISOString().slice(0, 10)}.json`
      const timer = window.setTimeout(() => { URL.revokeObjectURL(url); download.current = null }, 1000)
      download.current = { url, timer }
      anchor.click()
      setMessage('Đã tạo tệp tải xuống. Bạn tự chọn cách chuyển tệp cho giáo viên.')
    } catch {
      setMessage('Chưa tạo được tệp báo cáo. Hãy kiểm tra ngày giờ thiết bị và thử lại; tiến độ gốc vẫn được giữ nguyên.')
    }
  }

  return <section className="learning-progress-report" aria-labelledby="learning-progress-download-title">
    <h2 id="learning-progress-download-title">Chia sẻ tiến độ với giáo viên</h2>
    <p>Tải bản ghi bài đã bắt đầu, tự đánh dấu hoàn thành và tối đa 30 lượt bắt đầu mô phỏng hợp lệ. Đây là ghi nhận cục bộ, không phải điểm số hay kết quả đã xác minh.</p>
    <p>Không cần tên, email hay tài khoản. Tệp không chứa checklist, ghi chú hoặc code và không tự tải lên máy chủ. Tiến độ chỉ lưu trong trình duyệt này, có thể mất khi xóa dữ liệu; giữ tệp để có bản sao.</p>
    <p className="learning-progress-report-scope">Báo cáo này chỉ gồm lộ trình bài thực hành; chưa gồm tiến độ khóa Nền tảng điện tử qua 5 thử nghiệm.</p>
    <button type="button" className="button-secondary" onClick={exportReport}>Tải báo cáo tiến độ JSON</button>
    <p role="status" aria-live="polite">{message}</p>
  </section>
}

export function LearningProgressReportImport() {
  const [report, setReport] = useState<LearningProgressReport | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const request = useRef(0)
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => () => { request.current += 1 }, [])

  async function importReport(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0]
    event.currentTarget.value = ''
    if (!file) return
    const attempt = ++request.current
    setReport(null)
    setError('')
    setBusy(true)
    try {
      if (file.size > LEARNING_PROGRESS_REPORT_MAX_BYTES) throw new Error('Tệp vượt giới hạn 32 kB.')
      const parsed = parseLearningProgressReport(await file.text())
      if (attempt === request.current) setReport(parsed)
    } catch (cause) {
      if (attempt === request.current) setError(cause instanceof Error ? cause.message : 'Không đọc được tệp báo cáo.')
    } finally {
      if (attempt === request.current) setBusy(false)
    }
  }

  function clearPreview() {
    request.current += 1
    setReport(null)
    setError('')
    setBusy(false)
    input.current?.focus()
  }

  return <section className="learning-progress-report" aria-labelledby="learning-progress-import-title" aria-busy={busy}>
    <h2 id="learning-progress-import-title">Xem báo cáo tiến độ học viên</h2>
    <p>Học viên tải báo cáo ở trang Chủ đề học rồi chuyển tệp thủ công. Chọn một tệp JSON tối đa 32 kB để xem trên thiết bị này; không cần tài khoản và không tự tải lên máy chủ.</p>
    <p>Chỉ xem tạm trong trang này, không lưu hồ sơ học viên, không thay tiến độ của bạn hoặc kế hoạch kit. Đóng hoặc tải lại trang sẽ bỏ bản xem. Các trạng thái là tự ghi nhận, không phải điểm số, kết quả mô phỏng hoàn tất hay xác nhận phần cứng.</p>
    <label className="learning-progress-report-file">Chọn báo cáo tiến độ JSON
      <input ref={input} type="file" accept=".json,application/json" aria-describedby="learning-progress-file-help" onChange={importReport} />
    </label>
    <p id="learning-progress-file-help">Định dạng báo cáo tiến độ Mạch Mở phiên bản 1; khác với gói kế hoạch kit. Bản này chỉ gồm lộ trình bài thực hành, chưa gồm khóa Nền tảng điện tử.</p>
    {busy && <p role="status">Đang đọc báo cáo…</p>}
    {error && <p className="learning-progress-report-error" role="alert">{error} Dữ liệu và kế hoạch đang có được giữ nguyên. Chọn lại tệp báo cáo tải từ trang Chủ đề học.</p>}
    {report && <div className="learning-progress-report-preview" role="region" aria-label="Bản xem báo cáo tiến độ">
      <p role="status">Đã mở báo cáo để xem tạm.</p>
      <p><strong>Thời điểm xuất theo đồng hồ thiết bị học viên:</strong> <time dateTime={report.exportedAt}>{localDate(report.exportedAt)}</time></p>
      {isLearningProgressReportStale(report) && <p className="learning-progress-report-stale">Báo cáo đã được xuất hơn 30 ngày trước; có thể không phản ánh tiến độ hiện tại. Đề nghị học viên tải bản mới nếu cần cập nhật.</p>}
      <p>Đã bắt đầu: {report.startedLessonIds.length} bài · Tự đánh dấu hoàn thành: {report.selfReportedCompletedLessonIds.length} bài · Lượt bắt đầu mô phỏng: {report.simulationAttempts.length}.</p>
      {report.startedLessonIds.length ? <div className="learning-progress-report-table"><table>
        <caption>Bài học được ghi nhận trong tệp</caption>
        <thead><tr><th scope="col">Bài học</th><th scope="col">Trạng thái tự ghi nhận</th></tr></thead>
        <tbody>{report.startedLessonIds.map(id => <tr key={id}><th scope="row">{lessonTitle(id)}</th><td>{report.selfReportedCompletedLessonIds.includes(id) ? 'Đã bắt đầu · Tự đánh dấu hoàn thành' : 'Đã bắt đầu'}</td></tr>)}</tbody>
      </table></div> : <p>Chưa có bài đã bắt đầu trong tệp này.</p>}
      <h3>Lượt bắt đầu mô phỏng được ghi lại</h3>
      <p>Chỉ ghi nhận thao tác bắt đầu, không xác minh chạy xong hay đúng/sai. Mã board và loại chạy là ngữ cảnh lịch sử, không xác nhận revision hoặc hỗ trợ của cấu hình hiện tại.</p>
      {report.simulationAttempts.length ? <ul className="learning-progress-report-attempts">{report.simulationAttempts.map((entry, index) => <li key={index}>
        <strong>{lessonTitle(entry.lessonId)}</strong><span>{boards.find(board => board.id === entry.boardId)?.name ?? 'Board chưa biết'} · <code>{entry.boardId}</code></span>
        <span>{entry.mode === 'lesson-model' ? 'Đã bắt đầu mô hình bài học' : 'Đã bắt đầu firmware AVR8js'}</span>
        <time dateTime={entry.startedAt}>{localDate(entry.startedAt)}</time>
      </li>)}</ul> : <p>Chưa có lượt bắt đầu mô phỏng trong tệp này.</p>}
      <button type="button" className="button-secondary" onClick={clearPreview}>Bỏ bản xem báo cáo</button>
    </div>}
  </section>
}
