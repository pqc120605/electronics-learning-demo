import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { createServer } from 'vite'

let server, api
const now = new Date('2026-11-29T12:00:00.000Z')
const attempt = { lessonId: 'blink', boardId: 'esp32-devkit', mode: 'lesson-model', startedAt: '2026-11-28T12:00:00.000Z' }
const progress = () => ({ startedLessonIds: ['blink', 'button-led'], selfReportedCompletedLessonIds: ['blink'], simulationAttempts: [{ ...attempt, boardLabel: 'PRIVATE LABEL' }], checklists: { blink: ['PRIVATE NOTE'] }, lastOpenedAt: 'PRIVATE TIME' })
const valid = () => ({ kind: 'mach-mo-learning-progress-report', schemaVersion: 1, evidenceKind: 'self-reported-local-history', exportedAt: now.toISOString(), startedLessonIds: ['blink', 'button-led'], selfReportedCompletedLessonIds: ['blink'], simulationAttempts: [attempt] })
const parse = (value) => api.parseLearningProgressReport(JSON.stringify(value), now)

before(async () => {
  server = await createServer({ configFile: 'vite.config.ts', envDir: false, logLevel: 'silent', server: { middlewareMode: true, watch: null } })
  api = await server.ssrLoadModule('/src/lib/learningProgressReport.ts')
})
after(async () => { await server?.close() })

test('explicit export roundtrips a versioned report without private checklist or board text, mutating no source', () => {
  const original = progress()
  const before = JSON.stringify(original)
  const raw = api.serializeLearningProgressReport(original, now)
  assert.deepEqual(api.parseLearningProgressReport(raw, now), valid())
  assert.equal(JSON.stringify(original), before)
  assert.doesNotMatch(raw, /PRIVATE|checklists|lastOpenedAt|boardLabel|email|name/)
})

test('empty local history is a valid explicit snapshot without an invented completion', () => {
  const raw = api.serializeLearningProgressReport({ startedLessonIds: [], selfReportedCompletedLessonIds: [], simulationAttempts: [] }, now)
  assert.deepEqual(api.parseLearningProgressReport(raw, now).startedLessonIds, [])
  assert.deepEqual(api.parseLearningProgressReport(raw, now).simulationAttempts, [])
})

test('rejects unsupported schema, false evidence, unknown/private fields and wrong data types', () => {
  for (const patch of [{ schemaVersion: 2 }, { kind: 'kit' }, { evidenceKind: 'graded' }, { studentName: 'Private' }, { exportedAt: null }, { startedLessonIds: null }, { simulationAttempts: {} }, { selfReportedCompletedLessonIds: 'blink' }]) {
    assert.throws(() => parse({ ...valid(), ...patch }))
  }
  for (const value of [null, [], 1, 'report']) assert.throws(() => parse(value))
  assert.throws(() => api.parseLearningProgressReport('{', now), /JSON/)
})

test('rejects unknown IDs, duplicate IDs and completion/run records outside the started set', () => {
  for (const startedLessonIds of [['__proto__'], ['constructor'], ['future-lesson'], ['blink', 'blink'], [17]]) assert.throws(() => parse({ ...valid(), startedLessonIds }))
  assert.throws(() => parse({ ...valid(), selfReportedCompletedLessonIds: ['analog-ldr'] }))
  assert.throws(() => parse({ ...valid(), startedLessonIds: ['button-led'], selfReportedCompletedLessonIds: [] }))
})

test('rejects invalid run records and caps history at thirty entries', () => {
  for (const patch of [{ lessonId: 'future-lesson' }, { boardId: '../private' }, { boardId: 'x'.repeat(81) }, { mode: 'physical' }, { boardLabel: 'private text' }, { result: 'passed' }, { startedAt: 0 }]) {
    assert.throws(() => parse({ ...valid(), simulationAttempts: [{ ...attempt, ...patch }] }))
  }
  assert.equal(parse({ ...valid(), simulationAttempts: Array(30).fill(attempt) }).simulationAttempts.length, 30)
  assert.throws(() => parse({ ...valid(), simulationAttempts: Array(31).fill(attempt) }))
})

test('date validation rejects impossible, unbounded, future and post-export records; old reports remain visibly dated', () => {
  for (const exportedAt of ['invalid', '2026-02-30T00:00:00.000Z', '2019-12-31T23:59:59.000Z', '2099-01-01T00:00:00.000Z', '2026-11-29']) assert.throws(() => parse({ ...valid(), exportedAt }))
  assert.throws(() => parse({ ...valid(), simulationAttempts: [{ ...attempt, startedAt: '2026-11-30T00:00:00.000Z' }] }))
  const old = { ...valid(), exportedAt: '2024-01-01T00:00:00.000Z', simulationAttempts: [] }
  assert.equal(parse(old).exportedAt, old.exportedAt)
  assert.equal(api.isLearningProgressReportStale(parse(old), now), true)
  assert.equal(api.isLearningProgressReportStale(parse(valid()), now), false)
})

test('size limit counts UTF-8 bytes and rejects oversized input before parsing', () => {
  assert.equal(api.LEARNING_PROGRESS_REPORT_MAX_BYTES, 32 * 1024)
  assert.throws(() => api.parseLearningProgressReport(' '.repeat(32769), now), /32 kB/)
  assert.throws(() => api.parseLearningProgressReport('ế'.repeat(12000), now), /32 kB/)
})

test('rejects prototype pollution keys at every depth without changing object prototypes', () => {
  for (const key of ['__proto__', 'constructor', 'prototype']) {
    const raw = JSON.stringify(valid()).replace('"schemaVersion":1', `"schemaVersion":1,"${key}":{"polluted":true}`)
    assert.throws(() => api.parseLearningProgressReport(raw, now))
    assert.throws(() => api.parseLearningProgressReport(JSON.stringify(valid()).replace('"boardId":"esp32-devkit"', `"boardId":"esp32-devkit","${key}":{}`), now))
  }
  assert.equal({}.polluted, undefined)
})

test('export drops malformed historic timestamps and sanitizes to bounded known records without changing local progress', () => {
  const source = progress()
  source.simulationAttempts = [{ ...attempt, startedAt: 'bad' }, ...Array(35).fill(attempt)]
  source.startedLessonIds.push('future-lesson')
  const before = JSON.stringify(source)
  const report = api.parseLearningProgressReport(api.serializeLearningProgressReport(source, now), now)
  assert.equal(report.simulationAttempts.length, 30)
  assert.deepEqual(report.startedLessonIds, ['blink', 'button-led'])
  assert.equal(JSON.stringify(source), before)
})
