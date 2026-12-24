import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { createServer } from 'vite'

let server, circuit, boards, pins, compat, presentation, library, bench
const fixtures = []
before(async () => {
  server = await createServer({ configFile: 'vite.config.ts', logLevel: 'silent', server: { middlewareMode: true } })
  const load = path => server.ssrLoadModule('/src/lib/' + path)
  circuit = await load('freestyle/freestyleCircuit.ts')
  boards = await load('freestyle/freestyleBoards.ts')
  pins = await load('boardCircuitPins.ts')
  compat = await load('freestyle/freestyleSampleCompatibility.ts')
  presentation = await load('freestyle/freestylePresentation.ts')
  library = await load('freestyle/freestyleSampleLibrary.ts')
  const a2 = await load('freestyle/a2C3Fixture.ts')
  fixtures.push({ id: a2.a2FixtureId, ...a2.buildA2C3Fixture(), validate: a2.validateA2C3Circuit })
  for (const [stage, file, source, list] of [['A3', 'a3EspFixture', 'a3EspProfiles'], ['A4', 'a4EspFixture', 'a4EspProfiles'],
    ['A5', 'a5PicoFixture', 'a5PicoProfiles'], ['A6', 'a6PicoFixture', 'a6PicoProfiles'], ['A7', 'a7Stm32Fixture', 'a7Stm32Profiles'],
    ['A8', 'a8Ra4m1Fixture', 'a8Ra4m1Profiles'], ['A9', 'a9Stm32Fixture', 'a9Stm32Profiles'], ['A10', 'a10AvrFixture', 'a10AvrRuntime'],
    ['A11', 'a11EspFixture', 'a11EspRuntime'], ['A12', 'a12Fixture', 'a12Profiles']]) {
    const module = await load(`freestyle/${file}.ts`), profiles = await load(`freestyle/${source}.ts`)
    const get = profiles[`get${stage}Board`]
    for (const board of pins.benchBoardProfiles.map(item => get(item.id)).filter(Boolean)) {
      const built = module[`build${stage}Fixture`](board.fixtureId)
      const validate = stage === 'A10' ? (...args) => module.compileA10Circuit(...args).issues : module[`validate${stage}Circuit`]
      fixtures.push({ id: board.fixtureId, ...built, validate })
    }
  }
  bench = ({ boardId, doc, pinMap }) => pins.withBoardPinProfile(doc, boardId,
    presentation.freestylePresentation(boardId, pinMap, doc).pinAnchors)
})
after(async () => { await server?.close() })

test('every untouched firmware sample passes its own wiring check on the bench', () => {
  assert.equal(new Set(fixtures.map(item => item.id)).size, 27)
  for (const item of fixtures) assert.deepEqual(item.validate(bench(item), item.boardId, item.pinMap), [], item.id)
})

test('firmware samples still reject a missing wire, an extra branch and a rebound pad', () => {
  for (const item of fixtures) {
    const doc = bench(item)
    assert.ok(item.validate({ ...doc, wires: doc.wires.slice(1) }, item.boardId, item.pinMap).length, item.id + ' missing wire')
    const extra = { id: 'extra', role: 'signal', from: { kind: 'pin', partId: 'board', pinId: 'input' }, to: { kind: 'pin', partId: 'board', pinId: 'ledOut' } }
    assert.ok(item.validate({ ...doc, wires: [...doc.wires, extra] }, item.boardId, item.pinMap).length, item.id + ' short')
    const swapped = { ...doc, parts: doc.parts.map(part => part.boardProfile ? { ...part, boardProfile: { ...part.boardProfile,
      aliases: { ...part.boardProfile.aliases, input: part.boardProfile.aliases.ledOut, ledOut: part.boardProfile.aliases.input } } } : part) }
    assert.ok(item.validate(swapped, item.boardId, item.pinMap).length, item.id + ' swapped pads')
  }
})

const affected = ['stm32-blue-pill-f103', 'stm32-nucleo', 'stm32-nucleo-f411re', 'stm32-nucleo-f446re', 'stm32-nucleo-l476rg', 'arduino-nano-esp32']
test('sample code names the same board pin that the sample wire uses', () => {
  for (const id of affected) for (const sample of library.freestyleSamples) {
    const { workspace } = compat.prepareFreestyleSample(id, sample.id)
    assert.ok(workspace, `${id} ${sample.id}`)
    const aliases = workspace.doc.parts.find(part => part.type === 'board').boardProfile.aliases
    const used = new Set(workspace.doc.wires.flatMap(wire => [wire.from, wire.to]).filter(end => end.partId === 'board').map(end => end.pinId))
    for (const role of ['ledOut', 'input'].filter(role => used.has(role))) {
      const label = pins.getBenchBoardProfile(id).pins.find(pin => pin.id === aliases[role]).label
      // The approved contact templates write a header number: 4 is D4.
      const name = boards.pinCodeName(id, workspace.pinMap[role])
      assert.ok(label.split(/[ /·]+/).some(token => token === name || token === 'D' + name), `${id} ${sample.id} ${role}: ${name} / ${label}`)
      if (workspace.code.includes('const int')) assert.match(workspace.code, new RegExp(`= ${name}\\b`), `${id} ${sample.id}`)
    }
  }
})

test('a saved Blue Pill sample with the old PB5 binding opens on PA5 instead of being rejected', () => {
  const workspace = circuit.freshFreestyleSampleWorkspace('stm32-blue-pill-f103', 'blink')
  const saved = structuredClone(workspace), board = saved.doc.parts.find(part => part.type === 'board')
  const good = board.boardProfile.aliases.ledOut
  board.boardProfile.aliases.ledOut = 'j2-13'
  assert.notEqual(good, 'j2-13')
  const restored = circuit.parseFreestyleWorkspace(JSON.stringify(saved))
  assert.equal(restored?.doc.parts.find(part => part.type === 'board').boardProfile.aliases.ledOut, good)
  assert.deepEqual(restored.doc.wires, saved.doc.wires)
})

const run = (boardId, sample, edit, pinStates, controls = {}) => {
  const { doc, pinMap } = circuit.buildSampleCircuit(sample, boardId)
  const next = { ...doc, wires: doc.wires.filter(wire => !edit?.(wire, doc)) }
  return circuit.evaluateFreestyleCircuit(next, pinMap, pinStates(pinMap), typeof controls === 'function' ? controls(doc) : controls, boardId)
}
const touches = (wire, partId, pinId) => [wire.from, wire.to].some(end => end.kind === 'pin' && end.partId === partId && end.pinId === pinId)

test('a relay closes only with its own supply and a ground shared with the board', () => {
  const high = map => ({ [map.ledOut]: { mode: 'output', level: true } })
  const relay = doc => doc.parts.find(part => part.type === 'relay').id
  const lit = result => result.outputs.find(item => item.kind === 'led').on
  for (const id of ['arduino-uno-r3', 'esp32-devkit']) {
    const good = run(id, 'relay-led', undefined, high)
    assert.equal(lit(good), true, id)
    assert.ok(!good.warnings.some(text => text.startsWith('Relay')), id)
    for (const cut of [(wire, doc) => touches(wire, relay(doc), 'vcc'), (wire, doc) => touches(wire, relay(doc), 'gnd'), wire => touches(wire, 'board', 'gnd'),
      (wire, doc) => touches(wire, doc.parts.find(part => part.type === 'battery').id, 'negative')]) {
      const bad = run(id, 'relay-led', cut, high)
      assert.equal(lit(bad), false, id)
      assert.ok(bad.warnings.some(text => text.startsWith('Relay')), id)
    }
  }
})

test('an LDR or NTC follows its slider only inside a complete divider', () => {
  const idle = () => ({})
  for (const type of ['ldr', 'thermistor']) {
    const read = (light, edit) => {
      const { doc, pinMap } = circuit.buildSampleCircuit('night-light', 'arduino-uno-r3')
      const sensor = doc.parts.find(part => part.type === 'ldr')
      const next = { ...doc, parts: doc.parts.map(part => part === sensor ? { ...part, type } : part), wires: doc.wires.filter(wire => !edit?.(wire, doc)) }
      const result = circuit.evaluateFreestyleCircuit(next, pinMap, idle(), { [sensor.id]: light }, 'arduino-uno-r3')
      return { analog: result.inputs.find(item => item.pin === pinMap.input)?.analog, warned: result.warnings.some(text => text.includes('cầu chia áp')) }
    }
    assert.deepEqual([read(0.1), read(0.9)], [{ analog: 0.1, warned: false }, { analog: 0.9, warned: false }])
    const noSupply = wire => touches(wire, 'board', 'vcc')
    const noGround = wire => touches(wire, 'board', 'gnd')
    assert.deepEqual([read(0.1, noSupply), read(0.9, noSupply)], [{ analog: 0, warned: true }, { analog: 0, warned: true }])
    assert.deepEqual([read(0.1, noGround), read(0.9, noGround)], [{ analog: 1, warned: true }, { analog: 1, warned: true }])
  }
})
