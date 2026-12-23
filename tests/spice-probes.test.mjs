import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { Simulation } from 'eecircuit-engine'
import { createServer } from 'vite'

let server
let probes

before(async () => {
  server = await createServer({ configFile: 'vite.config.ts', logLevel: 'silent', server: { middlewareMode: true } })
  probes = await server.ssrLoadModule('/src/simulation/spiceProbes.ts')
})

after(async () => { await server?.close() })

const divider = `Voltage divider
V1 IN 0 DC 5
R1 IN OUT 1k
R2 OUT 0 1k
.op
.end`

test('topology lists two-terminal elements and nodes with ground last', () => {
  const topology = probes.parseSpiceTopology(divider)
  assert.deepEqual(topology.nodes, ['in', 'out', '0'])
  assert.deepEqual(topology.elements.map(element => [element.name, element.kind, element.nodes]), [['v1', 'V', ['in', '0']], ['r1', 'R', ['in', 'out']], ['r2', 'R', ['out', '0']]])
})

test('comment and blank titles keep the first device in topology, validation and transient current data', async () => {
  const { inspectSpiceNetlist } = await server.ssrLoadModule('/src/simulation/spiceNetlist.ts')
  for (const title of ['Resistor first', '* Resistor first', '']) {
    const source = [title, 'R1 in 0 1k', '* body comment', 'V1 in 0 PULSE(0 5 0 1u 1u 1m 2m)', '.tran 10u 3m', '.end'].join('\n')
    assert.deepEqual(probes.parseSpiceTopology(source).elements.map(element => element.name), ['r1', 'v1'], title)
    const checked = inspectSpiceNetlist(source)
    assert.deepEqual(checked.errors, [])
    assert.equal(checked.elementCount, 2)
    const observed = probes.instrumentSpiceNetlist(source)
    assert.equal(observed.currentSeries.r1, 'i(@r1[i])')
    const sim = new Simulation()
    await sim.start()
    sim.setNetList(observed.netlist)
    const result = await sim.runSim()
    const series = probes.cleanProbeSeries(result.data)
    const current = series.find(column => column.name === 'i(r1)')
    const voltage = series.find(column => column.name === 'v(in)')
    assert.ok(current && voltage, 'first resistor needs a solver current series: ' + title)
    assert.equal(current.values.length, result.numPoints)
    assert.ok(current.values.some(value => value > 0.0049))
    for (let index = 0; index < current.values.length; index++) assert.ok(Math.abs(current.values[index] - voltage.values[index] / 1000) < 1e-12)
    assert.ok(inspectSpiceNetlist(source.replace('R1 in 0 1k', '.include unsafe.cir')).errors.length > 0, 'first body directive must be checked')
    const dc = probes.instrumentSpiceNetlist(source.replace('.tran 10u 3m', '.op'))
    assert.equal(dc.currentSeries.r1, 'i(vmmp_r1)', 'DC first-device observation: ' + title)
  }
})

test('instrumentation inserts a 0 V ammeter in series with each R/C/L/D and keeps sources untouched', () => {
  const { netlist, currentSeries } = probes.instrumentSpiceNetlist(divider)
  assert.match(netlist, /^R1 IN __mmp_r1 1k$/m)
  assert.match(netlist, /^vmmp_r1 __mmp_r1 OUT DC 0$/m)
  assert.match(netlist, /^vmmp_r2 __mmp_r2 0 DC 0$/m)
  assert.match(netlist, /^V1 IN 0 DC 5$/m)
  assert.deepEqual(currentSeries, { r1: 'i(vmmp_r1)', r2: 'i(vmmp_r2)' })
})

test('ngspice returns element currents through the ammeters without changing node voltages', async () => {
  const simulation = new Simulation()
  await simulation.start()
  simulation.setNetList(probes.instrumentSpiceNetlist(divider).netlist)
  const result = await simulation.runSim()
  const series = probes.cleanProbeSeries(result.data.map(column => ({ name: column.name, type: column.type, values: column.values.map(value => typeof value === 'number' ? value : value.real) })))
  const value = name => probes.probeValue(series, name, 0)
  assert.ok(Math.abs(value('v(out)') - 2.5) < 1e-9)
  assert.ok(Math.abs(value('i(r1)') - 0.0025) < 1e-9, 'current flows from IN to OUT through R1')
  assert.ok(Math.abs(value('i(r2)') - 0.0025) < 1e-9)
  assert.ok(value('i(v1)') < 0, 'ngspice reports source current entering the + node as positive')
  assert.equal(series.some(item => item.name.includes('__mmp_')), false)
  assert.equal(value('v(0)'), 0)
})

test('engineering formatting keeps sign and unit prefix', () => {
  assert.equal(probes.formatEngineering(0.0025, 'A'), '2,5 mA')
  assert.equal(probes.formatEngineering(-1.2e-6, 'A'), '-1,2 µA')
  assert.equal(probes.formatEngineering(undefined, 'V'), '—')
})

const transientAmplifier = `* Discrete BJT educational amplifier; Gemini v3 large-signal fixture
Vcc vcc 0 DC 5
Vin in 0 SIN(1.0 0.5 1k)
R1 fb 0 10k
R2 out fb 20k
Itail vcc ve DC 0.4m
Q1 vc1 in ve PNP_STD
Q2 vc2 fb ve PNP_STD
Q3 vc2 vc2 0 NPN_STD
Q4 vc1 vc2 0 NPN_STD
Q5 vvas vc1 0 NPN_STD
Rvas vcc vvas 2.2k
Cc vvas vc1 100p
Q6 vcc vvas b7 NPN_STD
Q7 vcc b7 out NPN_STD
Rpd out 0 2.2k
.model NPN_STD NPN(IS=1e-14 BF=200 VAF=100)
.model PNP_STD PNP(IS=1e-14 BF=200 VAF=100)
.tran 10u 3m
.end`

test('transient observation saves native currents without adding electrical nodes', () => {
  const { netlist, currentSeries } = probes.instrumentSpiceNetlist(transientAmplifier)
  assert.doesNotMatch(netlist, /__mmp_|vmmp_/)
  assert.match(netlist, /^\.save all @r1\[i\] @r2\[i\] @rvas\[i\] @cc\[i\] @rpd\[i\]$/m)
  assert.deepEqual(probes.parseSpiceTopology(netlist), probes.parseSpiceTopology(transientAmplifier))
  assert.equal(currentSeries.cc, 'i(@cc[i])')
})

test('native transient currents stay unique and satisfy RC/RL/diode current balance', async () => {
  const { spicePractices } = await server.ssrLoadModule('/src/simulation/spicePractice.ts')
  const circuits = spicePractices.filter(practice => ['rc-charge', 'rl-current'].includes(practice.id)).map(practice => practice.variants[0].netlist)
  assert.equal(circuits.length, 2)
  const diode = spicePractices.find(practice => practice.id === 'diode-bias' || practice.parts.includes('diode'))
  assert.ok(diode)
  circuits.push(diode.variants[0].netlist.replace(/^\.op$/m, '.tran 1u 10u'))
  for (const netlist of circuits) {
    const sim = new Simulation()
    await sim.start()
    sim.setNetList(probes.instrumentSpiceNetlist(netlist).netlist)
    const result = await sim.runSim()
    const series = probes.cleanProbeSeries(result.data)
    assert.equal(new Set(series.map(item => item.name)).size, series.length, 'duplicate currents')
    const elements = probes.parseSpiceTopology(netlist).elements
    const reactive = elements.find(element => ['C', 'L', 'D'].includes(element.kind))
    const resistor = elements.find(element => element.kind === 'R')
    const current = series.find(item => item.name === 'i(' + reactive.name + ')')
    const reference = series.find(item => item.name === 'i(' + resistor.name + ')')
    assert.ok(current && reference, 'missing current for ' + reactive.kind)
    assert.equal(current.values.length, result.numPoints)
    // Device currents are solver observations, within the default RELTOL 1e-3
    // and ABSTOL 1e-12 A; they are not recomputed from Ohm's law by the UI.
    for (let i = 0; i < current.values.length; i++) {
      const tolerance = 1e-12 + 1e-3 * Math.max(Math.abs(current.values[i]), Math.abs(reference.values[i]))
      assert.ok(Math.abs(current.values[i] - reference.values[i]) <= tolerance, reactive.kind + ' current balance at ' + i + ': ' + current.values[i] + ' versus ' + reference.values[i])
    }
  }
})

test('transient current observation preserves every amplifier sample and yields signed currents', async () => {
  const solve = async netlist => {
    const simulation = new Simulation()
    await simulation.start()
    simulation.setNetList(netlist)
    return simulation.runSim()
  }
  const original = await solve(transientAmplifier)
  const observed = await solve(probes.instrumentSpiceNetlist(transientAmplifier).netlist)
  assert.equal(observed.numPoints, original.numPoints)
  for (const column of original.data) {
    const actual = observed.data.find(item => item.name === column.name)
    assert.ok(actual, column.name)
    assert.deepEqual(actual.values, column.values, column.name + ' changed after observing currents')
  }
  const series = probes.cleanProbeSeries(observed.data)
  const r1 = series.find(item => item.name === 'i(r1)')
  const cc = series.find(item => item.name === 'i(cc)')
  const fb = series.find(item => item.name === 'v(fb)')
  assert.ok(r1 && cc && fb)
  assert.equal(series.some(item => item.name.includes('@') || item.name.includes('__mmp_')), false)
  assert.equal(r1.values.length, original.numPoints)
  for (let index = 0; index < r1.values.length; index++) assert.ok(Math.abs(r1.values[index] - fb.values[index] / 10000) < 1e-12)
  assert.ok(cc.values.some(value => value > 0) && cc.values.some(value => value < 0))
})
