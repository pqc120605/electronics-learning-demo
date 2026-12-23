import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'

const vite = await createServer({
  configFile: false, envFile: false, logLevel: 'silent',
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true, include: [] },
})
after(() => vite.close())
const load = name => vite.ssrLoadModule('/src/lib/freestyle/' + name + '.ts')
const { boards } = await vite.ssrLoadModule('/src/data/boards.ts')
const { getFreestyleBoard, freshFreestyleSampleWorkspace, freestyleSamples, evaluateFreestyleCircuit, parseFreestyleWorkspace } = await load('freestyleCircuit')
const { virtualRecipe } = await load('educationalRuntime')
const { startFreestyleRun, chooseEngine } = await load('freestyleRuntime')
const { runCapability, firmwareChoices } = await load('runCapability')

for (const { id } of freestyleSamples) {
  test('isolated exercise input and output: ' + id, () => {
    const recipe = virtualRecipe(id)
    assert.doesNotMatch(recipe.code, /GPIO\s*\d+|ESP32|STM32|Arduino Uno|RP2040/)
    const session = recipe.begin()
    const tick = (duration, controls) => {
      const frame = session.advance(duration, controls)
      assert.deepEqual(frame.warnings, [])
      assert.ok(frame.time > 0)
      return frame
    }
    const input = recipe.inputs[0]?.partId
    const led = (duration, value) => tick(duration, input ? { [input]: value } : {}).outputs[0].on
    switch (id) {
      case 'blink':
        assert.equal(led(65), true)
        assert.equal(led(550), false)
        break
      case 'dual-led':
        assert.deepEqual(tick(65).outputs.map(item => item.on), [true, false])
        assert.deepEqual(tick(500).outputs.map(item => item.on), [false, true])
        break
      case 'button-led':
        assert.equal(led(65, false), false)
        assert.equal(led(75, true), true)
        assert.equal(led(75, false), false)
        break
      case 'keypad-five':
        assert.equal(led(65, 5), true)
        assert.equal(led(75, 6), false)
        break
      case 'night-light':
        assert.equal(led(150, 0.1), true)
        assert.equal(led(200, 0.9), false)
        break
      case 'pot-dimmer':
        assert.ok(Math.abs(tick(230, { [input]: 0.9 }).outputs[0].brightness - 0.9) < 0.01)
        break
      case 'servo-pulse': assert.equal(tick(65).outputs[0].angle, 90); break
      case 'seg-display': assert.deepEqual(tick(65).outputs[0].lit, ['a', 'b', 'c']); break
      case 'ultrasonic': assert.match(tick(100, { [recipe.sensors[0].key]: 42 }).serial, /42\.00/); break
      case 'dht-demo':
        assert.match(tick(65, { [recipe.sensors[0].key]: 31, [recipe.sensors[1].key]: 64 }).serial, /31\.00 C.*64\.00 %RH/)
        break
      case 'motor':
        assert.equal(tick(65).outputs[0].direction, 1)
        assert.equal(tick(2020).outputs[0].direction, 0)
        break
      case 'relay-led':
        assert.equal(led(65), true)
        assert.equal(led(1250), false)
        break
      default: assert.fail('Missing assertion for new exercise ' + id)
    }
    session.stop()
  })
}

test('unknown recipes, invalid time and cross-session input are rejected or isolated', () => {
  assert.throws(() => virtualRecipe('nonexistent'))
  const recipe = virtualRecipe('button-led')
  const a = recipe.begin(), b = recipe.begin()
  for (const n of [-1, 5001, Number.NaN]) assert.throws(() => a.advance(n))
  assert.equal(a.advance(100, { [recipe.inputs[0].partId]: true }).outputs[0].on, true)
  assert.equal(b.advance(100).outputs[0].on, false)
  a.stop()
  b.stop()
})

test('all 28 boards link only to their own A1–A12 firmware experiments', () => {
  const links = new Set()
  for (const board of boards) {
    const id = getFreestyleBoard(board.id).id
    const choices = firmwareChoices(id, true)
    assert.equal(choices.length, id === 'arduino-uno-r3' ? 4 : 1, id)
    for (const choice of choices) {
      assert.match(choice.id, /^a([1-9]|1[0-2])-/)
      assert.ok(!links.has(choice.id))
      links.add(choice.id)
    }
    assert.deepEqual(firmwareChoices(id, false), choices.filter(choice => /^a[12]-/.test(choice.id)))
  }
  assert.equal(links.size, 31)
  assert.deepEqual(firmwareChoices('unknown-board', true), [])
})

test('locked and board-free cases never claim an active MCU', () => {
  const input = { boardId: 'esp32-devkit', engine: chooseEngine('esp32-devkit', 'cpp', null) }
  assert.equal(runCapability(input).label, 'C++ rút gọn')
  assert.equal(runCapability({ ...input, fixedStage: 'A12', interlock: 'Check wiring' }).detail, 'Check wiring')
  assert.equal(runCapability({ ...input, blocked: 'R1 blocked' }).label, 'Chỉ xem R1')
  assert.equal(runCapability({ ...input, boardId: '', benchMode: 'r3' }).label, 'Đo DC R3')
  assert.equal(runCapability({ ...input, boardId: '', benchMode: 'r4' }).label, 'Logic R4')
  assert.equal(runCapability({ ...input, boardId: '', benchMode: 'r5' }).label, 'Tín hiệu R5')
})

test('forced start cannot use an unknown board, mismatched workspace or R1 template as an ESP32', async () => {
  const template = freshFreestyleSampleWorkspace('seeed-xiao-esp32-s3', 'dual-led')
  for (const candidate of [
    { boardId: 'not-a-board' },
    { boardId: 'esp32-devkit', workspace: template },
    { boardId: template.boardId, workspace: template },
    { boardId: 'arduino-uno-r3', language: 'micropython' },
    { boardId: 'esp32-devkit', wired: { graph: { board: 'arduino-uno-r3' } } },
  ]) {
    let reason
    const c = await startFreestyleRun({
      tools: null, language: 'cpp', code: 'void setup() {} void loop() {}', inputs: [],
      onError: error => { reason = error }, ...candidate,
    })
    assert.equal(c, null)
    assert.ok(reason)
  }
})

test('all 84 ordinary board exercises produce a simulation frame with no board substitution', async () => {
  // Only the animation clock is replaced. The sketch runtime and circuit evaluator are real.
  const oldRequest = globalThis.requestAnimationFrame, oldCancel = globalThis.cancelAnimationFrame
  let tick
  globalThis.requestAnimationFrame = callback => { tick = callback; return 1 }
  globalThis.cancelAnimationFrame = () => { tick = undefined }
  try {
    let count = 0
    for (const boardId of ['esp32-devkit', 'esp32-s3-devkitc-1', 'arduino-uno-r3', 'arduino-nano', 'arduino-mega-2560', 'stm32-blue-pill-f103', 'raspberry-pi-pico']) {
      for (const { id } of freestyleSamples) {
        const w = freshFreestyleSampleWorkspace(boardId, id)
        const restored = parseFreestyleWorkspace(JSON.stringify(w))
        assert.ok(restored, boardId + ' / ' + id + ' must reopen')
        assert.deepEqual(restored.doc.wires, w.doc.wires)
        const original = JSON.stringify(w)
        const initial = evaluateFreestyleCircuit(w.doc, w.pinMap, undefined, {}, boardId)
        let frame
        const controller = await startFreestyleRun({
          boardId, workspace: w, circuit: w.doc, code: w.code, language: w.language, tools: null,
          inputs: initial.inputs.filter(input => input.source !== 'hở mạch'), peripherals: initial.peripherals,
          onFrame: value => { frame = value }, onStatus() {}, onStopped() {},
          onError: error => assert.fail([boardId, id, error].join(' / ')),
        })
        assert.equal(controller?.engine, 'interpreter')
        tick(performance.now() + 100)
        assert.ok(frame.simulatedMilliseconds > 0, boardId + '/' + id)
        assert.ok(Object.keys(frame.pins).length || frame.serial.length, boardId + '/' + id)
        controller.stop()
        assert.equal(JSON.stringify(w), original)
        count++
      }
    }
    assert.equal(count, 84)
  } finally {
    if (oldRequest) globalThis.requestAnimationFrame = oldRequest
    else delete globalThis.requestAnimationFrame
    if (oldCancel) globalThis.cancelAnimationFrame = oldCancel
    else delete globalThis.cancelAnimationFrame
  }
})
