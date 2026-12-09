import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { after, before, test } from 'node:test'
import { createServer } from 'vite'

const approved = JSON.parse(readFileSync('docs/software/adafruit-source-test-pad-surfaces-r39-proposal.json'))
let server, workspace, pins, guards
before(async () => {
  server = await createServer({ configFile: false, envDir: false, logLevel: 'silent',
    server: { middlewareMode: true, watch: null, hmr: false }, optimizeDeps: { noDiscovery: true } })
  workspace = await server.ssrLoadModule('/src/lib/freestyle/freestyleCircuit.ts')
  pins = await server.ssrLoadModule('/src/lib/boardCircuitPins.ts')
  guards = await server.ssrLoadModule('/src/lib/nanoEveryUsbTestpointsR26.ts')
})
after(async () => server?.close())

const boardPart = ws => ws.doc.parts.find(part => part.type === 'board')
const blank = () => workspace.blankFreestyleWorkspace()

test('new workspaces expose all six R39 contacts with the exact source nets, faces and wire anchors', () => {
  assert.equal(createHash('sha256').update(readFileSync('docs/software/adafruit-source-test-pad-surfaces-r39-proposal.json')).digest('hex'),
    '2895ca58473792b59b7e3b5734c7202f8789ce333da5a6d06017787753c980f7')
  for (const target of approved.targets) {
    const current = workspace.workspaceWithLatestFreestyleBoard(blank(), target.boardId)
    const board = boardPart(current)
    assert.equal(pins.boardProfileIssue(board.boardProfile), undefined)
    const found = pins.getBenchBoardProfile(target.boardId, board.boardProfile).pins.filter(pin => pin.id.startsWith('aux-r39-'))
    assert.equal(found.length, target.contacts.length, target.boardId)
    for (const source of target.contacts) {
      const pin = found.find(candidate => candidate.id === source.contactId)
      assert.equal(pin?.net, source.literalSourceNet)
      assert.equal(pin?.header, source.sourceReference)
      assert.equal(pin?.pad, source.sourcePin)
      assert.deepEqual(pin?.anchorMm, source.wireAnchorMm)
      assert.equal(pins.boardContactInspectionFace(board, board.id + ':' + pin.id), source.side === 'front' ? 'top' : 'bottom')
      assert.equal(pins.boardPinConnectionIssue(board, pin.id), undefined)
      const end = { kind: 'pin', partId: board.id, pinId: pin.id }
      const other = { ...end, pinId: pins.boardPartPins(board).find(candidate => !candidate.id.startsWith('aux-r39-')).id }
      const wire = { id: 'r39-wire', from: end, to: other }
      assert.equal(guards.boardContactRuntimeIssue(current.doc), undefined)
      assert.match(guards.boardContactRuntimeIssue({ ...current.doc, wires: [wire] }), /R39.*thụ động/i)
    }
  }
})

test('historical drafts are readable without adopting R39', () => {
  for (const target of approved.targets) {
    const old = workspace.workspaceWithFreestyleBoard(blank(), target.boardId)
    const raw = JSON.stringify(old)
    const parsed = workspace.parseFreestyleWorkspace(raw)
    assert.ok(parsed)
    assert.equal(pins.getBenchBoardProfile(target.boardId, boardPart(parsed).boardProfile).pins.some(pin => pin.id.startsWith('aux-r39-')), false)
    assert.equal(JSON.stringify(old), raw)
  }
})



test('only literal same-board nets join, and an R39 profile cannot be moved to a different board', () => {
  const qt = approved.targets[0].boardId
  const feather = approved.targets[1].boardId
  const board = boardPart(workspace.workspaceWithLatestFreestyleBoard(blank(), qt))
  const joins = pins.boardPinNetJoins(board)
  assert.deepEqual(joins.filter(pair => pair.some(id => id.startsWith('aux-r39-'))), [['jp3-6', 'aux-r39-gnd']])
  assert.match(pins.boardProfileIssue({ ...board.boardProfile, boardId: feather, adafruitTestPadSha256: 'invalid' }), /R39/)
  const wrongBoard = boardPart(workspace.workspaceWithLatestFreestyleBoard(blank(), 'arduino-uno-r4-minima'))
  assert.match(pins.boardProfileIssue({ ...wrongBoard.boardProfile, adafruitTestPadRevision: board.boardProfile.adafruitTestPadRevision,
    adafruitTestPadSha256: board.boardProfile.adafruitTestPadSha256 }), /R38/)
})

test('rendered R39 surface boundaries exclude drilled bores and compound pad cut-outs', async () => {
  const padModule = await server.ssrLoadModule('/src/lib/arduinoTestPadSurfacesR38.ts')
  const { AssemblyScene } = await server.ssrLoadModule('/src/components/builder/AssemblyScene.ts')
  const { localToWorld } = await server.ssrLoadModule('/src/lib/assemblyLayout.ts')
  for (const target of approved.targets) {
    const placed = { partId: 'board', assetUrl: target.model.path.replace(/^public/, ''),
      originMm: [3, -1, 2], positionMm: [12, 5, -4], rotationDeg: 90, mount: 'bench' }
    const scene = Object.assign(Object.create(AssemblyScene.prototype), {
      plan: { arduinoTestPadsR38: { partId: 'board', boardId: target.boardId },
        adafruitTestPadGeometry: JSON.parse(readFileSync('public/models/' + target.boardId + '.r39-pad-geometry.json')) },
      instances: [{ placement: placed, asset: { sourceGeometry: {} } }],
    })
    const hit = (pointMm, nodeName = 'PCB') => ({ partId: 'board', nodeName, pointMm: localToWorld(placed, pointMm) })
    const installed = padModule.arduinoTestPadTarget(target.boardId)
    for (const source of target.contacts) {
      const pad = installed.pins.find(item => item.id === source.contactId)
      const [x, y, z] = pad.anchorMm
      assert.ok(padModule.testPadGeometryContains(scene.plan.adafruitTestPadGeometry.pads[pad.id], x, z))
      scene.elevation = pad.side === 'front' ? 1.2 : -1.2
      assert.equal(scene.pickArduinoTestPad(hit(pad.anchorMm)), pad.id)
      assert.equal(scene.pickArduinoTestPad(hit(pad.anchorMm, 'real package above the copper')), undefined)
      assert.equal(scene.pickArduinoTestPad(hit([x, y, z + 3])), undefined)
      for (const bore of source.copper.boreMask ?? []) {
        assert.equal(scene.pickArduinoTestPad(hit([bore.centreXzMm[0], y, bore.centreXzMm[1]])), undefined)
      }
      if (source.copper.shape === 'eagle-package-compound') {
        const [px, py] = source.copper.originEagleMm
        const [offsetX, offsetZ] = [target.sourceControl.x, target.sourceControl.z]
        assert.equal(scene.pickArduinoTestPad(hit([px + offsetX, y, offsetZ - py])), undefined, 'Literal polarity cut-out')
      }
      scene.elevation = -scene.elevation
      assert.equal(scene.pickArduinoTestPad(hit(pad.anchorMm)), undefined)
    }
  }
})



test('R39 endpoints load synchronously while only the requested board fetches its exact copper', async () => {
  const module = await server.ssrLoadModule('/src/lib/arduinoTestPadSurfacesR38.ts')
  const qt = approved.targets[0].boardId
  const feather = approved.targets[1].boardId
  const originalFetch = globalThis.fetch
  const requests = []
  try {
    globalThis.fetch = async (url, options) => {
      const path = new URL(url, 'https://bench.invalid').pathname
      requests.push({path, cache: options.cache})
      if (path.includes(qt) && requests.length === 1) return new Response('{}', {status: 200})
      return new Response(readFileSync('public' + path))
    }
    const ws = workspace.workspaceWithLatestFreestyleBoard(blank(), qt)
    assert.ok(pins.boardPartPins(boardPart(ws)).some(pin => pin.id === 'aux-r39-vbat'))
    assert.equal(requests.length, 0)
    assert.equal(await module.loadAdafruitTestPadGeometry('esp32-devkit'), undefined)
    await assert.rejects(module.loadAdafruitTestPadGeometry(qt), /SHA-256/)
    const [next, shared] = await Promise.all([module.loadAdafruitTestPadGeometry(qt), module.loadAdafruitTestPadGeometry(qt)])
    assert.equal(next, shared)
    assert.equal((await module.loadAdafruitTestPadGeometry(qt)), next)
    assert.equal(next.boardId, qt)
    assert.equal(next.pads['aux-r39-vbat'].rings.length > 0, true)
    assert.equal((await module.loadAdafruitTestPadGeometry(feather)).boardId, feather)
    assert.equal(requests.length, 3)
    assert.ok(requests[0].path.includes(qt) && requests[1].path.includes(qt) && requests[2].path.includes(feather))
    assert.equal(requests[1].cache, 'reload')
  } finally { globalThis.fetch = originalFetch }
})
