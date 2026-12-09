import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { after, before, test } from 'node:test'
import { createServer } from 'vite'

const file = 'docs/software/2026-11-29-bench-aux-pin-inspection-r2-proposal.json'
const bytes = readFileSync(file)
const proposal = JSON.parse(bytes)
const r3Bytes = readFileSync('docs/software/2026-11-29-pico2-swd-binding-r3-proposal.json')
const r3 = JSON.parse(r3Bytes)
const r4Bytes=readFileSync('docs/software/2026-11-30-pico2h-swd-binding-r4-proposal.json')
const r4=JSON.parse(r4Bytes)
const approvedBinding=(boardId,pinId)=>[r3,r4].find(config=>config.board.id===boardId)?.bindings.find(pin=>pin.id===pinId)
const snapshot = JSON.parse(readFileSync('docs/research/2026-11-29-bench-full-pin-inspection-r1-snapshot.json'))
let server
before(async () => { server = await createServer({ configFile: 'vite.config.ts', envDir: false, logLevel: 'silent', server: { middlewareMode: true } }) })
after(async () => { await server?.close() })
const load = path => server.ssrLoadModule('/src/lib/' + path + '.ts')
const wire = (from, to) => ({ id: 'probe', from: { kind: 'pin', partId: 'board', pinId: from }, to: { kind: 'pin', partId: 'board', pinId: to } })
const errors = (circuit, doc) => circuit.validateCircuitDoc(doc).filter(issue => issue.severity === 'error')
const workspaceId = id => ({ 'arduino-nano-classic': 'arduino-nano', 'arduino-mega-2560-r3': 'arduino-mega-2560' })[id] ?? id
async function emptyBoard(id) {
  const [pins, freestyle, presentation] = await Promise.all([load('boardCircuitPins'), load('freestyle/freestyleCircuit'), load('freestyle/freestylePresentation')])
  const workspace = freestyle.workspaceWithFreestyleBoard(freestyle.blankFreestyleWorkspace(), workspaceId(id))
  workspace.doc = pins.withBoardPinProfile(workspace.doc, workspace.boardId,
    presentation.freestylePresentation(workspace.boardId, workspace.pinMap, workspace.doc).pinAnchors)
  return workspace
}

test('R2 registry exposes all 76 exact approved positions without mutating its immutable approval', async () => {
  const { benchBoardProfiles: initialProfiles } = await load('boardCircuitPins')
  assert.equal(createHash('sha256').update(bytes).digest('hex'), '076405582d8053c68d643fb71e557a8a261d08e069c1b128ef40f099d302fa39')
  assert.equal(proposal.boards.reduce((sum, board) => sum + board.pins.length, 0), 76)
  for (const board of proposal.boards) {
    const actual = initialProfiles.find(profile => profile.id === board.id)
    for (const pin of board.pins) {
      const found = actual.pins.find(candidate => candidate.id === pin.id)
      assert.ok(found, board.id + ':' + pin.id + ' must be discoverable')
      assert.deepEqual(found.anchorMm, pin.anchorMm, board.id + ':' + pin.id)
      assert.equal(found.header, pin.connector)
      const resolved = approvedBinding(board.id,pin.id)
      if (resolved) {
        assert.equal(found.pad, resolved.padNumber)
        assert.equal(found.label, resolved.functionalSignal)
        assert.equal(found.status, 'named')
        assert.equal(found.inspectionOnly, false)
      } else if (pin.padNumber !== null) assert.equal(found.pad, pin.padNumber)
      if (pin.functionalSignal === null && !resolved) {
        assert.equal(found.status, 'unresolved')
        assert.equal(found.inspectionOnly, true)
        assert.equal(found.gpio, undefined, 'unknown binding cannot masquerade as GPIO')
      }
    }
  }
  assert.equal(initialProfiles.reduce((sum, board) => sum + board.pins.length, 0), 1425)
})

test('R1 identities and anchors survive; the 28 duplicate auxiliary descriptions reuse existing physical pads', async () => {
  const { benchBoardProfiles: initialProfiles } = await load('boardCircuitPins')
  let reused = 0
  for (const source of snapshot.boards) {
    const actual = initialProfiles.find(board => board.id === source.id)
    const prior = [...source.pins, ...source.auxPins].filter((pin, index, all) => all.findIndex(candidate => candidate.id === pin.id) === index)
    for (const pin of prior) {
      const retained = actual.pins.find(candidate => candidate.id === pin.id)
      assert.ok(retained, source.id + ':' + pin.id)
      assert.deepEqual(retained.anchorMm, pin.anchor.map(value => value * 1000))
      assert.equal(retained.label, pin.label)
    }
  }
  for (const alias of proposal.reused) {
    const actual = initialProfiles.find(board => board.id === alias.boardId)
    for (const [index, id] of alias.stableIds.entries()) {
      const pads = actual.pins.filter(pin => pin.header === alias.connector && pin.pad === String(index + 1))
      assert.equal(pads.length, 1, alias.boardId + ':' + alias.connector + '.' + (index + 1) + ' must not acquire a duplicate')
      assert.equal(pads[0].id, id)
      reused++
    }
  }
  assert.equal(reused, 28)
})

test('all new pads share exact 2D/3D identities and survived document round trips without changing old drafts', async () => {
  const [pins, freestyle, presentation, assembly, diagram, circuit] = await Promise.all([
    load('boardCircuitPins'), load('freestyle/freestyleCircuit'), load('freestyle/freestylePresentation'),
    load('freestyle/freestyleAssembly'), load('breadboardDiagram'), load('circuitDocV2'),
  ])
  for (const board of proposal.boards) {
    const legacy = freestyle.workspaceWithFreestyleBoard(freestyle.blankFreestyleWorkspace(), workspaceId(board.id))
    const rawLegacy = JSON.stringify(legacy)
    const workspace = await emptyBoard(board.id)
    assert.equal(JSON.stringify(legacy), rawLegacy)
    assert.deepEqual(freestyle.parseFreestyleWorkspace(rawLegacy).doc, JSON.parse(rawLegacy).doc)
    const view = presentation.freestylePresentation(workspace.boardId, workspace.pinMap, workspace.doc)
    const scene = assembly.freestyleAssembly(workspace.doc, workspace.boardId, workspace.pinMap)
    const flat = diagram.buildBreadboardDiagram(workspace.doc, view)
    const docRaw = JSON.stringify(workspace)
    const restored = freestyle.parseFreestyleWorkspace(docRaw)
    assert.ok(restored, board.id + ' must remain restorable')
    assert.deepEqual(restored.doc, JSON.parse(docRaw).doc)
    assert.deepEqual(errors(circuit, workspace.doc), [])
    for (const pin of board.pins) {
      assert.deepEqual(view.pinAnchors[pin.id], pin.anchorMm)
      assert.ok(scene.pinPoints['board:' + pin.id], board.id + ':' + pin.id + ' must have its 3D coordinate')
      assert.ok(flat.boardPins.some(candidate => candidate.key === 'board:' + pin.id), board.id + ':' + pin.id + ' must have its 2D coordinate')
      assert.ok(pins.boardPartPins(workspace.doc.parts.find(part => part.type === 'board')).some(candidate => candidate.id === pin.id))
    }
  }
})

test('10 unresolved positions and two mounting pads stay inspectable and unwireable after approved R3/R4', async () => {
  const [pins, circuit] = await Promise.all([load('boardCircuitPins'), load('circuitDocV2')])
  let unresolved = 0, mounting = 0
  for (const board of proposal.boards) {
    const workspace = await emptyBoard(board.id)
    const physical = pins.getBenchBoardProfile(board.id)
    const ground = physical.pins.find(pin => pin.role === 'ground' && pins.canWireBoardPin(pin))
    for (const expected of board.pins) {
      const actual = physical.pins.find(pin => pin.id === expected.id)
      const mount = /^MT\d+$/.test(expected.padNumber ?? '')
      const resolved = approvedBinding(board.id,expected.id)
      const blocked = expected.functionalSignal === null && !resolved || mount
      assert.equal(pins.canWireBoardPin(actual), !blocked, board.id + ':' + expected.id)
      if (!blocked) continue
      assert.equal(actual.inspectionOnly, true)
      if (mount) mounting++; else unresolved++
      const bad = { ...workspace.doc, wires: [wire(actual.id, ground.id)], expect: { ...workspace.doc.expect, wireCount: 1 } }
      assert.ok(errors(circuit, bad).length, 'validation must reject forbidden endpoint ' + board.id + ':' + actual.id)
      assert.equal(JSON.stringify(workspace.doc).includes('probe'), false, 'rejected wire does not rewrite original')
    }
  }
  assert.equal(unresolved, 10)
  assert.equal(mounting, 2)
})

test('approved R3 resolves Pico2 debug pads without changing identity, geometry or GPIO execution', async () => {
  assert.equal(createHash('sha256').update(r3Bytes).digest('hex').toUpperCase(), 'EF675D4E8EDD3C9CFA311812A02BCD1535BD773D2C3B40B33232067548550388')
  const [pins, circuit, nets, aux, freestyle, share] = await Promise.all(['boardCircuitPins','circuitDocV2','circuitNetsV2','boardAuxConnectors','freestyle/freestyleCircuit','freestyle/freestyleShare'].map(load))
  const state = await emptyBoard(r3.board.id)
  const original = JSON.stringify(state)
  const board = pins.getBenchBoardProfile(r3.board.id)
  const gnd = board.pins.find(pin=>pin.id==='j0-3')
  const debug = aux.getBoardAuxConnectors(r3.board.id).find(group=>group.id==='SWD')
  assert.match(debug.note,/R3/)
  assert.match(debug.note,/hãng|chính thức/)
  assert.deepEqual(debug.pins.map(pin=>pin.number),['D1','D2','D3'])
  for (const binding of r3.bindings) {
    const actual = board.pins.find(pin=>pin.id===binding.id)
    assert.deepEqual(actual.anchorMm, binding.anchorMm)
    assert.equal(actual.label, binding.functionalSignal)
    assert.equal(actual.pad,binding.padNumber)
    assert.equal(actual.role,binding.role)
    assert.equal(actual.gpio,undefined)
    assert.equal(pins.canWireBoardPin(actual),true)
    const doc={...state.doc,wires:[wire(binding.id,gnd.id)],expect:{...state.doc.expect,wireCount:1}}
    assert.deepEqual(errors(circuit,doc),[])
    assert.ok(freestyle.parseFreestyleWorkspace(JSON.stringify({...state,doc})))
    const decoded=await share.readFreestyleShare(await share.encodeFreestyleShare({...state,doc}))
    assert.deepEqual(JSON.parse(JSON.stringify(decoded.doc.wires)),doc.wires)
    assert.deepEqual(decoded.doc.parts[0].boardProfile,doc.parts[0].boardProfile)
  }
  const index = nets.createNetIndexV2(state.doc)
  assert.equal(index.netOf('board:aux-swd-x-centre').key,index.netOf('board:j0-3').key)
  assert.notEqual(index.netOf('board:aux-swd-x-negative').key,index.netOf('board:aux-swd-x-positive').key)
  assert.notEqual(index.netOf('board:aux-swd-x-negative').key,index.netOf('board:j0-3').key)
  assert.equal(JSON.stringify(state),original)
})

test('approved R4 resolves only existing Pico2H solder pads with explicit inferred-net provenance',async()=>{
  assert.equal(createHash('sha256').update(r4Bytes).digest('hex').toUpperCase(),'C72432315F7FB25F3CE104C8DC13B5F300872253E81DB0E137C772C7C108D646')
  const [pins,aux,nets,circuit,share,freestyle]=await Promise.all(['boardCircuitPins','boardAuxConnectors','circuitNetsV2','circuitDocV2','freestyle/freestyleShare','freestyle/freestyleCircuit'].map(load))
  const state=await emptyBoard(r4.board.id),original=JSON.stringify(state),profile=pins.getBenchBoardProfile(r4.board.id)
  const group=aux.getBoardAuxConnectors(r4.board.id).find(group=>group.id==='SWD')
  assert.match(group.note,/R4/)
  assert.match(group.note,/pad hàn/)
  assert.match(group.note,/không phải.*netlist/)
  assert.deepEqual(group.pins.map(pin=>[pin.id,pin.number,pin.label]),r4.bindings.map(pin=>[pin.id,pin.padNumber,pin.functionalSignal]))
  for(const binding of r4.bindings){
    const actual=profile.pins.find(pin=>pin.id===binding.id)
    assert.deepEqual(actual.anchorMm,binding.anchorMm)
    assert.equal(actual.role,binding.role)
    assert.equal(actual.gpio,undefined)
    assert.equal(pins.canWireBoardPin(actual),true)
    const doc={...state.doc,wires:[wire(binding.id,'j0-3')],expect:{...state.doc.expect,wireCount:1}}
    assert.deepEqual(errors(circuit,doc),[])
    assert.ok(freestyle.parseFreestyleWorkspace(JSON.stringify({...state,doc})))
    const decoded=await share.readFreestyleShare(await share.encodeFreestyleShare({...state,doc}))
    assert.deepEqual(JSON.parse(JSON.stringify(decoded.doc.wires)),doc.wires)
  }
  const index=nets.createNetIndexV2(state.doc)
  assert.equal(index.netOf('board:aux-swd-x-centre').key,index.netOf('board:j0-3').key)
  assert.notEqual(index.netOf('board:aux-swd-x-negative').key,index.netOf('board:aux-swd-x-positive').key)
  assert.notEqual(index.netOf('board:aux-swd-x-negative').key,index.netOf('board:j0-3').key)
  assert.equal(JSON.stringify(state),original)
})

test('Nucleo jumpers remain open independent endpoints and source net equality never crosses boards or MCUs', async () => {
  const [nets, circuit] = await Promise.all([load('circuitNetsV2'), load('circuitDocV2')])
  for (const board of proposal.boards.filter(board => board.id.startsWith('stm32-nucleo'))) {
    const workspace = await emptyBoard(board.id)
    const index = nets.createNetIndexV2(workspace.doc)
    for (const [left, right] of [['aux-cn2-1', 'aux-cn2-2'], ['aux-cn2-3', 'aux-cn2-4'], ['aux-jp5-1', 'aux-jp5-2'], ['aux-jp5-2', 'aux-jp5-3'], ['aux-jp6-1', 'aux-jp6-2']]) {
      assert.notEqual(index.netOf('board:' + left), index.netOf('board:' + right), board.id + ':' + left + ' must not imply a closed jumper')
      const connected = { ...workspace.doc, wires: [wire(left, right)], expect: { ...workspace.doc.expect, wireCount: 1 } }
      assert.deepEqual(errors(circuit, connected), [])
      const wired = nets.createNetIndexV2(connected)
      assert.equal(wired.netOf('board:' + left), wired.netOf('board:' + right))
    }
  }
  const feather = await emptyBoard('adafruit-feather-esp32-s3-tft-5483')
  const index = nets.createNetIndexV2(feather.doc)
  assert.equal(index.netOf('board:aux-conn1-3'), index.netOf('board:jp3-12'), 'same exact source SDA net')
  assert.equal(index.netOf('board:aux-conn1-4'), index.netOf('board:jp3-11'), 'same exact source SCL net')
  const mega = await emptyBoard('arduino-mega-2560-r3')
  const megaIndex = nets.createNetIndexV2(mega.doc)
  assert.notEqual(megaIndex.netOf('board:aux-jp5-1'), megaIndex.netOf('board:pin-11'), 'USB MCU PB4 must not be equated to Mega D10')
})

test('auxiliary connector lookup exposes numbered source identities and corrects Nano Every pad 4 to UPDI', async () => {
  const { getBoardAuxConnectors, getAnchoredAuxPins } = await load('boardAuxConnectors')
  for (const board of proposal.boards) {
    const groups = getBoardAuxConnectors(board.id)
    const anchors = getAnchoredAuxPins(board.id, board.revision)
    for (const pin of board.pins) {
      const exact = anchors.find(candidate => candidate.id === pin.id)
      assert.ok(exact, board.id + ':' + pin.id + ' auxiliary lookup identity')
      assert.deepEqual(exact.anchor, pin.anchorMm.map(value => value / 1000))
      assert.equal(exact.connection.includes('undefined'), false)
      const resolved = approvedBinding(board.id,pin.id)
      if (resolved) assert.equal(exact.connection, `${pin.connector} · ${resolved.padNumber}`)
      else if (pin.padNumber === null) assert.match(exact.connection, /Chưa xác định số chân/)
      assert.ok(groups.some(group => group.id === pin.connector), 'connector must remain discoverable')
    }
  }
  const nano = getBoardAuxConnectors('arduino-nano-every').find(group => group.id === 'J2')
  assert.match(nano.pins.find(pin => pin.number === '4').label, /UPDI/)
  assert.notEqual(nano.pins.find(pin => pin.number === '4').role, 'absent')
})

test('portable sharing preserves the profile required to restore a newly wired source pad', async () => {
  const [freestyle, share] = await Promise.all([load('freestyle/freestyleCircuit'), load('freestyle/freestyleShare')])
  const workspace = await emptyBoard('arduino-nano-every')
  workspace.doc = { ...workspace.doc, wires: [wire('aux-j2-4', 'aux-j2-5')], expect: { ...workspace.doc.expect, wireCount: 1 } }
  const portable = share.portableWorkspace(workspace)
  const restored = freestyle.parseFreestyleWorkspace(JSON.stringify(portable))
  assert.ok(restored, 'share must retain source profile needed for exact UPDI endpoint')
  assert.deepEqual(restored.doc.parts[0].boardProfile, workspace.doc.parts[0].boardProfile)
  assert.deepEqual(restored.doc.wires, workspace.doc.wires)
  const decoded = await share.readFreestyleShare(await share.encodeFreestyleShare(workspace))
  assert.deepEqual(decoded.doc.parts[0].boardProfile, workspace.doc.parts[0].boardProfile)
  assert.deepEqual(JSON.parse(JSON.stringify(decoded.doc.wires)), workspace.doc.wires)
})

test('portable sharing retains approved breadboard seating and electrical values without private metadata', async () => {
  const [freestyle, share, seat] = await Promise.all([load('freestyle/freestyleCircuit'), load('freestyle/freestyleShare'), load('esp32C49Mount')])
  const workspace = await emptyBoard('esp32-devkit')
  workspace.doc = freestyle.withFreestyleBreadboard(workspace.doc, seat.ESP32_C49_SPEC)
  const placed = freestyle.changeEsp32C49Seat(workspace, 8)
  assert.equal(placed.error, undefined)
  workspace.doc = placed.doc
  workspace.doc.parts[0].notes = 'private metadata'
  const restored = await share.readFreestyleShare(await share.encodeFreestyleShare(workspace))
  assert.deepEqual(restored.doc.parts[0].boardSeat, workspace.doc.parts[0].boardSeat)
  assert.deepEqual(restored.doc.parts[0].boardProfile, workspace.doc.parts[0].boardProfile)
  assert.equal(Object.hasOwn(restored.doc.parts[0], 'notes'), false)
  const values = share.portableWorkspace({ ...workspace, doc: { ...workspace.doc, parts: [{ ...workspace.doc.parts[0], value: { henry: 0.001, amp: 0.02 } }] } })
  assert.equal(values.doc.parts[0].value.henry, 0.001)
  assert.equal(values.doc.parts[0].value.amp, 0.02)
})
