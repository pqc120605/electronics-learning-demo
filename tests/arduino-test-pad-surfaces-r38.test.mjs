import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { after, before, test } from 'node:test'
import { createServer } from 'vite'

const config = JSON.parse(readFileSync('src/data/arduinoTestPadSurfacesR38.json'))
const approved = {
  targets: config.targets.map(target => ({
    ...target,
    pins: target.pins.map(pin => ({
      ...pin,
      pinId: pin.id,
      sourceNet: pin.net,
      placement: { modelCentreXzMm: [pin.anchorMm[0], pin.anchorMm[2]], pcbSurfaceYmm: pin.anchorMm[1] },
    })),
  })),
}
let server
let workspaceApi
let pinsApi
let runtimeApi

before(async () => {
  server = await createServer({
    configFile: false,
    envDir: false,
    logLevel: 'silent',
    server: { middlewareMode: true, watch: null, hmr: false },
    optimizeDeps: { noDiscovery: true, include: [] },
  })
  workspaceApi = await server.ssrLoadModule('/src/lib/freestyle/freestyleCircuit.ts')
  pinsApi = await server.ssrLoadModule('/src/lib/boardCircuitPins.ts')
  runtimeApi = await server.ssrLoadModule('/src/lib/nanoEveryUsbTestpointsR26.ts')
})
after(async () => server?.close())

const getBoard = workspace => workspace.doc.parts.find(part => part.type === 'board')

test('all installed pad IDs and literal nets match the approved PCB lookup inventory', () => {
  const lookup = JSON.parse(readFileSync('src/data/arduinoPcbLookupR28.json'))
  assert.equal(config.approvalSha256, '3e2b985f8f92ea7326801b1c57c0fe035c3afb366b9537a8729d8278bc75f5b4')
  assert.deepEqual(config.targets.map(target => target.pins.length), [13, 40, 14])
  for (const target of config.targets) {
    const pcb = lookup.targets.find(board => board.boardId === target.boardId)
    for (const pin of target.pins) {
      const part = pcb.items.find(item => item.featureId === pin.featureId)
      assert.equal(part.reference, pin.reference)
      assert.deepEqual(part.pads, [{ number: pin.pad, net: pin.net }])
    }
  }
  const all = config.targets.flatMap(target => target.pins)
  assert.equal(all.filter(pin => pin.artworkVerified).length, 53)
  assert.deepEqual(all.filter(pin => pin.inspectionOnly).map(pin => pin.reference), ['NC1'])
})

test('current bench selection registers all approved test pads while historical drafts keep their contacts', () => {
  for (const target of approved.targets) {
    const old = workspaceApi.workspaceWithFreestyleBoard(workspaceApi.blankFreestyleWorkspace(), target.boardId)
    const saved = JSON.stringify(old)
    const workspace = workspaceApi.workspaceWithLatestFreestyleBoard(workspaceApi.blankFreestyleWorkspace(), target.boardId)
    const board = getBoard(workspace)
    const profile = pinsApi.getBenchBoardProfile(target.boardId, board.boardProfile)
    assert.deepEqual(profile.pins.filter(pin => pin.id.startsWith('aux-r38-')).map(pin => pin.id).sort(),
      target.pins.map(pin => pin.pinId).sort(), target.boardId)
    for (const pin of target.pins) {
      const found = profile.pins.find(item => item.id === pin.pinId)
      assert.equal(found.net ?? null, pin.sourceNet)
      assert.deepEqual(found.anchorMm, [pin.placement.modelCentreXzMm[0], pin.placement.pcbSurfaceYmm, pin.placement.modelCentreXzMm[1]])
      assert.equal(pinsApi.boardContactInspectionFace(board, board.id + ':' + pin.pinId), pin.side === 'front' ? 'top' : 'bottom')
      const issue = pinsApi.boardPinConnectionIssue(board, pin.pinId)
      if (pin.sourceNet === null) assert.match(issue, /không có kết nối/)
      else assert.equal(issue, undefined)
    }
    assert.equal(pinsApi.getBenchBoardProfile(target.boardId, getBoard(old).boardProfile).pins.some(pin => pin.id.startsWith('aux-r38-')), false)
    assert.equal(JSON.stringify(old), saved)
    assert.ok(workspaceApi.parseFreestyleWorkspace(saved))
  }
})

test('shared trace and firmware guard refuses every wired R38 pad before simulation', () => {
  for (const target of approved.targets) {
    const workspace = workspaceApi.workspaceWithLatestFreestyleBoard(workspaceApi.blankFreestyleWorkspace(), target.boardId)
    assert.equal(runtimeApi.boardContactRuntimeIssue(workspace.doc), undefined)
    const board = getBoard(workspace)
    const legacy = pinsApi.boardPartPins(board).find(pin => !pin.id.startsWith('aux-r38-'))
    for (const pad of target.pins) {
      const doc = {
        ...workspace.doc,
        wires: [{
          id: 'r38',
          from: { kind: 'pin', partId: board.id, pinId: pad.pinId },
          to: { kind: 'pin', partId: board.id, pinId: legacy.id },
        }],
      }
      assert.match(runtimeApi.boardContactRuntimeIssue(doc), /R38.*chưa.*chạy|R38.*chưa.*mô phỏng/i)
    }
  }
})


test('existing drafts gain R38 only in an explicitly saved copy', async () => {
  const { previewArduinoTestPads, saveArduinoTestPadCopy } = await server.ssrLoadModule('/src/lib/freestyle/arduinoTestPadsR38Upgrade.ts')
  const store = new Map()
  const storage = {
    getItem: key => store.get(key) ?? null,
    setItem: (key, value) => store.set(key, value),
    removeItem: key => store.delete(key),
  }
  const key = 'machmo-freestyle-v1'
  const workspace = workspaceApi.workspaceWithFreestyleBoard(workspaceApi.blankFreestyleWorkspace(), 'arduino-nano-esp32')
  const original = JSON.stringify(workspace)
  storage.setItem(key, original)
  const preview = previewArduinoTestPads(workspace, original)
  assert.ok(preview.workspace)
  assert.equal(storage.getItem(key), original)
  assert.equal(JSON.stringify(workspace), original)
  const conflict = { ...workspace, code: 'new edit' }
  assert.match(saveArduinoTestPadCopy(storage, key, preview, conflict).error, /đã thay đổi/)
  assert.equal(storage.getItem(key), original)
  const saved = saveArduinoTestPadCopy(storage, key, preview, workspace)
  assert.equal(storage.getItem(key), saved.raw)
  assert.equal(storage.getItem(saved.archiveKey), original)
  const restored = workspaceApi.parseFreestyleWorkspace(saved.raw)
  assert.ok(restored?.identity?.id)
  assert.ok(pinsApi.boardPinConnectionIssue(getBoard(restored), 'aux-r38-nc1'))
})

test('all R38 IDs project from the same circuit profile into both geometry plans', async () => {
  const { freestylePresentation } = await server.ssrLoadModule('/src/lib/freestyle/freestylePresentation.ts')
  const { freestyleAssembly } = await server.ssrLoadModule('/src/lib/freestyle/freestyleAssembly.ts')
  const { buildBreadboardDiagram } = await server.ssrLoadModule('/src/lib/breadboardDiagram.ts')
  for (const target of approved.targets) {
    const w = workspaceApi.workspaceWithLatestFreestyleBoard(workspaceApi.blankFreestyleWorkspace(), target.boardId)
    const board = getBoard(w)
    const view = freestylePresentation(w.boardId, w.pinMap, w.doc)
    const diagram = buildBreadboardDiagram(w.doc, view)
    const plan = freestyleAssembly(w.doc, w.boardId, w.pinMap)
    assert.deepEqual(plan.arduinoTestPadsR38, { partId: board.id, boardId: target.boardId })
    for (const pad of target.pins) {
      const key = board.id + ':' + pad.pinId
      assert.ok(diagram.boardPins.some(pin => pin.key === key), key)
      assert.ok(plan.pinPoints[key], key)
    }
    const backside = target.pins.find(pad => pad.side === 'back' && pad.sourceNet)
    const header = pinsApi.boardPartPins(board).find(pin => !pin.id.startsWith('aux-r38-'))
    const wWithWire = {
      ...w,
      doc: { ...w.doc, wires: [{ id: 'wired-r38', from: { kind: 'pin', partId: board.id, pinId: backside.pinId },
        to: { kind: 'pin', partId: board.id, pinId: header.id } }] },
    }
    assert.deepEqual(freestyleAssembly(wWithWire.doc, w.boardId, w.pinMap).solderContactEnds?.['wired-r38'], ['bottom', null])
  }
})

test('3D pad picking respects the rotated placement, source face, boundary and closer geometry', async () => {
  const { AssemblyScene } = await server.ssrLoadModule('/src/components/builder/AssemblyScene.ts')
  const { localToWorld, placementMatrix } = await server.ssrLoadModule('/src/lib/assemblyLayout.ts')
  const target = config.targets[0]
  const pad = target.pins.find(pin => pin.shape === 'disk' && pin.side === 'front')
  const placement = {
    partId: 'board', assetUrl: target.assetPath + '?v=' + target.assetSha256.slice(0, 12),
    originMm: [0, -1.686, 0], positionMm: [18, 5, -13], rotationDeg: 90, mount: 'bench',
  }
  const model = placementMatrix(placement)
  const pcb = {
    nodeName: 'PCB', materialIndex: 0, color: [0, 0.5, 0], metallic: 0, roughness: 0.7,
    positions: new Float32Array([-0.03, 0, -0.025, 0.03, 0, -0.025, 0.03, 0, 0.025, -0.03, 0, 0.025]),
    indices: new Uint32Array([0, 1, 2, 0, 2, 3]),
  }
  const boardAsset = { sourceGeometry: {}, min: [-0.03, -0.0017, -0.025], max: [0.03, 0, 0.025], nodes: [], batches: [pcb] }
  const board = { placement, model, asset: boardAsset }
  const scene = Object.assign(Object.create(AssemblyScene.prototype), {
    plan: { arduinoTestPadsR38: { partId: 'board', boardId: target.boardId } },
    elevation: 1.2,
    instances: [board],
  })
  const [x, y, z] = localToWorld(placement, pad.anchorMm)
  const pick = () => scene.pickModel([x / 1000, y / 1000 + 0.1, z / 1000], [0, -1, 0])?.hit
  assert.equal(scene.pickArduinoTestPad(pick()), pad.id)
  scene.elevation = -1.2
  assert.equal(scene.pickArduinoTestPad(pick()), undefined)
  scene.elevation = 1.2
  const outside = [pad.anchorMm[0] + pad.sizeMm[0] / 2 + 0.01, pad.anchorMm[1], pad.anchorMm[2]]
  assert.equal(scene.pickArduinoTestPad({ partId: 'board', nodeName: 'PCB', pointMm: localToWorld(placement, outside) }), undefined)
  const obstruct = { ...pcb, nodeName: 'obstruction', positions: pcb.positions.map((point, i) => i % 3 === 1 ? point + 0.003 : point) }
  scene.instances.push({ placement: { partId: 'obstruction' }, model,
    asset: { min: [-0.03, 0.003, -0.025], max: [0.03, 0.003, 0.025], nodes: [], batches: [obstruct] } })
  const occluded = pick()
  assert.equal(occluded?.partId, 'obstruction')
  assert.equal(scene.pickArduinoTestPad(occluded), undefined)
})
