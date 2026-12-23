import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { createServer } from 'vite'

const bytes = readFileSync('docs/software/arduino-remaining-pcb-lookup-r28-proposal.json')
const proposal = JSON.parse(bytes)
const sha = value => createHash('sha256').update(value).digest('hex')

test('R28 supplies every approved PCB row without creating a physical target', async () => {
  assert.equal(sha(bytes), '1df66d90acee31e0adda821f23c33eb911e4c136a3d8f76bbeee1c9470f466ba')
  const vite = await createServer({ configFile: false, envDir: false, logLevel: 'silent', server: { middlewareMode: true, watch: null, hmr: false }, optimizeDeps: { noDiscovery: true, include: [] } })
  try {
    const { loadBoardCatalogModel } = await vite.ssrLoadModule('/src/lib/boardCatalogModels.ts')
    const { boardInspectionFeatures } = await vite.ssrLoadModule('/src/lib/boardInspection.ts')
    const { getAdditionalSourcePadLookup, withSourceBoardInspection } = await vite.ssrLoadModule('/src/lib/sourceBoardInspection.ts')
    const { withArduinoPcbLookupR28 } = await vite.ssrLoadModule('/src/lib/arduinoPcbLookupR28.ts')
    const lockedR28 = JSON.parse(readFileSync('src/data/arduinoPcbLookupR28.json'))
    const { approvedArduinoBoardModels } = await vite.ssrLoadModule('/src/data/approvedArduinoBoardModels.ts')
    let rows = 0, padRows = 0, dnp = 0, literalR28Dnp = 0
    for (const target of proposal.targets) {
      const manifest = await loadBoardCatalogModel(target.boardId)
      const baseline = await withSourceBoardInspection(approvedArduinoBoardModels.find(model => model.id === target.boardId))
      literalR28Dnp += withArduinoPcbLookupR28(baseline, lockedR28).features.filter(feature => feature.id.startsWith('cad-source-pcb-') && feature.name.endsWith('(DNP)')).length
      const actual = boardInspectionFeatures(manifest, [])
      const added = actual.filter(item => item.id.startsWith('cad-source-pcb-'))
      assert.equal(added.length, target.items.length, manifest.id)
      assert.deepEqual(manifest.pins.map(pin => pin.id), baseline.pins.map(pin => pin.id))
      assert.equal(manifest.assetUrl, baseline.assetUrl)
      for (const [index, original] of target.items.entries()) {
        const feature = added[index], footprint = feature.cadFootprint
        assert.equal(feature.id, original.featureId)
        assert.equal(feature.designator, original.reference)
        assert.equal(footprint.footprint, original.footprint)
        assert.equal(footprint.value, original.value)
        assert.equal(footprint.side, original.layer === 'B.Cu' ? 'back' : 'front')
        assert.equal(footprint.rotation, original.rotationDeg)
        assert.equal(footprint.has3dBody, false)
        assert.deepEqual(feature.boxesMm, [])
        const spot = manifest.scenes.find(scene => scene.id === 'pcb').hotspots.find(spot => spot.featureId === feature.id)
        assert.deepEqual(spot.nodeNames, [])
        const lookup = getAdditionalSourcePadLookup(feature, target.boardId)
        assert.equal(lookup.revision, target.revision)
        assert.deepEqual(lookup.pads, original.pads)
        assert.equal(getAdditionalSourcePadLookup(feature, 'arduino-uno-r3'), undefined)
        rows++
        padRows += lookup.pads.length
        dnp += Number(feature.name.endsWith('(DNP)'))
      }
    }
    // The immutable R28 projection still has two literal DNP values. Approved
    // R36 adds assembly-variant status in the current catalog, without changing pad rows.
    assert.equal(literalR28Dnp, 2)
    assert.deepEqual({ rows, padRows, dnp }, { rows: 97, padRows: 125, dnp: 23 })
  } finally { await vite.close() }
})
