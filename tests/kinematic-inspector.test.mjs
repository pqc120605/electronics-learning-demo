import assert from 'node:assert/strict'
import { before, after, test } from 'node:test'
import { createServer } from 'vite'

let server, mesh, catalog, gallery, runtime, lab, evidence
before(async () => {
  server = await createServer({ configFile: false, envDir: false, logLevel: 'silent', cacheDir: '.tmp/agent-checks/redesign-kinematic/node-vite', server: { middlewareMode: true, watch: null, hmr: false }, optimizeDeps: { noDiscovery: true } })
  const load = path => server.ssrLoadModule('/src/' + path + '.ts')
  mesh = await load('lib/kinematicMesh')
  catalog = (await load('data/motionSignalModels')).motionModels
  gallery = (await load('data/partsGallery')).partsGallery
  evidence = await load('lib/catalogEvidence')
  runtime = await load('simulation/motionSignalLab')
  lab = (id, overrides = {}, fault) => {
    const model = catalog.find(m => m.id === id)
    const settings = { ...runtime.modelDefaults(model), ...overrides }
    const { data } = runtime.observe(id, settings, 'arduino-uno-r3', fault)
    return mesh.mechanism(id, settings, data)
  }
})
after(async () => { await server?.close() })
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-7, a + ' != ' + b)
const visuals = ['gear', 'belt', 'screw', 'rack', 'crank', 'lever', 'encoder', 'servo-pulse']

test('only directional kinematics and equilibrium have a solid view; no servo pose inferred from a disconnected SIG', () => {
  for (const model of catalog) assert.equal(Boolean(lab(model.id)), visuals.includes(model.id), model.id)
  assert.equal(lab('servo-pulse', {}, 'ledOut'), undefined)
})

test('bounded non-degenerate solids in mm for every corner of each control envelope', () => {
  for (const id of visuals) {
    const { controls } = catalog.find(m => m.id === id)
    for (let mask = 0; mask < 2 ** controls.length; mask++) {
      const scene = lab(id, Object.fromEntries(controls.map((c, i) => [c.key, mask & 2 ** i ? c.min : c.max])))
      assert.ok(scene.parts.length >= 2 && scene.note && scene.frame.every(Number.isFinite), id)
      assert.ok(scene.faces.length > 10 && scene.faces.length < 7000, id + ':' + scene.faces.length)
      for (const { points, part, normal } of scene.faces) {
        assert.ok(scene.parts[part]?.detail && points.flat().every(Number.isFinite), id)
        near(Math.hypot(...normal), 1)
      }
    }
  }
})

test('pitch radii, direction, rack window and screw travel use the same state as the two-dimensional view', () => {
  const g = lab('gear', { angle: 360, z1: 20, z2: 45, module: 1.5 }).metrics
  near(g.output, -160); near(g.center, 48.75); near(g.d1, 30); near(g.d2, 67.5)
  const b = lab('belt', { angle: 180, d1: 80, d2: 20 }).metrics
  near(b.output, 720); near(b.center, 80 * 260 / 168)
  near(lab('rack', { angle: 540, z1: 20, module: 2 }).metrics.x, 60 * Math.PI)
  near(lab('screw', { angle: 540, lead: 8 }).metrics.x, 12)
  near(lab('lever').metrics.load, 40)
})

test('crank pin follows clockwise convention, both rod endpoints close exactly from nominal lengths', () => {
  for (let angle = 0; angle <= 720; angle += 15) {
    const { pinX, pinY, x } = lab('crank', { angle, radius: 19, rod: 64 }).metrics
    near(Math.hypot(pinX, pinY), 19); near(Math.hypot(x - pinX, pinY), 64)
    if (angle === 90) near(pinY, 19)
  }
  const servo = lab('servo-pulse').metrics
  near(servo.pinX, 0); near(servo.pinY, 20); near(servo.x, Math.sqrt(4500))
})

test('encoder channels stay a quarter cycle apart and negative angles use the signed count', () => {
  const states = [-1, 0, 10, 20, 29].map(angle => lab('encoder', { angle, ppr: 9 }).metrics)
  assert.deepEqual(states.map(s => s.A * 10 + s.B), [1, 0, 10, 11, 11])
  assert.equal(states[0].count, -1); near(states[0].offset, 10)
})

test('catalog scope uses part identity, not a shared package or MCU alias', () => {
  const all = gallery.map(evidence.catalogEvidence)
  assert.equal(all.length, 147)
  assert.equal(all.filter(r => r.placement).length, 108)
  assert.equal(all.filter(r => r.board).length, 14)
  assert.equal(all.filter(r => r.breadboard).length, 2)
  assert.deepEqual(all.filter(r => r.symbol === 'generic' || r.symbol === 'unsupported').map(r => r.id), []) // every placeable part now has its own symbol
  assert.equal(all.filter(r => r.scope === 'reference' || r.scope === 'visual-only').length, 22)
  for (const r of all) {
    assert.ok(r.geometry && r.use && r.source && r.id)
    assert.ok(!r.placement || r.pinCount === r.anchorCount, r.id)
    assert.ok(!r.board || !r.placement)
  }
  const row = id => all.find(r => r.id === id)
  assert.notEqual(row('capacitor').meshId, row('electrolytic').meshId)
  assert.equal(row('servo').scope, 'visual-only')
  assert.deepEqual(row('servo').related.map(m => m.id), ['servo-pulse'])
  assert.deepEqual(row('rotary-encoder').related.map(m => m.id), ['encoder'])
  assert.equal(row('rotary-encoder').placement, undefined)
})

test('orthographic depth and part picker cover all views, motion updates pixels, pose does not mutate dimensions', () => {
  const render = (scene, yaw = 25, pitch = 33) => mesh.renderMechanism(scene, {yaw, pitch, zoom:1}, 460, 260)
  for (const id of visuals) {
    const scene = lab(id), metrics = { ...scene.metrics }
    const a = render(scene), b = render(scene, 0, 0)
    assert.ok(a.ids.filter(i => i >= 0).length > 1500, id)
    assert.ok(a.ids.every(i => i === -1 || scene.parts[i]), id)
    assert.notDeepEqual(a.pixels, b.pixels)
    assert.deepEqual(scene.metrics, metrics)
    const first = catalog.find(m => m.id === id).controls[0]
    const c = render(lab(id, { [first.key]: first.initial + first.step * 3 }))
    if (id !== 'lever') assert.notDeepEqual(a.pixels, c.pixels, id)
  }
})
