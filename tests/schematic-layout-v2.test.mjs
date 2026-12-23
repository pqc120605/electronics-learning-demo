import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { createServer } from 'vite'

let server
let layoutSchematicV2
let getLessonCircuitDoc

before(async () => {
  server = await createServer({ configFile: 'vite.config.ts', logLevel: 'silent', server: { middlewareMode: true } })
  const [layout, fixture] = await Promise.all([
    server.ssrLoadModule('/src/lib/schematicLayoutV2.ts'),
    server.ssrLoadModule('/src/data/lessonCircuitDocs.ts'),
  ])
  layoutSchematicV2 = layout.layoutSchematicV2
  getLessonCircuitDoc = fixture.getLessonCircuitDoc
})

after(async () => { await server?.close() })

test('button teaching layout keeps distinct terminals, exact net membership and role-derived ground', async () => {
  const doc = getLessonCircuitDoc('button-led')
  const { createNetIndexV2 } = await server.ssrLoadModule('/src/lib/circuitNetsV2.ts')
  const index = createNetIndexV2(doc)
  const result = layoutSchematicV2(doc)
  assert.deepEqual(result, layoutSchematicV2(doc))
  for (const part of result.parts) {
    assert.equal(new Set(part.terminals.map(t => `${t.x},${t.y}`)).size, part.terminals.length)
    for (const terminal of part.terminals) assert.ok(terminal.label)
  }
  for (const net of result.nets) {
    assert.deepEqual(net.endpoints, [...index.netOf(net.key).endpoints].sort((a, b) => a.localeCompare(b, 'en')))
    assert.deepEqual(net.holes, [...index.netOf(net.key).holes].sort((a, b) => a.localeCompare(b, 'en')))
    assert.ok(net.segments.every(s => s.from[0] === s.to[0] || s.from[1] === s.to[1]))
    assert.ok(net.junctions.every(([x, y]) => net.segments.filter(s =>
      (s.from[0] === x && s.from[1] === y) || (s.to[0] === x && s.to[1] === y)).length >= 3))
  }
  const ground = result.nets.find(n => n.endpoints.includes('board-1:gnd'))
  assert.equal(ground.role, 'ground')
  assert.ok(ground.junctions.length > 0)
  assert.ok(result.nets.some(n => n.crossings.length > 0))
  assert.ok(result.nets.every(n => n.crossings.every(c => !n.junctions.some(j => j[0] === c[0] && j[1] === c[1]))))
  for (const net of result.nets) for (const [x, y] of net.crossings) {
    assert.ok(net.segments.some(s => s.from[1] === y && s.to[1] === y && Math.min(s.from[0], s.to[0]) < x && x < Math.max(s.from[0], s.to[0])))
    assert.ok(result.nets.some(other => other.key !== net.key && other.segments.some(s => s.from[0] === x && s.to[0] === x && Math.min(s.from[1], s.to[1]) <= y && y <= Math.max(s.from[1], s.to[1]))))
  }
})

test('wire roles never infer a supply and conflicts are diagnosed without a marker', () => {
  const doc = getLessonCircuitDoc('button-led')
  doc.wires.forEach(w => { delete w.role })
  assert.ok(layoutSchematicV2(doc).nets.every(n => n.role === null))
  doc.wires[0].role = 'power'
  assert.equal(layoutSchematicV2(doc).nets.find(n => n.wireIds.includes(doc.wires[0].id)).role, 'power')
  doc.wires[2].role = 'ground'
  doc.wires[3].role = 'power'
  const result = layoutSchematicV2(doc)
  assert.equal(result.nets.find(n => n.wireIds.includes(doc.wires[2].id)).role, null)
  assert.ok(result.diagnostics.some(d => d.code === 'CONFLICTING_ROLES'))
})

test('unsupported parts retain a visible fallback without overlapping the supported lesson symbols', () => {
  const doc = getLessonCircuitDoc('button-led')
  doc.parts.push({ id: 'unknown-1', type: 'unknown-part', mount: { kind: 'bench', lane: 'bottom', order: 1 } })
  const result = layoutSchematicV2(doc)
  const unknown = result.parts.find(p => p.partId === 'unknown-1')
  assert.equal(unknown.symbolKind, 'unsupported')
  assert.ok(result.parts.filter(p => p !== unknown).every(p => Math.abs(p.y - unknown.y) > (p.height + unknown.height) / 2 || Math.abs(p.x - unknown.x) > (p.width + unknown.width) / 2))
})

test('schematic projection uses conventional symbols and the canonical net partition', () => {
  const doc = getLessonCircuitDoc('blink')
  const result = layoutSchematicV2(doc)
  assert.deepEqual(result.parts.filter(part => ['res-1', 'led-1'].includes(part.partId)).map(part => part.symbolKind).sort(), ['led', 'resistor'])
  assert.ok(result.parts.find(part => part.partId === 'board-1').terminals.some(terminal => terminal.key === 'board-1:ledOut' && terminal.label === 'GPIO LED'))
  assert.equal(result.nets.length, 3)
  assert.ok(result.nets.every(net => net.segments.length > 0))
  assert.ok(result.nets.some(net => net.endpoints.includes('res-1:a') && net.endpoints.includes('board-1:ledOut')))
  assert.ok(result.nets.some(net => net.holes.includes('bb1:10a')))
})

test('layout is deterministic, bounded and marks branches separately from crossings', () => {
  const doc = getLessonCircuitDoc('blink')
  doc.parts.push({ id: 'button-1', type: 'button', mount: { kind: 'bench', lane: 'bottom', order: 0 } })
  doc.wires.push({ id: 'w-branch', from: { kind: 'pin', partId: 'button-1', pinId: 'contactA' }, to: { kind: 'hole', holeId: 'bb1:10b' }, role: 'signal' })
  doc.expect.partCount += 1
  doc.expect.wireCount += 1
  const first = layoutSchematicV2(doc)
  const second = layoutSchematicV2(doc)
  assert.deepEqual(first, second)
  assert.ok(first.parts.every(part => part.x >= 0 && part.x <= first.width && part.y >= 0 && part.y <= first.height))
  assert.ok(first.nets.some(net => net.junctions.length > 0))
  assert.ok(first.diagnostics.every(item => typeof item.code === 'string' && typeof item.message === 'string'))
})

// Regression coverage for hiding presentation-only alias branches, not deleting nets.
for (const boardId of ['arduino-uno-r3', 'seeed-xiao-esp32-s3']) {
  test(boardId + ' hides internal alias-only nets without changing blink connectivity', async () => {
    const { defaultFreestyleWorkspace } = await server.ssrLoadModule('/src/lib/freestyle/freestyleCircuit.ts')
    const { createNetIndexV2 } = await server.ssrLoadModule('/src/lib/circuitNetsV2.ts')
    const { doc } = defaultFreestyleWorkspace(boardId, 'blink')
    const snapshot = structuredClone(doc)
    const graph = createNetIndexV2(doc)
    const hasInternal = graph.netsList().some(n => n.wireIds.size === 0 && n.endpoints.size > 1 && [...n.endpoints].every(key => key.startsWith('board:')))
    assert.equal(hasInternal, true)
    const sheet = layoutSchematicV2(doc)
    assert.equal(sheet.nets.length, 3)
    assert.deepEqual(sheet.diagnostics, [])
    for (const schematic of sheet.nets) {
      const electrical = graph.netOf(schematic.key)
      assert.deepEqual(new Set(schematic.endpoints), electrical.endpoints)
      assert.deepEqual(new Set(schematic.wireIds), electrical.wireIds)
    }
    assert.deepEqual(sheet.nets.flatMap(n => n.wireIds).sort(), doc.wires.map(w => w.id).sort())
    assert.deepEqual(doc, snapshot)
  })
}

test('an explicitly wired physical pad has its signed terminal; a truly unknown endpoint still reports a diagnostic', async () => {
  const { defaultFreestyleWorkspace, addFreestyleWire } = await server.ssrLoadModule('/src/lib/freestyle/freestyleCircuit.ts')
  const { boardPartPins } = await server.ssrLoadModule('/src/lib/boardCircuitPins.ts')
  const { doc } = defaultFreestyleWorkspace('seeed-xiao-esp32-s3', 'blink')
  const board = doc.parts.find(p => p.type === 'board')
  const signed = boardPartPins(board).find(p => p.id === 'xiao-s3-d4')
  assert.ok(signed)
  const withWire = addFreestyleWire(doc, { kind: 'pin', partId: board.id, pinId: signed.id }, { kind: 'hole', holeId: 'bb1:1a' })
  const exact = layoutSchematicV2(withWire)
  const schematic = exact.parts.find(p => p.partId === board.id)
  assert.equal(schematic.terminals.find(t => t.key === board.id + ':' + signed.id)?.label, signed.label)
  assert.deepEqual(exact.diagnostics, [])
  const unknown = structuredClone(withWire)
  unknown.wires.at(-1).from.pinId = 'missing-signed-id'
  const invalid = layoutSchematicV2(unknown)
  assert.ok(invalid.diagnostics.some(item => item.code === 'UNRESOLVED_ENDPOINT' && item.message.includes('missing-signed-id')))
})

test('two component leads sharing a real breadboard strip are still shown without a jumper', () => {
  const doc = getLessonCircuitDoc('blink')
  doc.wires = []
  const led = doc.parts.find(p => p.type === 'led')
  const resistor = doc.parts.find(p => p.type === 'resistor')
  led.mount = { ...led.mount, col: 15, row: 3, rotation: 180 }
  resistor.mount = { ...resistor.mount, col: 11, row: 2, rotation: 0 }
  const shared = layoutSchematicV2(doc).nets.find(net => net.endpoints.includes('led-1:cathode') && net.endpoints.includes('res-1:b'))
  assert.ok(shared)
  assert.deepEqual(shared.wireIds, [])
  assert.ok(shared.segments.length > 0)
})

test('a C49 seated physical pad connected through its exposed hole keeps its terminal', async () => {
  const { workspaceWithFreestyleBoard, blankFreestyleWorkspace, withFreestyleBreadboard, changeC49BoardSeat, addFreestyleWire } =
    await server.ssrLoadModule('/src/lib/freestyle/freestyleCircuit.ts')
  const { C49_SPEC, c49Contacts, c49Position } = await server.ssrLoadModule('/src/lib/c49BoardMount.ts')
  const start = workspaceWithFreestyleBoard(blankFreestyleWorkspace(), 'seeed-xiao-esp32-s3')
  start.doc = withFreestyleBreadboard(start.doc, C49_SPEC)
  const seated = changeC49BoardSeat(start, 8)
  assert.ok(seated.doc, seated.error)
  const board = seated.doc.parts.find(p => p.type === 'board')
  const contact = c49Contacts(c49Position(board.boardSeat)).find(pin => pin.id === 'xiao-s3-d4')
  assert.ok(contact?.exposedHoleId)
  const wired = addFreestyleWire(seated.doc, { kind: 'hole', holeId: contact.exposedHoleId }, { kind: 'hole', holeId: 'bb1:30a' })
  assert.equal(wired.wires.length, 1)
  const sheet = layoutSchematicV2(wired)
  const controller = sheet.parts.find(p => p.partId === board.id)
  assert.ok(controller.terminals.some(pin => pin.key === board.id + ':xiao-s3-d4'))
  assert.deepEqual(sheet.diagnostics, [])
})
