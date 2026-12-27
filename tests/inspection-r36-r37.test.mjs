import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { test } from 'node:test'
import { createServer } from 'vite'
import { needsResearch } from './support/locked-sources.mjs'

const read = path => JSON.parse(readFileSync(path))
const r36 = read('docs/software/uno-r4-assembly-variant-r36-proposal.json')
const r37 = read('docs/software/xiao-s3-step-switch-roles-r37-proposal.json')
const digest = bytes => createHash('sha256').update(bytes).digest('hex')

test('R36/R37 generated projections remain locked to the exact approved inputs', {
  skip: needsResearch([r36.lockedAudit, ...r36.targets.flatMap(target => target.sourceFiles), ...r37.lockedSources].map(source => source.path)),
}, async () => {
  const { deriveInspectionR36R37 } = await import('../scripts/generate-approved-inspection-r36-r37.mjs')
  for (const [path, bytes] of deriveInspectionR36R37()) assert.ok(readFileSync(path).equals(bytes), path)
})

test('R36 preserves all 97 lookup identities/125 ordered pads and scopes DNP to two assembly SKUs', async () => {
  const vite = await createServer({ configFile: false, envDir: false, logLevel: 'silent', server: { middlewareMode: true, watch: null, hmr: false }, optimizeDeps: { noDiscovery: true, include: [] } })
  try {
    const { loadBoardCatalogModel } = await vite.ssrLoadModule('/src/lib/boardCatalogModels.ts')
    const { withArduinoAssemblyVariantR36 } = await vite.ssrLoadModule('/src/lib/arduinoAssemblyVariantR36.ts')
    const source = read('src/data/arduinoPcbLookupR28.json')
    let itemCount = 0, padCount = 0
    for (const target of source.targets) {
      const model = await loadBoardCatalogModel(target.boardId)
      const before = JSON.stringify(model)
      const changedIds = new Set(r36.targets.find(row => row.boardId === target.boardId)?.entries.map(row => row.featureId) ?? [])
      assert.equal(changedIds.size, target.boardId === 'arduino-uno-r4-minima' ? 10 : target.boardId === 'arduino-uno-r4-wifi' ? 13 : 0)
      for (const item of target.items) {
        itemCount++; padCount += item.pads.length
        const feature = model.features.find(row => row.id === item.featureId)
        assert.deepEqual(feature.cadFootprint.pads, item.pads)
        assert.equal(feature.cadFootprint.has3dBody, false)
        assert.equal(model.hotspots.find(spot => spot.featureId === feature.id).nodeNames.length, 0)
        if (changedIds.has(feature.id)) {
          const sku = r36.targets.find(row => row.boardId === target.boardId).sku
          assert.match(feature.name, /\(DNP\)/)
          assert.ok(feature.safetyNote.includes(sku))
          assert.match(feature.safetyNote, /board thật/)
        }
      }
      assert.deepEqual(withArduinoAssemblyVariantR36(model), model, 'idempotent')
      assert.equal(JSON.stringify(model), before, 'no mutation')
      const incompatible = { ...model, assetVersion: 'unknown-revision' }
      assert.equal(withArduinoAssemblyVariantR36(incompatible), incompatible, 'never apply to another asset revision')
    }
    assert.equal(itemCount, 97); assert.equal(padCount, 125)
  } finally { await vite.close() }
})

test('R37 labels exact existing R/B nodes without changing geometry, membership or pins', async () => {
  const vite = await createServer({ configFile: false, envDir: false, logLevel: 'silent', server: { middlewareMode: true, watch: null, hmr: false }, optimizeDeps: { noDiscovery: true, include: [] } })
  try {
    const { loadBoardCatalogModel } = await vite.ssrLoadModule('/src/lib/boardCatalogModels.ts')
    const { withXiaoS3SwitchRolesR37 } = await vite.ssrLoadModule('/src/lib/xiaoS3SwitchRolesR37.ts')
    const model = await loadBoardCatalogModel(r37.boardId)
    const source = read('src/data/xiaoS3SourceInspectionR27.json')
    for (const part of r37.entries) {
      const feature = model.features.find(row => row.id === part.featureId)
      const original = source.items.find(row => row.featureId === part.featureId)
      assert.equal(feature.name, part.label)
      assert.equal(feature.technicalRole, part.role)
      assert.equal(feature.sourceInspection.nodeName, part.nodeName)
      assert.equal(feature.cadFootprint, undefined)
      assert.match(feature.safetyNote, /Eagle v1.1/)
      assert.match(feature.safetyNote, /pad/)
      assert.deepEqual(model.hotspots.find(spot => spot.featureId === feature.id).nodeNames, [original.nodeName])
    }
    assert.equal(model.pins.length, 14)
    const before = JSON.stringify(model)
    assert.deepEqual(withXiaoS3SwitchRolesR37(model), model)
    assert.equal(JSON.stringify(model), before)
    for (const mismatch of [{ assetVersion: 'other' }, { assetUrl: '/wrong.glb' }, { id: 'other' }]) {
      const wrong = { ...model, ...mismatch }
      assert.equal(withXiaoS3SwitchRolesR37(wrong), wrong)
    }
    assert.equal(digest(readFileSync('public/models/seeed-xiao-esp32-s3.glb')), r37.assetSha256.toLowerCase())
  } finally { await vite.close() }
})
