import { curriculumLessons } from '../data/curriculumSchema'
import type { BuilderLessonId } from '../data/builderLessons'
import type { LearningProgress, LessonSimulationAttempt } from './learningProgress'

export const LEARNING_PROGRESS_REPORT_MAX_BYTES = 32 * 1024
const MAX_ATTEMPTS = 30
const CLOCK_TOLERANCE_MS = 5 * 60 * 1000
const EARLIEST_TIME = Date.UTC(2020, 0, 1)
const lessonIds = new Set<string>(curriculumLessons.map(lesson => lesson.id))
const reportKeys = ['kind', 'schemaVersion', 'evidenceKind', 'exportedAt', 'startedLessonIds', 'selfReportedCompletedLessonIds', 'simulationAttempts']
const attemptKeys = ['lessonId', 'boardId', 'mode', 'startedAt']

/** A manually shared snapshot of local declarations/start events, never an assessment. */
export type LearningProgressReport = {
  kind: 'mach-mo-learning-progress-report'
  schemaVersion: 1
  evidenceKind: 'self-reported-local-history'
  exportedAt: string
  startedLessonIds: BuilderLessonId[]
  selfReportedCompletedLessonIds: BuilderLessonId[]
  simulationAttempts: Omit<LessonSimulationAttempt, 'boardLabel'>[]
}

function fail(message: string): never { throw new Error(message) }

function exactRecord(value: unknown, keys: string[]): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.getPrototypeOf(value) !== Object.prototype
    || Object.keys(value).length !== keys.length || keys.some(key => !Object.hasOwn(value, key))) {
    fail('Cấu trúc báo cáo không hợp lệ hoặc chứa trường không được phép.')
  }
  return value as Record<string, unknown>
}

function timestamp(value: unknown, latest: number): string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value)) fail('Thời điểm phải có định dạng ISO UTC hợp lệ.')
  const time = Date.parse(value)
  if (!Number.isFinite(time) || time < EARLIEST_TIME || time > latest || new Date(time).toISOString() !== value) fail('Thời điểm ngoài giới hạn: từ năm 2020 đến thời điểm xuất/hiện tại (sai lệch tối đa 5 phút).')
  return value
}

function knownLessonIds(value: unknown): BuilderLessonId[] {
  if (!Array.isArray(value) || value.length > lessonIds.size
    || value.some(id => typeof id !== 'string' || !lessonIds.has(id)) || new Set(value).size !== value.length) fail('Danh sách bài phải chứa mã bài đã biết, không trùng lặp.')
  return [...value] as BuilderLessonId[]
}

function validatedAttempt(value: unknown, latest: number): LearningProgressReport['simulationAttempts'][number] {
  const entry = exactRecord(value, attemptKeys)
  if (typeof entry.lessonId !== 'string' || !lessonIds.has(entry.lessonId)) fail('Lượt bắt đầu chứa mã bài không được hỗ trợ.')
  if (typeof entry.boardId !== 'string' || !/^[a-z0-9][a-z0-9._-]{0,79}$/i.test(entry.boardId)) fail('Mã board của lượt bắt đầu không hợp lệ.')
  if (entry.mode !== 'lesson-model' && entry.mode !== 'avr8js-firmware') fail('Loại lượt bắt đầu không hợp lệ.')
  return { lessonId: entry.lessonId as BuilderLessonId, boardId: entry.boardId, mode: entry.mode, startedAt: timestamp(entry.startedAt, latest) }
}

/** Pure, fail-closed import: no storage access and no persistence/merge into local progress. */
export function parseLearningProgressReport(raw: string, now = new Date()): LearningProgressReport {
  if (raw.length > LEARNING_PROGRESS_REPORT_MAX_BYTES || new TextEncoder().encode(raw).byteLength > LEARNING_PROGRESS_REPORT_MAX_BYTES) fail('Tệp vượt giới hạn 32 kB.')
  let value: unknown
  try {
    value = JSON.parse(raw, (key, entry: unknown) => {
      if (key === '__proto__' || key === 'constructor' || key === 'prototype') fail('Khóa không được phép.')
      return entry
    })
  } catch { fail('Không đọc được báo cáo JSON hợp lệ; không thay đổi dữ liệu đang có.') }
  const record = exactRecord(value, reportKeys)
  if (record.kind !== 'mach-mo-learning-progress-report' || record.schemaVersion !== 1 || record.evidenceKind !== 'self-reported-local-history') fail('Không hỗ trợ định dạng/phiên bản hoặc loại bằng chứng của báo cáo này.')
  const exportedAt = timestamp(record.exportedAt, now.getTime() + CLOCK_TOLERANCE_MS)
  const startedLessonIds = knownLessonIds(record.startedLessonIds)
  const selfReportedCompletedLessonIds = knownLessonIds(record.selfReportedCompletedLessonIds)
  if (selfReportedCompletedLessonIds.some(id => !startedLessonIds.includes(id))) fail('Bài tự đánh dấu hoàn thành phải có trong danh sách đã bắt đầu.')
  if (!Array.isArray(record.simulationAttempts) || record.simulationAttempts.length > MAX_ATTEMPTS) fail('Báo cáo chỉ nhận tối đa 30 lượt bắt đầu mô phỏng.')
  const simulationAttempts = record.simulationAttempts.map(entry => validatedAttempt(entry, Math.min(Date.parse(exportedAt), now.getTime()) + CLOCK_TOLERANCE_MS))
  if (simulationAttempts.some(entry => !startedLessonIds.includes(entry.lessonId))) fail('Lượt mô phỏng phải thuộc bài đã bắt đầu.')
  return { kind: 'mach-mo-learning-progress-report', schemaVersion: 1, evidenceKind: 'self-reported-local-history', exportedAt, startedLessonIds, selfReportedCompletedLessonIds, simulationAttempts }
}

/** Whitelist export omits checklists, arbitrary labels, drafts, code and all optional free text. */
export function serializeLearningProgressReport(progress: LearningProgress, now = new Date()): string {
  const known = (ids: readonly string[]) => [...new Set(ids.filter(id => lessonIds.has(id)))] as BuilderLessonId[]
  const selfReportedCompletedLessonIds = known(progress.selfReportedCompletedLessonIds)
  const startedLessonIds = known([...progress.startedLessonIds, ...selfReportedCompletedLessonIds])
  const simulationAttempts: LearningProgressReport['simulationAttempts'] = []
  for (const entry of progress.simulationAttempts) {
    if (simulationAttempts.length === MAX_ATTEMPTS) break
    try {
      const attempt = validatedAttempt({ lessonId: entry.lessonId, boardId: entry.boardId, mode: entry.mode, startedAt: entry.startedAt }, now.getTime() + CLOCK_TOLERANCE_MS)
      if (startedLessonIds.includes(attempt.lessonId)) simulationAttempts.push(attempt)
    } catch { /* Malformed legacy entries remain untouched in local storage and are omitted. */ }
  }
  const report: LearningProgressReport = { kind: 'mach-mo-learning-progress-report', schemaVersion: 1, evidenceKind: 'self-reported-local-history', exportedAt: now.toISOString(), startedLessonIds, selfReportedCompletedLessonIds, simulationAttempts }
  const raw = JSON.stringify(report, null, 2)
  parseLearningProgressReport(raw, now)
  return raw
}

export function isLearningProgressReportStale(report: LearningProgressReport, now = new Date()): boolean {
  return now.getTime() - Date.parse(report.exportedAt) > 30 * 24 * 60 * 60 * 1000
}
