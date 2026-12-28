import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { createServer } from 'vite'

let server, ex, grader, circuit
before(async () => {
  server = await createServer({ configFile: 'vite.config.ts', logLevel: 'silent', server: { middlewareMode: true, hmr: false } })
  ex = await server.ssrLoadModule('/src/lib/freestyle/benchExercises.ts')
  grader = await server.ssrLoadModule('/src/lib/freestyle/benchGrader.ts')
  circuit = await server.ssrLoadModule('/src/lib/freestyle/freestyleCircuit.ts')
})
after(async () => { await server?.close() })
const boards = ['arduino-uno-r3', 'esp32-devkit']
const find = id => ex.benchExercises.find(item => item.id === id)

test('three prediction and six repair exercises have every teaching part', () => {
  assert.equal(ex.benchExercises.filter(item => item.kind === 'predict').length, 3)
  assert.equal(ex.benchExercises.filter(item => item.kind === 'repair').length, 6)
  for (const item of ex.benchExercises) {
    for (const field of ['title', 'goal', 'background', 'explanation', 'extension']) assert.ok(item[field]?.length > 10, `${item.id} ${field}`)
    assert.ok(item.hints.length >= 2 && item.checks.length)
    if (item.kind === 'repair') assert.ok(item.symptom && item.hints.length >= 3)
  }
})

test('a broken circuit fails, the reviewed sample passes, on both boards', () => {
  for (const board of boards) for (const item of ex.benchExercises) {
    const start = ex.startExercise(item, board)
    assert.equal(start.boardId, board, item.id)
    assert.ok(circuit.parseFreestyleWorkspace(JSON.stringify(start)), `${item.id} start saves`)
    const good = circuit.freshFreestyleSampleWorkspace(board, item.start.sample)
    const solved = grader.gradeLesson(good, item.checks)
    assert.equal(solved.status, 'pass', `${board} ${item.id} ${JSON.stringify(solved.results?.map(r => r.observed))}`)
    const first = grader.gradeLesson(start, item.checks)
    if (item.kind === 'repair') assert.equal(first.status, 'fail', `${board} ${item.id} ${JSON.stringify(first)}`)
  }
})

test('the right prediction comes from running the circuit, and exactly one option fits', () => {
  for (const board of boards) for (const item of ex.benchExercises) {
    const start = ex.startExercise(item, board)
    const right = item.predict.options.filter(option => grader.gradeLesson(start, [option.when]).status === 'pass')
    assert.deepEqual(right.map(option => option.id), [item.predict.options[0].id], `${board} ${item.id}`)
  }
})

test('an equivalent repair passes: moving the wire instead of the code', () => {
  const start = ex.startExercise(find('repair-wrong-pin'), 'arduino-uno-r3')
  const moved = { ...start, code: start.code, pinMap: { ...start.pinMap, ledOut: 7 } }
  const board = moved.doc.parts.find(part => part.type === 'board')
  const rebound = { ...moved, doc: { ...moved.doc, parts: moved.doc.parts.map(part => part === board ? { ...part, boardProfile: undefined } : part) } }
  assert.equal(grader.gradeLesson(rebound, find('repair-wrong-pin').checks.slice(0, 1)).status, 'pass')
})

test('missing evidence is neither a pass nor a fail', () => {
  const blink = find('predict-blink'), start = ex.startExercise(blink, 'arduino-uno-r3')
  assert.equal(grader.gradeLesson({ ...start, code: 'void setup(){ int x = }' }, blink.checks).status, 'insufficient')
  assert.equal(grader.gradeLesson({ ...start, language: 'micropython' }, blink.checks).status, 'insufficient')
  assert.equal(grader.gradeLesson(start, [{ kind: 'led-follows-button', pressed: 'on' }]).status, 'insufficient')
  assert.equal(grader.gradeLesson(circuit.blankFreestyleWorkspace(), blink.checks).status, 'insufficient')
})

test('LED current is the stated estimate, 5 V minus 2 V over 220 ohm', () => {
  const start = circuit.freshFreestyleSampleWorkspace('arduino-uno-r3', 'blink')
  const [led] = grader.estimateLedCurrents(start, 2)
  assert.ok(Math.abs(led.milliamps - 13.636) < 0.01)
})

test('a teacher lesson survives export and import and grades the same; bad files are refused', () => {
  const lesson = { id: 'teacher', kind: 'teacher', title: 'Bài lớp 11A', goal: 'Sửa mạch', background: '', explanation: 'Vì hở mạch', hints: ['Xem GND'],
    checks: find('repair-open-return').checks, start: { workspace: ex.startExercise(find('repair-open-return'), 'esp32-devkit') } }
  const raw = ex.serializeTeacherLesson(lesson), back = ex.parseTeacherLesson(raw)
  assert.equal(back.title, lesson.title)
  assert.deepEqual(back.checks, lesson.checks)
  assert.equal(ex.reviewTeacherLesson(back).grade.status, 'fail')
  for (const bad of ['{', '{}', raw.replace('"version": 1', '"version": 9'), raw.replace('led-blinks', 'run-shell'), raw.replace(/"title": "[^"]+"/, '"title": ""')])
    assert.throws(() => ex.parseTeacherLesson(bad), /./)
})
