// Every case is solved by the engine and the interpreter that the site ships, then compared with the hand formula.
// ACCURACY_WRITE=1 refreshes the file shown on the SPICE page.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { after, before, test } from 'node:test'
import { Simulation } from 'eecircuit-engine'
import { createServer } from 'vite'

const file = new URL('../src/data/accuracyResults.json', import.meta.url)
const engineVersion = JSON.parse(readFileSync(new URL('../node_modules/eecircuit-engine/package.json', import.meta.url), 'utf8')).version
const measured = {}
let server, data, spice, sketch, boardFor
before(async () => {
  server = await createServer({ configFile: 'vite.config.ts', logLevel: 'silent', server: { middlewareMode: true, hmr: false } })
  const load = path => server.ssrLoadModule(path)
  data = await load('/src/data/accuracyCases.ts')
  spice = await load('/src/simulation/spiceNetlist.ts')
  sketch = await load('/src/lib/sketchInterpreter.ts')
  boardFor = (await load('/src/lib/freestyle/freestyleRuntime.ts')).sketchBoardFor ?? (await load('/src/lib/freestyle/freestyleCircuit.ts')).sketchBoardFor
})
after(async () => { await server?.close() })
const magnitude = value => typeof value === 'number' ? Math.abs(value) : Math.hypot(value.real, value.img ?? value.imag ?? 0)
const near = (item, actual) => {
  measured[item.id] = Number(actual.toPrecision(6))
  const error = item.expected ? Math.abs(actual - item.expected) / Math.abs(item.expected) : Math.abs(actual)
  assert.ok(error <= item.tolerance, `${item.id}: expected ${item.expected}, got ${actual}, error ${(error * 100).toFixed(3)}%`)
}

test('at least twenty distinct cases, each accepted by the public editor', () => {
  assert.ok(data.accuracyCases.length >= 20)
  assert.equal(new Set([...data.accuracyCases, ...data.logicCases].map(item => item.id)).size, data.accuracyCases.length + data.logicCases.length)
  for (const item of data.accuracyCases) assert.deepEqual(spice.inspectSpiceNetlist(item.netlist).errors, [], item.id)
})

test('ngspice agrees with the hand formula within each stated tolerance', async t => {
  const simulation = new Simulation()
  await simulation.start()
  for (const item of data.accuracyCases) await t.test(item.id, async () => {
    simulation.setNetList(item.netlist)
    const result = await simulation.runSim()
    const find = name => result.data.find(entry => entry.name.toLowerCase() === name)
    const wanted = find(item.read) ?? (item.read.startsWith('i(') ? find(`${item.read.slice(2, -1)}#branch`) : undefined)
    assert.ok(wanted, `${item.read} not in ${result.data.map(entry => entry.name)}`)
    let value = magnitude(wanted.values[0])
    if (item.at !== undefined && result.dataType === 'real') {
      const time = find('time').values, next = Math.max(1, time.findIndex(at => at >= item.at))
      const part = (item.at - time[next - 1]) / (time[next] - time[next - 1])
      value = Math.abs(wanted.values[next - 1] + part * (wanted.values[next] - wanted.values[next - 1]))
    }
    near(item, value)
  })
})

test('sketch timing and logic levels agree with the hand value', () => {
  const by = Object.fromEntries(data.logicCases.map(item => [item.id, item]))
  const run = code => { const made = sketch.compileSketch(code, boardFor('arduino-uno-r3')); assert.ok(made.ok, JSON.stringify(made.error)); return made.run }
  const edges = (on, off) => {
    const snapshot = run(`void setup(){pinMode(13,OUTPUT);}void loop(){digitalWrite(13,HIGH);delay(${on});digitalWrite(13,LOW);delay(${off});}`).advance(5200)
    return snapshot.events[13]
  }
  const rises = list => list.filter(event => event.level).map(event => event.simulatedMilliseconds)
  const even = rises(edges(500, 500))
  near(by['blink-period'], even[2] - even[1])
  const uneven = edges(200, 800), up = uneven.findIndex((event, index) => index > 1 && event.level)
  near(by['blink-duty'], (uneven[up + 1].simulatedMilliseconds - uneven[up].simulatedMilliseconds) / 10)
  near(by['pwm-duty'], run('void setup(){pinMode(9,OUTPUT);analogWrite(9,64);}void loop(){}').advance(20).pins[9].pwm * 100)
  const button = run('void setup(){pinMode(2,INPUT_PULLUP);pinMode(13,OUTPUT);}void loop(){digitalWrite(13,digitalRead(2));delay(1);}')
  near(by['pullup-released'], Number(button.advance(20).pins[13].level))
  button.setDigitalInput(2, false)
  near(by['pullup-pressed'], Number(button.advance(20).pins[13].level))
})

test('the published numbers are the numbers just measured', () => {
  const fresh = { engine: `eecircuit-engine ${engineVersion}`, measured }
  if (process.env.ACCURACY_WRITE) writeFileSync(file, JSON.stringify(fresh, null, 1) + '\n')
  const published = JSON.parse(readFileSync(file, 'utf8'))
  assert.equal(published.engine, fresh.engine)
  assert.deepEqual(Object.keys(published.measured).sort(), Object.keys(measured).sort())
  for (const [id, value] of Object.entries(measured)) assert.ok(Math.abs(published.measured[id] - value) <= Math.abs(value) * 1e-4 + 1e-9, id)
})
