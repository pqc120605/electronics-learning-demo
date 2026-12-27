import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { after, test } from 'node:test'
import { needsResearch } from './support/locked-sources.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (specifier.startsWith('.') && context.parentURL?.startsWith('file:')) {
      const path = fileURLToPath(new URL(specifier, context.parentURL))
      if (path.startsWith(root) && !/[.](?:ts|mjs|js|json)$/.test(path)) {
        for (const suffix of ['.ts', '.json']) {
          if (existsSync(path + suffix)) return { url: pathToFileURL(path + suffix).href, shortCircuit: true }
        }
      }
    }
    return next(specifier, context)
  },
  load(url, context, next) {
    if (url.startsWith('file:') && fileURLToPath(url).endsWith('.json')) {
      return { format: 'module', source: 'export default JSON.parse(' + JSON.stringify(readFileSync(fileURLToPath(url), 'utf8')) + ')', shortCircuit: true }
    }
    return next(url, context)
  },
})
after(() => hooks.deregister())

const boardId = 'seeed-xiao-esp32c3'
const proposalPath = 'docs/software/2026-12-08-xiao-c3-switch-reference-bodies-r33-proposal.json'
const basePath = '/models/seeed-xiao-esp32-c3.glb'
const q1Path = '/models/seeed-xiao-esp32-c3-q1-reference-r12.glb'
const switchesPath = '/models/seeed-xiao-esp32-c3-switch-reference-r33.glb'
const ids = ['cad-boot0', 'cad-rst0']
const nodes = ['REFERENCE_R33_BOOT0', 'REFERENCE_R33_RST0']
const approved = JSON.parse(readFileSync(proposalPath))
const bytes = path => {
  const buffer = readFileSync('public' + path)
  return buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength)
}

test('R33 exposes only verified switch bodies under the two existing inspection identities', async t => {
  const { loadBoardCatalogModel } = await import('../src/lib/boardCatalogModels.ts')
  const { loadBoardGeometry } = await import('../src/components/board/loadBoardGeometry.ts')
  const { boardInspectionModel } = await import('../src/lib/boardInspection.ts')
  const { seeedXiaoEsp32C3BoardModel: original } = await import('../src/data/seeedXiaoEsp32C3BoardModel.ts')
  t.mock.method(globalThis, 'fetch', async url => {
    const path = String(url).split(/[?#]/, 1)[0]
    return { ok: true, arrayBuffer: async () => bytes(path) }
  })
  const model = await loadBoardCatalogModel(boardId)
  assert.equal(model.pins.length, 22)
  assert.deepEqual(model.features.map(f => f.id), original.features.map(f => f.id))
  for (const [i, id] of ids.entries()) {
    const feature = model.features.find(f => f.id === id)
    assert.equal(feature.topReference?.nodeName, nodes[i], id)
    assert.equal(feature.cadFootprint.has3dBody, false)
    assert.deepEqual(feature.cadFootprint.pads, original.features.find(f => f.id === id).cadFootprint.pads)
  }
  const parsed = await loadBoardGeometry(model.assetUrl)
  const inspected = boardInspectionModel(model, parsed.nodeBounds, false)
  assert.equal(inspected.sourceInspectionUnavailable, undefined)
  assert(parsed.nodeBounds.some(node => node.nodeName === 'REFERENCE_R12_Q1'))
  for (const [i, name] of nodes.entries()) {
    const node = parsed.nodeBounds.find(node => node.nodeName === name)
    assert(node, name)
    const dimensions = node.max.map((v, axis) => Number(((v - node.min[axis]) * 1000).toFixed(4)))
    assert.deepEqual(dimensions, [2.5, 1.7, 3])
    assert.deepEqual([node.center[0], node.center[2]].map(v => Number((v * 1000).toFixed(4))), approved.targets[i].centerXzMm)
    assert.equal(parsed.batches.filter(batch => batch.nodeName === name).length, 2)
    assert.equal(inspected.features.find(f => f.id === ids[i]).cadFootprint.has3dBody, true)
  }
})

test('R12 and R33 bytes verify independently, and failed layers preserve base data and can retry', async t => {
  const { loadBoardCatalogModel, loadBoardInspectionForAsset } = await import('../src/lib/boardCatalogModels.ts')
  const { loadBoardGeometry } = await import('../src/components/board/loadBoardGeometry.ts')
  let failure = switchesPath
  const fetched = []
  t.mock.method(globalThis, 'fetch', async url => {
    const path = String(url).split(/[?#]/, 1)[0]
    fetched.push(path)
    return { ok: true, arrayBuffer: async () => path === failure ? new ArrayBuffer(16) : bytes(path) }
  })
  const model = await loadBoardCatalogModel(boardId)
  assert.equal(model.assetUrl.split('?')[0], basePath)
  const before = await loadBoardInspectionForAsset(boardId, model.assetUrl)
  assert.equal(before.model.sourceInspectionUnavailable, true)
  assert(before.features.find(f => f.id === 'cad-q1').boxesMm.length)
  for (const id of ids) {
    const feature = before.features.find(f => f.id === id)
    assert.deepEqual(feature.boxesMm, [])
    assert.equal(feature.cadFootprint.has3dBody, false)
    assert.equal(feature.topReference, undefined)
  }
  failure = ''
  const after = await loadBoardInspectionForAsset(boardId, model.assetUrl)
  assert.equal(after.model.sourceInspectionUnavailable, undefined)
  assert(after.features.find(f => f.id === ids[0]).boxesMm.length)
  assert.equal(fetched.filter(path => path === switchesPath).length, 2)

  failure = q1Path
  const parsed = await loadBoardGeometry(model.assetUrl)
  assert(parsed.nodeBounds.some(node => node.nodeName === nodes[0]))
  assert(!parsed.nodeBounds.some(node => node.nodeName === 'REFERENCE_R12_Q1'))
})

test('R33 output is reproducible and rejects any other proposal SHA', {
  skip: needsResearch(JSON.parse(readFileSync(proposalPath)).sources.map(source => source.path)),
}, async () => {
  const { deriveR33Artifacts } = await import('../scripts/generate-xiao-c3-switch-r33.mjs')
  const output = deriveR33Artifacts()
  for (const [path, buffer] of output) assert.deepEqual(readFileSync(path), buffer)
  assert.throws(() => deriveR33Artifacts(Buffer.from('{}')), /approval SHA/)
  assert.equal(createHash('sha256').update(readFileSync(proposalPath)).digest('hex'),
    'abf21d1b3730b6d56a87d270e63e894389f0a25be393909d6579a35fcbfcd982')
})
