import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { createServer } from 'vite'

let server, fs
before(async () => {
  server = await createServer({ configFile: 'vite.config.ts', logLevel: 'silent', server: { middlewareMode: true } })
  fs = await server.ssrLoadModule('/src/lib/freestyle/freestyleCircuit.ts')
})
after(async () => { await server?.close() })
const pin = (partId, pinId) => ({ kind: 'pin', partId, pinId })
const hole = holeId => ({ kind: 'hole', holeId })
const evaluate = (doc, pins, controls = {}) => fs.evaluateFreestyleCircuit(doc, fs.getFreestyleBoard('arduino-uno-r3').defaultPins, pins, controls, 'arduino-uno-r3')
const shorted = result => result.warnings.some(warning => /nối tắt nguồn/i.test(warning))

test('every approved board diagnoses shorts at physical power terminals without requiring lesson aliases', async () => {
  const pins = await server.ssrLoadModule('/src/lib/boardCircuitPins.ts')
  for (const profile of pins.benchBoardProfiles) {
    const power = profile.pins.find(pin => pin.role === 'power' && pins.canWireBoardPin(pin))
    const ground = profile.pins.find(pin => pin.role === 'ground' && pins.canWireBoardPin(pin))
    assert.ok(power && ground, profile.id)
    const base = fs.createEmptyFreestyleDoc()
    // New C3 documents must explicitly select the approved mapping. Never upgrade
    // an unmarked saved draft implicitly just to make a physical-pin test pass.
    const doc = profile.id === 'seeed-xiao-esp32c3'
      ? pins.installFreshXiaoC3Profile(base, fs.getFreestyleBoard(profile.id).defaultPins)
      : profile.id==='seeed-xiao-esp32-s3'?fs.workspaceWithFreestyleBoard(fs.blankFreestyleWorkspace(),profile.id).doc
      : pins.withBoardPinProfile({ ...base, wires: [] }, profile.id, {})
    assert.equal(doc.parts.find(part=>part.type==='board').boardProfile?.boardId,profile.id)
    const connected = fs.addFreestyleWire(doc, pin('board', power.id), pin('board', ground.id))
    assert.ok(shorted(evaluate(connected)), profile.id + ' physical supply short')
    assert.ok(evaluate(connected).topologyWarnings.some(warning => /Nối tắt nguồn/.test(warning)), 'topology warnings remain available independently of runtime')
    assert.equal(shorted(evaluate(doc)), false, profile.id + ' open supply is not shorted')
  }
})

test('adding or moving a part cannot occupy a hole already containing a jumper endpoint', async () => {
  const { validateCircuitDoc } = await server.ssrLoadModule('/src/lib/circuitDocV2.ts')
  const workspace = fs.defaultFreestyleWorkspace('arduino-uno-r3')
  const resistor = workspace.doc.parts.find(part => part.type === 'resistor'), led = workspace.doc.parts.find(part => part.type === 'led')
  workspace.doc = fs.removePartAndWires(workspace.doc, resistor.id)
  workspace.doc = fs.addFreestyleWire(workspace.doc, pin('board', 'ledOut'), pin(led.id, 'anode'))
  const before = JSON.stringify(workspace.doc)
  const placed = fs.placePart(workspace.doc, 'sn74hc08-r1')
  assert.ok(placed.partId)
  assert.equal(JSON.stringify(workspace.doc), before)
  assert.deepEqual(validateCircuitDoc(placed.doc).filter(issue => issue.severity === 'error'), [], 'automatic placement must preserve a valid wired circuit')
  let occupied = fs.createEmptyFreestyleDoc()
  occupied = fs.addFreestyleWire(occupied, pin('board', 'vcc'), hole('bb1:10c'))
  const exact = fs.placePart(occupied, 'resistor', { col: 10, row: 2 })
  assert.equal(exact.partId, undefined)
  assert.match(exact.error, /dây|đầu|lỗ/i)
  assert.equal(exact.doc, occupied)
  const free = fs.placePart(occupied, 'resistor', { col: 20, row: 2 })
  assert.ok(free.partId)
  const moved = fs.movePart(free.doc, free.partId, { col: 10, row: 2 })
  assert.ok(moved.error)
  assert.equal(moved.doc, free.doc)
})

test('supply shorts are diagnosed through wires and breadboard strips before and during running', () => {
  for (const supply of ['vcc', 'v5']) {
    let doc = fs.createEmptyFreestyleDoc()
    doc = fs.addFreestyleWire(doc, pin('board', supply), hole('bb1:10a'))
    doc = fs.addFreestyleWire(doc, hole('bb1:10e'), pin('board', 'gnd'))
    for (const pins of [undefined, { 13: { mode: 'output', level: true } }, { 13: { mode: 'output', level: false } }]) {
      assert.equal(shorted(evaluate(doc, pins)), true, `${supply}: short must survive GPIO transitions`)
    }
    assert.equal(shorted(evaluate({ ...doc, wires: doc.wires.slice(0, 1) })), false, 'disconnect clears warning')
  }
})

test('resistive loads, isolated strips and unjoined independent supplies are not shorts', () => {
  let doc = fs.createEmptyFreestyleDoc()
  const placed = fs.placePart(doc, 'resistor'); doc = placed.doc
  doc = fs.addFreestyleWire(doc, pin('board', 'v5'), pin(placed.partId, 'a'))
  doc = fs.addFreestyleWire(doc, pin(placed.partId, 'b'), pin('board', 'gnd'))
  assert.equal(shorted(evaluate(doc)), false)
  let isolated = fs.createEmptyFreestyleDoc()
  isolated = fs.addFreestyleWire(isolated, pin('board', 'vcc'), hole('bb1:10a'))
  isolated = fs.addFreestyleWire(isolated, hole('bb1:11a'), pin('board', 'gnd'))
  assert.equal(shorted(evaluate(isolated)), false)
  const battery = fs.placePart(isolated, 'battery')
  isolated = fs.addFreestyleWire(battery.doc, pin(battery.partId, 'positive'), pin('board', 'gnd'))
  assert.equal(shorted(evaluate(isolated)), false, 'one connection between isolated supplies is not a closed short')
  isolated = fs.addFreestyleWire(isolated, pin(battery.partId, 'negative'), pin('board', 'gnd'))
  assert.equal(shorted(evaluate(isolated)), true)
})

test('closed strong switch paths short the supply but open contacts do not', () => {
  const placed = fs.placePart(fs.createEmptyFreestyleDoc(), 'button')
  let doc = fs.addFreestyleWire(placed.doc, pin('board', 'v5'), pin(placed.partId, 'contactA'))
  doc = fs.addFreestyleWire(doc, pin(placed.partId, 'contactB'), pin('board', 'gnd'))
  assert.equal(shorted(evaluate(doc)), false)
  assert.equal(shorted(evaluate(doc, undefined, { [placed.partId]: true })), true)
})

test('missing LED resistor warning is topology based, clears after series repair and detects a bypass', () => {
  const sample = fs.buildSampleCircuit('blink', 'arduino-uno-r3')
  const resistor = sample.doc.parts.find(part => part.type === 'resistor')
  const led = sample.doc.parts.find(part => part.type === 'led')
  let direct = fs.removePartAndWires(sample.doc, resistor.id)
  direct = fs.addFreestyleWire(direct, pin('board', 'ledOut'), pin(led.id, 'anode'))
  for (const pins of [undefined, { 13: { mode: 'output', level: true } }, { 13: { mode: 'output', level: false } }]) {
    const result = evaluate(direct, pins)
    assert.equal(result.outputs.find(item => item.kind === 'led').missingResistor, true)
    assert.match(result.warnings.join('\n'), /thiếu điện trở/)
    assert.equal(evaluate(sample.doc, pins).outputs.find(item => item.kind === 'led').missingResistor, false)
  }
  const bypass = fs.addFreestyleWire(sample.doc, pin('board', 'ledOut'), pin(led.id, 'anode'))
  assert.equal(evaluate(bypass).outputs.find(item => item.kind === 'led').missingResistor, true)
  const disconnected = { ...direct, wires: direct.wires.filter(wire => wire.role !== 'ground') }
  assert.equal(evaluate(disconnected).outputs.find(item => item.kind === 'led').missingResistor, false)
})

test('a cathode-side resistor is also a valid series path', () => {
  const sample = fs.buildSampleCircuit('blink', 'arduino-uno-r3')
  const resistor = sample.doc.parts.find(part => part.type === 'resistor')
  const led = sample.doc.parts.find(part => part.type === 'led')
  let doc = { ...sample.doc, wires: [] }
  doc = fs.addFreestyleWire(doc, pin('board', 'ledOut'), pin(led.id, 'anode'))
  doc = fs.addFreestyleWire(doc, pin(led.id, 'cathode'), pin(resistor.id, 'a'))
  doc = fs.addFreestyleWire(doc, pin(resistor.id, 'b'), pin('board', 'gnd'))
  assert.equal(evaluate(doc, { 13: { mode: 'output', level: true } }).outputs.find(item => item.kind === 'led').missingResistor, false)
})
