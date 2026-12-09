import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { after, before, test } from 'node:test'
import { createServer } from 'vite'

let server, models, inspect
const names = ['004', '005', '006', '007', '008'].map(suffix => 'CAD_GEOMETRY_' + suffix)
const ids = names.map(name => 'component-' + name.toLowerCase().replaceAll('_', '-'))
const d2 = 'component-cad-geometry-005'
const exactHash = '28757a63380a'

before(async () => {
  server = await createServer({ configFile: false, envDir: false, logLevel: 'silent',
    server: { middlewareMode: true, watch: null, hmr: false }, optimizeDeps: { noDiscovery: true } })
  ;({ raspberryPiBoardModels: models } = await server.ssrLoadModule('/src/data/raspberryPiBoardModels.ts'))
  inspect = await server.ssrLoadModule('/src/lib/boardInspection.ts')
})
after(async () => server?.close())

test('Pico W maps the five exact existing surfaces to one sourced D2 identity', () => {
  const model = models.find(board => board.id === 'raspberry-pi-pico-w')
  assert.equal(model.assetVersion, exactHash)
  const digest = createHash('sha256').update(readFileSync('public/models/raspberry-pi-pico-w.glb')).digest('hex')
  assert.ok(digest.startsWith(exactHash))
  const led = model.features.find(feature => feature.id === d2)
  assert.equal(led?.designator, 'D2')
  assert.match(led.technicalRole, /WL_GPIO0/)
  assert.match(led.connection, /R3/)
  assert.equal(led.roleEvidence, 'source-backed')
  assert.equal(model.features.filter(feature => ids.includes(feature.id)).length, 1)
  for (const node of names) assert.equal(inspect.boardFeatureAtNode(model, node)?.id, d2)
  assert.notEqual(inspect.boardFeatureAtNode(model, 'CAD_GEOMETRY_009')?.id, d2)
  assert.equal(model.pins.length, 40)
})

test('historic IDs resolve within the exact model without creating additional components', () => {
  const picoW = models.find(board => board.id === 'raspberry-pi-pico-w')
  for (const id of ids) assert.equal(inspect.boardFeatureById(picoW.features, id)?.id, d2)
  assert.equal(inspect.boardFeatureForReference(picoW.features, 'D2')?.id, d2)
  for (const other of models.filter(board => board !== picoW)) {
    assert.ok(!other.features.some(feature => feature.designator === 'D2' && feature.id === d2))
  }
})
