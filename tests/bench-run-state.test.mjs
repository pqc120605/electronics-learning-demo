import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { after, before, test } from 'node:test'
import { createServer } from 'vite'

let server, sketch, state, issues, circuit, library
before(async () => {
  server = await createServer({ configFile: 'vite.config.ts', logLevel: 'silent', server: { middlewareMode: true, hmr: false } })
  sketch = await server.ssrLoadModule('/src/lib/sketchInterpreter.ts')
  state = await server.ssrLoadModule('/src/lib/freestyle/benchRunState.ts')
  issues = await server.ssrLoadModule('/src/lib/freestyle/circuitIssues.ts')
  library = await server.ssrLoadModule('/src/lib/freestyle/freestyleSampleLibrary.ts')
  circuit = await server.ssrLoadModule('/src/lib/freestyle/freestyleCircuit.ts')
})
after(async () => { await server?.close() })

const base = { hasBoard: true, hasParts: true, running: false, preparing: false, blocked: '', issues: [] }
const wiring = { id: 'open:w1', severity: 'error', title: 'LED chưa có đường về', detail: '', fix: '', endpoints: ['led1:cathode'] }
const ok = 'void setup(){pinMode(13,OUTPUT);}\nvoid loop(){digitalWrite(13,HIGH);delay(500);}'

test('the function list matches the calls the interpreter answers', () => {
  const source = readFileSync('src/lib/sketchInterpreter.ts', 'utf8')
  const body = source.slice(source.indexOf("case 'isnan'"), source.indexOf("Hàm '${name}' chưa được mô phỏng${"))
  const cases = new Set([...body.matchAll(/case '([A-Za-z0-9]+)'/g)].map(match => match[1]))
  assert.deepEqual([...sketch.sketchFunctions].sort(), [...cases].sort())
})

test('syntax and unsupported calls are told apart, with the line', () => {
  assert.equal(sketch.checkSketch(ok), undefined)
  assert.equal(sketch.checkSketch('void setup(){\n int x = 5\n}\nvoid loop(){}').kind, 'syntax')
  const missing = sketch.checkSketch('void setup(){}\nvoid loop(){\n  attachInterrupt(2, 1, 1);\n}')
  assert.deepEqual([missing.kind, missing.line], ['unsupported', 3])
  assert.equal(sketch.checkSketch('int twice(int x){return x*2;}\nvoid setup(){}\nvoid loop(){ if (twice(2)>1) delay(5); }'), undefined)
})

test('every bench sample passes the code check', () => {
  let checked = 0
  for (const { id } of library.freestyleSamples) for (const board of ['arduino-uno-r3', 'esp32-devkit']) {
    const code = circuit.sampleCode(id, board, 'cpp', circuit.buildSampleCircuit(id, board).pinMap)
    if (!code) continue
    checked++
    assert.equal(sketch.checkSketch(code), undefined, `${id} ${board}`)
  }
  assert.ok(checked >= 10, `${checked} samples checked`)
})

test('a running circuit keeps its wiring fault, separate from the program state', () => {
  const result = state.benchRunState({ ...base, running: true, issues: [wiring] })
  assert.equal(result.kind, 'running'); assert.equal(result.cause, wiring); assert.match(result.text, /Mạch đang chạy nhưng cần sửa/)
})

test('broken code never reads as ready, and its readings are not shown', () => {
  const codeIssue = issues.sketchIssue(sketch.checkSketch('void setup(){\n int x = 5\n}\nvoid loop(){}'))
  const result = state.benchRunState({ ...base, codeIssue, finished: true })
  assert.equal(result.kind, 'code-error'); assert.equal(result.readings, 'none')
  assert.equal(typeof result.cause.line, 'number')
})

test('each remaining state has its own label', () => {
  const kinds = [{ hasBoard: false, hasParts: false }, { blocked: 'x' }, { blocked: 'x', unsupported: true }, { preparing: true }, {}, { issues: [{ ...wiring, severity: 'warn' }] }, { issues: [wiring] }, { finished: true }, { running: true }]
    .map(change => state.benchRunState({ ...base, ...change }))
  assert.deepEqual(kinds.map(item => item.kind), ['empty', 'not-ready', 'unsupported', 'checking', 'ready', 'warning', 'circuit-error', 'stopped', 'running'])
  assert.equal(new Set(kinds.map(item => item.label)).size, kinds.length)
  assert.equal(kinds[7].readings, 'previous')
})

test('new wiring checks name the part, the reason and the fix', () => {
  const pin = (partId, pinId) => ({ kind: 'pin', partId, pinId })
  const check = (doc, pinMap, code, boardId) => issues.circuitIssues({ doc, pinMap, code, boardId, language: 'cpp', evaluation: circuit.evaluateFreestyleCircuit(doc, pinMap, undefined, {}, boardId) })
  const uno = circuit.buildSampleCircuit('blink', 'arduino-uno-r3')
  const bad = { ...uno.doc, parts: uno.doc.parts.map(part => part.type === 'resistor' ? { ...part, value: { ohm: 0 } } : part) }
  assert.ok(check(bad, uno.pinMap, ok, 'arduino-uno-r3').some(issue => issue.id.startsWith('invalid-value:')))
  const placed = circuit.placePart(uno.doc, 'ultrasonic')
  assert.ok(placed.partId, placed.error)
  const module = circuit.addFreestyleWire(placed.doc, pin('board', 'input'), pin(placed.partId, 'echo'))
  assert.ok(check(module, uno.pinMap, ok, 'arduino-uno-r3').some(issue => issue.id.startsWith('unpowered:') && issue.endpoints.length && issue.fix))
  const short = circuit.addFreestyleWire(uno.doc, pin('board', 'vcc'), pin('board', 'gnd'))
  assert.ok(check(short, uno.pinMap, ok, 'arduino-uno-r3').some(issue => /Nối tắt nguồn/.test(issue.title + issue.detail) && issue.fix && issue.endpoints.length))
})

test('unfinished or hostile code is reported, never thrown', () => {
  const wrap = body => `void setup(){}\nvoid loop(){${body}}`
  const cases = {
    'member at the end': 'void setup(){}\nvoid loop(){ Serial.',
    'cut after a parameter type': 'void setup(){}\nvoid loop(int',
    'cut array': 'int a[] = {1,',
    'deep parentheses': wrap(`int a=${'('.repeat(20_000)}1${')'.repeat(20_000)};`),
    'deep blocks': wrap('{'.repeat(20_000) + '}'.repeat(20_000)),
    'deep unary': wrap(`int a=${'!'.repeat(20_000)}1;`),
    'macro expansion': `#define A ${'1+'.repeat(10_000)}1\n${wrap(`int a=${'A+'.repeat(5_000)}1;`)}`,
  }
  for (const [name, source] of Object.entries(cases)) {
    const began = performance.now()
    assert.equal(sketch.checkSketch(source)?.kind, 'syntax', name)
    assert.equal(sketch.compileSketch(source, { pwmPins: [], analogPins: [] }).ok, false, name)
    assert.ok(performance.now() - began < 2000, name)
  }
  // Every prefix of a real sketch, as if typed letter by letter.
  const typed = 'const int LED = 13;\nint a[] = {1, 2};\nvoid setup() { pinMode(LED, OUTPUT); }\nvoid loop() { switch (a[0]) { case 1: Serial.println("x"); break; default: a[1]++; } for (int i = 0; i < 2; i++) { delay(i ? 1 : 2); } }'
  for (let end = 0; end < typed.length; end += 1) assert.doesNotThrow(() => sketch.checkSketch(typed.slice(0, end)), typed.slice(0, end))
  assert.equal(sketch.checkSketch(typed), undefined)
})
