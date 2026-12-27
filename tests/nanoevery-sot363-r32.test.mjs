import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { createServer } from 'vite'
import { deriveNanoEverySot363R32 } from '../scripts/generate-nanoevery-sot363-r32.mjs'
import { needsResearch } from './support/locked-sources.mjs'

const proposal = JSON.parse(readFileSync('docs/research/2026-12-07-nanoevery-uart-updi-sot363-r32-proposal.json'))
const source = JSON.parse(readFileSync('src/data/nanoEverySot363ReferenceR32.json'))
const r30 = JSON.parse(readFileSync('src/data/nanoEveryC190ReferenceR30.json'))

test('R32 derives the locked package geometry', {
  skip: needsResearch([...proposal.lockedInputs, proposal.evidence].map(input => input.path)),
}, () => {
  for (const [path, bytes] of deriveNanoEverySot363R32()) assert.ok(readFileSync(path).equals(bytes), path)
})

test('R32 retains the existing top-view frame', () => {
  const png = readFileSync('public' + source.topImagePath)
  const frame = JSON.parse(readFileSync('src/data/boardTopViews.json'))[source.boardId]
  assert.equal(png.readUInt32BE(16), frame.width)
  assert.equal(png.readUInt32BE(20), frame.height)
  assert.ok(!png.equals(readFileSync('public' + frame.image)))
})

test('R32 changes only six display batches and preserves R26 contacts, R30 and lookup metadata', async () => {
  const vite = await createServer({ configFile: false, envDir: false, logLevel: 'silent',
    server: { middlewareMode: true, watch: null, hmr: false }, optimizeDeps: { noDiscovery: true, include: [] } })
  const fetchDefault = globalThis.fetch
  let state = 'unavailable'
  try {
    const [{ loadLatestBoardCatalogModel }, { boardInspectionFeatures, boardInspectionModel }, { loadBoardGeometry },
      { inspectionDisplayGeometry, hasVerifiedSourceInspection }, { getNanoEveryR26GeometryState }, { nanoEveryTopArtworkR32 }] =
      await Promise.all(['/src/lib/boardCatalogModels.ts', '/src/lib/boardInspection.ts', '/src/components/board/loadBoardGeometry.ts',
        '/src/lib/sourcePrimitiveInspection.ts', '/src/lib/nanoEveryGeometryR26.ts', '/src/lib/nanoEverySot363ReferenceR32.ts']
        .map(path => vite.ssrLoadModule(path)))
    globalThis.fetch = async url => {
      const path = url.split(/[?#]/, 1)[0]
      if (path === source.overlayAssetPath && state === 'unavailable') return new Response('', { status: 503 })
      const bytes = readFileSync('public' + path)
      if (path === source.overlayAssetPath && state === 'corrupt') bytes[bytes.length - 3] ^= 1
      return new Response(bytes)
    }
    const model = await loadLatestBoardCatalogModel(source.boardId)
    const inspect = async () => {
      const raw = await loadBoardGeometry(model.assetUrl)
      assert.equal(getNanoEveryR26GeometryState(raw).state, 'ready')
      assert.equal(raw.batches.filter(batch => batch.nodeName.startsWith('R26_')).length, 8)
      assert.equal(raw.batches.filter(batch => source.parts.some(({ meshName }) => meshName === batch.nodeName)).length, 0)
      const visible = inspectionDisplayGeometry(raw)
      const display = boardInspectionModel(model, visible.nodeBounds, hasVerifiedSourceInspection(raw))
      const features = boardInspectionFeatures(display, visible.nodeBounds)
      assert.deepEqual(display.pins.map(item => item.id), model.pins.map(item => item.id))
      assert.equal(new Set(model.pins.map(item => item.id)).size, 38)
      for (const part of r30.parts) assert.ok(features.find(feature => feature.id === part.featureId).topReference)
      return { raw, visible, display, features }
    }
    const fallback = await inspect()
    const batchKeys = ({ batches }) => batches.map(batch => [batch.nodeName, batch.materialIndex])
    state = 'corrupt'
    assert.deepEqual(batchKeys((await inspect()).visible), batchKeys(fallback.visible))
    assert.equal(nanoEveryTopArtworkR32(source.boardId, fallback.features), undefined)
    state = 'valid'
    const { raw, visible, features } = await inspect()
    assert.deepEqual(batchKeys(raw), batchKeys(fallback.raw))
    const remove = new Set(source.removals.flatMap(({ nodeName, materialIndices }) => materialIndices.map(index => JSON.stringify([nodeName, index]))))
    const added = new Set(source.parts.map(item => item.meshName))
    const originals = batchKeys(fallback.visible).filter(item => !remove.has(JSON.stringify(item)))
    assert.equal(batchKeys(fallback.visible).length - originals.length, 6)
    assert.deepEqual(batchKeys(visible).filter(([nodeName]) => !added.has(nodeName)), originals)
    for (const part of source.parts) {
      const feature = features.find(item => item.id === part.featureId)
      const expected = proposal.placement.parts.find(item => item.featureId === part.featureId)
      assert.equal(feature.cadFootprint.has3dBody, true)
      assert.deepEqual(feature.cadFootprint.pads, expected.pads)
      assert.equal(feature.boxesMm.length, 1)
      assert.deepEqual(feature.boxesMm[0].min, part.boundsMm.min)
      assert.deepEqual(feature.boxesMm[0].max, part.boundsMm.max)
      assert.equal(visible.batches.filter(batch => batch.nodeName === part.meshName).length, expected.generatorPrimitives.length)
      assert.equal(feature.roleEvidence, 'source-backed')
    }
    const r20 = features.find(item => item.id === 'model-r20')
    assert.equal(r20.cadFootprint.has3dBody, false)
    assert.deepEqual(r20.boxesMm, [])
    assert.deepEqual(r20.cadFootprint.pads, [{ number: '1', net: 'TX_UPDI' }, { number: '2', net: 'UPDI' }])
    assert.equal(nanoEveryTopArtworkR32(source.boardId, features), source.topImagePath)
  } finally {
    globalThis.fetch = fetchDefault
    await vite.close()
  }
})
