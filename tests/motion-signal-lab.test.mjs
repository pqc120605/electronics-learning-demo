import assert from 'node:assert/strict'
import { before, after, test } from 'node:test'
import { createServer } from 'vite'

let server, lab, catalog, gallery, spice, share
before(async () => {
  server = await createServer({ configFile: false, envDir: false, logLevel: 'silent', cacheDir: '.tmp/agent-checks/audit-model-fixes/node-vite', server: { middlewareMode: true, watch: null, hmr: false }, optimizeDeps: { noDiscovery: true } })
  const load = path => server.ssrLoadModule('/src/' + path + '.ts')
  lab = await load('simulation/motionSignalLab')
  catalog = await load('data/motionSignalModels')
  gallery = (await load('data/partsGallery')).partsGallery
  spice = await load('simulation/spiceNetlist')
  share = await load('lib/freestyle/freestyleShare')
})
after(async () => { await server?.close() })
const near = (a, b, tolerance = 1e-8) => assert.ok(Math.abs(a - b) <= tolerance, a + ' ≠ ' + b + ' ±' + tolerance)

test('every model has provenance, functional ports, sane increments, resolvable catalog IDs and finite extrema', () => {
  assert.equal(new Set(catalog.motionModels.map(m => m.id)).size, 16)
  for (const m of catalog.motionModels) {
    assert.ok(m.source[1].startsWith('https://') && m.origin && m.revision && m.formula && m.limit && m.prompt, m.id)
    assert.ok(m.ports.some(p => p[3] === 'in') && m.ports.some(p => p[3] === 'out'), m.id)
    assert.equal(new Set(m.ports.map(p => p[0])).size, m.ports.length)
    for (const id of m.parts) assert.ok(gallery.some(item => item.part.id === id), id)
    for (const c of m.controls) {
      assert.ok(c.min < c.max && c.step > 0 && c.unit, m.id)
      for (const value of [c.min, c.initial, c.max]) {
        const result = lab.observe(m.id, { [c.key]: value })
        assert.ok(result.readings.length > 0 && Object.values(result.data).every(Number.isFinite), m.id)
        if (result.trial) assert.deepEqual(spice.inspectSpiceNetlist(result.trial.netlist).errors, [])
      }
    }
  }
})

test('unknown board, model, fault and out-of-range/non-finite dimensions cannot silently become usable', () => {
  assert.throws(() => lab.observe('blink'))
  assert.throws(() => lab.observe('pot-dimmer', {}, 'arduino-uno-r4'))
  assert.throws(() => lab.observe('crank', {}, 'esp32-devkit', 'echo'))
  assert.throws(() => lab.observe('gear', { z1: 23.1 }))
  assert.throws(() => lab.observe('gear', { z1: NaN }))
  assert.throws(() => lab.observe('screw', { lead: 0 }))
  assert.throws(() => lab.observe('rack', { rpm: 10 }))
  assert.throws(() => lab.observe('pot-dimmer', {}, 'esp32-devkit', undefined, 5))
  assert.throws(() => lab.observe('pot-dimmer', {}, 'arduino-uno-r3', 'input', 0))
  assert.throws(() => lab.sliderPosition(10, 40, 30))
})

test('signed ratios, screw lead, rack travel, lever equilibrium', () => {
  const gear = lab.observe('gear', { angle: 360 }).data
  near(gear.angle, -180)
  near(gear.d1, 40); near(gear.d2, 80)
  near(lab.observe('belt', { angle: 360 }).data.angle, 180)
  near(lab.observe('screw', { angle: 540 }).data.x, 12)
  near(lab.observe('rack', { angle: 360 }).data.x, 40 * Math.PI)
  near(lab.observe('lever').data.load, 40)
})

test('crank closure and stroke hold at both dead centres and through two revolutions', () => {
  near(lab.sliderPosition(0, 20, 70) - lab.sliderPosition(180, 20, 70), 40)
  for (let a = 0; a <= 720; a += 5) {
    const { x } = lab.observe('crank', { angle: a }).data
    const t = a * Math.PI / 180
    near(Math.hypot(x - 20 * Math.cos(t), 20 * Math.sin(t)), 70)
  }
})

test('encoder ×4 changes one bit per edge in either direction', () => {
  const positions = [-90,-45,0,45,90,135,180,225,270,315,360].map(angle => lab.observe('encoder', { angle, ppr: 4 }).data)
  assert.equal(positions.at(-1).count, 16)
  const bits = []
  for (let angle = -360; angle <= 360; angle += 9) {
    const { count, A, B } = lab.observe('encoder', { angle, ppr: 10 }).data
    assert.equal(count, angle / 9)
    bits.push(String(A) + B)
  }
  assert.deepEqual(bits.slice(0, 5), ['00', '10', '11', '01', '00'])
  for (let i = 1; i < bits.length; i++) assert.equal(Number(bits[i][0] !== bits[i-1][0]) + Number(bits[i][1] !== bits[i-1][1]), 1)
})

test('RC/RL agree at one tau for both presets; worker data must be present and within tolerance', () => {
  for (const [id, params, y, probe, seconds, scale] of [
    ['rc-charge', { cap: 10 }, 3.160602794, 'v(out)', .01, 1],
    ['rc-charge', { cap: 22 }, 3.160602794, 'v(out)', .022, 1],
    ['rl-current', { ind: 100 }, 31.60602794, 'i(l1)', .001, 1000],
    ['rl-current', { ind: 220 }, 31.60602794, 'i(l1)', .0022, 1000],
  ]) {
    const result = lab.observe(id, params)
    near(result.data.y, y)
    near(result.data.tau, seconds * 1000)
    const fixture = val => [{ type: 'time', name: 'time', values: [0, seconds] }, { type: 'probe', name: probe, values: [0, val / scale] }]
    assert.ok(lab.compareTrial(id, result.trial, fixture(y)).passed)
    assert.ok(!lab.compareTrial(id, result.trial, fixture(y + 1)).passed)
    assert.throws(() => lab.compareTrial(id, result.trial, []))
  }
  near(lab.observe('divider').data.out, 5 / 3)
  near(lab.observe('divider').data.open, 2.5)
})

for (const board of ['arduino-uno-r3', 'esp32-devkit']) {
  const high = board === 'esp32-devkit' ? 3.3 : 5
  const full = high === 5 ? 1023 : 4095
  const check = (id, values, fault, tap) => lab.observe(id, values, board, fault, tap)
  test(board + ' · actual sample wires, sketch ADC and PWM output feed current, including faults and solver replay', () => {
    for (const [percent, adc, pwm] of [[0,0,0], [50,(full+1)/2,127], [100,full,255]]) {
      const { data, trace, workspace } = check('pot-dimmer', { percent })
      assert.equal(data.adc, adc)
      assert.equal(data.pwm, pwm)
      assert.equal(trace, 'ADC ' + adc)
      assert.equal(workspace.boardId, board)
      near(data.current, (high - 2) * 1000 / 220 * pwm / 255)
    }
    near(check('pot-dimmer', { percent: 100, ceiling: 128 }).data.pwm, 128)
    near(check('pot-dimmer', { percent: 100, ohm: 440 }).data.current, (high - 2) * 1000 / 440)
    assert.equal(check('pot-dimmer', {}, 'input').data.adc, undefined)
    const broken = check('pot-dimmer', {}, 'ledOut')
    assert.equal(broken.data.current, 0)
    assert.equal(broken.data.pwm, 127)
    assert.equal(check('pot-dimmer', {}, undefined, high * 0.2).data.adc, Math.round(full * 0.2))
  })

  test(board + ' · LDR curve, pull-up and external loads', () => {
    assert.equal(check('night-light', { light: 0 }).data.on, 1)
    assert.equal(check('night-light', { light: 100 }).data.on, 0)
    assert.equal(check('button-led', { pressed: 1 }).data.on, 1)
    assert.equal(check('button-led', { pressed: 0 }).data.on, 0)
    assert.equal(check('button-led', { pressed: 1 }, 'input').data.on, 0)
    assert.equal(check('motor', { clock: 1000 }).data.on, 1)
    assert.equal(check('motor', { clock: 2500 }).data.on, 0)
    assert.equal(check('motor', { clock: 1000 }, 'ledOut').data.on, 0)
  })

  test(board + ' · sonar and servo use the actual interpreted peripheral and measured pulse width', () => {
    assert.equal(check('ultrasonic', { distance: 42 }).data.cm, 42)
    assert.equal(check('ultrasonic', { distance: 42 }, 'echo').data.cm, undefined)
    for (const pulse of [1000,1500,2000]) {
      const result = check('servo-pulse', { pulse })
      near(result.data.pulse, pulse, 5)
      near(result.data.period, 20, 0.01)
      near(result.data.angle, (pulse - 1000) * 0.18, 1)
    }
    assert.equal(check('servo-pulse', { pulse: 1500 }, 'ledOut').data.angle, undefined)
  })

  test(board + ' · all six samples and all available open-wire variants round-trip without draft writes', async () => {
    for (const model of catalog.motionModels.filter(m => m.sample)) {
      const original = check(model.id, {}).workspace
      for (const fault of [undefined, ...Object.keys(model.faults)]) {
        const current = check(model.id, {}, fault).workspace
        const decoded = await share.readFreestyleShare(await share.encodeFreestyleShare(current))
        assert.equal(decoded.boardId, board)
        assert.equal(decoded.code, current.code)
        assert.deepEqual(decoded.doc.wires, current.doc.wires)
        assert.deepEqual(decoded.pinMap, current.pinMap)
        if (fault) assert.ok(decoded.doc.wires.length < original.doc.wires.length)
      }
      assert.deepEqual(check(model.id, {}).workspace.doc, original.doc)
    }
  })
}

test('E3: exactly half-up within one full-scale ULP on 10- and 12-bit ADC, meaningful sides remain distinct', () => {
  for (const [board, vin, bits, pcts] of [['arduino-uno-r3', 5, 10, [50]], ['esp32-devkit', 3.3, 12, [10,30,50,70,90]]]) {
    const max = 2 ** bits - 1, ulp = 2 ** (Math.floor(Math.log2(vin)) - 52)
    for (const percent of pcts) {
      const high = Math.round(percent * max / 100), voltage = (high - .5) / max * vin
      for (const [tap, adc] of [[voltage - ulp * 4, high - 1], [voltage - ulp, high], [voltage, high], [voltage + ulp, high], [voltage + ulp * 4, high]]) {
        assert.equal(lab.idealAdcCode(tap, vin, bits), adc, board + ':' + tap)
        for (const ceiling of [10,20,100,250,255]) {
          const result = lab.observe('pot-dimmer', { percent, ceiling }, board, undefined, tap)
          assert.equal(result.data.volts, tap)
          assert.equal(result.data.adc, adc)
          assert.equal(result.trace, 'ADC ' + adc)
          assert.equal(result.data.pwm, Math.floor(adc * ceiling / max))
        }
      }
    }
  }
  for (const volts of [NaN, Infinity, -1, 3.31]) assert.throws(() => lab.idealAdcCode(volts, 3.3, 12))
  assert.equal(lab.idealAdcCode(0, 3.3, 12), 0)
  assert.equal(lab.idealAdcCode(3.3, 3.3, 12), 4095)
})

test('E3: passing analog tolerance can still report genuine ADC/PWM disagreement; raw volts and delta remain visible', () => {
  const board = 'esp32-devkit', settings = { percent: 10, ceiling: 10 }
  const nominal = lab.observe('pot-dimmer', settings, board)
  const observed = .3299999999999996
  assert.equal(nominal.data.adc, 410)
  assert.equal(nominal.trial.tolerance, .001)
  const close = tap => lab.compareTrial('pot-dimmer', nominal.trial, [{ type: 'probe', name: 'v(out)', values: [tap] }])
  assert.equal(close(observed).passed, true)
  assert.deepEqual(lab.replayPotFromSpice(settings, board, undefined, observed, nominal.data.adc).adcDifference, 0)
  assert.match(lab.formatSpiceDelta(close(observed).delta), /× 10⁻¹⁶/)
  const different = .32999
  assert.equal(close(different).passed, true)
  const replay = lab.replayPotFromSpice(settings, board, undefined, different, nominal.data.adc)
  assert.equal(replay.adcDifference, -1)
  assert.equal(replay.pwm, 0)
  assert.equal(replay.volts, different)
  assert.equal(lab.formatSpiceDelta(0), '0')
  assert.equal(close(.3289).passed, false)
})

test('E7: storage contract rejects malformed contexts, accepts only model-specific controls and scopes board/camera', async () => {
  const m = await server.ssrLoadModule('/src/lib/motionLabSession.ts')
  const pot = catalog.findMotionModel('pot-dimmer'), servo = catalog.findMotionModel('servo-pulse')
  const settings = { percent: 51, ohm: 220, ceiling: 255 }
  const raw = x => JSON.stringify(x)
  for (const junk of ['{}','[]','bad','x'.repeat(2049),raw({settings:{...settings,ohm:221}}),raw({settings:{...settings,percent:'51'}}),raw({settings:{...settings,rogue:10}})]) {
    assert.equal(m.parseMotionSession(pot, junk), undefined)
  }
  assert.equal(new Set([
    m.motionSessionKey('app', pot,'esp32-devkit'), m.motionSessionKey('public', pot,'esp32-devkit'),
    m.motionSessionKey('app', pot,'arduino-uno-r3'), m.motionSessionKey('app',servo,'esp32-devkit'),
  ]).size, 4)
  assert.deepEqual(m.parseMotionSession(pot, raw({settings, fault:'ledOut', solid:true})), {
    ...m.initialLabSession(pot), settings, fault:'ledOut'
  })
  const view = { camera:{yaw:123,pitch:-27,zoom:1.8},selected:2 }
  const values = lab.modelDefaults(servo)
  const restored = m.parseMotionSession(servo, raw({settings:values,fault:'echo',solid:true,inspection:view}))
  assert.equal(restored.fault, undefined)
  assert.equal(restored.solid, true)
  assert.deepEqual(restored.inspection, view)
  assert.deepEqual(m.parseMotionSession(servo, raw({settings:values,inspection:{...view,selected:99}})).inspection, {...view,selected:-1})
  assert.equal(m.parseMotionSession(servo, raw({settings:values,inspection:{...view,camera:{...view.camera,zoom:99}}})).inspection, m.initialInspection)
  const key = m.motionSessionKey('app', pot, 'esp32-devkit')
  const before = globalThis.window
  const blank = m.initialLabSession(pot)
  let stored = raw(blank), quota = true
  globalThis.window = {sessionStorage: {getItem: () => stored, setItem: (_key, val) => {
    if (quota) throw Error('quota')
    stored = val
  }}}
  try {
    m.saveMotionSession(key, {...blank,settings,fault:'ledOut'})
    assert.equal(m.readMotionSession(key,pot).fault,'ledOut')
    quota = false
    m.saveMotionSession(key,blank)
    assert.deepEqual(m.readMotionSession(key,pot), {...blank,fault:undefined})
  } finally { globalThis.window = before }
})
