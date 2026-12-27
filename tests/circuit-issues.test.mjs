import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { createServer } from 'vite'

let server, circuit, boards, library, issues, nets
before(async () => {
  server = await createServer({ configFile: 'vite.config.ts', logLevel: 'silent', server: { middlewareMode: true } })
  const load = path => server.ssrLoadModule('/src/lib/freestyle/' + path)
  circuit = await load('freestyleCircuit.ts')
  boards = await load('freestyleBoards.ts')
  library = await load('freestyleSampleLibrary.ts')
  issues = await load('circuitIssues.ts')
  nets = await server.ssrLoadModule('/src/lib/circuitNetsV2.ts')
})
after(async () => { await server?.close() })

const uno = 'arduino-uno-r3'
const build = (sample, boardId = uno, language = 'cpp') => {
  const { doc, pinMap } = circuit.buildSampleCircuit(sample, boardId)
  return { doc, pinMap, boardId, language, code: circuit.sampleCode(sample, boardId, language, pinMap) }
}
const check = item => issues.circuitIssues({ ...item, evaluation: circuit.evaluateFreestyleCircuit(item.doc, item.pinMap, undefined, {}, item.boardId) })
const wrong = item => check(item).filter(issue => issue.severity !== 'todo')
const ids = item => wrong(item).map(issue => issue.id.split(':')[0])
const pin = (partId, pinId) => ({ kind: 'pin', partId, pinId })
const add = (item, from, to) => ({ ...item, doc: { ...item.doc, wires: [...item.doc.wires, { id: 'extra', role: 'signal', from, to }] } })
const has = (end, partId, pinId) => end.kind === 'pin' && end.partId === partId && (!pinId || end.pinId === pinId)
const cut = (item, partId, pinId) => {
  // Sample wires end in breadboard holes, so compare against the strip the pin sits in.
  const strips = nets.createNetIndexV2({ ...item.doc, wires: [] }), strip = strips.netOf(`${partId}:${pinId}`)
  const at = end => has(end, partId, pinId) || end.kind === 'hole' && strips.netOf(end.holeId) === strip
  const wires = item.doc.wires.filter(wire => !at(wire.from) && !at(wire.to))
  assert.ok(wires.length < item.doc.wires.length, `${partId}:${pinId} has a wire to cut`)
  return { ...item, doc: { ...item.doc, wires } }
}
const only = (item, type) => item.doc.parts.find(part => part.type === type).id

test('correct samples raise no error or warning on any runnable board and language', () => {
  const found = []
  for (const board of boards.freestyleBoards) for (const sample of library.freestyleSamples) for (const language of board.languages) {
    const item = build(sample.id, board.id, language)
    // Boards without ADC data in the library are checked separately below.
    const list = wrong(item).map(issue => issue.id)
    if (list.length) found.push(`${board.id} ${sample.id} ${language}: ${list}`)
  }
  assert.deepEqual(found, [])
})

test('a reversed, bridged or half-wired LED is named with the pins to fix', () => {
  const item = build('blink'), led = only(item, 'led')
  // Swap the two strips the LED legs sit in, as a learner swapping two wires would.
  const strips = nets.createNetIndexV2({ ...item.doc, wires: [] }), [a, c] = ['anode', 'cathode'].map(id => strips.netOf(`${led}:${id}`))
  const hole = (from, to) => end => end.kind === 'hole' && strips.netOf(end.holeId) === from ? { ...end, holeId: [...to.holes].find(id => id.endsWith(end.holeId.slice(-1))) } : undefined
  const swap = end => hole(a, c)(end) ?? hole(c, a)(end) ?? end
  const reversed = { ...item, doc: { ...item.doc, wires: item.doc.wires.map(wire => ({ ...wire, from: swap(wire.from), to: swap(wire.to) })) } }
  assert.deepEqual(ids(reversed), ['led-reversed'])
  assert.deepEqual(wrong(reversed)[0].endpoints, [`${led}:anode`, `${led}:cathode`])
  assert.deepEqual(ids(cut(item, led, 'cathode')), ['led-no-return'])
  assert.deepEqual(ids(cut(item, led, 'anode')), ['led-no-source'])
  assert.ok(ids(add(item, pin(led, 'anode'), pin(led, 'cathode'))).includes('led-bridged'))
})

test('an output wired straight to a rail or to another output is reported on every board', () => {
  for (const board of boards.freestyleBoards) {
    const item = build('blink', board.id)
    if (!item.doc.wires.some(wire => has(wire.from, 'board', 'ledOut') || has(wire.to, 'board', 'ledOut'))) continue
    for (const rail of ['gnd', 'vcc']) assert.ok(ids(add(item, pin('board', 'ledOut'), pin('board', rail))).includes('output-short'), `${board.id} ${rail}`)
  }
  assert.ok(ids(add(build('dual-led'), pin('board', 'ledOut'), pin('board', 'trig'))).includes('outputs-joined'))
})

test('code and wires on different pins are reported in both directions', () => {
  const item = build('blink'), name = boards.pinCodeName(uno, item.pinMap.ledOut)
  const moved = { ...item, code: item.code.replace(`LED = ${name}`, 'LED = 7') }
  const [issue] = wrong(moved)
  assert.equal(issue.id, 'code-pin-unwired:7')
  assert.match(issue.title, /D7/); assert.match(issue.title, /D13/)
  assert.match(issue.fix, /13/)
  assert.ok(ids({ ...item, code: item.code.replace(/pinMode\([^;]*;/, '') }).includes('no-pinmode'))
})

test('analogRead on a pin without ADC is reported and A0 written as 0 is not', () => {
  const code = pinName => `void setup() { Serial.begin(9600); }\nvoid loop() { Serial.println(analogRead(${pinName})); }`
  const item = build('night-light')
  assert.ok(ids({ ...item, code: code('8') }).includes('not-adc'))
  assert.ok(!ids({ ...item, code: code('0') }).includes('not-adc'))
  assert.ok(!ids({ ...item, code: code('A0') }).includes('not-adc'))
})

test('a button on an output pin and a floating button input are explained', () => {
  const item = build('button-led'), button = only(item, 'button')
  assert.ok(ids(add(item, pin('board', 'ledOut'), pin(button, 'contactA'))).includes('output-button'))
  assert.ok(ids({ ...item, code: item.code.replace('INPUT_PULLUP', 'INPUT') }).includes('floating-input'))
})

test('an external supply without a shared ground is reported and the load stays off', () => {
  for (const [sample, kind, pins] of [['motor', 'motor', map => ({ [map.ledOut]: { mode: 'output', level: true } })],
    ['servo-pulse', 'servo', map => ({ [map.ledOut]: { mode: 'output', level: true, servoPulseUs: 1500 } })]]) {
    const item = build(sample)
    const works = doc => { const output = circuit.evaluateFreestyleCircuit(doc, item.pinMap, pins(item.pinMap), {}, uno).outputs.find(part => part.kind === kind); return kind === 'motor' ? output.direction === 1 : output.angle === 90 }
    assert.equal(works(item.doc), true, sample)
    const apart = cut(item, 'board', 'gnd')
    assert.ok(ids(apart).includes('no-common-ground'), sample)
    assert.equal(works(apart.doc), false, sample + ' without common ground')
  }
})

test('an isolated battery circuit next to the board is left alone', () => {
  const item = build('blink')
  const doc = { ...item.doc, parts: [...item.doc.parts, { id: 'spare', type: 'battery', mount: { kind: 'bench', lane: 'bottom', order: 9 } }] }
  assert.deepEqual(ids({ ...item, doc }), [])
})

test('pins from arrays or libraries never cause a wrong-pin error', () => {
  const item = build('blink')
  const code = 'int leds[] = {13, 12};\nvoid setup() { for (int i = 0; i < 2; i++) pinMode(leds[i], OUTPUT); }\nvoid loop() { digitalWrite(leds[0], HIGH); }'
  assert.deepEqual(ids({ ...item, code }), [])
  assert.equal(issues.readCodePins('// digitalWrite(4, HIGH);\nvoid setup() {}', uno, 'cpp').written.length, 0)
})
