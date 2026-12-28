import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { after, before, test } from 'node:test'
import { createServer } from 'vite'

let server, circuit, boards, transfer, recovery, compat
before(async () => {
  server = await createServer({ configFile: 'vite.config.ts', logLevel: 'silent', server: { middlewareMode: true, hmr: false } })
  const load = name => server.ssrLoadModule(name)
  ;[circuit, boards, transfer, recovery, compat] = await Promise.all(['/src/lib/freestyle/freestyleCircuit.ts', '/src/lib/boardCircuitPins.ts',
    '/src/lib/freestyle/freestyleTransfer.ts', '/src/lib/freestyle/freestyleRecovery.ts', '/src/lib/freestyle/freestyleSampleCompatibility.ts'].map(load))
})
after(async () => { await server?.close() })

const fixture = name => readFile(new URL(`./fixtures/freestyle/${name}`, import.meta.url), 'utf8')
const boardIds = () => [...new Set([
  ...circuit.freestyleBoards.map(board => board.id === 'stm32-nucleo-f401re' ? 'stm32-nucleo' : board.id),
  ...boards.benchBoardProfiles.map(board => circuit.getFreestyleBoard(board.id).id),
])]
const profileOf = workspace => workspace.doc.parts.find(part => part.type === 'board').boardProfile
/** The bench clears sampleId on the first keystroke. */
const edited = workspace => ({ ...workspace, sampleId: undefined, code: workspace.code + '\n// code của học viên\n' })

test('all 28 boards keep an edited sample through save, reload, export and import', () => {
  const ids = boardIds()
  assert.equal(ids.length, 28)
  let checked = 0
  for (const id of ids) for (const sample of circuit.freestyleSamples) {
    const prepared = compat.prepareFreestyleSample(id, sample.id)
    if (!prepared.support.canOpen || !prepared.workspace) continue
    const workspace = edited(prepared.workspace), label = `${id} ${sample.id}`
    const plain = JSON.parse(JSON.stringify(workspace))
    const saved = circuit.parseFreestyleWorkspace(JSON.stringify(workspace))
    assert.ok(saved, `${label}: không lưu được`)
    const imported = transfer.parseFreestyleProject(transfer.serializeFreestyleProject(workspace))
    for (const restored of [saved, imported]) {
      assert.equal(restored.code, workspace.code, label)
      assert.equal(restored.boardId, id, label)
      assert.deepEqual(JSON.parse(JSON.stringify(restored.doc)), plain.doc, label)
      assert.deepEqual(restored.pinMap, workspace.pinMap, label)
    }
    checked++
  }
  for (const id of ids) assert.ok(compat.prepareFreestyleSample(id, 'blink').support.canOpen, `${id}: thiếu mẫu nháy LED`)
  assert.ok(checked >= 28, String(checked))
})

test('the ESP32 project files from the public site open with their code untouched', async () => {
  for (const name of ['esp32-blink-edited.machmo.json', 'esp32-blink-unedited.machmo.json']) {
    const raw = await fixture(name), source = JSON.parse(raw).workspace
    const reading = recovery.readFreestyleDraft(raw)
    assert.equal(reading.status, 'valid', name)
    assert.equal(reading.workspace.code, source.code)
    assert.deepEqual(reading.workspace.doc.wires, source.doc.wires)
    assert.deepEqual(profileOf(reading.workspace), source.doc.parts.find(part => part.type === 'board').boardProfile)
  }
})

test('every pin offered for a signal can be chosen, moves its pad and still saves', () => {
  let moved = 0
  for (const id of boardIds()) {
    const { workspace } = compat.prepareFreestyleSample(id, 'button-led')
    if (!workspace || !profileOf(workspace)) continue
    for (const signal of ['ledOut', 'input']) for (const pin of circuit.availablePins(id, signal)) {
      const pinMap = { ...workspace.pinMap, [signal]: pin }
      const doc = circuit.rebindBoardSignal(workspace.doc, id, pinMap, signal)
      if (!doc) continue
      assert.ok(circuit.parseFreestyleWorkspace(JSON.stringify({ ...edited(workspace), pinMap, doc })), `${id} ${signal} ${pin}`)
      if (pin !== workspace.pinMap[signal]) {
        assert.notEqual(profileOf({ doc }).aliases[signal], profileOf(workspace).aliases[signal], `${id} ${signal} ${pin}`)
        moved++
      }
    }
  }
  assert.ok(moved > 100, String(moved))
})

test('boards without their own pin table offer only verified pads', () => {
  for (const id of ['arduino-uno-r4-minima', 'stm32-nucleo', 'stm32-nucleo-l476rg']) {
    const { ledOut, input } = circuit.getFreestyleBoard(id).defaultPins
    assert.deepEqual(circuit.availablePins(id, 'ledOut'), [ledOut], id)
    assert.deepEqual(circuit.availablePins(id, 'input'), [input], id)
    assert.deepEqual(circuit.availablePins(id, 'trig'), [], id)
  }
})

test('a wrong pad is still refused by the strict reader and only repaired with a visible note', () => {
  const workspace = edited(circuit.freshFreestyleSampleWorkspace('esp32-devkit', 'blink'))
  const stale = { ...workspace, pinMap: { ...workspace.pinMap, ledOut: 22 } }, raw = JSON.stringify(stale)
  assert.equal(circuit.parseFreestyleWorkspace(raw), null)
  const reading = recovery.readFreestyleDraft(raw)
  assert.equal(reading.status, 'repaired')
  assert.equal(reading.changes.length, 1)
  assert.match(reading.changes[0], /GPIO LED/)
  assert.equal(reading.workspace.code, workspace.code)
  assert.equal(reading.workspace.pinMap.ledOut, 22)
  const pad = boards.getBenchBoardProfile('esp32-devkit').pins.find(pin => pin.id === profileOf(reading.workspace).aliases.ledOut)
  assert.equal(pad.gpio, 22)
  // Ground and power are never guessed.
  const ground = structuredClone(workspace)
  profileOf(ground).aliases.gnd = profileOf(ground).aliases.ledOut
  assert.equal(recovery.readFreestyleDraft(JSON.stringify(ground)).status, 'invalid')
})

test('damaged, oversized, future and unknown-board files name the field and keep the code', () => {
  const workspace = JSON.parse(JSON.stringify(edited(circuit.freshFreestyleSampleWorkspace('esp32-devkit', 'blink'))))
  const project = extra => JSON.stringify({ format: 'mach-mo-freestyle', version: 1, workspace, ...extra })
  const cases = [
    [project().slice(0, -40), 'JSON', false],
    ['null', 'JSON', false],
    [project({ version: 2 }), 'version', true],
    [project({ workspace: { ...workspace, version: 7 } }), 'workspace.version', true],
    [project({ format: 'other' }), 'format', true],
    [project({ workspace: { ...workspace, boardId: 'board-tuong-lai' } }), 'boardId', true],
    [project({ workspace: { ...workspace, code: '/'.repeat(65537) } }), 'code', true],
    [project({ workspace: { ...workspace, doc: { ...workspace.doc, parts: [...workspace.doc.parts, { id: 'x', type: 'khong-co' }] } } }), 'doc.parts', true],
  ]
  for (const [raw, field, hasCode] of cases) {
    const reading = recovery.readFreestyleDraft(raw)
    assert.equal(reading.status, 'invalid', field)
    assert.equal(reading.issues[0].field, field)
    assert.ok(reading.issues[0].message)
    assert.equal(Boolean(reading.code), hasCode, field)
  }
  assert.match(recovery.readFreestyleDraft(cases[2][0]).issues[0].message, /mới hơn/)
})

test('an unreadable wire is offered as a partial recovery that names the dropped wire', () => {
  const workspace = JSON.parse(JSON.stringify(edited(circuit.freshFreestyleSampleWorkspace('arduino-uno-r3', 'blink'))))
  const [first] = workspace.doc.wires
  workspace.doc.wires[0] = { ...first, to: { kind: 'pin', partId: 'mat-roi', pinId: 'a' } }
  const reading = recovery.readFreestyleDraft(JSON.stringify(workspace))
  assert.equal(reading.status, 'partial')
  assert.equal(reading.workspace.doc.wires.length, workspace.doc.wires.length - 1)
  assert.deepEqual(reading.changes.length, 1)
  assert.ok(reading.changes[0].includes(first.id))
  assert.equal(circuit.parseFreestyleWorkspace(JSON.stringify(workspace)), null)
})
