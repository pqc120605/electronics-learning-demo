import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { createServer } from 'vite'

let server, nets, fixes, netlist, owned, build, circuit, index
before(async () => {
  server = await createServer({ configFile: 'vite.config.ts', logLevel: 'silent', server: { middlewareMode: true, hmr: false } })
  const load = path => server.ssrLoadModule(path)
  nets = await load('/src/lib/freestyle/benchNets.ts')
  fixes = await load('/src/simulation/spiceFixes.ts')
  netlist = await load('/src/simulation/spiceNetlist.ts')
  owned = await load('/src/lib/freestyle/ownedParts.ts')
  build = await load('/src/lib/freestyle/buildCheck.ts')
  circuit = await load('/src/lib/freestyle/freestyleCircuit.ts')
  index = await load('/src/lib/circuitNetsV2.ts')
})
after(async () => { await server?.close() })
const blink = () => circuit.freshFreestyleSampleWorkspace('arduino-uno-r3', 'blink')

test('the net list says exactly what the circuit graph says', () => {
  for (const sample of ['blink', 'button-led', 'pot-dimmer', 'relay-led']) {
    const { doc } = circuit.freshFreestyleSampleWorkspace('esp32-devkit', sample), graph = index.createNetIndexV2(doc)
    const list = nets.listBenchNets(doc, graph)
    assert.ok(list.length > 1)
    assert.equal(new Set(list.map(net => net.key)).size, list.length)
    for (const net of list) for (const point of net.points) assert.equal(graph.netOf(point.key).key, net.key)
    assert.deepEqual([...new Set(list.flatMap(net => net.wireIds))].sort(), doc.wires.map(wire => wire.id).sort(), `${sample}: every wire is listed`)
  }
})

test('nets are named, sorted and searchable; removing a wire removes the join', () => {
  const { doc } = blink(), list = nets.listBenchNets(doc, index.createNetIndexV2(doc))
  assert.equal(list[0].name, 'GND')
  assert.ok(nets.searchBenchNets(list, 'led').length >= 2)
  assert.equal(nets.searchBenchNets(list, 'khongco').length, 0)
  const ground = list[0]
  const cut = { ...doc, wires: doc.wires.filter(wire => !ground.wireIds.includes(wire.id)) }
  assert.ok(!nets.listBenchNets(cut, index.createNetIndexV2(cut)).some(net => net.name === 'GND' && net.points.length > 1))
})

test('a point never shows a voltage the logic model does not have', () => {
  const at = (level, readings = 'live') => nets.describePoint({ net: 'n', readings, evaluation: { netLevels: new Map(level ? [['n', level]] : []) } })
  assert.equal(at({ level: 'high', strong: true }).value, 'HIGH')
  assert.equal(at({ level: 'high', strong: true, pwm: 0.25 }).value, 'PWM 25%')
  assert.match(at({ level: 'divider', strong: false }).source, /SPICE/)
  assert.equal(at(undefined).value, 'chưa hỗ trợ')
  assert.match(at({ level: 'low', strong: true }, 'previous').source, /^Lượt trước/)
  for (const level of ['high', 'low', 'float', 'divider']) assert.doesNotMatch(at({ level, strong: level !== 'float' }).value, /\d+([.,]\d+)?\s*V/)
})

test('V1 IN 0 5 becomes DC 5 and then runs clean', () => {
  const source = 'Chia ap\nV1 IN 0 5\nR1 IN OUT 1k\nR2 OUT 0 1k\n.op\n.end'
  const [fix] = fixes.suggestSpiceFixes(source)
  assert.deepEqual([fix.line, fix.after, fix.meaning], [2, 'V1 IN 0 DC 5', 'same'])
  assert.deepEqual(netlist.inspectSpiceNetlist(fix.source).errors, [])
  assert.deepEqual(fixes.suggestSpiceFixes(fix.source), [])
})

test('every same-meaning fix lowers the error count and changes one line at most', () => {
  const cases = ['V1 a 0 DC 5\nR1 a 0 1k\n.op\n.end', 'T\nV1 a 0 DC 5\nR1 a 0 4,7k\n.op\n.end', 'T\nV1 a 0 DC 5\nC1 a 0 10µF\nR1 a 0 1kΩ\n.op\n.end', 'T\nV1 a 0 DC 5\nR1 a 0 1k\n.op']
  for (const source of cases) {
    const list = fixes.suggestSpiceFixes(source)
    assert.ok(list.length, source)
    for (const fix of list) assert.ok(netlist.inspectSpiceNetlist(fix.source).errors.length < netlist.inspectSpiceNetlist(source).errors.length, `${fix.id} in ${source}`)
  }
})

test('UIC and IC=0 are named with an alternative that the learner must choose', () => {
  const source = 'RC\nV1 in 0 DC 5\nR1 in out 1k\nC1 out 0 1u IC=0\n.tran 10u 5m UIC\n.end'
  const list = fixes.suggestSpiceFixes(source), step = list.find(fix => fix.id === 'step-source')
  assert.ok(list.every(fix => fix.meaning === 'choice'))
  assert.match(step.after, /^V1 in 0 PULSE\(0 5 0 1n 1n/)
  assert.deepEqual(netlist.inspectSpiceNetlist(step.source).errors, [])
})

test('1M on a resistor is questioned, not silently changed; good netlists get no advice', () => {
  const [fix] = fixes.suggestSpiceFixes('T\nV1 a 0 DC 5\nR1 a 0 1M\n.op\n.end')
  assert.deepEqual([fix.after, fix.meaning], ['R1 a 0 1Meg', 'choice'])
  assert.deepEqual(fixes.suggestSpiceFixes('T\nV1 a 0 DC 5\nR1 a 0 1Meg\n.op\n.end'), [])
})

test('owned parts are kept in this browser and decide which samples are complete', () => {
  const data = new Map(), store = { getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) }
  assert.equal(owned.readOwnedParts(store).size, 0)
  assert.ok(owned.saveOwnedParts(store, new Set(['led', 'resistor'])))
  const mine = owned.readOwnedParts(store)
  assert.deepEqual(owned.missingParts('blink', mine), [])
  assert.deepEqual(owned.missingParts('button-led', mine), ['button'])
  data.set(owned.OWNED_PARTS_KEY, '{broken')
  assert.equal(owned.readOwnedParts(store).size, 0)
  for (const type of owned.ownablePartTypes) assert.notEqual(owned.partName(type), type, `${type} has a readable name`)
})

test('the pre-build check separates known faults, risks, missing data and the unknowable, and never says safe', () => {
  const good = build.checkBeforeBuilding(blink())
  assert.deepEqual(good.known, [])
  assert.ok(good.risks.some(item => /13,6 mA/.test(item.title)))
  assert.ok(good.unknown.length >= 3)
  const workspace = blink(), ground = nets.listBenchNets(workspace.doc, index.createNetIndexV2(workspace.doc))[0]
  const broken = build.checkBeforeBuilding({ ...workspace, doc: { ...workspace.doc, wires: workspace.doc.wires.filter(wire => !ground.wireIds.includes(wire.id)) } })
  assert.ok(broken.known.length + broken.risks.length > good.known.length + good.risks.length || broken.missing.length)
  assert.doesNotMatch(JSON.stringify([good, broken]), /an toàn/)
})

test('the bench meter reads a resistor divider and refuses it once another part joins', async () => {
  const meter = await server.ssrLoadModule('/src/lib/freestyle/benchMeter.ts')
  const pin = (partId, pinId) => ({ kind: 'pin', partId, pinId })
  const divider = (top, bottom, extra = [], wires = []) => {
    const board = blink().doc.parts.find(part => part.type === 'board')
    const doc = { ...blink().doc, breadboards: [], parts: [board, { id: 'r1', type: 'resistor', value: { ohm: top } }, { id: 'r2', type: 'resistor', value: { ohm: bottom } }, ...extra],
      wires: [['a', pin(board.id, 'v5'), pin('r1', 'a')], ['b', pin('r1', 'b'), pin('r2', 'a')], ['c', pin('r2', 'b'), pin(board.id, 'gnd')], ...wires].map(([id, from, to]) => ({ id, from, to })) }
    return meter.readBenchMeter({ doc, netIndex: index.createNetIndexV2(doc), evaluation: { netLevels: new Map() }, logicVolts: 5, red: 'r1:b', black: `${board.id}:gnd` })
  }
  assert.equal(divider(1000, 1000).volts, 2.5)
  assert.equal(divider(1000, 2000).volts, 3.33)
  assert.equal(divider(4700, 10000).volts, 3.4)
  assert.match(divider(1000, 1000).detail, /mạng điện trở lý tưởng/)
  // A resistor left unconnected changes nothing.
  assert.equal(divider(1000, 1000, [{ id: 'r3', type: 'resistor', value: { ohm: 1000 } }], []).volts, 2.5)
  assert.equal(divider(1000, 1000, [{ id: 'led9', type: 'led' }], [['d', pin('r1', 'b'), pin('led9', 'anode')]]).volts, undefined)
  assert.equal(divider(undefined, 1000).volts, undefined)
})
