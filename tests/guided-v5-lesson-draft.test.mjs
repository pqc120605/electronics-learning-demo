import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { createServer } from 'vite'

let server
let api
before(async () => {
  server = await createServer({ configFile: false, envDir: false, logLevel: 'silent',
    server: { middlewareMode: true, watch: null, hmr: false },
    optimizeDeps: { noDiscovery: true, include: [] } })
  const load = p => server.ssrLoadModule('/src/' + p + '.ts')
  api = Object.assign({}, ...await Promise.all([
    'lib/guidedV5LessonDraft', 'lib/circuitGates', 'lib/circuitNets', 'lib/circuitNetsV2',
    'lib/assemblyLayout', 'lib/breadboardDiagram', 'lib/schematicLayoutV2', 'lib/lessonBoardPresentation',
    'lib/circuitStorageV5', 'data/lessonCircuits', 'data/componentRegistry', 'data/simulationTargets',
  ].map(load)))
})
after(async () => { await server?.close() })

const combinations = [
  ['esp32-devkit', 'analog-potentiometer', 'potentiometer', 6],
  ['esp32-devkit', 'analog-ldr', 'ldr', 7],
  ['esp32-devkit', 'ir-alert', 'ir-sensor', 6],
  ['arduino-uno-r3', 'analog-potentiometer', 'potentiometer', 6],
  ['arduino-uno-r3', 'analog-ldr', 'ldr', 7],
  ['arduino-nano-classic', 'analog-potentiometer', 'potentiometer', 6],
  ['arduino-nano-classic', 'ir-alert', 'ir-sensor', 6],
  ['arduino-mega-2560-r3', 'analog-potentiometer', 'potentiometer', 6],
  ['arduino-mega-2560-r3', 'analog-ldr', 'ldr', 7],
]
for (const [boardId, id, primary, count] of combinations) {
  test(boardId + ' ' + id + ' keeps every existing component terminal and wire in v5', () => {
    const { getGuidedV5LessonDraft, circuitForLesson, getComponentDefinition, createNetIndex, createNetIndexV2,
      getSimulationTarget, lessonBoardPresentation, evaluateCircuitGates, buildBreadboardDiagram,
      layoutSchematicV2, getAssemblyPlanV2, saveWorkspaceV5, readWorkspace, V5_WORKSPACE_KEY } = api
    const orig = circuitForLesson(id), doc = getGuidedV5LessonDraft(id, boardId)
    assert.ok(doc && doc.lessonId === id && doc.parts.some(part => part.type === primary))
    assert.equal(doc.wires.length, count)
    assert.deepEqual(doc.wires, orig.wires.map(w => ({ id: w.id,
      from: { kind: 'pin', ...w.from }, to: { kind: 'pin', ...w.to } })))
    for (const part of orig.placed) {
      assert.equal(doc.parts.find(p => p.id === part.id)?.type, part.type)
      assert.equal(doc.parts.find(p => p.id === part.id)?.value?.label, part.value)
    }
    const v4 = createNetIndex(orig.wires), v5 = createNetIndexV2(doc)
    const keys = orig.placed.filter(p => p.type !== 'breadboard').flatMap(p =>
      (getComponentDefinition(p.type)?.pins ?? []).map(pin => p.id + ':' + pin.id))
    for (const [i, a] of keys.entries()) for (const b of keys.slice(i + 1))
      assert.equal(Boolean(v5.netOf(a) && v5.netOf(a).key === v5.netOf(b)?.key), v4.sameNet(a, b), a + ' ↔ ' + b)
    const target = getSimulationTarget(boardId)
    const presentation = lessonBoardPresentation(target, id)
    const gates = evaluateCircuitGates(doc, { presentation }).gates
    assert.deepEqual(gates.filter(g => g.status === 'fail').map(g => g.id), id === 'ir-alert' ? [] : ['G9'])
    assert.equal(gates.find(g => g.id === 'G5')?.status, 'pass')
    assert.ok(gates.find(g => g.id === 'G6')?.diagnostics.every(message => /hơn 3/.test(message)))
    const diagram = buildBreadboardDiagram(doc, presentation)
    assert.deepEqual(diagram.unroutedWires, [])
    assert.equal(diagram.wires.length, count)
    assert.deepEqual(diagram.diagnostics, [])
    const sheet = layoutSchematicV2(doc)
    assert.deepEqual(sheet.diagnostics, [])
    assert.deepEqual(sheet.nets.flatMap(net => net.wireIds).sort(), orig.wires.map(wire => wire.id).sort())
    assert.equal(sheet.parts.find(p => p.type === primary)?.symbolKind, primary === 'potentiometer' ? 'potentiometer' : 'kit-module')
    const plan = getAssemblyPlanV2(doc, { boardId, target, lessonId: id })
    assert.deepEqual(plan.diagnostics, [])
    assert.deepEqual(Object.keys(plan.wireEnds).sort(), orig.wires.map(wire => wire.id).sort())
    assert.ok(Object.values(plan.wireEnds).every(pair => pair.every(point => point.every(Number.isFinite))))
    const state = new Map([['machmo-builder-session', 'unchanged old draft']])
    const storage = { getItem: key => state.get(key) ?? null, setItem: (key, value) => state.set(key, value) }
    const value = { schemaVersion: 5, circuit: doc, layout: {}, boardId, lessonId: id,
      workspaceFields: { code: '// learner code' }, source: { key: 'machmo-builder-session', schemaVersion: 4 }, updatedAt: 1 }
    assert.equal(saveWorkspaceV5(storage, value).status, 'saved')
    assert.deepEqual(readWorkspace(storage), { status: 'v5', value })
    assert.equal(state.get('machmo-builder-session'), 'unchanged old draft')
    assert.ok(state.has(V5_WORKSPACE_KEY))

    if (id !== 'ir-alert' && boardId !== 'esp32-devkit') {
      assert.ok(gates.find(g => g.id === 'G9').diagnostics.some(message => message.includes(target.name)))
      assert.ok(gates.find(g => g.id === 'G9').diagnostics.every(message => !message.includes('ESP32 DevKit')))
    }
  })
}

test('unsupported lessons stay unavailable and unknown symbols still have diagnostics', () => {
  for (const [boardId, lesson] of [
    ['arduino-uno-r3', 'ir-alert'], ['arduino-nano-classic', 'analog-ldr'],
    ['arduino-mega-2560-r3', 'ir-alert'], ['esp32-s3-devkitc-1', 'ir-alert'],
    ['raspberry-pi-pico', 'ir-alert'], ['not-a-catalog-board', 'analog-potentiometer'],
  ]) assert.equal(api.getGuidedV5LessonDraft(lesson, boardId), undefined, boardId + ': ' + lesson)
  for (const id of ['ultrasonic-distance', 'mosfet-switch', 'seven-segment-counter', 'buck-boost-concept', 'dc-motor-driver']) {
    assert.equal(api.getGuidedV5LessonDraft(id, 'esp32-devkit'), undefined)
  }
  const doc = api.getGuidedV5LessonDraft('ir-alert', 'esp32-devkit')
  doc.parts.push({ id: 'unmodeled', type: 'not-in-registry', mount: { kind: 'bench', lane: 'right', order: 8 } })
  const sheet = api.layoutSchematicV2(doc)
  assert.equal(sheet.parts.find(p => p.partId === 'unmodeled')?.symbolKind, 'unsupported')
  assert.ok(sheet.diagnostics.some(d => d.code === 'UNSUPPORTED_SYMBOL' && d.partId === 'unmodeled'))
})
