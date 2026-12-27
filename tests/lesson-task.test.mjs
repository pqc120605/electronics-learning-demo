import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { createServer } from 'vite'

let server, circuit, task
before(async () => {
  server = await createServer({ configFile: 'vite.config.ts', logLevel: 'silent', server: { middlewareMode: true } })
  circuit = await server.ssrLoadModule('/src/lib/freestyle/freestyleCircuit.ts')
  task = await server.ssrLoadModule('/src/lib/lessonTask.ts')
})
after(async () => { await server?.close() })

const input = (extra = {}) => {
  const { doc, pinMap } = circuit.buildSampleCircuit('blink', 'arduino-uno-r3')
  return { step: 'assemble', lessonTitle: 'LED', doc, code: circuit.sampleCode('blink', 'arduino-uno-r3', 'cpp', pinMap), boardName: 'Uno', pinLabels: { ledOut: 'IOH0.6 · D13', gnd: 'IOH0.7 · GND' }, running: false, hasRun: false, ...extra }
}

test('hints go from the parts, to the pins, to every wire of the open circuit', () => {
  const item = input(), { hints } = task.lessonTask(item)
  assert.match(hints[0], /Điện trở/)
  assert.doesNotMatch(hints[0], /Breadboard/)
  assert.match(hints[1], /D13 → Điện trở/)
  assert.equal(hints[2].split('\n').length, item.doc.wires.length)
})

test('hints follow the circuit when a wire is removed', () => {
  const item = input(), doc = { ...item.doc, wires: item.doc.wires.filter(wire => !JSON.stringify(wire).includes('ledOut')) }
  assert.equal(doc.wires.length, item.doc.wires.length - 1)
  assert.doesNotMatch(task.lessonTask({ ...item, doc }).hints[1], /D13/)
})

test('a lock or a wiring error replaces the requirement', () => {
  assert.equal(task.lessonTask(input({ wiringError: 'LED ngược cực' })).requirement, 'LED ngược cực')
  assert.equal(task.lessonTask(input({ wiringError: 'LED ngược cực', lockReason: 'Chưa hỗ trợ' })).requirement, 'Chưa hỗ trợ')
})

test('the code step lists real pin lines and ignores comments', () => {
  const { hints } = task.lessonTask(input({ step: 'code', code: '// digitalWrite(1, HIGH)\npinMode(13, OUTPUT);\ndelay(5);' }))
  assert.match(hints[2], /Dòng 2: pinMode/)
  assert.doesNotMatch(hints[2], /Dòng 1|delay/)
})

test('a lesson without a circuit uses its own steps', () => {
  const result = task.lessonTask(input({ doc: undefined, guidedSteps: ['Một', 'Hai', 'Ba'] }))
  assert.equal(result.requirement, 'Một')
  assert.deepEqual(result.hints, ['Một', 'Hai', 'Ba'])
})
