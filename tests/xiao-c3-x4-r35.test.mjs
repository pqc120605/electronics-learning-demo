import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { createServer } from 'vite'
import { deriveXiaoC3X4R35 } from '../scripts/generate-xiao-c3-x4-r35.mjs'
const data = JSON.parse(readFileSync('src/data/xiaoC3X4ReferenceR35.json'))
const proposal = JSON.parse(readFileSync('docs/software/xiao-c3-x4-footprint-reference-r35-proposal.json'))
test('R35 produces exactly the approved single package without new contacts', () => {
  for (const [path, bytes] of deriveXiaoC3X4R35()) assert.ok(readFileSync(path).equals(bytes), path)
  assert.deepEqual(data.boundsMm, proposal.referenceGeometry.boundsMm)
  assert.deepEqual(data.topArt.size, [1.6, .5, 2])
})
test('R35 missing/corrupt layer retries independently while keeping R12/R33/R34 and all 22 contacts', async () => {
  const vite = await createServer({ configFile: false, envDir: false, logLevel: 'silent', server: { middlewareMode: true, watch: null, hmr: false }, optimizeDeps: { noDiscovery: true, include: [] } })
  const previousFetch = globalThis.fetch
  let state = 'missing'
  try {
    const [{ loadBoardCatalogModel, loadBoardInspectionForAsset }, { loadBoardGeometry }] = await Promise.all(['/src/lib/boardCatalogModels.ts','/src/components/board/loadBoardGeometry.ts'].map(path => vite.ssrLoadModule(path)))
    globalThis.fetch = async url => {
      const path = String(url).split(/[?#]/, 1)[0]
      if (path === data.assetPath && state === 'missing') return new Response('', { status: 503 })
      const bytes = readFileSync('public' + path)
      if (path === data.assetPath && state === 'corrupt') bytes[bytes.length - 1] ^= 1
      return new Response(bytes)
    }
    const manifest = await loadBoardCatalogModel(data.boardId), original = JSON.stringify(manifest)
    const missing = await loadBoardInspectionForAsset(data.boardId, manifest.assetUrl)
    const feature = missing.features.find(feature => feature.id === data.featureId)
    assert.deepEqual(feature.boxesMm, []); assert.equal(feature.topReference, undefined)
    assert.equal(missing.model.sourceInspectionUnavailable, true)
    for (const id of ['cad-q1','cad-boot0','cad-rst0','cad-usb0']) assert.ok(missing.features.find(row => row.id === id).boxesMm.length, id)
    state = 'corrupt'
    assert.deepEqual((await loadBoardInspectionForAsset(data.boardId, manifest.assetUrl)).features.find(row => row.id === data.featureId).boxesMm, [])
    state = 'valid'
    const ready = await loadBoardInspectionForAsset(data.boardId, manifest.assetUrl)
    const body = ready.features.find(row => row.id === data.featureId)
    assert.equal(body.boxesMm.length, 1); assert.equal(body.cadFootprint.has3dBody, true)
    assert.deepEqual(body.cadFootprint.pads, feature.cadFootprint.pads)
    assert.match(body.safetyNote, /Courtyard/)
    assert.deepEqual(ready.model.pins, manifest.pins); assert.equal(manifest.pins.length, 22)
    assert.equal(JSON.stringify(manifest), original)
    const geometry = await loadBoardGeometry(manifest.assetUrl)
    const box = geometry.nodeBounds.find(node => node.nodeName === data.nodeName)
    for (const key of ['min','max']) for (let axis = 0; axis < 3; axis++) assert.ok(Math.abs(box[key][axis] * 1000 - data.boundsMm[key][axis]) < .001)
    const batch = geometry.batches.find(batch => batch.nodeName === data.nodeName)
    assert.equal(batch.metallic, .17); assert.equal(batch.roughness, .59)
  } finally { globalThis.fetch = previousFetch; await vite.close() }
})
