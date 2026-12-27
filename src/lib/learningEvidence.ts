/** What a learner thought, tried, saw and concluded. Stays in this browser until they download it. */
export type EvidenceRun = { at: string; result: string; source: string }
export type EvidenceRecord = {
  title: string
  board: string
  prediction: string
  changes: string
  explanation: string
  runs: EvidenceRun[]
  updatedAt: string
}
export type EvidenceText = 'prediction' | 'changes' | 'explanation'

export const EVIDENCE_STORAGE_KEY = 'machmo-evidence-v1'
export const EVIDENCE_TEXT_LIMIT = 1000
const RUN_LIMIT = 6
const RECORD_LIMIT = 60

type Store = Pick<Storage, 'getItem' | 'setItem'>
const text = (value: unknown, limit: number) => typeof value === 'string' ? value.slice(0, limit) : ''

function parseRecord(value: unknown): EvidenceRecord | null {
  if (!value || typeof value !== 'object') return null
  const item = value as Record<string, unknown>
  const runs = Array.isArray(item.runs) ? item.runs.flatMap(run => run && typeof run === 'object' && typeof run.at === 'string' && typeof run.result === 'string'
    ? [{ at: run.at, result: text(run.result, 600), source: text(run.source, 120) }] : []).slice(-RUN_LIMIT) : []
  return {
    title: text(item.title, 160), board: text(item.board, 120), runs, updatedAt: text(item.updatedAt, 40),
    prediction: text(item.prediction, EVIDENCE_TEXT_LIMIT), changes: text(item.changes, EVIDENCE_TEXT_LIMIT), explanation: text(item.explanation, EVIDENCE_TEXT_LIMIT),
  }
}

/** Throws when the stored value cannot be read, so a caller never overwrites it by accident. */
function readAll(storage: Store): Record<string, EvidenceRecord> {
  const raw = storage.getItem(EVIDENCE_STORAGE_KEY)
  if (raw === null) return {}
  const value = JSON.parse(raw)
  if (value?.version !== 1 || !value.records || typeof value.records !== 'object') throw new Error('unreadable')
  return Object.fromEntries(Object.entries(value.records).flatMap(([key, item]) => { const record = parseRecord(item); return record ? [[key, record]] : [] }))
}

export function emptyEvidence(title: string, board: string): EvidenceRecord {
  return { title, board, prediction: '', changes: '', explanation: '', runs: [], updatedAt: '' }
}

export function readEvidence(storage: Store, key: string): EvidenceRecord | null {
  try { return readAll(storage)[key] ?? null } catch { return null }
}

/** False means nothing was saved: storage is full, blocked, or holds data this version cannot read. */
export function saveEvidence(storage: Store, key: string, record: EvidenceRecord, now = new Date()): boolean {
  try {
    const records = { ...readAll(storage), [key]: { ...record, updatedAt: now.toISOString() } }
    if (Object.keys(records).length > RECORD_LIMIT) return false
    storage.setItem(EVIDENCE_STORAGE_KEY, JSON.stringify({ version: 1, records }))
    return true
  } catch { return false }
}

export function addEvidenceRun(record: EvidenceRecord, result: string, source: string, now = new Date()): EvidenceRecord {
  return { ...record, runs: [...record.runs, { at: now.toISOString(), result, source }].slice(-RUN_LIMIT) }
}

export function isEvidenceStarted(record: EvidenceRecord): boolean {
  return Boolean(record.prediction.trim() || record.changes.trim() || record.explanation.trim() || record.runs.length)
}

/** Plain text a learner can hand in. Empty parts say so instead of disappearing. */
export function evidenceDocument(record: EvidenceRecord): string {
  const part = (heading: string, body: string) => `${heading}\n${body.trim() || '(chưa ghi)'}\n`
  const when = (iso: string) => Number.isNaN(Date.parse(iso)) ? iso : new Date(iso).toLocaleString('vi-VN')
  return [
    `PHIẾU MINH CHỨNG: ${record.title}`,
    `Board: ${record.board || 'chưa chọn'}`,
    '',
    part('1. Dự đoán trước khi chạy', record.prediction),
    part('2. Đã thay đổi gì', record.changes),
    part('3. Kết quả đã ghi', record.runs.map(run => `- ${when(run.at)}: ${run.result} [${run.source}]`).join('\n')),
    part('4. Tự giải thích', record.explanation),
    'Kết quả lấy từ mô phỏng trên trình duyệt, không phải số đo trên mạch thật và không phải điểm số.',
    '',
  ].join('\n')
}
