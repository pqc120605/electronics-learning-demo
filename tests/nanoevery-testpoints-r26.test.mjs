import assert from 'node:assert/strict'
import fs from 'node:fs'
import {createHash} from 'node:crypto'
import {before,after,test} from 'node:test'
import {createServer} from 'vite'

const HASH='200a63caaca8f8b011b200cba37c386487e82a8b4ee66882b2632c4a2411c195'
const sha=b=>createHash('sha256').update(b).digest('hex')
let server
before(async()=>{server=await createServer({configFile:false,envDir:false,logLevel:'silent',server:{middlewareMode:true,hmr:false,watch:null},optimizeDeps:{noDiscovery:true,include:[]}})})
after(async()=>server?.close())
const module=()=>server.ssrLoadModule('/src/lib/nanoEveryUsbTestpointsR26.ts')

test('R26 data projects exactly the approved eight surfaces and two source testpoints without generating geometry',()=>{
 assert.ok(fs.existsSync('src/data/nanoEveryUsbTestpointsR26.json'),'Approved R26 dataset missing')
 const data=JSON.parse(fs.readFileSync('src/data/nanoEveryUsbTestpointsR26.json'))
 const path='docs/software/2026-12-03-nanoevery-testpoints-r26-proposal.json'
 assert.equal(sha(fs.readFileSync(path)),HASH)
 const approved=JSON.parse(fs.readFileSync(path))
 assert.equal(data.revision,approved.id);assert.equal(data.approvalSha256,HASH)
 assert.deepEqual(data.target,approved.target);assert.deepEqual(data.contacts,approved.contacts)
 assert.deepEqual(data.newPins,approved.newPins);assert.deepEqual(data.existingPins,approved.existingContract.pins)
 assert.deepEqual(data.referenceConventions,approved.referenceConventions)
 assert.equal(data.contacts.length,8);assert.equal(data.newPins.length,2);assert.equal(data.existingPins.length,36)
 assert.equal(sha(fs.readFileSync('public/models/board-catalog-remaining-1/arduino-nano-every.glb')),approved.target.baseAssetSha256)
})

test('R26 scope is exact, own-field complete, board-specific and cannot promote future or inherited scope',async()=>{
 assert.ok(fs.existsSync('src/lib/nanoEveryUsbTestpointsR26.ts'),'R26 scope helper missing')
 const m=await module(),id='arduino-nano-every'
 assert.equal(m.nanoEveryR26ScopeIssue(id,{}),undefined)
 assert.equal(m.hasNanoEveryR26(id,{}),false)
 assert.equal(m.hasNanoEveryR26(id,m.nanoEveryR26Scope),true)
 assert.equal(m.nanoEveryR26ScopeIssue(id,m.nanoEveryR26Scope),undefined)
 for(const bad of [
  {nanoEveryUsbRevision:m.nanoEveryR26Revision},
  {nanoEveryUsbSha256:HASH},
  {...m.nanoEveryR26Scope,nanoEveryUsbRevision:'future'},
  {...m.nanoEveryR26Scope,nanoEveryUsbSha256:'0'.repeat(64)},
  Object.create(m.nanoEveryR26Scope),Object.assign([],{...m.nanoEveryR26Scope}),
  {nanoEveryUsbRevision:undefined,nanoEveryUsbSha256:undefined}
 ]){assert.ok(m.nanoEveryR26ScopeIssue(id,bad));assert.equal(m.hasNanoEveryR26(id,bad),false)}
 for(const foreign of ['arduino-uno-r3','esp32-c6-devkitc-1','unknown']){
  assert.ok(m.nanoEveryR26ScopeIssue(foreign,m.nanoEveryR26Scope));assert.equal(m.hasNanoEveryR26(foreign,m.nanoEveryR26Scope),false)
 }
})

test('latest R26 profile has38 contacts, exact legacy36 identities, passive USB and no automatic migration',async()=>{
 const m=await module(),p=await server.ssrLoadModule('/src/lib/boardCircuitPins.ts')
 const legacy=p.getBenchBoardProfile('arduino-nano-every')
 const old=JSON.stringify(legacy),latest=p.getBenchBoardProfile('arduino-nano-every',m.nanoEveryR26Scope)
 assert.equal(legacy.pins.length,36);assert.equal(latest.pins.length,38)
 assert.deepEqual(latest.pins.slice(0,36),legacy.pins);assert.equal(JSON.stringify(legacy),old)
 const approved=JSON.parse(fs.readFileSync('src/data/nanoEveryUsbTestpointsR26.json'))
 assert.deepEqual(latest.pins.slice(36),approved.newPins)
 for(const pin of latest.pins.slice(36)){
  assert.equal(pin.role,'passive');assert.equal(pin.inspectionOnly,false);assert.equal(pin.gpio,null)
  assert.equal(p.canWireBoardPin(pin),true)
 }
 for(const scope of [{...m.nanoEveryR26Scope,nanoEveryUsbSha256:'bad'},{nanoEveryUsbRevision:'future'}]){
  assert.equal(p.getBenchBoardProfile('arduino-nano-every',scope),undefined)
  assert.ok(p.boardProfileIssue({version:1,boardId:legacy.id,revision:legacy.revision,aliases:{},...scope}))
 }
 assert.equal(p.getBenchBoardProfile('arduino-uno-r3',m.nanoEveryR26Scope),undefined)
 const profile={version:1,boardId:legacy.id,revision:legacy.revision,aliases:{},...m.nanoEveryR26Scope}
 assert.equal(p.boardProfileIssue(profile),undefined)
 assert.ok(p.boardProfileIssue({...profile,revision:'future-base'}))
 const badPowerAlias={...profile,aliases:{vcc:'aux-usb-d-plus'}}
 assert.ok(p.boardProfileIssue(badPowerAlias),'USB passive contact cannot become a power alias')
})

test('profile projection preserves explicit R26 scope and stable IDs through circuit JSON validation',async()=>{
 const m=await module(),p=await server.ssrLoadModule('/src/lib/boardCircuitPins.ts')
 const f=await server.ssrLoadModule('/src/lib/freestyle/freestyleCircuit.ts')
 const v=await server.ssrLoadModule('/src/lib/circuitDocV2.ts')
 const workspace=f.defaultFreestyleWorkspace('arduino-nano-every')
 const before=JSON.stringify(workspace)
 // This contract case has no lesson-role aliases: it tests stable physical
 // endpoints, not the separate (much heavier) renderer/presentation pipeline.
 const doc=p.withBoardPinProfile({...workspace.doc,wires:[]},workspace.boardId,{},m.nanoEveryR26Scope)
 const board=doc.parts.find(part=>part.type==='board')
 assert.equal(board.boardProfile.nanoEveryUsbRevision,m.nanoEveryR26Revision)
 assert.equal(board.boardProfile.nanoEveryUsbSha256,HASH)
 assert.equal(p.getBenchBoardProfile(workspace.boardId,board.boardProfile).pins.length,38)
 assert.ok(p.boardPartPins(board).some(p=>p.id==='aux-usb-d-plus'))
 assert.equal(JSON.stringify(workspace),before,'Projection must not mutate legacy workspace')
 const wire={id:'usb-r26-test',from:{kind:'pin',partId:board.id,pinId:'aux-usb-d-plus'},to:{kind:'pin',partId:board.id,pinId:'aux-j2-5'}}
 const connected={...doc,wires:[...doc.wires,wire],expect:{...doc.expect,wireCount:doc.wires.length+1}}
 const restored=JSON.parse(JSON.stringify(connected))
 assert.deepEqual(v.validateCircuitDoc(restored).filter(i=>i.severity==='error'),[])
 assert.deepEqual(restored.wires.at(-1),wire)
 assert.ok(v.validateCircuitDoc({...connected,parts:connected.parts.map(part=>part.type==='board'?{...part,boardProfile:{...part.boardProfile,nanoEveryUsbSha256:'tampered'}}:part)}).some(i=>i.severity==='error'))
 const stripped={...board.boardProfile};delete stripped.nanoEveryUsbRevision;delete stripped.nanoEveryUsbSha256
 assert.ok(v.validateCircuitDoc({...connected,parts:connected.parts.map(part=>part.id===board.id?{...part,boardProfile:stripped}:part)}).some(i=>i.severity==='error'),'Legacy profile cannot acceptR26wire')
})

test('R26 refuses drift in any of the36 original contact rows even when the base GLB hash is unchanged',async()=>{
 const m=await module(),p=await server.ssrLoadModule('/src/lib/boardCircuitPins.ts'),base=p.benchBoardProfiles.find(b=>b.id==='arduino-nano-every')
 const before=structuredClone(base.pins)
 try{
  for(const mutate of [pins=>pins[0].anchorMm[0]+=.001,pins=>pins[0].role='power',pins=>pins[30].net='wrong',pins=>pins.reverse()]){
   base.pins=structuredClone(before);mutate(base.pins)
   assert.equal(p.getBenchBoardProfile(base.id,m.nanoEveryR26Scope),undefined)
  }
 }finally{base.pins=before}
 assert.equal(p.getBenchBoardProfile(base.id,m.nanoEveryR26Scope).pins.length,38)
})

test('USB runtime guard rejects raw, alias, foreign-board and missing-part wires without altering documents',async()=>{
 const m=await module()
 const part={id:'mcu',type:'board',boardProfile:{boardId:'arduino-nano-every',aliases:{},...m.nanoEveryR26Scope}}
 const pin=(partId,pinId)=>({kind:'pin',partId,pinId})
 for(const id of ['aux-usb-d-plus','aux-usb-d-minus'])for(const board of [part,{...part,boardProfile:{boardId:'arduino-uno-r3',aliases:{}}},null]){
  const doc={parts:board?[board]:[],wires:[{id:'w',from:pin('mcu',id),to:pin('led','anode')}]},raw=JSON.stringify(doc)
  assert.match(m.nanoEveryUsbRuntimeIssue(doc),/USB/);assert.equal(JSON.stringify(doc),raw)
 }
 for(const aliases of [{ledOut:'aux-usb-d-plus'},{first:'second',second:'aux-usb-d-minus'}]){
  const doc={parts:[{...part,boardProfile:{...part.boardProfile,aliases}}],wires:[{id:'w',from:pin('mcu',Object.keys(aliases)[0]),to:pin('led','anode')}]}
  assert.match(m.nanoEveryUsbRuntimeIssue(doc),/USB/)
 }
 assert.equal(m.nanoEveryUsbRuntimeIssue({parts:[part],wires:[]}),undefined)
 assert.equal(m.nanoEveryUsbRuntimeIssue({parts:[part],wires:[{id:'old',from:pin('mcu','jp2-1'),to:pin('led','anode')}]}),undefined)
})
