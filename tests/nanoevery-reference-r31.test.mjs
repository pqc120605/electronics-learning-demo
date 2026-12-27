import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
import { createServer } from 'vite'
import { deriveNanoEveryR31 } from '../scripts/generate-nanoevery-reference-r31.mjs'
import { needsResearch } from './support/locked-sources.mjs'
const data = JSON.parse(readFileSync('src/data/nanoEveryReferenceR31.json'))
const proposal = JSON.parse(readFileSync('docs/software/nanoevery-usb-reset-reference-r31-proposal.json'))

for (const failed of ['R30', 'R31']) test('independent metadata survives unavailable ' + failed + ' module', async () => {
  const suffix = failed === 'R30' ? '/nanoEveryC190ReferenceR30.ts' : '/nanoEveryReferenceR31.ts'
  const vite = await createServer({ configFile: false, envDir: false, logLevel: 'silent',
    plugins: [{ name: 'test-unavailable-reference-module', enforce: 'pre', load(id) { if (id.replaceAll('\\', '/').endsWith(suffix)) return 'throw new Error("reference module unavailable")' } }],
    server: { middlewareMode: true, watch: null, hmr: false }, optimizeDeps: { noDiscovery: true, include: [] } })
  try {
    const { loadLatestBoardCatalogModel } = await vite.ssrLoadModule('/src/lib/boardCatalogModels.ts')
    const model = await loadLatestBoardCatalogModel(data.boardId)
    const retained = failed === 'R30' ? data.parts.map(part => part.featureId) : JSON.parse(readFileSync('src/data/nanoEveryC190ReferenceR30.json')).parts.map(part => part.featureId)
    for (const id of retained) assert.ok(model.features.find(feature => feature.id === id).topReference, id)
    assert.equal(model.pins.length, 38)
  } finally { await vite.close() }
})

const registrationPath = proposal.evidence.registration
const registration = existsSync(registrationPath) ? JSON.parse(readFileSync(registrationPath)) : { sourcesLocked: [] }
test('R31 regenerates the exact files from the approved research inputs', {
  skip: needsResearch([registrationPath, ...registration.sourcesLocked.map(source => source.path)]),
}, () => {
  for (const [path, bytes] of deriveNanoEveryR31()) assert.ok(readFileSync(path).equals(bytes), path)
})

test('R31 geometry has the exact declared envelopes, orientations and visual primitives', async () => {
  for (const part of data.parts) {
    const expected = proposal.geometry.parts.find(item => item.featureId === part.featureId)
    const [u, h, w] = expected.outerEnvelopeUHeightWMm
    const envelope = [Math.abs(u * expected.axisU[0]) + Math.abs(w * expected.axisW[0]), h, Math.abs(u * expected.axisU[1]) + Math.abs(w * expected.axisW[1])]
    for (let axis = 0; axis < 3; axis++) assert.ok(Math.abs(part.boundsMm.max[axis] - part.boundsMm.min[axis] - envelope[axis]) < .0001, part.reference + ':' + axis)
    assert.equal(part.primitives.length, expected.primitives.length)
  }
})

test('R31 independent failure/corruption/retry preserves all R26 contact geometry and R30/R32 layers', async () => {
  const vite = await createServer({ configFile: false, envDir: false, logLevel: 'silent', server: { middlewareMode: true, watch: null, hmr: false }, optimizeDeps: { noDiscovery: true, include: [] } })
  const previousFetch = globalThis.fetch
  let state = 'missing'
  try {
    const [{ loadLatestBoardCatalogModel, loadBoardInspectionForAsset }, { loadBoardGeometry }, { boardInspectionModel, boardInspectionFeatures }, { inspectionDisplayGeometry, hasVerifiedSourceInspection }, { getNanoEveryR26GeometryState }] = await Promise.all([
      '/src/lib/boardCatalogModels.ts','/src/components/board/loadBoardGeometry.ts','/src/lib/boardInspection.ts','/src/lib/sourcePrimitiveInspection.ts','/src/lib/nanoEveryGeometryR26.ts',
    ].map(path => vite.ssrLoadModule(path)))
    globalThis.fetch = async url => {
      const path = String(url).split(/[?#]/, 1)[0]
      if (path === data.overlayAssetPath && state === 'missing') return new Response('', { status: 503 })
      const bytes = readFileSync('public' + path)
      if (path === data.overlayAssetPath && state === 'corrupt') bytes[bytes.length - 1] ^= 1
      return new Response(bytes)
    }
    const model = await loadLatestBoardCatalogModel(data.boardId), original = JSON.stringify(model)
    const inspect = async () => {
      const raw = await loadBoardGeometry(model.assetUrl), visible = inspectionDisplayGeometry(raw)
      const display = boardInspectionModel(model, visible.nodeBounds, hasVerifiedSourceInspection(raw))
      assert.equal(getNanoEveryR26GeometryState(raw).state, 'ready')
      assert.equal(raw.batches.filter(batch => batch.nodeName.startsWith('R26_')).length, 8)
      return { raw, visible, display, features: boardInspectionFeatures(display, visible.nodeBounds) }
    }
    const fallback = await inspect()
    for (const part of data.parts) {
      const feature = fallback.features.find(feature => feature.id === part.featureId)
      assert.deepEqual(feature.boxesMm, []); assert.equal(feature.topReference, undefined)
    }
    state = 'corrupt'
    const corrupt = await inspect()
    assert.deepEqual(corrupt.visible.nodeBounds, fallback.visible.nodeBounds)
    state = 'valid'
    const ready = await inspect()
    assert.deepEqual(ready.raw, fallback.raw, 'R26 proof and original render buffers are untouched')
    assert.deepEqual(ready.display.pins, model.pins); assert.equal(model.pins.length, 38)
    assert.equal(JSON.stringify(model), original)
    const added = new Set(data.parts.map(part => part.meshName))
    assert.deepEqual(ready.visible.batches.filter(batch => !added.has(batch.nodeName)), fallback.visible.batches)
    for (const part of data.parts) {
      const feature = ready.features.find(feature => feature.id === part.featureId)
      assert.equal(feature.boxesMm.length, 1); assert.equal(feature.cadFootprint.has3dBody, true)
      assert.deepEqual(feature.cadFootprint.pads, fallback.features.find(feature => feature.id === part.featureId).cadFootprint.pads)
      assert.match(feature.safetyNote, /tham khảo tự dựng/)
      assert.match(feature.safetyNote, /Không thực thi/)
    }
    const catalog = await loadBoardInspectionForAsset(data.boardId, model.assetUrl)
    for (const part of data.parts) assert.equal(catalog.features.find(feature => feature.id === part.featureId).boxesMm.length, 1, 'Catalog/bench source path:' + part.reference)
    const historicalRaw = await loadBoardGeometry(data.baseAssetPath)
    for (const part of data.parts) assert.ok(inspectionDisplayGeometry(historicalRaw).nodeBounds.some(node => node.nodeName === part.meshName), 'Historical visual path:' + part.reference)
  } finally { globalThis.fetch = previousFetch; await vite.close() }
})
