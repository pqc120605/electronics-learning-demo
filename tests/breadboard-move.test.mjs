import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { createServer } from 'vite'

let vite, circuit, geometry, nets, edits, valid, draw, lessons, led, guided, presentation, assembly, guidedView
before(async () => {
  vite = await createServer({
    configFile: false, envFile: false, publicDir: false, logLevel: 'error',
    optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true, watch: null, hmr: false },
  })
  ;[circuit, geometry, nets, edits, valid, draw, lessons, led, guided, presentation, assembly, guidedView] = await Promise.all([
    'lib/freestyle/freestyleCircuit','lib/mountResolve','lib/circuitNetsV2','lib/freestyle/freestyleEditHistory',
    'lib/circuitDocV2','lib/breadboardDiagram','data/lessonCircuitDocs','lib/lessonLedCircuit','lib/guidedV5LessonDraft',
    'lib/freestyle/freestylePresentation', 'lib/freestyle/freestyleAssembly', 'lib/guidedV5BoardView',
  ].map(path => vite.ssrLoadModule('/src/' + path + '.ts')))
})
after(async () => { await vite?.close() })

const hole = holeId => ({kind:'hole', holeId})
const pin = (partId, pinId) => ({kind:'pin',partId,pinId})
const graph = doc => nets.createNetIndexV2(doc).netsList().filter(n => n.endpoints.size || n.wireIds.size)
  .map(n => JSON.stringify([[...n.endpoints].sort(), [...n.wireIds].sort()])).sort()
const assertMoved = (before, result) => {
  assert.equal(result.error,undefined)
  assert.notEqual(result.doc,before)
  assert.deepEqual(graph(result.doc), graph(before))
  assert.deepEqual(valid.validateCircuitDoc(result.doc).filter(i=>i.severity==='error'),[])
  assert.deepEqual(result.doc.wires.map(w=>[w.id,w.role]),before.wires.map(w=>[w.id,w.role]))
  assert.deepEqual(result.doc.expect,before.expect)
  return result.doc
}

test('a guided LED and both attached jumper ends cross the trench; fixed rail and board do not move', () => {
  const before = lessons.getLessonCircuitDoc('blink'), original = structuredClone(before)
  const doc = assertMoved(before,circuit.movePart(before,'led-1',{col:23,row:2}))
  assert.deepEqual(doc.wires[0],before.wires[0])
  assert.deepEqual(doc.wires[1].from,before.wires[1].from)
  assert.match(doc.wires[1].to.holeId,/^bb1:22[abde]$/)
  assert.match(doc.wires[2].from.holeId,/^bb1:23[abde]$/)
  assert.deepEqual(doc.wires[2].to,before.wires[2].to)
  assert.deepEqual(doc.wires[3],before.wires[3])
  assert.equal(led.inspectLessonLed(doc).kind,'ok')
  assert.deepEqual(before,original)
  const broken={...doc,wires:doc.wires.filter((_,i)=>i!==2)}
  assert.match(led.inspectLessonLed(broken).message,/23/)
  const view=draw.buildBreadboardDiagram(doc)
  assert.equal(view.wires.length,4)
  const wire=view.wires.find(w=>w.id===doc.wires[1].id)
  const target=view.holes.find(h=>h.id===doc.wires[1].to.holeId)
  assert.deepEqual([wire.to.x,wire.to.y],[target.x,target.y])
})

test('free build: crossing own prior holes, group moves, multiple attached ends, history and reopening', () => {
  const original = circuit.defaultFreestyleWorkspace('esp32-devkit','blink')
  const {doc}=original
  const led=doc.parts.find(p=>p.type==='led'), r=doc.parts.find(p=>p.type==='resistor')
  const next=assertMoved(doc,circuit.movePart(doc,led.id,{col:led.mount.col+1,row:4}))
  const shifted=assertMoved(next,edits.editParts(next,[led.id,r.id],{column:4,row:5}))
  const saved=circuit.applyFreestyleWorkspaceUpdate(original,{doc:shifted})
  assert.deepEqual(circuit.parseFreestyleWorkspace(JSON.stringify(saved)).doc,shifted)
  const undo=edits.takeCircuitHistory(edits.recordCircuitEdit(edits.emptyCircuitHistory(),original),saved,'undo')
  assert.deepEqual(undo.entry.doc,doc)
  assert.deepEqual(edits.takeCircuitHistory(undo.history,original,'redo').entry.doc,shifted)
  const fanout=circuit.addFreestyleWire(doc,hole('bb1:12a'),hole('bb1:25b'))
  const moved=assertMoved(fanout,circuit.movePart(fanout,led.id,{col:17,row:7}))
  assert.match(moved.wires.at(-1).from.holeId,/^bb1:17[f-j]$/)
  assert.deepEqual(moved.wires.at(-1).to,hole('bb1:25b'))
})

test('pin-to-pin and pin-to-hole identities remain exact; unrelated holes cannot be silently merged', () => {
  const doc=guided.getGuidedV5LessonDraft('analog-potentiometer','esp32-devkit')
  const next=assertMoved(doc,circuit.movePart(doc,'pot-1',{col:22,row:7}))
  assert.deepEqual(next.wires,doc.wires)
  const fresh=circuit.placePart(circuit.createEmptyFreestyleDoc(),'led',{col:5,row:2})
  const wire=circuit.addFreestyleWire(fresh.doc,pin('board','ledOut'),pin(fresh.partId,'anode'))
  const wired=circuit.addFreestyleWire(wire,pin('board','gnd'),hole('bb1:18b'),'ground')
  const moved=assertMoved(wired,circuit.movePart(wired,fresh.partId,{col:8,row:7}))
  assert.deepEqual(moved.wires,wired.wires)
  for(const at of [{col:18,row:2},{col:18,row:1},{col:30,row:3},{col:-1,row:2},{col:3,row:10}]) {
    const rejected=circuit.movePart(wired,fresh.partId,at)
    assert.ok(rejected.error, JSON.stringify(at))
    assert.equal(rejected.doc,wired)
  }
})

test('a shared strip cannot silently lose another leg; occupied legs and bodies reject the whole edit', () => {
  const before=lessons.getLessonCircuitDoc('blink')
  const shared=circuit.placePart(before,'resistor',{col:15,row:9})
  assert.ok(shared.partId)
  for(const [doc,at] of [[shared.doc,{col:23,row:6}],[before,{col:14,row:2}],[before,{col:12,row:2}]]) {
    const rejected=circuit.movePart(doc,'led-1',at)
    assert.ok(rejected.error)
    assert.equal(rejected.doc,doc)
  }
  assert.equal(circuit.movePart(before,'led-1',{col:15,row:5}).doc,before)
})

test('both Adafruit grids use the selected dimensions and row ordering, including columns past 30', () => {
  for(const [spec,col] of [['adafruit-239-r2c-1',62],['adafruit-65-r2c-1',16]]) {
    const base=circuit.withFreestyleBreadboard(circuit.createEmptyFreestyleDoc(),spec)
    const led=circuit.placePart(base,'led',{col:4,row:2})
    assert.ok(led.partId)
    const wired=circuit.addFreestyleWire(led.doc,pin('board','gnd'),hole('bb1:4d'),'ground')
    const next=assertMoved(wired,circuit.movePart(wired,led.partId,{col,row:7}))
    assert.ok(next.wires[0].to.holeId.startsWith('bb1:'+col))
    assert.equal(geometry.footprintHoles(next.parts.at(-1),undefined,spec)[0].row,'h')
    assert.equal(circuit.movePart(next,led.partId,{col:col+1,row:7}).doc,next)
  }
})

test('Arduino: physical 3D ends, PWM LED and potentiometer A0 are consistent after a move',()=>{
  const board='arduino-uno-r3'
  const sample=circuit.freshFreestyleSampleWorkspace(board,'blink')
  const moved=assertMoved(sample.doc,circuit.movePart(sample.doc,'led1',{col:21,row:7}))
  const ends=doc=>assembly.freestyleAssembly(doc,board,sample.pinMap).wireEnds
  const a=ends(sample.doc), b=ends(moved)
  assert.deepEqual(Object.keys(a),['w1','w2','w3','w4'])
  assert.deepEqual([a.w1,a.w2,a.w3[0],a.w4[1]],[b.w1,b.w2,b.w3[0],b.w4[1]])
  assert.notDeepEqual(a.w3[1],b.w3[1])
  assert.notDeepEqual(a.w4[0],b.w4[0])
  for(const doc of [sample.doc,moved]){
    for(const level of [false,true]){
      const output=circuit.evaluateFreestyleCircuit(doc,sample.pinMap,{13:{mode:'output',level,pwm:level ? .25 : 0}},{},board).outputs[0]
      assert.equal(output.on,level)
      assert.equal(output.brightness,level ? .25 : 0)
      assert.equal(output.missingResistor,false)
    }
  }
  const {doc,pinMap}=circuit.freshFreestyleSampleWorkspace(board,'pot-dimmer')
  const pot=doc.parts.find(part=>part.type==='potentiometer')
  const after=assertMoved(doc,circuit.movePart(doc,pot.id,{col:pot.mount.col,row:7}))
  for(const d of [doc,after]){
    const input=circuit.evaluateFreestyleCircuit(d,pinMap,{},{[pot.id]:.3},board).inputs.find(item=>item.pin===14)
    assert.equal(input.source,pot.id)
    assert.equal(input.analog,.3)
  }
})

test('Reroute Pico w5 along with the remaining sample wires after translating stock parts',()=>{
  const board='raspberry-pi-pico'
  for(const [id,type,col,row] of [['ultrasonic','ultrasonic',14,2],['seg-display','resistor',3,3],['relay-led','led',19,2]]){
    const {doc,pinMap}=circuit.freshFreestyleSampleWorkspace(board,id)
    const part=doc.parts.find(part=>part.type===type)
    const after=assertMoved(doc,circuit.movePart(doc,part.id,{col,row}))
    const view=draw.buildBreadboardDiagram(after,presentation.freestylePresentation(board,pinMap,after))
    assert.deepEqual(view.wires.map(w=>w.id).sort(),doc.wires.map(w=>w.id).sort(),id)
  }
})

test('Guided ESP32 LDR fanout keeps seven rendered wires through board view after a move',()=>{
  const board='esp32-devkit'
  const base=guided.getGuidedV5LessonDraft('analog-ldr',board)
  const {doc,presentation:view}=guidedView.guidedV5BoardView(base,board)
  const expected=doc.wires.map(w=>w.id).sort()
  assert.equal(expected.length,7)
  for(const [part,col,row] of [
    ['resistor-ldr-1',18,7],['led-1',23,6],['res-1',19,2],
    ['resistor-ldr-1',11,7],['led-1',23,5],['res-1',18,2],['ldr-1',20,2],
  ]){
    const next=assertMoved(doc,circuit.movePart(doc,part,{col,row}))
    assert.deepEqual(next.wires,doc.wires)
    const drawing=draw.buildBreadboardDiagram(next,view)
    assert.deepEqual(drawing.wires.map(w=>w.id).sort(),expected,part)
    assert.deepEqual(drawing.unroutedWires,[],part)
  }
})
