import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { readFileSync } from 'node:fs'
import { createServer } from 'vite'

let server, pins, circuit, nets, geometry
before(async () => {
  server = await createServer({ configFile: 'vite.config.ts', envDir: false, logLevel: 'silent', server: { middlewareMode: true } })
  pins = await server.ssrLoadModule('/src/lib/boardCircuitPins.ts')
  circuit = await server.ssrLoadModule('/src/lib/circuitDocV2.ts')
  nets = await server.ssrLoadModule('/src/lib/circuitNetsV2.ts')
  geometry = await server.ssrLoadModule('/src/lib/mountResolve.ts')
})
after(async () => { await server?.close() })
const snapshot = JSON.parse(readFileSync('docs/research/2026-11-29-bench-full-pin-inspection-r1-snapshot.json'))
const auxR2 = JSON.parse(readFileSync('docs/software/2026-11-29-bench-aux-pin-inspection-r2-proposal.json'))
const empty = () => ({ schema: 2, lessonId: 'freestyle', breadboards: [], parts: [{ id: 'board', type: 'board', mount: { kind: 'bench', lane: 'left', order: 0 } }], wires: [], expect: { partCount: 1, wireCount: 0, netCount: 0 } })

test('a saved RL load shows both numeric values when its optional label is absent', async () => {
  const { circuitPartValueText } = await server.ssrLoadModule('/src/lib/breadboardDiagram.ts')
  const { createR5Fixture } = await server.ssrLoadModule('/src/simulation/catalogR5Fixtures.ts')
  const { doc } = createR5Fixture('drv8833')
  const motor = doc.parts.find(part => part.id === 'motor-a')
  const { label, ...values } = motor.value
  assert.equal(circuitPartValueText(motor), label)
  assert.equal(circuitPartValueText({ ...motor, value: values }), '12 Ω · 8 mH')
})

test('R7 nominal body projection is source gated and remains distinct from the source lands', async () => {
  const view = await server.ssrLoadModule('/src/lib/boardTopView.ts')
  assert.equal(typeof view.projectReferenceBodyOutline, 'function', 'Reference-body projection has not been implemented')
  const proposal = JSON.parse(readFileSync('docs/software/2026-11-30-arduino-usb-protection-bodies-r7-proposal.json'))
  for (const target of proposal.targets) {
    const top = view.getBoardTopView(target.boardId)
    for (const site of target.sites) {
      const [x, z] = site.sourcePcbCentreXzMm
      const body = { originalAssetSha256: target.sources.find(source => source.path.endsWith('.glb')).sha256, side: site.side,
        boundsMm: { min: [x - .8, 1.595, z - .425], max: [x + .8, 2.105, z + .425] } }
      const rect = view.projectReferenceBodyOutline(top, body)
      assert.ok(rect, target.boardId + ':' + site.reference)
      assert.ok(Math.abs(rect.width - 1.6 * top.width / (top.boundsMm.maxX - top.boundsMm.minX)) < 1e-8)
      assert.ok(Math.abs(rect.height - .85 * top.height / (top.boundsMm.maxZ - top.boundsMm.minZ)) < 1e-8)
      assert.ok(Math.abs(rect.x - (x - .8 - top.boundsMm.minX) * top.width / (top.boundsMm.maxX - top.boundsMm.minX)) < 1e-8)
      assert.ok(Math.abs(rect.y - (z - .425 - top.boundsMm.minZ) * top.height / (top.boundsMm.maxZ - top.boundsMm.minZ)) < 1e-8)
      assert.equal(view.projectReferenceBodyOutline(top, { ...body, originalAssetSha256: '0'.repeat(64) }), null)
      assert.equal(view.projectReferenceBodyOutline(top, { ...body, side: 'back' }), null)
      assert.equal(view.projectReferenceBodyOutline(top, { ...body, boundsMm: { min: [NaN, 0, 0], max: [1, 1, 1] } }), null)
      assert.equal(view.projectReferenceBodyOutline(top, { ...body, boundsMm: { min: [1, 1, 1], max: [0, 0, 0] } }), null)
    }
  }
})

test('R7 bench rendering uses the canonical top-view identity for Mega aliases and preserves package colors', async () => {
  const {freestylePresentation} = await server.ssrLoadModule('/src/lib/freestyle/freestylePresentation.ts')
  const {FreestyleBoardArt} = await server.ssrLoadModule('/src/components/freestyle/FreestyleBoardArt.tsx')
  const {defaultFreestyleWorkspace} = await server.ssrLoadModule('/src/lib/freestyle/freestyleCircuit.ts')
  const {createElement} = await import('react')
  const {renderToStaticMarkup} = await import('react-dom/server')
  for (const id of ['arduino-uno-r3', 'arduino-mega-2560', 'arduino-mega-2560-r3']) {
    const workspace = defaultFreestyleWorkspace(id)
    const view = freestylePresentation(workspace.boardId, workspace.pinMap, workspace.doc)
    const html = renderToStaticMarkup(createElement(FreestyleBoardArt, {view, x: 10, y: 20, width: 400, height: 240}))
    for (const ref of ['Z1', 'Z2']) assert.ok(html.includes(`data-reference-body-r7="component-${ref}"`), id + ':' + ref)
    assert.match(html, /style="[^"]*fill:rgb\(166,171,179\)/)
    assert.match(html, /style="[^"]*fill:rgb\(46,31,26\)/)
    assert.match(html, /filter:none/)
  }
})

test('all 28 exact revisions expose every approved physical anchor without renumbering or estimating', () => {
  assert.equal(pins.benchBoardProfiles.length, 28)
  let count = 0
  for (const source of snapshot.boards) {
    const board = pins.getBenchBoardProfile(source.id)
    assert.equal(board.revision, source.revision)
    const expected = [...source.pins, ...source.auxPins].filter((p, i, all) => all.findIndex(x => x.id === p.id) === i)
    const additions = auxR2.boards.find(candidate => candidate.id === source.id)?.pins ?? []
    assert.equal(board.pins.length, expected.length + additions.length, source.id)
    assert.deepEqual(new Set(board.pins.map(pin => pin.id)), new Set([...expected, ...additions].map(pin => pin.id)))
    count += source.pins.length
    for (const pin of expected) {
      const actual = board.pins.find(x => x.id === pin.id)
      assert.equal(actual.label, pin.label)
      assert.deepEqual(actual.anchorMm, pin.anchor.map(x => x * 1000))
    }
  }
  assert.equal(count, 1276)
})

test('physical pads are valid document/wire endpoints and aliases retain the exact old net identity', () => {
  for (const source of snapshot.boards) {
    const first = source.pins.find(pin => pin.catalog.status === 'named' && pin.catalog.role === 'ground')
    if (!first) continue
    const original = empty(), raw = JSON.stringify(original)
    let doc = pins.withBoardPinProfile(original, source.id, { gnd: first.anchor.map(x => x * 1000) }, {})
    assert.equal(JSON.stringify(original), raw, 'upgrade never mutates old bytes')
    const part = doc.parts[0]
    assert.equal(part.boardProfile.aliases.gnd, first.id)
    assert.equal(pins.boardPartPins(part).some(pin => pin.id === first.id), true)
    assert.deepEqual(geometry.resolveCircuitPartGeometry(part, doc.lessonId).pinsMm[first.id], first.anchor.map(x => x * 1000))
    doc = { ...doc, wires: [{ id: 'w1', from: { kind: 'pin', partId: 'board', pinId: first.id }, to: { kind: 'pin', partId: 'board', pinId: 'gnd' } }], expect: { ...doc.expect, wireCount: 1 } }
    assert.equal(circuit.validateCircuitDoc(doc).some(x => x.severity === 'error'), false, source.id)
    const index = nets.createNetIndexV2(doc)
    assert.equal(index.netOf('board:gnd'), index.netOf('board:' + first.id))
  }
})

test('NC/reserved are inspectable but cannot be wired; wrong revisions and forged power aliases fail closed', () => {
  const source = snapshot.boards.find(board => board.pins.some(pin => pin.catalog.status === 'nc'))
  const pin = source.pins.find(pin => pin.catalog.status === 'nc')
  const doc = pins.withBoardPinProfile(empty(), source.id, {})
  assert.ok(pins.boardPartPins(doc.parts[0]).some(x => x.id === pin.id))
  const wired = { ...doc, wires: [{ id: 'w1', from: { kind: 'pin', partId: 'board', pinId: pin.id }, to: { kind: 'pin', partId: 'board', pinId: pin.id } }], expect: { ...doc.expect, wireCount: 1 } }
  assert.ok(circuit.validateCircuitDoc(wired).some(x => x.severity === 'error' && /NC|reserved|không cho nối/i.test(x.message)))
  const corrupt = structuredClone(doc); corrupt.parts[0].boardProfile.revision = 'future'
  assert.ok(circuit.validateCircuitDoc(corrupt).some(x => x.severity === 'error'))
  const forged = structuredClone(doc)
  forged.parts[0].boardProfile.aliases.gnd = source.pins.find(p => p.catalog.role === 'signal').id
  assert.ok(circuit.validateCircuitDoc(forged).some(x => x.severity === 'error'))
})

test('every board projects the same exact physical pad identities into2D and3D, with no alias duplicate targets', async () => {
  const { freestylePresentation } = await server.ssrLoadModule('/src/lib/freestyle/freestylePresentation.ts')
  const { freestyleAssembly } = await server.ssrLoadModule('/src/lib/freestyle/freestyleAssembly.ts')
  const { getFreestyleBoard, parseFreestyleWorkspace } = await server.ssrLoadModule('/src/lib/freestyle/freestyleCircuit.ts')
  const { buildBreadboardDiagram } = await server.ssrLoadModule('/src/lib/breadboardDiagram.ts')
  for (const source of snapshot.boards) {
    const boardId = ({'arduino-nano-classic':'arduino-nano','arduino-mega-2560-r3':'arduino-mega-2560'})[source.id] ?? source.id
    const board = getFreestyleBoard(boardId)
    assert.equal(board.id,boardId,'must not silently replace '+boardId)
    const view = freestylePresentation(boardId,board.defaultPins,empty())
    const doc = pins.withBoardPinProfile(empty(),boardId,view.pinAnchors,{})
    const assembly = freestyleAssembly(doc,boardId,board.defaultPins)
    const diagram = buildBreadboardDiagram(doc,view)
    for (const pin of pins.getBenchBoardProfile(boardId).pins) {
      assert.ok(assembly.pinPoints['board:'+pin.id],source.id+':'+pin.id)
      assert.deepEqual(view.pinAnchors[pin.id],pin.anchorMm)
    }
    assert.equal(new Set(diagram.boardPins.map(p=>p.key)).size,diagram.boardPins.length)
    assert.equal(diagram.boardPins.some(pin=>Object.hasOwn(doc.parts[0].boardProfile.aliases,pin.pinId)),false)
    const workspace = { version:1,boardId,doc,pinMap:board.defaultPins,code:'',language:'cpp' }
    const restored = parseFreestyleWorkspace(JSON.stringify(workspace))
    assert.ok(restored,source.id+' draft must restore')
    assert.deepEqual(restored.doc,doc)
    const wrong = structuredClone(workspace); wrong.doc.parts[0].boardProfile.boardId='esp32-devkit'
    if(source.id!=='esp32-devkit') assert.equal(parseFreestyleWorkspace(JSON.stringify(wrong)),null)
  }
})

test('physical GPIO outside lesson roles drives a complete protected LED path and reads a wired input', async () => {
  const fs = await server.ssrLoadModule('/src/lib/freestyle/freestyleCircuit.ts')
  const { freestylePresentation } = await server.ssrLoadModule('/src/lib/freestyle/freestylePresentation.ts')
  for (const [id,label,number] of [['esp32-devkit','D22',22],['arduino-uno-r3','D12',12],['raspberry-pi-pico','GP20',20],['stm32-blue-pill-f103','PB12',28]]) {
    const board=fs.getFreestyleBoard(id),profile=pins.getBenchBoardProfile(id)
    const output=profile.pins.find(pin=>pin.label.split('/')[0]===label)
    const grounds=profile.pins.filter(pin=>pin.role==='ground'&&!pin.auxiliary)
    let doc=fs.createEmptyFreestyleDoc()
    for(const type of ['resistor','led','button'])doc=fs.placePart(doc,type).doc
    const view=freestylePresentation(id,board.defaultPins,doc)
    doc=pins.withBoardPinProfile(doc,id,view.pinAnchors)
    const resistor=doc.parts.find(p=>p.type==='resistor'),led=doc.parts.find(p=>p.type==='led'),button=doc.parts.find(p=>p.type==='button')
    assert.ok(output&&grounds.length&&resistor&&led&&button,'valid wired fixture for '+id)
    const wire=(a,b)=>{doc=fs.addFreestyleWire(doc,{kind:'pin',partId:a[0],pinId:a[1]},{kind:'pin',partId:b[0],pinId:b[1]})}
    wire(['board',output.id],[resistor.id,'a']);wire([resistor.id,'b'],[led.id,'anode']);wire([led.id,'cathode'],['board',grounds.at(-1).id])
    const result=high=>fs.evaluateFreestyleCircuit(doc,board.defaultPins,{[number]:{mode:'output',level:high}},{},id)
    assert.equal(result(true).litPartIds.has(led.id),true,id+' physical output must light LED')
    assert.equal(result(false).litPartIds.has(led.id),false,id+' physical LOW turns LED off')
    doc={...doc,wires:[]}
    wire(['board',output.id],[button.id,'contactA']);wire([button.id,'contactB'],['board',grounds.at(-1).id])
    const input=pressed=>fs.evaluateFreestyleCircuit(doc,board.defaultPins,{[number]:{mode:'input_pullup',level:false}},{[button.id]:pressed},id).inputs.find(input=>input.pin===number)
    assert.equal(input(false)?.digital,true,id+' open input pullup')
    assert.equal(input(true)?.digital,false,id+' pressed input grounded')
  }
})

test('board replacement and import cannot reinterpret physical wires or forged same-revision aliases', async () => {
  const fs=await server.ssrLoadModule('/src/lib/freestyle/freestyleCircuit.ts')
  const {freestylePresentation}=await server.ssrLoadModule('/src/lib/freestyle/freestylePresentation.ts')
  const workspace=fs.defaultFreestyleWorkspace('esp32-devkit')
  workspace.doc=pins.withBoardPinProfile(workspace.doc,workspace.boardId,freestylePresentation(workspace.boardId,workspace.pinMap,workspace.doc).pinAnchors)
  const profile=pins.getBenchBoardProfile(workspace.boardId)
  const other=profile.pins.find(pin=>pin.gpio===22)
  const bad=structuredClone(workspace)
  bad.doc.parts.find(p=>p.type==='board').boardProfile.aliases.ledOut=other.id
  assert.equal(fs.parseFreestyleWorkspace(JSON.stringify(bad)),null,'same-revision alias cannot disagree with selected GPIO')
  workspace.doc=fs.addFreestyleWire(workspace.doc,{kind:'pin',partId:'board',pinId:other.id},{kind:'pin',partId:'board',pinId:'gnd'})
  assert.equal(fs.workspaceWithFreestyleBoard(workspace,'raspberry-pi-pico'),workspace,'central board change guard keeps exact original document')
})

test('legacy asset and unresolved intentional-open roles are preserved without an invalid upgrade', async () => {
  const fs=await server.ssrLoadModule('/src/lib/freestyle/freestyleCircuit.ts')
  const {freestylePresentation}=await server.ssrLoadModule('/src/lib/freestyle/freestylePresentation.ts')
  const board=fs.getFreestyleBoard('stm32-nucleo-f401re'),doc=empty()
  const view=freestylePresentation(board.id,board.defaultPins,doc)
  assert.equal(view.topView,undefined,'legacy asset cannot display a different revision top view')
  assert.equal(pins.withBoardPinProfile(doc,board.id,view.pinAnchors),doc)
  const opened={...empty(),openPins:[{partId:'board',pinId:'seg0',reason:'Legacy intentionally open terminal'}]}
  assert.equal(pins.withBoardPinProfile(opened,'esp32-devkit',{}),opened)
  const blue=fs.getFreestyleBoard('stm32-blue-pill-f103')
  const fullView=freestylePresentation(blue.id,blue.defaultPins,doc)
  const fullDoc=pins.withBoardPinProfile(doc,blue.id,fullView.pinAnchors)
  assert.equal(pins.getBenchBoardProfile(blue.id).geometrySource,'parametric')
  assert.equal(geometry.resolveCircuitPartGeometry(fullDoc.parts[0],fullDoc.lessonId).geometrySource,'parametric')
  assert.ok(fullView.pinAnchors['j1-11'],'explicit full workspace has the approved reference terminal')
  assert.equal(freestylePresentation(blue.id,blue.defaultPins).pinAnchors['j1-11'],undefined,'lesson-only callers do not silently opt into a new physical context')
})

test('seated C49 boards retain every source terminal, including auxiliary pads, in both views',async()=>{
  const fs=await server.ssrLoadModule('/src/lib/freestyle/freestyleCircuit.ts')
  const {freestylePresentation}=await server.ssrLoadModule('/src/lib/freestyle/freestylePresentation.ts')
  const {freestyleAssembly}=await server.ssrLoadModule('/src/lib/freestyle/freestyleAssembly.ts')
  const {buildBreadboardDiagram}=await server.ssrLoadModule('/src/lib/breadboardDiagram.ts')
  const mount=await server.ssrLoadModule('/src/lib/c49BoardMount.ts')
  for(const id of ['esp32-devkit',...mount.c49R2Profiles.map(board=>board.workspaceBoardId)]){
    const board=fs.getFreestyleBoard(id),fit=mount.getC49Fit(id)
    const base=fs.workspaceWithFreestyleBoard(fs.blankFreestyleWorkspace(),id).doc;base.breadboards=[{id:'bb1',spec:mount.C49_SPEC,railSplit:false}]
    const result=fs.changeC49BoardSeat({boardId:id,doc:base,pinMap:board.defaultPins},fit.defaultColumn)
    assert.equal(result.error,undefined,id)
    const pinMap=result.pinMap??board.defaultPins,view=freestylePresentation(id,pinMap,result.doc)
    const doc=pins.withBoardPinProfile(result.doc,id,view.pinAnchors)
    const diagram=buildBreadboardDiagram(doc,view),assembly=freestyleAssembly(doc,id,pinMap)
    const physical=pins.getBenchBoardProfile(id,doc.parts.find(part=>part.type==='board')?.boardProfile).pins
    assert.equal(diagram.boardPins.length,physical.length,id+' allseatedpads')
    const reference=diagram.boardPins[0],worldReference=assembly.pinPoints[reference.key]
    for(const pin of physical){
      const point=diagram.boardPins.find(p=>p.pinId===pin.id),world=assembly.pinPoints['board:'+pin.id]
      assert.ok(point&&world,id+':'+pin.id)
      // Seating contacts can snap up to0.072mm; non-contact projection keeps the source transform.
      assert.ok(Math.abs((point.x-reference.x)/9.2-(world[0]-worldReference[0]))<0.15,id+':'+pin.id+' X')
      assert.ok(Math.abs((point.y-reference.y)/9.2-(world[2]-worldReference[2]))<0.15,id+':'+pin.id+' Z')
    }
  }
})

test('all19 profiled C49 boards retain approved LED and ground aliases and actually light the protected path from historical and current selection', async () => {
  const [fs, view, seats, edits] = await Promise.all(['freestyle/freestyleCircuit', 'freestyle/freestylePresentation', 'c49BoardMount', 'circuitDocEdits'].map(path => server.ssrLoadModule('/src/lib/' + path + '.ts')))
  const { compileSketch } = await server.ssrLoadModule('/src/lib/sketchInterpreter.ts')
  for (const factory of [fs.workspaceWithFreestyleBoard, fs.workspaceWithLatestFreestyleBoard]) for (const seat of seats.c49R2Profiles) {
    const id = seat.workspaceBoardId, expected = id === 'seeed-xiao-esp32c3' ? JSON.parse(readFileSync('src/data/xiaoC3PinCorrectionR5.json')).seating.acceptanceCircuit : seat.acceptanceCircuit
    let state = factory(fs.blankFreestyleWorkspace(), id)
    state.doc = fs.withFreestyleBreadboard(state.doc, seats.C49_SPEC)
    const upgrade = () => { state.doc = pins.withBoardPinProfile(state.doc, id, view.freestylePresentation(id, state.pinMap, state.doc).pinAnchors) }
    upgrade()
    const mounted = fs.changeC49BoardSeat(state, seat.placement.defaultColumn)
    assert.equal(mounted.error, undefined)
    state = { ...state, ...mounted }; upgrade()
    const profile = state.doc.parts.find(part => part.type === 'board').boardProfile
    assert.equal(profile.aliases.ledOut, expected.outputPinId, id)
    assert.equal(profile.aliases.gnd, expected.groundPinId, id)
    const r = fs.placePart(state.doc, 'resistor', { col: 39, row: 2 }), led = fs.placePart(r.doc, 'led', { col: 49, row: 2 })
    assert.ok(r.partId && led.partId, id)
    state.doc = edits.setPartValue(led.doc, r.partId, { ohm: expected.seriesOhms }).doc
    const pin = (partId, pinId) => ({ kind: 'pin', partId, pinId }), hole = holeId => ({ kind: 'hole', holeId })
    for (const [from, to] of [[hole(expected.defaultOutputHole), pin(r.partId, 'a')], [pin(r.partId, 'b'), pin(led.partId, 'anode')], [pin(led.partId, 'cathode'), hole(expected.defaultReturnHole)]]) {
      const next = edits.addWire(state.doc, { id: 'w' + (state.doc.wires.length + 1), from, to })
      assert.notEqual(next.doc, state.doc, id)
      state.doc = next.doc
    }
    upgrade()
    const program = compileSketch(`void setup(){pinMode(${expected.sketchPin},OUTPUT);} void loop(){digitalWrite(${expected.sketchPin},HIGH);delay(100);digitalWrite(${expected.sketchPin},LOW);delay(100);}`, fs.sketchBoardFor(id))
    assert.ok(program.ok, id)
    for (const [level, milliseconds] of [[true, 20], [false, 100]]) {
      const result = fs.evaluateFreestyleCircuit(state.doc, state.pinMap, program.run.advance(milliseconds).pins, {}, id)
      assert.equal(result.litPartIds.has(led.partId), level, id)
    }
    assert.ok(fs.parseFreestyleWorkspace(JSON.stringify(state)), id + ' profiled seat must reopen')
  }
})

test('R39 aliases stay frozen until an approved C49 seat is explicitly confirmed', async () => {
  const fs = await server.ssrLoadModule('/src/lib/freestyle/freestyleCircuit.ts')
  const seats = await server.ssrLoadModule('/src/lib/c49BoardMount.ts')
  for (const id of ['adafruit-qtpy-esp32-c3-5405', 'adafruit-feather-esp32-s3-5323', 'adafruit-feather-esp32-s3-tft-5483']) {
    let state = fs.workspaceWithLatestFreestyleBoard(fs.blankFreestyleWorkspace(), id)
    state.doc = fs.withFreestyleBreadboard(state.doc, seats.C49_SPEC)
    const before = structuredClone(state.doc.parts.find(part => part.type === 'board').boardProfile)
    const circuit = seats.getC49R2Profile(id).acceptanceCircuit
    const physical = pins.getBenchBoardProfile(id, before)
    const anchors = { gnd: physical.pins.find(pin => pin.id === circuit.groundPinId).anchorMm,
      ledOut: physical.pins.find(pin => pin.id === circuit.outputPinId).anchorMm }
    for (const options of [undefined, { refreshSeatedAliases: true }]) {
      const untouched = pins.withBoardPinProfile(state.doc, id, anchors, undefined, options)
      assert.deepEqual(untouched.parts.find(part => part.type === 'board').boardProfile, before, id + ' no implicit alias upgrade')
    }
    const mounted = fs.changeC49BoardSeat(state, seats.getC49Fit(id).defaultColumn)
    assert.equal(mounted.error, undefined, id)
    const profile = mounted.doc.parts.find(part => part.type === 'board').boardProfile
    assert.equal(profile.aliases.gnd, circuit.groundPinId, id)
    assert.equal(profile.aliases.ledOut, circuit.outputPinId, id)
    assert.equal(profile.adafruitTestPadRevision, before.adafruitTestPadRevision)
    assert.equal(profile.adafruitTestPadSha256, before.adafruitTestPadSha256)
    const stable = pins.withBoardPinProfile(mounted.doc, id, {})
    assert.deepEqual(stable.parts.find(part => part.type === 'board').boardProfile, profile, id + ' later inspection cannot rebind')
  }
})

test('an old mounted R39 draft changes aliases only after explicit same-column confirmation', async () => {
  const fs = await server.ssrLoadModule('/src/lib/freestyle/freestyleCircuit.ts')
  const seats = await server.ssrLoadModule('/src/lib/c49BoardMount.ts')
  const id = 'adafruit-feather-esp32-s3-5323'
  let state = fs.workspaceWithLatestFreestyleBoard(fs.blankFreestyleWorkspace(), id)
  state.doc = fs.withFreestyleBreadboard(state.doc, seats.C49_SPEC)
  const column = seats.getC49Fit(id).defaultColumn
  state = { ...state, ...fs.changeC49BoardSeat(state, column) }
  // This is the valid saved shape produced by the old R39 seating defect.
  state.doc.parts.find(part => part.type === 'board').boardProfile.aliases = {}
  state.doc.expect.netCount = nets.createNetIndexV2(state.doc).netsList().filter(net => net.endpoints.size > 1 || net.wireIds.size > 0).length
  assert.deepEqual(circuit.validateCircuitDoc(state.doc).filter(issue => issue.severity === 'error'), [], 'old fixture is structurally valid')
  const raw = JSON.stringify(state), restored = fs.parseFreestyleWorkspace(raw)
  assert.ok(restored)
  assert.deepEqual(restored.doc, state.doc, 'reading must preserve the broken draft for recovery')
  assert.match(pins.c49RoleBindingIssue(restored.doc, id), /xác nhận lại vị trí cắm/)
  const before = structuredClone(restored.doc), acceptance = seats.getC49R2Profile(id).acceptanceCircuit
  const confirmed = fs.changeC49BoardSeat(restored, column)
  assert.equal(confirmed.error, undefined)
  assert.deepEqual(restored.doc, before, 'confirmation does not mutate its input')
  const profile = confirmed.doc.parts.find(part => part.type === 'board').boardProfile
  assert.equal(profile.aliases.gnd, acceptance.groundPinId)
  assert.equal(profile.aliases.ledOut, acceptance.outputPinId)
  assert.equal(pins.c49RoleBindingIssue(confirmed.doc, id), undefined)
  assert.deepEqual(confirmed.doc.wires, before.wires)
  assert.deepEqual(confirmed.doc.parts.find(part => part.type === 'board').boardSeat, before.parts.find(part => part.type === 'board').boardSeat)
  const repeat = fs.changeC49BoardSeat({ ...restored, ...confirmed }, column)
  assert.equal(repeat.doc, confirmed.doc, 'unchanged confirmation remains a no-op')
  assert.ok(fs.parseFreestyleWorkspace(JSON.stringify({ ...restored, ...confirmed })), 'repaired draft reopens')
})

test('R39 recovery never accepts a nonempty alias mapping to a different signal', async () => {
  const fs = await server.ssrLoadModule('/src/lib/freestyle/freestyleCircuit.ts')
  const seats = await server.ssrLoadModule('/src/lib/c49BoardMount.ts')
  const id = 'adafruit-feather-esp32-s3-5323'
  let state = fs.workspaceWithLatestFreestyleBoard(fs.blankFreestyleWorkspace(), id)
  state.doc = fs.withFreestyleBreadboard(state.doc, seats.C49_SPEC)
  state = { ...state, ...fs.changeC49BoardSeat(state, seats.getC49Fit(id).defaultColumn) }
  const part = state.doc.parts.find(part => part.type === 'board')
  const other = pins.getBenchBoardProfile(id, part.boardProfile).pins.find(pin => pin.role === 'signal' && pin.id !== part.boardProfile.aliases.ledOut && pins.canWireBoardPin(pin))
  assert.ok(other)
  part.boardProfile.aliases.ledOut = other.id
  state.doc.expect.netCount = nets.createNetIndexV2(state.doc).netsList().filter(net => net.endpoints.size > 1 || net.wireIds.size > 0).length
  assert.equal(fs.parseFreestyleWorkspace(JSON.stringify(state)), null)
})

test('seating remaps only untouched generated code and preserves edited code byte for byte', async () => {
  const fs = await server.ssrLoadModule('/src/lib/freestyle/freestyleCircuit.ts')
  const seats = await server.ssrLoadModule('/src/lib/c49BoardMount.ts')
  const { freestylePresentation } = await server.ssrLoadModule('/src/lib/freestyle/freestylePresentation.ts')
  const { compileSketch } = await server.ssrLoadModule('/src/lib/sketchInterpreter.ts')
  const id = 'esp32-s3-devkitc-1'
  const state = fs.workspaceWithFreestyleBoard(fs.blankFreestyleWorkspace(), id)
  state.doc = fs.withFreestyleBreadboard(state.doc, seats.C49_SPEC)
  state.doc = pins.withBoardPinProfile(state.doc, id, freestylePresentation(id, state.pinMap, state.doc).pinAnchors)
  state.sampleId = 'blink'
  state.code = fs.sampleCode('blink', id, state.language, state.pinMap)
  const original = JSON.stringify(state)
  assert.equal(state.pinMap.ledOut, 4)
  const mounted = fs.changeC49BoardSeat(state, seats.getC49Fit(id).defaultColumn)
  assert.equal(mounted.error, undefined)
  assert.equal(mounted.pinMap.ledOut, 6)
  assert.equal(mounted.code, fs.sampleCode('blink', id, state.language, mounted.pinMap))
  const compiled = compileSketch(mounted.code, fs.sketchBoardFor(id))
  assert.equal(compiled.ok, true)
  assert.equal(compiled.run.advance(20).pins[6].level, true)
  assert.equal(JSON.stringify(state), original)
  assert.ok(fs.parseFreestyleWorkspace(JSON.stringify({ ...state, ...mounted })))
  for (const custom of [state.code + '// my code\n', '', 'digitalWrite(4, HIGH);']) {
    const edited = { ...state, code: custom }
    const result = fs.changeC49BoardSeat(edited, seats.getC49Fit(id).defaultColumn)
    assert.equal(result.error, undefined)
    assert.equal(result.code, undefined)
    assert.equal({ ...edited, ...result }.code, custom)
  }
})

test('seating cannot regenerate a two-output sample onto the same approved GPIO', async () => {
  const fs = await server.ssrLoadModule('/src/lib/freestyle/freestyleCircuit.ts')
  const seats = await server.ssrLoadModule('/src/lib/c49BoardMount.ts')
  const state = fs.workspaceWithFreestyleBoard(fs.blankFreestyleWorkspace(), 'esp32-s3-devkitc-1')
  state.doc = fs.withFreestyleBreadboard(state.doc, seats.C49_SPEC)
  state.sampleId = 'dual-led'
  state.code = fs.sampleCode(state.sampleId, state.boardId, state.language, state.pinMap)
  assert.notEqual(state.pinMap.ledOut, state.pinMap.trig)
  const before = JSON.stringify(state)
  const result = fs.changeC49BoardSeat(state, seats.getC49Fit(state.boardId).defaultColumn)
  assert.match(result.error, /trùng.*chân 6/)
  assert.equal(result.doc, state.doc)
  assert.equal(result.pinMap, undefined)
  assert.equal(result.code, undefined)
  assert.equal(JSON.stringify(state), before)
  for (const sampleId of ['button-led','pot-dimmer','night-light','keypad-five']) {
    const competing = { ...state, sampleId, pinMap: { ...state.pinMap, input: 6 } }
    competing.code = fs.sampleCode(sampleId, competing.boardId, competing.language, competing.pinMap)
    const original = JSON.stringify(competing)
    const collision = fs.changeC49BoardSeat(competing, seats.getC49Fit(competing.boardId).defaultColumn)
    assert.match(collision.error, /trùng.*chân 6/, sampleId)
    assert.equal(collision.doc, competing.doc)
    assert.equal(collision.pinMap, undefined)
    assert.equal(collision.code, undefined)
    assert.equal(JSON.stringify(competing), original)
  }
})


test('lookup-only contact eligibility uses the exact current board profile without reassigning pins', () => {
 assert.equal(typeof pins.boardPinConnectionIssue,'function','Selection must share the current board-pin wireability gate')
 const expectedReason = {
  nc: 'Chân này chỉ để tra cứu vì không có kết nối trên phiên bản board này.',
  reserved: 'Chân này chỉ để tra cứu vì được dành riêng trên phiên bản board này.',
  unresolved: 'Chân này chỉ để tra cứu vì tín hiệu chưa được xác minh.',
  named: 'Tiếp điểm này chỉ để tra cứu theo cấu hình board hiện hành.',
 }
 for(const board of pins.benchBoardProfiles){
  const part={...empty().parts[0],boardProfile:{version:1,boardId:board.id,revision:board.revision,aliases:{}}}
  const raw=JSON.stringify(part)
  for (const pin of board.pins) {
   const reason = pins.boardPinConnectionIssue(part, pin.id)
   if (pins.canWireBoardPin(pin)) assert.equal(reason, undefined, board.id + ':' + pin.id)
   else {
    assert.ok(Object.hasOwn(expectedReason, pin.status), board.id + ':' + pin.id)
    assert.equal(reason, expectedReason[pin.status], board.id + ':' + pin.id)
   }
  }
  assert.match(pins.boardPinConnectionIssue(part,'missing-physical-pin'),/không thuộc/,board.id)
  assert.equal(JSON.stringify(part),raw)
 }
 const profile=pins.getBenchBoardProfile('stm32-blue-pill-f103'),part={...empty().parts[0],boardProfile:{version:1,boardId:profile.id,revision:profile.revision,aliases:{ledOut:'j2-1'}}}
 assert.equal(pins.boardPinConnectionIssue(part,'ledOut'),undefined)
 assert.ok(pins.boardPinConnectionIssue({...part,boardProfile:{...part.boardProfile,revision:'future'}},'j2-1'))
 assert.equal(pins.boardPinConnectionIssue(empty().parts[0],'ledOut'),undefined)
 assert.equal(pins.boardPinConnectionIssue({id:'r1',type:'resistor'},'a'),undefined)
})

test('approved kit bodies use legacy part and pin identities in 3D bench drafts', async () => {
  const { freestyleAssembly } = await server.ssrLoadModule('/src/lib/freestyle/freestyleAssembly.ts')
  const { getKitPartProfile } = await server.ssrLoadModule('/src/data/kitPartProfiles.ts')
  const { localToWorld } = await server.ssrLoadModule('/src/lib/assemblyLayout.ts')
  const assets = JSON.parse(readFileSync('src/data/remaining-catalog-parts-assets.json', 'utf8'))
  const doc = { ...empty(), breadboards: [{ id: 'bb1' }], parts: [], wires: [] }
  for (const [index, type] of Object.keys(assets).entries()) {
    doc.parts.push({ id: 'kit-' + index, type, mount: { kind: 'bench', lane: 'right', order: index } })
    doc.wires.push({ id: 'w' + index, from: { kind: 'pin', partId: 'kit-' + index, pinId: getKitPartProfile(type).pins[0].id }, to: { kind: 'hole', holeId: 'bb1:' + (index + 1) + 'a' } })
  }
  const before = JSON.stringify(doc)
  const plan = freestyleAssembly(doc, '', {})
  for (const part of doc.parts) {
    const asset = assets[part.type]
    const mount = plan.placements.find(placement => placement.partId === part.id)
    assert.ok(mount, 'missing body in 3D for ' + part.type)
    assert.equal(mount.assetUrl, asset.file + '?v=' + asset.sha256.slice(0, 8))
    assert.equal(mount.mount, 'bench')
    const profile = getKitPartProfile(part.type)
    const keys = Object.keys(plan.pinPoints).filter(key => key.startsWith(part.id + ':')).sort()
    assert.deepEqual(keys, profile.pins.map(pin => part.id + ':' + pin.id).sort())
    for (const pin of profile.pins) {
      const pad = asset.pads.find(pad => pad.pad === pin.physicalPin)
      assert.deepEqual(plan.pinPoints[part.id + ':' + pin.id], localToWorld(mount, [pad.x, 0, pad.z]))
    }
  }
  assert.deepEqual(Object.keys(plan.wireEnds).sort(), doc.wires.map(wire => wire.id).sort())
  assert.equal(JSON.stringify(doc), before)
})
