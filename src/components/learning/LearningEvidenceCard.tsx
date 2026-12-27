import { useState } from 'react'
import { addEvidenceRun, emptyEvidence, EVIDENCE_TEXT_LIMIT, evidenceDocument, isEvidenceStarted, readEvidence, saveEvidence, type EvidenceRecord, type EvidenceText } from '../../lib/learningEvidence'
import { getBrowserStorage } from '../../lib/workspaceStorage'

const questions: Array<{ field: EvidenceText; label: string; hint: string }> = [
  { field: 'prediction', label: 'Dự đoán trước khi chạy', hint: 'Bạn nghĩ mạch sẽ làm gì? Vì sao?' },
  { field: 'changes', label: 'Bạn đã thay đổi gì', hint: 'Ví dụ: đổi điện trở, đổi chân, sửa thời gian chờ.' },
  { field: 'explanation', label: 'Tự giải thích kết quả', hint: 'Kết quả có giống dự đoán không? Nguyên nhân là gì?' },
]

/** Remount with key={id} when the lesson or circuit changes. */
export function LearningEvidenceCard({ id, title, board, result, source, waiting }: {
  id: string
  title: string
  board: string
  /** What the simulation shows now. Null while there is nothing real to record. */
  result: string | null
  source: string
  /** Why there is no result yet. */
  waiting: string
}) {
  const [record, setRecord] = useState<EvidenceRecord>(() => readEvidence(getBrowserStorage('localStorage'), id) ?? emptyEvidence(title, board))
  const [notice, setNotice] = useState('')
  const change = (next: EvidenceRecord, done = 'Đã lưu trên máy này.') => {
    const current = { ...next, title, board }
    setRecord(current)
    setNotice(saveEvidence(getBrowserStorage('localStorage'), id, current) ? done : 'Chưa lưu được trên máy này. Tải phiếu về để không mất nội dung.')
  }
  const download = () => {
    const url = URL.createObjectURL(new Blob(['\ufeff' + evidenceDocument(record)], { type: 'text/plain;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = `phieu-minh-chung-${id.replace(/[^a-z0-9]+/gi, '-')}.txt`
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    setNotice('Đã tạo tệp phiếu.')
  }
  return <details className="learning-evidence">
    <summary>Phiếu minh chứng{isEvidenceStarted(record) ? ' · đang ghi' : ''}</summary>
    <p>Ghi điều bạn dự đoán, thấy và rút ra. Phiếu chỉ nằm trên máy này đến khi bạn tải về.</p>
    {questions.slice(0, 2).map(question => <Field key={question.field} {...question} id={id} value={record[question.field]} onChange={value => change({ ...record, [question.field]: value })} />)}
    <div className="learning-evidence-runs">
      <strong>Kết quả đã ghi</strong>
      {record.runs.length ? <ol>{record.runs.map(run => <li key={run.at}>{run.result}<small> {run.source} · {new Date(run.at).toLocaleString('vi-VN')}</small></li>)}</ol> : <p>Chưa ghi kết quả nào.</p>}
      <button type="button" className="freestyle-button" disabled={result === null} onClick={() => result !== null && change(addEvidenceRun(record, result, source), 'Đã ghi kết quả đang hiện.')}>Ghi kết quả đang hiện</button>
      {result === null && <small>{waiting}</small>}
    </div>
    <Field {...questions[2]} id={id} value={record.explanation} onChange={value => change({ ...record, explanation: value })} />
    <div className="learning-evidence-actions">
      <button type="button" className="freestyle-button" disabled={!isEvidenceStarted(record)} onClick={download}>Tải phiếu</button>
      <span role="status">{notice}</span>
    </div>
  </details>
}

function Field({ id, field, label, hint, value, onChange }: { id: string; field: EvidenceText; label: string; hint: string; value: string; onChange: (value: string) => void }) {
  const inputId = `evidence-${id}-${field}`.replace(/[^\w-]+/g, '-')
  return <div className="learning-evidence-field">
    <label htmlFor={inputId}>{label}</label>
    <textarea id={inputId} rows={2} maxLength={EVIDENCE_TEXT_LIMIT} placeholder={hint} value={value} onChange={event => onChange(event.target.value)} />
  </div>
}
