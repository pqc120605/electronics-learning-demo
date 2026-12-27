import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { registerHooks, stripTypeScriptTypes } from 'node:module'
import { test } from 'node:test'

const captured = []
const hook = registerHooks({
  resolve(specifier, context, next) {
    if (specifier.startsWith('.') && context.parentURL?.startsWith('file:')) {
      if (specifier.includes('?url')) return { url:new URL(specifier, context.parentURL).href, shortCircuit:true }
      const ts = new URL(specifier + '.ts', context.parentURL)
      if (existsSync(ts)) return { url:ts.href, shortCircuit:true }
    }
    return next(specifier, context)
  },
  load(url, context, next) {
    if (url.includes('?url')) return { format:'module', source:'export default ' + JSON.stringify(url), shortCircuit:true }
    if (url.endsWith('.json') && !url.includes('/node_modules/')) {
      return { format:'module', source:'export default ' + readFileSync(new URL(url), 'utf8'), shortCircuit:true }
    }
    if (url.endsWith('.ts') && !url.includes('/node_modules/')) {
      let source = readFileSync(new URL(url), 'utf8')
      if (url.endsWith('/lib/wireRouter.ts')) {
        const original = 'export function routeWires('
        assert.ok(source.includes(original))
        source = source.replace(original, 'function routeWiresImpl(') + `
export function routeWires(wires, obstacles, options) {
  const result = routeWiresImpl(wires, obstacles, options)
  globalThis.__picoRouteCapture?.({wires, obstacles, options, result})
  return result
}
`
      }
      return { format:'module', source:stripTypeScriptTypes(source, {mode:'transform'}), shortCircuit:true }
    }
    return next(url, context)
  },
})
globalThis.__picoRouteCapture = call => captured.push(call)

const { buildBreadboardDiagram } = await import('../src/lib/breadboardDiagram.ts')
const { freshFreestyleSampleWorkspace } = await import('../src/lib/freestyle/freestyleCircuit.ts')
const { freestylePresentation } = await import('../src/lib/freestyle/freestylePresentation.ts')
const { freestyleAssembly } = await import('../src/lib/freestyle/freestyleAssembly.ts')
const { createNetIndexV2 } = await import('../src/lib/circuitNetsV2.ts')
const boards = ['raspberry-pi-pico', 'raspberry-pi-pico-w', 'raspberry-pi-pico-2', 'raspberry-pi-pico-2-h']
const samples = [
  ['raspberry-pi-pico', 'ultrasonic', 9, .635],
  ['raspberry-pi-pico', 'seg-display', 9, .3175],
  ...boards.flatMap(board => [[board, 'servo-pulse', 5, .3175], [board, 'relay-led', 9, .3175]]),
]
const eps = 1e-6
const mm = ({x, y}) => [x / 9.2, y / 9.2]
const equalPoint = (a, b) => Math.hypot(a[0]-b[0], a[1]-b[1]) <= eps
const snapshot = (w) => ({
  doc: JSON.stringify(w.doc), code: w.code, pinMap: JSON.stringify(w.pinMap),
  nets: JSON.stringify(createNetIndexV2(w.doc).netsList().map(n => [n.key, [...n.endpoints], [...n.holes], [...n.wireIds]])),
  wireEnds: JSON.stringify(freestyleAssembly(w.doc, w.boardId, w.pinMap).wireEnds),
})

function independentlyCheckRenderedGeometry(diagram, baseline) {
  const prior = []
  for (const drawn of diagram.wires) {
    const wire = baseline.wires.find(row => row.id === drawn.id)
    const path = drawn.points.map(mm)
    assert.ok(path.length >= 2 && path.flat().every(Number.isFinite))
    assert.ok(equalPoint(path[0], wire.from) && equalPoint(path.at(-1), wire.to), 'actual rendered endpoints')
    assert.deepEqual([drawn.fromKey, drawn.toKey], [wire.fromEndpointKey, wire.toEndpointKey])
    const segments = []
    for (let i = 1; i < path.length; i++) {
      const a = path[i-1], b = path[i]
      const vertical = Math.abs(a[0]-b[0]) <= eps
      assert.ok(vertical || Math.abs(a[1]-b[1]) <= eps, 'orthogonal segment')
      for (const box of baseline.obstacles) {
        const low = [box.x-.6, box.y-.6], high = [box.x+box.width+.6, box.y+box.height+.6]
        const fixed = vertical ? 0 : 1, along = 1-fixed
        if (a[fixed] <= low[fixed]+eps || a[fixed] >= high[fixed]-eps) continue
        const enter = Math.max(Math.min(a[along],b[along]),low[along])
        const leave = Math.min(Math.max(a[along],b[along]),high[along])
        if (leave-enter <= eps) continue
        const inBox = p => p.every((v,j) => v >= low[j]-eps && v <= high[j]+eps)
        assert.ok(
          box.id === wire.fromObstacleId && path.slice(0,i).every(inBox)
          || box.id === wire.toObstacleId && path.slice(i).every(inBox),
          `${drawn.id} segment ${i} crosses ${box.id} at less than 0.6 mm clearance`,
        )
      }
      for (const old of prior) {
        const fixed = vertical ? 0 : 1, along = 1-fixed
        if (old.vertical !== vertical || Math.abs(old.a[fixed]-a[fixed]) > eps) continue
        if (Math.min(Math.max(a[along],b[along]), Math.max(old.a[along],old.b[along]))
          - Math.max(Math.min(a[along],b[along]), Math.min(old.a[along],old.b[along])) <= eps) continue
        // Exact same source terminal and identical escape prefix only; any
        // crossing of independent wires at right angles is not a junction.
        const samePrefix = wire.fromEndpointKey === old.wire.fromEndpointKey && old.i === i
          && i <= 3 && path.slice(0,i).every((p,j) => equalPoint(p,old.path[j]))
        assert.ok(samePrefix, `unrelated overlap: ${drawn.id} and ${old.wire.id}`)
      }
      segments.push({a,b,vertical,i,path,wire})
    }
    prior.push(...segments)
  }
}

for (const [board, sample, count, dx] of samples) {
  test(`${board} / ${sample}: all ${count} real wires without changing any contact`, () => {
    const w = freshFreestyleSampleWorkspace(board, sample)
    const presentation = freestylePresentation(board, w.pinMap, w.doc)
    const before = snapshot(w)
    captured.length = 0
    const diagram = buildBreadboardDiagram(w.doc, presentation)
    if (sample === 'seg-display') {
      // The digit body now lies between its two leg rows, so the first pass already places every wire.
      assert.equal(captured.length, 1, 'no retry needed')
      assert.deepEqual(captured[0].result.errors, [])
      assert.equal(diagram.wires.length, count)
      assert.equal(diagram.unroutedWires.length, 0)
      independentlyCheckRenderedGeometry(diagram, captured[0])
      assert.deepEqual(snapshot(w), before, 'document, nets, firmware text, pin map and 3D wire endpoints')
      return
    }
    if (sample === 'relay-led') {
      // The relay body now reaches both terminal rows, so the general retry may reorder the wires around it.
      assert.ok(captured.length <= 4, 'retries stay bounded')
      assert.deepEqual(captured.at(-1).result.errors, [])
      assert.deepEqual(diagram.wires.map(wire => wire.id), w.doc.wires.map(wire => wire.id))
      assert.equal(diagram.unroutedWires.length, 0)
      assert.equal(diagram.diagnosticWireIds.size, 0)
      independentlyCheckRenderedGeometry(diagram, captured[0])
      assert.deepEqual(snapshot(w), before, 'document, nets, firmware text, pin map and 3D wire endpoints')
      return
    }
    assert.equal(captured.length, 2, 'exactly one bounded stock retry')
    const [baseline, alternate] = captured
    assert.deepEqual(baseline.result.errors.map(e => e.wireId), ['w5'], 'previous failure really reproduced')
    assert.deepEqual(alternate.result.errors, [])
    assert.equal(baseline.options.clearanceMm, .6)
    assert.equal(alternate.options.clearanceMm, .6)
    assert.equal(alternate.options.pitchMm, baseline.options.pitchMm)
    assert.equal(alternate.options.maxExpandedNodes, 18_000)
    assert.deepEqual(alternate.obstacles, baseline.obstacles.map(box => ({...box, x:box.x+dx})))
    assert.deepEqual(alternate.wires, baseline.wires.map(wire => ({...wire,
      from:[wire.from[0]+dx,wire.from[1]],to:[wire.to[0]+dx,wire.to[1]],
    })))
    assert.equal(diagram.wires.length, count)
    assert.deepEqual(diagram.wires.map(wire => wire.id), w.doc.wires.map(wire => wire.id))
    assert.equal(diagram.unroutedWires.length, 0)
    assert.equal(diagram.diagnosticWireIds.size, 0)
    independentlyCheckRenderedGeometry(diagram, baseline)
    assert.deepEqual(snapshot(w), before, 'document, nets, firmware text, pin map and 3D wire endpoints')
    assert.equal(Object.keys(JSON.parse(before.wireEnds)).length, count)
  })
}

test('manual bends, seat previews, and stock edits are not redirected', () => {
  const w = freshFreestyleSampleWorkspace(boards[0], 'ultrasonic')
  const presentation = freestylePresentation(w.boardId, w.pinMap, w.doc)
  const build = (doc, preview, options, retries = false) => {
    captured.length = 0
    const diagram = buildBreadboardDiagram(doc, presentation, preview, options)
    if (retries) assert.ok(captured.length > 1, 'a stock edit may use the general retry')
    else assert.equal(captured.length, 1, 'untouched generic router only')
    return diagram
  }
  const manual = build(w.doc, undefined, {wireLayout:{w1:{x:80,y:146}}})
  assert.deepEqual(manual.wires.find(wire => wire.id === 'w1')?.points[1], {x:80,y:146})
  assert.deepEqual(manual.unroutedWires.map(wire => wire.id), ['w5'])
  assert.deepEqual(build(w.doc, 4).unroutedWires.map(wire => wire.id), ['w5'])
  const changedValue = structuredClone(w.doc)
  changedValue.parts.find(part => part.id === 'resistor1').value.ohm = 2400
  assert.deepEqual(build(changedValue, undefined, undefined, true).unroutedWires, [])
  const moved = structuredClone(w.doc)
  moved.parts.find(part => part.id === 'ultrasonic1').mount.col++
  assert.deepEqual(build(moved, undefined, undefined, true).unroutedWires, [])
})

process.on('exit', () => { delete globalThis.__picoRouteCapture; hook.deregister() })
