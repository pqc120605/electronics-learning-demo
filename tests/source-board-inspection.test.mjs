import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { after, before, test } from 'node:test'
import { createServer } from 'vite'

const read = path => JSON.parse(readFileSync(path))
const arduino = read('src/data/arduinoSourceInspectionR23.json')
const adafruit = read('src/data/adafruitSourceInspectionR24.json')
const nano = read('src/data/nanoEverySourceInspectionR25.json')
const nanoR30 = read('src/data/nanoEveryC190ReferenceR30.json')
const nanoR31 = read('src/data/nanoEveryReferenceR31.json')
const xiao = read('src/data/xiaoS3SourceInspectionR27.json')
const originalFetch = globalThis.fetch
const bytesFor = url => readFileSync('public' + url.split(/[?#]/, 1)[0])
const sha = bytes => createHash('sha256').update(bytes).digest('hex')
const glbBinary = bytes => bytes.subarray(20 + bytes.readUInt32LE(12))
let server, models, loadGeometry, display, sourceRouting, inspection, r26, presentation, unavailable = new Set(), changed = new Set(), requests = []

before(async () => {
  server = await createServer({ configFile: false, envDir: false, logLevel: 'silent',
    server: { middlewareMode: true, watch: null, hmr: false }, optimizeDeps: { noDiscovery: true, include: [] } })
  models = await server.ssrLoadModule('/src/lib/boardCatalogModels.ts')
  loadGeometry = (await server.ssrLoadModule('/src/components/board/loadBoardGeometry.ts')).loadBoardGeometry
  sourceRouting = await server.ssrLoadModule('/src/lib/sourcePrimitiveInspection.ts')
  display = sourceRouting.inspectionDisplayGeometry
  inspection = await server.ssrLoadModule('/src/lib/sourceBoardInspection.ts')
  r26 = await server.ssrLoadModule('/src/lib/nanoEveryGeometryR26.ts')
  presentation = await server.ssrLoadModule('/src/lib/freestyle/freestylePresentation.ts')
  globalThis.fetch = async url => {
    assert.ok(url.startsWith('/'), url)
    const path = url.split(/[?#]/, 1)[0]
    requests.push(path)
    if (unavailable.has(path)) return new Response('', { status: 404 })
    const body = bytesFor(path)
    if (changed.has(path)) body[body.indexOf('"generator"') + 13] ^= 1
    return new Response(body)
  }
})
after(async () => { globalThis.fetch = originalFetch; await server?.close() })

test('small synchronous routes refer to the exact underlying source records', async () => {
  const loader = readFileSync('src/lib/sourcePrimitiveInspection.ts', 'utf8')
  for (const name of ['arduinoSourceInspectionR23', 'adafruitSourceInspectionR24', 'nanoEverySourceInspectionR25', 'xiaoS3SourceInspectionR27']) {
    const integrity = createHash('sha256').update(readFileSync(`src/data/${name}.json`)).digest('base64')
    assert.ok(loader.includes(`'${integrity}'`), `${name} browser integrity`)
  }
  for (const family of arduino) {
    const { boardId, basePath, baseSha256, assetUrl, sha256 } = family
    assert.deepEqual(sourceRouting.getPartitionedArduinoAsset(assetUrl), { boardId, basePath, baseSha256, assetUrl, sha256 })
    assert.equal(inspection.sourceInspectionAssetUrl(boardId, `${basePath}?v=legacy`), assetUrl)
    assert.equal(sourceRouting.sourceInspectionBasePath(assetUrl), basePath)
    assert.equal(sourceRouting.getPartitionedArduinoAsset(`${assetUrl}1`), undefined)
  }
  for (const family of [...adafruit, nano, xiao]) {
    const url = family.assetPath + '?v=original'
    assert.equal(sourceRouting.hasSourcePrimitiveModel(url), true)
    assert.deepEqual(await sourceRouting.loadSourcePrimitiveModel(url), family)
  }
  const esp32 = '/models/esp32-devkit-v1-30pin.glb'
  assert.equal(sourceRouting.hasSourcePrimitiveModel(esp32), false)
  assert.equal(await sourceRouting.loadSourcePrimitiveModel(esp32), undefined)
})

for (const target of arduino) test(`${target.boardId} R23 owns every reconstructed source primitive with unchanged BIN`, async () => {
  const original = bytesFor(target.basePath), current = bytesFor(target.assetUrl)
  assert.equal(sha(original), target.baseSha256)
  assert.equal(sha(current), target.sha256)
  assert.ok(glbBinary(current).equals(glbBinary(original)))
  const oldModels = (await server.ssrLoadModule('/src/data/approvedArduinoBoardModels.ts')).approvedArduinoBoardModels
  const { model, features } = await models.loadBoardInspectionForAsset(target.boardId, target.assetUrl)
  const old = oldModels.find(model => model.id === target.boardId)
  assert.deepEqual(model.pins.map(({ id, anchor, netName }) => ({ id, anchor, netName })), old.pins.map(({ id, anchor, netName }) => ({ id, anchor, netName })))
  assert.equal(features.find(feature => feature.id === target.groupId).boxesMm.length, target.items.length)
  const independent = inspection.prioritizeIndividualSourceInspection(features)
  assert.ok(!independent.some(feature => feature.id === target.groupId))
  for (const item of target.items) {
    const feature = features.find(feature => feature.id === item.featureId)
    assert.equal(feature.roleEvidence, 'unverified')
    assert.equal(feature.boxesMm.length, 1)
    assert.deepEqual(feature.cadFootprint.pads, item.pads)
    assert.deepEqual(inspection.getAdditionalSourcePadLookup(feature, target.boardId)?.pads, item.pads)
  }
  const { getFreestyleBoard } = await server.ssrLoadModule('/src/lib/freestyle/freestyleBoards.ts')
  const bench = presentation.freestylePresentation(target.boardId, getFreestyleBoard(target.boardId).defaultPins, { parts: [], breadboards: [] })
  assert.equal(bench.model.assetUrl, target.assetUrl)
  assert.ok(bench.topView && bench.topView.assetSha256 === target.baseSha256)
  assert.ok(model.pins.every(pin => !pin.anchor || bench.pinAnchors[pin.id]?.every((value, axis) => Math.abs(value - pin.anchor[axis] * 1000) < 1e-6)))
})

for (const source of [...adafruit, nano, xiao]) test(`${source.boardId} shows every approved material under exactly one individual node`, async () => {
  const current = await models.loadBoardCatalogModel(source.boardId)
  const original = await loadGeometry(current.assetUrl)
  const viewed = display(original)
  assert.notEqual(original, viewed)
  const overlay = source === nano ? [...nanoR30.parts, ...nanoR31.parts] : []
  const correction = source === nano ? JSON.parse(readFileSync('src/data/nanoEverySot363ReferenceR32.json')) : undefined
  const removals = new Set(correction?.removals.flatMap(item => item.materialIndices))
  const retained = original.batches.filter(batch => batch.nodeName !== source.sourceNode || !removals.has(batch.materialIndex))
  assert.equal(viewed.batches.length, retained.length + overlay.reduce((count, part) => count + part.primitives.length, 0) +
    (correction?.parts.reduce((count, part) => count + part.count, 0) ?? 0))
  assert.ok(original.batches.some(batch => batch.nodeName === source.sourceNode))
  for (let i = 0; i < retained.length; i++) {
    const from = retained[i], to = viewed.batches[i]
    for (const key of ['positions', 'normals', 'indices', 'color', 'materialIndex', 'metallic', 'roughness']) assert.equal(from[key], to[key])
  }
  const { features } = await models.loadBoardInspectionForAsset(source.boardId, current.assetUrl)
  for (const item of source.items) {
    const feature = features.find(feature => feature.id === item.featureId)
    assert.ok(feature, `${source.boardId} is missing ${item.featureId}`)
    const expectedBody = correction?.parts.some(part => part.featureId === item.featureId) ||
      (item.nodeName && !correction?.removals.some(part => part.featureId === item.featureId)) ||
      overlay.some(part => part.featureId === item.featureId)
    assert.equal(feature.boxesMm.length, expectedBody ? 1 : 0, item.featureId)
    const materials = item.materials.filter(index => !removals.has(index))
    assert.deepEqual(viewed.batches.slice(0, retained.length).filter(batch => materials.includes(batch.materialIndex)).map(batch => batch.nodeName), materials.map(() => item.nodeName))
  }
  assert.ok(features.find(feature => feature.id === source.groupId).boxesMm.length)
})

test('Nano Every keeps R26 exact readiness and source lookup never requests the copper overlay', async () => {
  const manifest = await models.loadLatestBoardCatalogModel(nano.boardId)
  const request = r26.getNanoEveryR26GeometryRequest(manifest.assetUrl)
  requests = []
  const { features } = await models.loadBoardInspectionForAsset(manifest.id, manifest.assetUrl)
  assert.equal(features.filter(feature => feature.cadFootprint).length, 52)
  assert.equal(features.flatMap(feature => feature.cadFootprint?.pads ?? []).length, 216)
  assert.match(features.find(feature => feature.id === 'model-r20').safetyNote, /DNP/)
  assert.match(features.find(feature => feature.id === 'model-d3').safetyNote, /DNP/)
  assert.ok(!requests.includes(request.patchAssetPath))
  const original = await loadGeometry(manifest.assetUrl)
  assert.equal(r26.getNanoEveryR26GeometryState(original).state, 'ready')
  assert.equal(r26.getNanoEveryR26GeometryState(display(original)), undefined)
  assert.equal(display(original).batches.filter(batch => batch.nodeName.startsWith('R26_')).length, 8)
  unavailable.add(request.patchAssetPath)
  try {
    const fallback = await loadGeometry(manifest.assetUrl)
    assert.equal(r26.getNanoEveryR26GeometryState(fallback).state, 'unavailable')
    assert.ok(display(fallback).batches.some(batch => batch.nodeName === 'C1'))
    assert.ok(!display(fallback).batches.some(batch => batch.nodeName.startsWith('R26_')))
  } finally { unavailable.clear() }
})

test('changed ownership artifacts leave genuine source geometry available without fine ownership', async () => {
  const { boardInspectionModel, boardInspectionFeatures } = await server.ssrLoadModule('/src/lib/boardInspection.ts')
  for (const source of [adafruit[0], nano, xiao, arduino[0]]) {
    const model = await models.loadBoardCatalogModel(source.boardId)
    changed.add(model.assetUrl.split('?', 1)[0])
    try {
      const raw = await loadGeometry(model.assetUrl), parsed = display(raw)
      assert.equal(raw, parsed)
      const visible = boardInspectionModel(model, parsed.nodeBounds, false)
      const features = boardInspectionFeatures(visible, parsed.nodeBounds)
      const group = features.find(feature => feature.id === source.groupId)
      assert.match(group.safetyNote, /Chưa xác minh/)
      const retained = new Set(parsed.nodeBounds.map(node => node.nodeName))
      assert.ok(group.boxesMm.length >= 1)
      assert.equal(features.find(feature => feature.id === source.items[0].featureId).boxesMm.length, retained.has(source.items[0].nodeName) ? 1 : 0)
    } finally { changed.clear() }
  }
})
