import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { createServer } from 'vite'

const raw = readFileSync(new URL('../docs/research/2026-11-29-c49-direct-board-mount-r2-proposal.json', import.meta.url))
const approved = JSON.parse(raw)
// Historical R2 proposal bytes stay immutable; new C3 seats explicitly select approved R5.
const correctionR5=JSON.parse(readFileSync(new URL('../src/data/xiaoC3PinCorrectionR5.json', import.meta.url)))
const workingProfiles=approved.profiles.map(profile=>profile.workspaceBoardId==='seeed-xiao-esp32c3' ? {...profile,
  contacts:correctionR5.seating.contacts.map(contact=>[contact.pinId,contact.columnOffset,contact.occupiedRow,contact.freeSameStripRow,contact.localPthMm]),
  acceptanceCircuit:correctionR5.seating.acceptanceCircuit} : profile)
let server, circuit, diagram, presentation, assembly, geometry, nets, edits, interpreter, pins
before(async () => {
  server = await createServer({ configFile: 'vite.config.ts', logLevel: 'silent', server: { middlewareMode: true } })
  ;[circuit, diagram, presentation, assembly, geometry, nets, edits, interpreter, pins] = await Promise.all([
    '/src/lib/freestyle/freestyleCircuit.ts', '/src/lib/breadboardDiagram.ts',
    '/src/lib/freestyle/freestylePresentation.ts', '/src/lib/freestyle/freestyleAssembly.ts',
    '/src/lib/assemblyLayout.ts', '/src/lib/circuitNetsV2.ts', '/src/lib/circuitDocEdits.ts', '/src/lib/sketchInterpreter.ts', '/src/lib/boardCircuitPins.ts',
  ].map(path => server.ssrLoadModule(path)))
})
after(async () => { await server?.close() })

const pin = (partId, pinId) => ({ kind: 'pin', partId, pinId })
const hole = holeId => ({ kind: 'hole', holeId })

test('R2 loads the approved mechanical configuration verbatim', () => {
  assert.equal(createHash('sha256').update(raw).digest('hex'), '845120e99d0a922625b9c2ad0dcbdf4b8fe4ab3181906ef2073c90a2c7191234')
  assert.equal(approved.profiles.length, 19)
  assert.equal(approved.profiles.flatMap(profile => profile.contacts).length, 602)
})

for (const profile of workingProfiles) test(profile.boardId + ' seats, routes and drives a distinct LED circuit', () => {
  const boardId = profile.workspaceBoardId
  const initial = circuit.workspaceWithFreestyleBoard(circuit.blankFreestyleWorkspace(), boardId)
  if(boardId==='seeed-xiao-esp32c3'){delete initial.doc.parts[0].boardProfile.auxiliaryRevision;delete initial.doc.parts[0].boardProfile.auxiliarySha256}
  const state = { ...initial, doc: circuit.withFreestyleBreadboard(initial.doc, approved.breadboard.spec) }
  const mount = (current, column) => {
    const result = circuit.changeC49BoardSeat(current, column)
    assert.equal(result.error, undefined)
    return { ...current, ...result }
  }
  const [first, last] = profile.placement.allowedFirstColumnsInclusive
  const column = profile.placement.defaultColumn
  for (const col of [first, column, last]) {
    const next = mount(state, col)
    const art = presentation.freestylePresentation(boardId, next.pinMap, next.doc)
    const layout = diagram.buildBreadboardDiagram(next.doc, art)
    const plan = assembly.freestyleAssembly(next.doc, boardId, next.pinMap)
    const boardProfile=next.doc.parts.find(part=>part.type==='board')?.boardProfile
    const allPins=boardProfile?pins.getBenchBoardProfile(boardProfile.boardId,boardProfile).pins.map(pin=>pin.id):profile.contacts.map(contact=>contact[0])
    assert.deepEqual(new Set(layout.boardPins.map(pin=>pin.pinId)),new Set(allPins),'A versioned full-pin board also exposes non-seated ICSP/test pads')
    assert.equal(layout.boardPins.filter(pin=>pin.holeId).length,profile.contacts.length,'Only approved main header contacts become breadboard seats')
    for(const marker of layout.boardPins.filter(pin=>!profile.contacts.some(contact=>contact[0]===pin.pinId))){assert.equal(marker.holeId,undefined);assert.equal(marker.exposedHoleId,undefined,'Auxiliary/test pads must never acquire a breadboard seat')}
    assert.equal(plan.placements.find(part => part.partId === 'board').rotationDeg, profile.placement.rotationDeg)
    const boxesPerPad = { source: 0, 'extend-tail': 1, 'add-male': 2 }[profile.header.mode]
    assert.equal(plan.boardHeaderBoxes.length, boxesPerPad * profile.contacts.length)
    assert.ok(plan.boardHeaderBoxes.every(box => box.bounds.max[1] > box.bounds.min[1]))
    for (const [pad, offset, row, free] of profile.contacts) {
      const id = 'bb1:' + (col + offset) + row
      const freeId = 'bb1:' + (col + offset) + free
      const marker = layout.boardPins.find(pin => pin.pinId === pad)
      assert.equal(marker.holeId, id)
      assert.equal(marker.exposedHoleId, freeId)
      assert.equal(layout.holes.find(hole => hole.id === id).covered, true)
      assert.equal(layout.holes.find(hole => hole.id === freeId).covered, false)
      const [x,,z] = geometry.assemblyHolePoint(id, plan.grid)
      const [pinX,,pinZ] = plan.pinPoints['board:' + pad]
      assert.ok(Math.hypot(x - pinX, z - pinZ) <= approved.breadboard.toleranceMm)
    }
  }
  assert.ok(circuit.changeC49BoardSeat(state, first - 1).error)
  assert.ok(circuit.changeC49BoardSeat(state, last + 1).error)
  assert.ok(circuit.changeC49BoardSeat(initial, column).error)
  const next = mount(state, column)
  const fixture = profile.acceptanceCircuit
  const r = circuit.placePart(next.doc, 'resistor', { col: 39, row: 2 })
  const led = circuit.placePart(r.doc, 'led', { col: 49, row: 2 })
  assert.ok(r.partId && led.partId)
  let doc = edits.setPartValue(led.doc, r.partId, { ohm: fixture.seriesOhms }).doc
  for (const [id, from, to] of [
    ['w1', hole(fixture.defaultOutputHole), pin(r.partId, 'a')],
    ['w2', pin(r.partId, 'b'), pin(led.partId, 'anode')],
    ['w3', pin(led.partId, 'cathode'), hole(fixture.defaultReturnHole)],
  ]) {
    const result = edits.addWire(doc, { id, from, to })
    assert.notEqual(result.doc, doc, JSON.stringify(result.issues))
    doc = result.doc
  }
  const index = nets.createNetIndexV2(doc)
  assert.equal(index.netOf('board:ledOut').key, index.netOf(fixture.defaultOutputHole).key)
  assert.equal(index.netOf('board:gnd').key, index.netOf(fixture.defaultReturnHole).key)
  assert.notEqual(index.netOf('board:gnd').key, index.netOf('board:ledOut').key)
  assert.equal(diagram.buildBreadboardDiagram(doc, presentation.freestylePresentation(boardId, next.pinMap, doc)).wires.length, 3)
  assert.equal(Object.keys(assembly.freestyleAssembly(doc, boardId, next.pinMap).wireEnds).length, 3)
  assert.deepEqual(assembly.freestyleAssembly(doc, boardId, next.pinMap).narrowJumperEnds, {
    w1: [true, false], w2: [false, false], w3: [false, true],
  })
  const sketch = fixture.sketchPin
  const compiled = interpreter.compileSketch(
    `void setup() { pinMode(${sketch}, OUTPUT); } void loop() { digitalWrite(${sketch}, HIGH); delay(100); digitalWrite(${sketch}, LOW); delay(100); }`,
    circuit.sketchBoardFor(boardId),
  )
  assert.ok(compiled.ok, JSON.stringify(compiled.error))
  const lit = (doc, pins) => circuit.evaluateFreestyleCircuit(doc, next.pinMap, pins, {}, boardId).litPartIds.has(led.partId)
  const high = compiled.run.advance(20).pins
  assert.equal(lit(doc, high), true)
  assert.equal(lit(doc, compiled.run.advance(100).pins), false)
  const detached = mount({ ...next, doc }, null)
  assert.deepEqual(detached.doc.wires, doc.wires)
  assert.equal(lit(detached.doc, high), false)
  const restored = circuit.parseFreestyleWorkspace(JSON.stringify({ ...next, doc }))
  assert.equal(lit(restored.doc, high), true)
  assert.equal(circuit.parseFreestyleWorkspace(JSON.stringify({ ...next, boardId: 'esp32-devkit', doc })), null)
})
