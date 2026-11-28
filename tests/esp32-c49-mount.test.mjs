import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { createServer } from 'vite'

let server, circuit, model, layout, projection, assembly, geometry, nets, edits, schema
before(async () => {
  server = await createServer({ configFile: 'vite.config.ts', logLevel: 'silent', server: { middlewareMode: true } })
  ;[circuit, model, layout, projection, assembly, geometry, nets, edits, schema] = await Promise.all([
    '/src/lib/freestyle/freestyleCircuit.ts',
    '/src/lib/esp32C49Mount.ts',
    '/src/lib/breadboardDiagram.ts',
    '/src/lib/freestyle/freestylePresentation.ts',
    '/src/lib/freestyle/freestyleAssembly.ts',
    '/src/lib/assemblyLayout.ts',
    '/src/lib/circuitNetsV2.ts',
    '/src/lib/circuitDocEdits.ts',
    '/src/lib/circuitDocV2.ts',
  ].map(path => server.ssrLoadModule(path)))
})
after(async () => { await server?.close() })

function workspace(spec = model.ESP32_C49_SPEC, id = 'esp32-devkit') {
  const state = circuit.workspaceWithFreestyleBoard(circuit.blankFreestyleWorkspace(), id)
  return { ...state, doc: circuit.withFreestyleBreadboard(state.doc, spec) }
}

const pin = (partId, pinId) => ({ kind: 'pin', partId, pinId })
const hole = holeId => ({ kind: 'hole', holeId })

test('R1 physical contacts align in 2D and with CAD in 3D at both limits and the default', () => {
  const state = workspace()
  for (const column of [6, 8, 47]) {
    const result = circuit.changeEsp32C49Seat(state, column)
    assert.equal(result.error, undefined)
    const doc = result.doc
    const contacts = model.esp32C49Contacts(column)
    assert.equal(new Set(contacts.map(contact => contact.holeId)).size, 30)
    assert.deepEqual(contacts.filter(contact => contact.hole.row === 'b').map(contact => contact.hole.column), Array.from({ length: 15 }, (_, i) => column + i))
    assert.equal(contacts.filter(contact => contact.hole.row === 'j' && !contact.exposedHoleId).length, 15)
    const art = projection.freestylePresentation(state.boardId, state.pinMap, doc)
    const diagram = layout.buildBreadboardDiagram(doc, art)
    assert.equal(diagram.boardSeated, true)
    assert.equal(diagram.boardPins.length, 30)
    const plan = assembly.freestyleAssembly(doc, state.boardId, state.pinMap)
    assert.equal(plan.placements.find(part => part.partId === 'board').mount, 'breadboard')
    assert.deepEqual(plan.diagnostics, [])
    for (const contact of contacts) {
      const target = diagram.holes.find(hole => hole.id === contact.holeId)
      const marker = diagram.boardPins.find(pin => pin.pinId === contact.pin.id)
      assert.deepEqual([marker.x, marker.y], [target.x, target.y])
      assert.equal(target.covered, true)
      const [holeX,,holeZ] = geometry.assemblyHolePoint(contact.holeId, plan.grid)
      const [pinX,,pinZ] = plan.pinPoints['board:' + contact.pin.id]
      assert.ok(Math.hypot(holeX - pinX, holeZ - pinZ) < 0.1, contact.pin.id)
    }
  }
})

test('R1 rejects incompatible breadboards, cột ngoài phạm vi, va chạm và dây vào lỗ bị che', () => {
  const state = workspace()
  for (const column of [5, 48, 8.5]) assert.ok(circuit.changeEsp32C49Seat(state, column).error)
  assert.ok(circuit.changeEsp32C49Seat(workspace('400-30'), 8).error)
  assert.ok(circuit.changeEsp32C49Seat(workspace(undefined, 'arduino-uno-r3'), 8).error)
  const obstructed = circuit.placePart(state.doc, 'resistor', { col: 12, row: 2 })
  assert.ok(obstructed.partId)
  assert.ok(circuit.changeEsp32C49Seat({ ...state, doc: obstructed.doc }, 8).error)
  const blocked = { id: 'blocked', from: hole('bb1:9b'), to: hole('bb1:29a') }
  const wired = edits.addWire(state.doc, blocked).doc
  assert.ok(circuit.changeEsp32C49Seat({ ...state, doc: wired }, 8).error)
  const { doc } = circuit.changeEsp32C49Seat(state, 8)
  assert.equal(edits.addWire(doc, blocked).doc, doc)
  assert.equal(circuit.canChangeFreestyleBreadboard(doc), false)
})

test('GPIO23 lights a series LED through the exposed C49 contacts, and removal opens the path', () => {
  const state = workspace()
  let { doc } = circuit.changeEsp32C49Seat(state, 8)
  doc = circuit.placePart(doc, 'resistor', { col: 31, row: 2 }).doc
  doc = circuit.placePart(doc, 'led', { col: 39, row: 2 }).doc
  const sized = edits.setPartValue(doc, 'resistor1', { ohm: 220 })
  assert.notEqual(sized.doc, doc, JSON.stringify(sized.issues))
  doc = sized.doc
  const links = [
    ['gpio', hole('bb1:22a'), pin('resistor1', 'a')],
    ['series', pin('resistor1', 'b'), pin('led1', 'anode')],
    ['ground', pin('led1', 'cathode'), hole('bb1:9a')],
  ]
  for (const [id, from, to] of links) {
    const previous = doc
    const result = edits.addWire(doc, { id, from, to })
    doc = result.doc
    assert.notEqual(doc, previous, JSON.stringify(result.issues))
  }
  assert.deepEqual(schema.validateCircuitDoc(doc).filter(issue => issue.severity === 'error'), [])
  const index = nets.createNetIndexV2(doc)
  const key = id => index.netOf(id)?.key
  assert.equal(key('board:ledOut'), key('bb1:22a'))
  assert.equal(key('board:gnd'), key('bb1:9a'))
  assert.equal(key('board:gnd'), key('board:left-2'))
  assert.notEqual(key('board:vcc'), key('board:v5'))
  const art = projection.freestylePresentation(state.boardId, state.pinMap, doc)
  const diagram = layout.buildBreadboardDiagram(doc, art)
  assert.equal(diagram.wires.length, 3)
  assert.deepEqual(diagram.diagnostics, [])
  const plan = assembly.freestyleAssembly(doc, state.boardId, state.pinMap)
  assert.equal(Object.keys(plan.wireEnds).length, 3)
  assert.deepEqual(plan.wireEnds.gpio[0], geometry.assemblyHolePoint('bb1:22a', plan.grid))
  assert.deepEqual(plan.wireEnds.ground[1], geometry.assemblyHolePoint('bb1:9a', plan.grid))
  const lit = (doc, level) => circuit.evaluateFreestyleCircuit(doc, state.pinMap, { 23: { mode: 'output', level } }, {}, state.boardId).litPartIds.has('led1')
  assert.equal(lit(doc, true), true)
  assert.equal(lit(doc, false), false)
  const detached = circuit.changeEsp32C49Seat({ ...state, doc }, null).doc
  assert.deepEqual(detached.wires, doc.wires)
  assert.equal(lit(detached, true), false)
  const restored = circuit.parseFreestyleWorkspace(JSON.stringify({ ...state, doc }))
  assert.ok(restored)
  assert.equal(lit(restored.doc, true), true)
  assert.ok(circuit.parseFreestyleWorkspace(JSON.stringify({ ...state, doc: detached })))
  const wrongMap = { ...state.pinMap, ledOut: 19 }
  assert.equal(circuit.parseFreestyleWorkspace(JSON.stringify({ ...state, doc, pinMap: wrongMap })), null)
})
