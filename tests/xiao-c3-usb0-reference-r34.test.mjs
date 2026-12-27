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
const proposalPath = 'docs/software/2026-12-08-xiao-c3-usb0-visible-reference-r34-proposal.json'
const overlayPath = '/models/seeed-xiao-esp32-c3-usb0-reference-r34.glb'
const approval = '7b6d1d2f5db05f5fa3d1f5950f9c6e8fbe51824adb0fb5df2e144378ef640748'
const data = JSON.parse(readFileSync(proposalPath))
const bytes = path => {
  const buffer = readFileSync('public' + path)
  return buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength)
}
const near = (value, target) => assert(Math.abs(value - target) < .0001, value + ' vs ' + target)

test('R34 exposes the verified shell under cad-usb0 and retains existing pads, wires and part identities', async t => {
  const { loadBoardCatalogModel, loadBoardInspectionForAsset } = await import('../src/lib/boardCatalogModels.ts')
  const { loadBoardGeometry } = await import('../src/components/board/loadBoardGeometry.ts')
  const { seeedXiaoEsp32C3BoardModel: base } = await import('../src/data/seeedXiaoEsp32C3BoardModel.ts')
  let blocked = true
  const requests = []
  t.mock.method(globalThis, 'fetch', async url => {
    const path = String(url).split(/[?#]/, 1)[0]
    requests.push(path)
    return { ok: true, arrayBuffer: async () => blocked && path === overlayPath ? new ArrayBuffer(16) : bytes(path) }
  })
  const manifest = await loadBoardCatalogModel(boardId)
  assert.equal(manifest.pins.length, 22)
  assert.deepEqual(manifest.features.map(f => f.id), base.features.map(f => f.id))
  assert.equal(manifest.features.find(f => f.id === 'cad-usb0').topReference?.nodeName, 'REFERENCE_R34_USB0')

  const missing = await loadBoardInspectionForAsset(boardId, manifest.assetUrl)
  assert.equal(missing.model.sourceInspectionUnavailable, true)
  const lookup = missing.features.find(f => f.id === 'cad-usb0')
  assert.equal(lookup.topReference, undefined)
  assert.deepEqual(lookup.boxesMm, [])
  assert.deepEqual(lookup.cadFootprint, base.features.find(f => f.id === 'cad-usb0').cadFootprint)
  for (const id of ['cad-boot0', 'cad-rst0', 'cad-q1']) assert(missing.features.find(f => f.id === id).boxesMm.length, id)

  blocked = false
  const ready = await loadBoardInspectionForAsset(boardId, manifest.assetUrl)
  assert.equal(requests.filter(path => path === overlayPath).length, 2)
  assert.equal(ready.model.sourceInspectionUnavailable, undefined)
  const visual = ready.features.find(f => f.id === 'cad-usb0')
  assert.equal(visual.cadFootprint.has3dBody, true)
  assert.deepEqual(visual.cadFootprint.pads, lookup.cadFootprint.pads)
  assert.equal(visual.boxesMm.length, 1)
  assert.deepEqual(ready.model.pins, manifest.pins)
  const parsed = await loadBoardGeometry(manifest.assetUrl)
  const measured = parsed.nodeBounds.find(node => node.nodeName === 'REFERENCE_R34_USB0')
  for (const [axis, label] of ['min', 'max'].flatMap(label => [0, 1, 2].map(axis => [axis, label]))) {
    near(measured[label][axis] * 1000, data.geometry.boundsMm[label][axis])
  }
})

test('closed GLB primitives preserve an open beveled mouth and contain no contacts beneath the seating plane', async () => {
  const { parseBoardGlb } = await import('../src/components/board/glbParser.ts')
  const { rayTriangle } = await import('../src/components/board/sceneMath.ts')
  const parsed = parseBoardGlb(bytes(overlayPath))
  assert.equal(parsed.nodeBounds[0].nodeName, 'REFERENCE_R34_USB0')
  assert.equal(parsed.batches.length, 3)
  for (const batch of parsed.batches) {
    const vertex = index => Array.from(batch.positions.subarray(index * 3, index * 3 + 3))
    const quantized = index => vertex(index).map(m => Math.round(m * 1e6)).join(',')
    const edges = new Map()
    for (let i = 0; i < batch.indices.length; i += 3) {
      const ids = [0, 1, 2].map(offset => quantized(batch.indices[i + offset]))
      assert.equal(new Set(ids).size, 3)
      for (const offset of [0, 1, 2]) {
        const edge = [ids[offset], ids[(offset + 1) % 3]].sort().join('|')
        edges.set(edge, (edges.get(edge) ?? 0) + 1)
      }
    }
    assert([...edges.values()].every(count => count === 2), 'closed and manifold primitive')
    assert(batch.positions.every((coordinate, index) => index % 3 !== 1 || coordinate * 1000 >= 1.59499))
  }
  function firstHitAt(y, z) {
    const from = [0.170, y / 1000, z / 1000]
    let distance = Infinity
    for (const batch of parsed.batches) {
      const point = index => Array.from(batch.positions.subarray(index * 3, index * 3 + 3))
      for (let i = 0; i < batch.indices.length; i += 3) {
        const points = [0, 1, 2].map(offset => point(batch.indices[i + offset]))
        const hit = rayTriangle(from, [-1, 0, 0], ...points)
        if (hit !== null) distance = Math.min(distance, hit)
      }
    }
    assert(Number.isFinite(distance))
    return (from[0] - distance) * 1000
  }
  near(firstHitAt(1.66, 105.0036), 160.4866)
  near(firstHitAt(3.20, 105.0036), 159.7866)
  near(firstHitAt(3.20, 108.90), 155.1866)
  assert(firstHitAt(1.80, 105.0036) < 160.45 && firstHitAt(1.80, 105.0036) > 160.25, 'sloped inside bevel at lower lip')
})

test('R34 outputs are reproducible and must use the exact approved sources', {
  skip: needsResearch(JSON.parse(readFileSync(proposalPath)).sources.map(source => source.path)),
}, async () => {
  const { deriveR34Artifacts } = await import('../scripts/generate-xiao-c3-usb0-r34.mjs')
  for (const [path, content] of deriveR34Artifacts()) assert.deepEqual(readFileSync(path), content)
  assert.throws(() => deriveR34Artifacts(Buffer.from('{}')), /approval SHA/)
  assert.equal(createHash('sha256').update(readFileSync(proposalPath)).digest('hex'), approval)
})

test('R34 source projection tolerates subpixel crop while other points remain bounded', async () => {
  const { getBoardTopView, projectTopViewPoint } = await import('../src/lib/boardTopView.ts')
  const top = getBoardTopView(boardId)
  const frame = { x: 12, y: -5, width: 250, height: 225 }
  const point = data.geometry.boundsMm.max
  const edge = top.boundsMm.maxX
  const pixel = (edge - top.boundsMm.minX) / top.width
  assert(point[0] > edge)
  assert(point[0] - edge < pixel)
  assert.equal(projectTopViewPoint(top.boundsMm, frame, point), null)
  assert.equal(projectTopViewPoint(top.boundsMm, frame, point, top)?.x, frame.x + frame.width)
  assert.equal(projectTopViewPoint(top.boundsMm, frame, [edge + pixel * 1.01, point[1], point[2]], top), null)
})
