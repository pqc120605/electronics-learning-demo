import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { createServer } from 'vite'

let vite, circuit, edits, diagrams, presentation, assembly, layout, valid
before(async () => {
  vite = await createServer({
    configFile:false, envFile:false, publicDir:false, logLevel:'error',
    optimizeDeps:{noDiscovery:true,include:[]},server:{middlewareMode:true,watch:null,hmr:false},
  })
  ;[circuit, edits, diagrams, presentation, assembly, layout, valid] = await Promise.all([
    'freestyle/freestyleCircuit','circuitDocEdits','breadboardDiagram','freestyle/freestylePresentation',
    'freestyle/freestyleAssembly','assemblyLayout','circuitDocV2',
  ].map(path=>vite.ssrLoadModule('/src/lib/'+path+'.ts')))
})
after(async()=>{ await vite?.close() })

const boardId = 'esp32-devkit'
const snapshot = sample => circuit.freshFreestyleSampleWorkspace(boardId,sample)
const pin = (partId,pinId) => ({kind:'pin',partId,pinId})
const hole = holeId => ({kind:'hole',holeId})
const add = (doc,id,from,to) => edits.addWire(doc,{id,from,to,role:'signal'})
const pairA = pin('board','right-2'), pairB = pin('led1','anode')

test('ESP32 direct-wire physical identity blocks repeats in both orderings, aliases and self-pairs, not separate GND pads', () => {
  const {doc}=snapshot('blink'), first=add(doc,'w5',pairA,pairB)
  assert.notEqual(first.doc,doc)
  for(const [from,to] of [[pairA,pairB],[pairB,pairA],[pin('board','gnd'),pairB],[pairB,pin('board','gnd')]]) {
    const repeated=add(first.doc,'w6',from,to)
    assert.equal(repeated.doc,first.doc)
    assert.match(repeated.issues[0].message,/w5/)
  }
  const self=add(first.doc,'w6',pairA,pin('board','gnd'))
  assert.equal(self.doc,first.doc)
  assert.match(self.issues[0].message,/cùng/)
  // Matching net or polarity is not identity: another physical GND pad can start its own wire.
  const distinct=first.doc.parts[0].boardProfile&&presentation.freestylePresentation(boardId,snapshot('blink').pinMap,first.doc).model.pins
    .find(item=>item.id!=='right-2' && item.label==='GND')
  assert.ok(distinct)
  assert.notEqual(add(first.doc,'w6',pin('board',distinct.id),pairB).doc,first.doc)
  const editOther=add(first.doc,'w6',pairB,hole('bb1:24c'))
  assert.notEqual(editOther.doc,first.doc)
  const edit=edits.editWireEndpoint(editOther.doc,'w6','to',pin('board','gnd'))
  assert.equal(edit.doc,editOther.doc)
  assert.match(edit.issues[0].message,/w5/)
  // A pre-existing legacy duplicate is not rewritten, invalidated or auto-deleted.
  const legacy={...first.doc,wires:[...first.doc.wires,{id:'w6',from:pairB,to:pairA,role:'signal'}],expect:{...first.doc.expect,wireCount:6}}
  assert.deepEqual(valid.validateCircuitDoc(legacy).filter(issue=>issue.severity==='error'),[])
  assert.deepEqual(edits.setWireRole(legacy,'w6','ground').doc.wires.slice(0,-1),legacy.wires.slice(0,-1))
})

test('the exact alias/map pad can fan out in 2D without lossy routing or endpoint changes',()=>{
  const {doc,pinMap}=snapshot('blink'), {doc:next}=add(doc,'w5',pairA,pairB)
  const view=diagrams.buildBreadboardDiagram(next,presentation.freestylePresentation(boardId,pinMap,next))
  assert.equal(view.wires.length,5)
  assert.deepEqual(view.diagnostics,[])
  const w5=view.wires.find(wire=>wire.id==='w5')
  assert.equal(w5.fromKey,'board:right-2')
  assert.equal(w5.toKey,'led1:anode')
  assert.deepEqual(w5.from,view.wires[0].from)
  for(const wire of view.wires) for(let i=1;i<wire.points.length;i++){
    const a=wire.points[i-1],b=wire.points[i]
    assert.ok(Math.abs(a.x-b.x)<1e-7 || Math.abs(a.y-b.y)<1e-7)
  }
  assert.equal(Object.keys(assembly.freestyleAssembly(next,boardId,pinMap).wireEnds).length,5)
})

test('moving a wired bench servo preserves its three terminal identities, updates only its 3D ends, and reopens unchanged',()=>{
  const ws = snapshot('servo-pulse'), {doc,pinMap}=ws
  const plan=assembly.freestyleAssembly(doc,boardId,pinMap)
  assert.equal(doc.parts.find(p=>p.id==='servo1').mount.positionMm,undefined)
  const before=structuredClone(doc)
  const result=layout.moveAssemblyBenchParts(doc,plan,['servo1'],14,-52)
  assert.equal(result.error,undefined)
  assert.deepEqual(doc,before)
  const next=result.doc
  const moved=assembly.freestyleAssembly(next,boardId,pinMap)
  assert.deepEqual(next.wires,doc.wires)
  assert.deepEqual(next.parts.filter(p=>p.id!=='servo1'),doc.parts.filter(p=>p.id!=='servo1'))
  assert.equal(Object.keys(moved.wireEnds).length,Object.keys(plan.wireEnds).length)
  for(const wire of doc.wires) for(const [index,endpoint] of [wire.from,wire.to].entries()){
    const expected=plan.wireEnds[wire.id][index].map((mm,axis)=>endpoint.partId==='servo1' ? mm+(axis===0?14:axis===2?-52:0) : mm)
    assert.ok(expected.every((mm,i)=>Math.abs(mm-moved.wireEnds[wire.id][index][i])<1e-7),wire.id)
  }
  assert.deepEqual(valid.validateCircuitDoc(next).filter(i=>i.severity==='error'),[])
  const saved=circuit.applyFreestyleWorkspaceUpdate(ws,{doc:next})
  assert.deepEqual(circuit.parseFreestyleWorkspace(JSON.stringify(saved)).doc,next)
  for(const [ids,x,z] of [[['servo1'],90,0],[['servo1'],0,-18],[['servo1'],NaN,2],[['board'],10,10],[['servo1','board'],10,10]]){
    const invalid=layout.moveAssemblyBenchParts(doc,plan,ids,x,z)
    assert.ok(invalid.error)
    assert.equal(invalid.doc,doc)
  }
  const bad={...next,parts:next.parts.map(part=>part.id==='servo1'?{...part,mount:{...part.mount,positionMm:{x:1,z:1e8}}}:part)}
  assert.ok(valid.validateCircuitDoc(bad).some(i=>i.severity==='error'))
})

test('every supported intentionally off-board catalog kind can move to a lawful virtual tabletop position',()=>{
  const blocked=[],broken=[],kinds=[]
  for(const part of circuit.placeableParts){
    const ws=circuit.defaultFreestyleWorkspace(boardId)
    const bench=circuit.createEmptyFreestyleDoc()
    const placed=circuit.placePart({...bench,breadboards:[{id:'bb1',spec:'400-30',railSplit:false}]},part.id)
    const original=placed.doc.parts.find(item=>item.id===placed.partId)
    if(!original||original.mount.kind!=='bench'||placed.separate)continue
    const plan=assembly.freestyleAssembly(placed.doc,boardId,ws.pinMap)
    const pose=plan.placements.find(item=>item.partId===original.id)
    if(!pose?.assetUrl || pose.kind==='fallback-box'){blocked.push(part.id);continue}
    kinds.push(part.id)
    let result
    for(const [x,z] of [[90,-25],[90,29],[100,65],[-70,-65],[-60,55],[0,-68],[45,68]]){
      result=layout.moveAssemblyBenchParts(placed.doc,plan,[original.id],x-pose.positionMm[0],z-pose.positionMm[2])
      if(!result.error)break
    }
    if(result.error){broken.push([part.id,result.error]);continue}
    const after=assembly.freestyleAssembly(result.doc,boardId,ws.pinMap)
    const now=after.placements.find(item=>item.partId===original.id)
    assert.notDeepEqual(now.positionMm,pose.positionMm)
    assert.equal(now.rotationDeg,pose.rotationDeg)
    assert.deepEqual(result.doc.wires,placed.doc.wires)
    assert.deepEqual(valid.validateCircuitDoc(result.doc).filter(i=>i.severity==='error'),[])
  }
  console.log('Loose virtual models:',JSON.stringify({moved:kinds.length,referenceOnly:blocked,failed:broken}))
  assert.ok(kinds.length>=51)
  assert.deepEqual(broken,[])
})
