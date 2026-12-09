import assert from 'node:assert/strict'
import fs from 'node:fs'
import {createHash} from 'node:crypto'
import {test} from 'node:test'
import {parseBoardFootprints,transformPadToBoard} from '../scripts/kicadPadCoordinates.mjs'
const path='docs/software/2026-11-30-xiao-c3-pin-seat-correction-r5-proposal.json'
const bytes=fs.readFileSync(path),plan=JSON.parse(bytes),sha=bytes=>createHash('sha256').update(bytes).digest('hex').toUpperCase()
const expectedSHA='5EFD5801726104A3DDD8B953BF3E653D042EF839409AE110DE44E6DF647BDB5A'
const pcb=fs.readFileSync(plan.evidence.find(e=>e.path.endsWith('.kicad_pcb')).path,'utf8'),footprints=parseBoardFootprints(pcb)
const anchors=()=>JSON.parse(fs.readFileSync('src/data/seeed-xiao-esp32c3.pin-anchors.json')).headers.flatMap(h=>h.pins.map(p=>({...p,headerReference:h.headerReference})))
test('R5 locks the approved C3 revision and exact PCB/schematic/model evidence',()=>{
 assert.equal(sha(bytes),expectedSHA)
 assert.equal(plan.assignments.length,14)
 for(const evidence of plan.evidence.filter(e=>/\.kicad_(?:pcb|sch)$|\.glb$|\.inventory\.json$/.test(e.path)))assert.equal(sha(fs.readFileSync(evidence.path)),evidence.sha256)
})
test('KiCad rotation reaches the actual independent absolute track endpoints, not reflected local pads',()=>{
 for(const [reference,number,xy] of [['J2','1',[156.0576,97.3836]],['J2','13',[156.0576,96.1136]],['U4','6',[145.3653,108.1412]],['U2','5',[147.1836,101.5086]]]){
  const footprint=footprints.find(f=>f.reference===reference),pad=footprint.pads.find(p=>p.number===number)
  assert.deepEqual(transformPadToBoard(footprint,pad),xy,reference+'.'+number)
  const netIndex=pcb.match(new RegExp('\\(net\\s+(\\d+)\\s+"'+pad.net.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'"\\)'))?.[1]
  const segments=[...pcb.matchAll(/\(segment\s+([\s\S]*?)\n\s*\)/g)].map(m=>m[1]).filter(s=>new RegExp('\\(net\\s+'+netIndex+'\\)').test(s))
  assert.ok(segments.some(s=>[...s.matchAll(/\((?:start|end)\s+(-?[\d.]+)\s+(-?[\d.]+)\)/g)].some(m=>Math.hypot(+m[1]-xy[0],+m[2]-xy[1])<1e-6)),reference+'.'+number+' must touch its own source net track')
 }
})
test('all 14 source model markers use the actual main PTH hole while retaining stable IDs and companion provenance',()=>{
 const current=anchors()
 for(const target of plan.assignments){
  const pin=current.find(p=>p.id===target.pinId)
  assert.ok(pin,target.pinId)
  assert.equal(pin.netName,target.sourceNet)
  assert.deepEqual([pin.xMm,1.55,pin.zMm],target.newMainPthAnchorMm,target.pinId)
 }
 assert.match(JSON.parse(fs.readFileSync('src/data/seeed-xiao-esp32c3.pin-anchors.json')).coordinateDerivation,/main|PTH/i)
})
test('R5 generated correction includes the approved marker, corrected14contacts and GND13b, leaving historicalR2 bytes immutable',()=>{
 const file='src/data/xiaoC3PinCorrectionR5.json'
 assert.ok(fs.existsSync(file),'R5 derived data must exist before new mappings can be selected')
 const generated=JSON.parse(fs.readFileSync(file))
 assert.equal(generated.revision,plan.id)
 assert.equal(generated.approvalSha256,expectedSHA)
 assert.deepEqual(generated.assignments,plan.assignments)
 assert.deepEqual(generated.seating,plan.seating)
 assert.equal(generated.seating.acceptanceCircuit.defaultReturnHole,'bb1:13b')
 for(const parent of plan.parents)assert.equal(sha(fs.readFileSync(parent.path)),parent.sha256)
})
