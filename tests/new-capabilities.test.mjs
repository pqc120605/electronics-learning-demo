import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { createServer } from 'vite'

let vite, meter, circuit, nets, evidence, pack, routes, search
before(async () => {
  vite = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' })
  const load = path => vite.ssrLoadModule(path)
  ;[meter, circuit, nets, evidence, pack, routes, search] = await Promise.all(['/src/lib/freestyle/benchMeter.ts', '/src/lib/freestyle/freestyleCircuit.ts', '/src/lib/circuitNetsV2.ts', '/src/lib/learningEvidence.ts', '/src/lib/lessonPack.ts', '/src/lib/breadboardDiagram.ts', '/src/lib/catalogSearch.ts'].map(load))
})
after(() => vite?.close())

const memory = (initial = {}) => { const data = { ...initial }; return { data, getItem: key => data[key] ?? null, setItem: (key, value) => { data[key] = value } } }
function bench(boardId = 'arduino-uno-r3', sample = 'blink', state, doc) {
  const built = circuit.buildSampleCircuit(sample, boardId)
  const used = doc ? doc(built.doc) : built.doc
  const netIndex = nets.createNetIndexV2(used)
  const pins = state && { [built.pinMap[signal(built.doc).split(':')[1]]]: state }
  return { doc: used, netIndex, evaluation: circuit.evaluateFreestyleCircuit(used, built.pinMap, pins, {}, boardId, netIndex), logicVolts: boardId.startsWith('arduino') ? 5 : 3.3 }
}
const board = 'board'
const signal = doc => { const wire = doc.wires.find(item => [item.from, item.to].some(end => end.kind === 'pin' && end.partId === board && !['gnd', 'vcc', 'v5'].includes(end.pinId))); const end = [wire.from, wire.to].find(item => item.kind === 'pin' && item.partId === board); return `${end.partId}:${end.pinId}` }

test('meter reads an output pin against ground on 5 V and 3.3 V boards', () => {
  for (const [id, volts] of [['arduino-uno-r3', 5], ['esp32-devkit', 3.3]]) {
    const high = bench(id, 'blink', { mode: 'output', level: true })
    assert.equal(meter.readBenchMeter({ ...high, red: signal(high.doc), black: 'board:gnd' }).volts, volts)
    assert.equal(meter.readBenchMeter({ ...high, red: 'board:gnd', black: signal(high.doc) }).volts, -volts)
    const low = bench(id, 'blink', { mode: 'output', level: false })
    assert.equal(meter.readBenchMeter({ ...low, red: signal(low.doc), black: 'board:gnd' }).volts, 0)
  }
})

test('meter marks a PWM reading as an average', () => {
  const pwm = bench('arduino-uno-r3', 'blink', { mode: 'output', level: true, pwm: 0.5 })
  const reading = meter.readBenchMeter({ ...pwm, red: signal(pwm.doc), black: 'board:gnd' })
  assert.equal(reading.volts, 2.5); assert.equal(reading.average, true)
})

test('meter refuses to guess behind a resistor, on a floating pin or across separate supplies', () => {
  const on = bench('arduino-uno-r3', 'blink', { mode: 'output', level: true })
  const led = on.doc.parts.find(part => part.type === 'led')
  assert.equal(meter.readBenchMeter({ ...on, red: `${led.id}:anode`, black: 'board:gnd' }).volts, undefined)
  const idle = bench()
  assert.equal(meter.readBenchMeter({ ...idle, red: signal(idle.doc), black: 'board:gnd' }).volts, undefined)
  const extra = bench('arduino-uno-r3', 'blink', { mode: 'output', level: true }, doc => circuit.placePart(doc, 'battery').doc)
  assert.equal(meter.readBenchMeter({ ...extra, red: signal(extra.doc), black: 'board:gnd' }).volts, undefined)
})

test('meter finds continuity and loses it when the wires go', () => {
  const on = bench(), led = on.doc.parts.find(part => part.type === 'led')
  assert.equal(meter.readBenchMeter({ ...on, red: `${led.id}:cathode`, black: 'board:gnd' }).connected, true)
  const cut = bench('arduino-uno-r3', 'blink', undefined, doc => ({ ...doc, wires: [] }))
  assert.equal(meter.readBenchMeter({ ...cut, red: `${led.id}:cathode`, black: 'board:gnd' }).connected, false)
})

test('evidence is kept per circuit, reopened, and never replaces unreadable data', () => {
  const store = memory()
  let record = evidence.emptyEvidence('LED', 'Uno')
  assert.equal(evidence.isEvidenceStarted(record), false)
  record = evidence.addEvidenceRun({ ...record, prediction: 'LED sáng' }, 'led1: sáng', 'C++ rút gọn')
  assert.equal(evidence.saveEvidence(store, 'a', record), true)
  assert.equal(evidence.saveEvidence(store, 'b', evidence.emptyEvidence('B', '')), true)
  assert.equal(evidence.readEvidence(store, 'a').runs[0].result, 'led1: sáng')
  const sheet = evidence.evidenceDocument(evidence.readEvidence(store, 'a'))
  assert.match(sheet, /LED sáng/); assert.match(sheet, /4\. Tự giải thích\n\(chưa ghi\)/); assert.match(sheet, /không phải số đo trên mạch thật/)
  const damaged = memory({ [evidence.EVIDENCE_STORAGE_KEY]: '{bad' })
  assert.equal(evidence.saveEvidence(damaged, 'a', record), false)
  assert.equal(damaged.data[evidence.EVIDENCE_STORAGE_KEY], '{bad')
  assert.equal(evidence.saveEvidence({ getItem: () => null, setItem: () => { throw new Error('quota') } }, 'a', record), false)
})

test('a lesson pack survives export and import, and foreign files are refused', () => {
  const made = { ...pack.createLessonPack('analog-ldr'), questions: 'Câu 1\nCâu 2' }
  assert.deepEqual(pack.parseLessonPack(pack.serializeLessonPack(made)), made)
  assert.match(pack.lessonPackHandout(made, 'http://x/y'), /1\. Câu 1\n2\. Câu 2/)
  for (const raw of ['x', '{}', JSON.stringify({ ...made, version: 2 }), JSON.stringify({ ...made, lessonId: 'nope' }), JSON.stringify({ ...made, goal: 5 }), JSON.stringify({ ...made, goal: 'x'.repeat(9999) })]) assert.throws(() => pack.parseLessonPack(raw))
})

test('search ignores accents and punctuation', () => {
  assert.equal(search.matchesCatalogSearch('Điện trở RISC-V', 'dien tro'), true)
  assert.equal(search.matchesCatalogSearch('Điện trở', 'tu dien'), false)
})

test('a wire handle keeps clear of pins', () => {
  const point = routes.clearRouteHandle([{ x: 0, y: 0 }, { x: 200, y: 0 }], [{ x: 100, y: 0 }], 22)
  assert.ok(Math.hypot(point.x - 100, point.y) >= 22, JSON.stringify(point))
})

test('every bench board gets exactly one of the five support answers', async () => {
  const [{ boardWebSupport, sampleWebSupport }, { getBenchBoardId }, { boards }] = await Promise.all(['/src/lib/freestyle/runCapability.ts', '/src/lib/catalogPracticeLinks.ts', '/src/data/boards.ts'].map(path => vite.ssrLoadModule(path)))
  const allowed = new Set(['Chạy được trên web', 'Chỉ xem sơ đồ', 'Chưa tương thích', 'Thiếu môi trường chạy'])
  for (const item of boards) assert.ok(allowed.has(boardWebSupport(getBenchBoardId(item.id))), item.id)
  // The bench places all of them, so the library must offer all of them.
  for (const item of boards) assert.notEqual(boardWebSupport(getBenchBoardId(item.id)), 'Chưa tương thích', item.id)
  assert.equal(boardWebSupport('arduino-uno-r3'), 'Chạy được trên web')
  assert.equal(boardWebSupport(undefined), 'Chưa tương thích')
  assert.equal(sampleWebSupport({ canOpen: true, canRun: false }), 'Chỉ xem sơ đồ')
})

test('SPICE explains a part typed on the title line instead of dropping it', async () => {
  const { inspectSpiceNetlist } = await vite.ssrLoadModule('/src/simulation/spiceNetlist.ts')
  const parts = 'V1 1 0 DC 5\nR1 1 0 1k\n.op\n.end'
  assert.match(inspectSpiceNetlist(parts).errors.join(' '), /Dòng 1 luôn là tiêu đề nên V1/)
  for (const title of ['Mạch chia áp', 'RC low pass 10k', 'LED voi dien tro 220 ohm', 'Voltage divider 5 V'])
    assert.deepEqual(inspectSpiceNetlist(title + '\n' + parts).errors, [], title)
})

test('a running sketch reads what the learner sends to Serial', async () => {
  const { compileSketch, sketchBoards } = await vite.ssrLoadModule('/src/lib/sketchInterpreter.ts')
  const uno = sketchBoards.find(board => board.id === 'arduino-uno-r3')
  const start = body => { const built = compileSketch(`void setup(){Serial.begin(9600);pinMode(13,OUTPUT);} void loop(){${body} delay(10);}`, uno); assert.ok(built.ok, built.error?.message); built.run.advance(20); return built.run }
  const led = start("while(Serial.available()>0){int c=Serial.read();if(c=='1')digitalWrite(13,HIGH);if(c=='0')digitalWrite(13,LOW);}")
  const level = run => run.snapshot().pins[13]?.level
  assert.equal(level(led), false)
  assert.equal(led.sendSerial('1\n'), 2)
  led.advance(40); assert.equal(level(led), true)
  led.sendSerial('0'); led.advance(40); assert.equal(level(led), false)
  const numbers = start('if(Serial.available()>0){int v=Serial.parseInt();int w=Serial.parseInt();Serial.println(v+w);Serial.println(Serial.readStringUntil(10));Serial.println(Serial.readStringUntil(10));}')
  numbers.sendSerial('goc 90,-30\nxong\n'); numbers.advance(15)
  assert.match(numbers.snapshot().serial, /60\r\n\r\nxong/)
  const deaf = start('')
  assert.equal(deaf.sendSerial('x'.repeat(60)), 60)
  assert.equal(deaf.sendSerial('123456'), 4, 'the 64-byte receive buffer drops the rest')
})

test('a lab board link opens the library page of the same board, not the default one', async () => {
  const { getCatalogBoardId } = await vite.ssrLoadModule('/src/lib/catalogPracticeLinks.ts')
  const known = new Set(['esp32-devkit', 'arduino-nano-classic', 'arduino-mega-2560-r3', 'stm32-nucleo-f401re'])
  assert.equal(getCatalogBoardId('arduino-nano', known), 'arduino-nano-classic')
  assert.equal(getCatalogBoardId('arduino-mega-2560', known), 'arduino-mega-2560-r3')
  assert.equal(getCatalogBoardId('stm32-nucleo', known), 'stm32-nucleo-f401re')
  assert.equal(getCatalogBoardId('esp32-devkit', known), 'esp32-devkit')
  assert.equal(getCatalogBoardId('khong-co', known), 'khong-co')
})
