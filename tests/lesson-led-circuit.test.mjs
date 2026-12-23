import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { createServer } from 'vite'
let server, inspect, docFor, endpoints, reject, addWire
const pin = pinId => ({ kind: 'pin', partId: 'board-1', pinId })
const hole = holeId => ({ kind: 'hole', holeId })
const connect = (doc, from, to) => {
  const result = addWire(doc, { id: 'test-' + doc.wires.length, from, to })
  assert.deepEqual(result.issues.filter(issue => issue.severity === 'error'), [])
  return result.doc
}
before(async () => {
  server = await createServer({ configFile: 'vite.config.ts', cacheDir: '.tmp/agent-checks/lesson-led-safety/node-vite', logLevel: 'silent', server: { middlewareMode: true, hmr: false, watch: null } })
  const mod = await server.ssrLoadModule('/src/lib/lessonLedCircuit.ts')
  inspect = mod.inspectLessonLed
  endpoints = mod.lessonBoardPins
  reject = mod.lessonConnectionIssue
  addWire = (await server.ssrLoadModule('/src/lib/circuitDocEdits.ts')).addWire
  docFor = (await server.ssrLoadModule('/src/data/lessonCircuitDocs.ts')).getLessonCircuitDoc
})
after(async () => { await server?.close() })
test('direct and breadboard rail 3V3-GND short takes priority over missing LED return', () => {
  const blank = docFor('blink')
  blank.wires = blank.wires.filter(w => w.id !== 'w-rail-to-gnd')
  const direct = inspect(connect(blank, pin('vcc'), pin('gnd')))
  assert.equal(direct.kind, 'power-short')
  assert.match(direct.message, /Nối tắt 3V3 và GND/)
  const stepped = connect(blank, pin('vcc'), hole('bb1:T+:1'))
  const indirect = inspect(connect(stepped, pin('gnd'), hole('bb1:T+:2')))
  assert.equal(indirect.kind, 'power-short')
  assert.equal(indirect.net.wireIds.size, 2)
})
test('normal series resistor and LED are not conductor shorts', () => {
  assert.equal(inspect(docFor('blink')).kind, 'ok')
  const extra = connect(docFor('blink'), pin('vcc'), hole('bb1:T+:2'))
  assert.equal(inspect(extra).kind, 'ok')
  assert.match(inspect(connect(docFor('blink'), pin('ledOut'), pin('gnd'))).message, /GPIO 23/)
})
test('duplicated GPIO role aliases, same hole, and unavailable pins cannot produce a wire', () => {
  const doc = docFor('blink')
  assert.equal(endpoints(doc).aliases.get('board-1:trig'), 'input')
  assert.match(reject(doc, pin('input'), pin('trig')), /cùng một điểm/)
  assert.match(reject(doc, hole('bb1:1a'), hole('bb1:1a')), /cùng một điểm/)
  assert.match(reject(doc, pin('v5'), pin('input')), /5V chưa có tọa độ xác minh/)
  assert.equal(reject(doc, pin('input'), pin('echo')), '')
})
