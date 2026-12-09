import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { test } from 'node:test'
import { createServer } from 'vite'
import { deriveNanoEveryC190R30 } from '../scripts/generate-nanoevery-c190-reference-r30.mjs'

const proposal = JSON.parse(readFileSync('docs/software/nanoevery-c190-reference-r30-proposal.json'))
const { parts, overlayAssetPath, overlaySha256 } = JSON.parse(readFileSync('src/data/nanoEveryC190ReferenceR30.json'))

const registration = existsSync(proposal.registration.path) ? JSON.parse(readFileSync(proposal.registration.path)) : undefined
const hasResearchInputs = registration?.sources.every(source => existsSync(source.path))
test('R30 regenerates the exact model from the approved research inputs', {
  skip: hasResearchInputs ? false : 'Requires the original R30 BOM and placement research files.',
}, () => {
  for (const [path, bytes] of deriveNanoEveryC190R30()) assert.ok(readFileSync(path).equals(bytes))
})

test('R30 exposes four authenticated existing inspection identities', async () => {
  assert.equal(createHash('sha256').update(readFileSync('public' + overlayAssetPath)).digest('hex'), overlaySha256)
  const vite = await createServer({ configFile: false, envDir: false, logLevel: 'silent', server: { middlewareMode: true, watch: null, hmr: false }, optimizeDeps: { noDiscovery: true, include: [] } })
  const fetchDefault = globalThis.fetch
  let overlayBehavior = 'normal'
  try {
    const modules = await Promise.all(['/src/lib/boardCatalogModels.ts', '/src/lib/boardInspection.ts', '/src/components/board/loadBoardGeometry.ts',
      '/src/lib/sourcePrimitiveInspection.ts', '/src/lib/nanoEveryGeometryR26.ts'].map(path => vite.ssrLoadModule(path)))
    const [{ loadLatestBoardCatalogModel }, { boardInspectionFeatures, boardInspectionModel }, { loadBoardGeometry },
      { inspectionDisplayGeometry, hasVerifiedSourceInspection }, { getNanoEveryR26GeometryState }] = modules
    globalThis.fetch = async url => {
      const path = url.split(/[?#]/, 1)[0]
      if (path === overlayAssetPath && overlayBehavior === 'unavailable') return new Response('', { status: 404 })
      const buffer = readFileSync('public' + path)
      if (path === overlayAssetPath && overlayBehavior === 'mismatch') buffer[buffer.length - 3] ^= 1
      return new Response(buffer)
    }
    const manifest = await loadLatestBoardCatalogModel('arduino-nano-every')
    for (const state of ['normal', 'unavailable', 'mismatch']) {
      overlayBehavior = state
      const raw = await loadBoardGeometry(manifest.assetUrl)
      assert.equal(getNanoEveryR26GeometryState(raw).state, 'ready')
      assert.equal(raw.batches.filter(batch => batch.nodeName.startsWith('R26_')).length, 8)
      assert.ok(!raw.batches.some(batch => batch.nodeName.startsWith('R30_')))
      const visible = inspectionDisplayGeometry(raw)
      const display = boardInspectionModel(manifest, visible.nodeBounds, hasVerifiedSourceInspection(raw))
      const features = boardInspectionFeatures(display, visible.nodeBounds)
      for (const part of parts) {
        const feature = features.find(feature => feature.id === part.featureId)
        const original = proposal.parts.find(item => item.featureId === part.featureId)
        assert.deepEqual(feature.cadFootprint.pads, original.pads.map(({ terminal, net }) => ({ number: terminal, net })))
        assert.equal(feature.boxesMm.length, state === 'normal' ? 1 : 0, `${state}: ${part.reference}`)
        assert.equal(feature.cadFootprint.has3dBody, state === 'normal')
        assert.equal(visible.batches.filter(batch => batch.nodeName === part.meshName).length, state === 'normal' ? 6 : 0)
        assert.equal(Boolean(feature.topReference), state === 'normal')
      }
    }
  } finally { globalThis.fetch = fetchDefault; await vite.close() }
})
