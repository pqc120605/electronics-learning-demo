import assert from 'node:assert/strict'
import {readFileSync,existsSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {test,after} from 'node:test'
import {createServer} from 'vite'
const proposalPath='docs/software/2026-11-30-arduino-flat-contacts-r8-proposal.json'
const approved='0918afb49318c2e370c4810254f70b3a676661dc55f285d7e5693d19abe1eefe'
const hash=b=>createHash('sha256').update(b).digest('hex'),proposal=JSON.parse(readFileSync(proposalPath))
let server
after(async()=>{await server?.close()})
async function modules(){
 assert.ok(existsSync('src/lib/arduinoFlatContactsR8.ts'),'R8 runtime scope missing')
 server??=await createServer({configFile:'vite.config.ts',envDir:false,logLevel:'silent',server:{middlewareMode:true}})
 return Promise.all(['/src/lib/arduinoFlatContactsR8.ts','/src/lib/boardCircuitPins.ts','/src/lib/freestyle/freestyleCircuit.ts','/src/lib/circuitNetsV2.ts'].map(p=>server.ssrLoadModule(p)))
}
test('R8 locks exact approval, corrected actual pad layers and all24original source surfaces',()=>{
 assert.equal(hash(readFileSync(proposalPath)),approved)
 for(const source of [...proposal.evidence,...proposal.targets.flatMap(t=>t.sources)])assert.equal(hash(readFileSync(source.path)),source.sha256)
 const contacts=proposal.targets.flatMap(t=>t.contacts)
 assert.equal(contacts.length,24);assert.equal(contacts.filter(c=>c.side==='back').length,20)
 assert.equal(contacts.filter(c=>c.side==='front').length,4)
 for(const c of contacts){assert.ok(c.padLayers.includes(c.side==='back'?'B.Cu':'F.Cu'));assert.ok(c.sourceSurfaceHits.length);assert.equal(c.gpio,null);assert.equal(c.role,'passive')}
})
test('R8 source-derived registry exists before new endpoints can be offered',()=>{
 assert.ok(existsSync('scripts/generate-arduino-flat-contacts-r8.mjs'))
 assert.ok(existsSync('src/data/arduinoFlatContactsR8.json'))
})
test('R8 is explicit per document and never expands old/forged/other board profiles',async()=>{
 const [r8,pins,fs]=await modules()
 for(const t of proposal.targets){
  const old=pins.getBenchBoardProfile(t.boardId),fresh=pins.getBenchBoardProfile(t.boardId,r8.r8ContactScope)
  assert.equal(fresh.pins.length,old.pins.length+t.contacts.length)
  assert.deepEqual(fresh.pins.slice(0,old.pins.length),old.pins)
  for(const c of t.contacts){const p=fresh.pins.find(p=>p.id===c.pinId);assert.deepEqual(p.anchorMm,c.anchorMm);assert.equal(p.net,c.sourceNet);assert.equal(p.role,'passive');assert.equal(p.gpio,undefined);assert.equal(pins.canWireBoardPin(p),true)}
  const base=fs.createEmptyFreestyleDoc(),doc=pins.withBoardPinProfile(base,t.boardId,{},r8.r8ContactScope)
  const profile=doc.parts.find(p=>p.type==='board').boardProfile
  assert.equal(profile.sourceContactsRevision,r8.ARDUINO_R8)
  assert.equal(pins.boardProfileIssue(profile),undefined)
  assert.ok(pins.boardProfileIssue({...profile,sourceContactsSha256:'0'.repeat(64)}))
  assert.ok(pins.boardProfileIssue({...profile,sourceContactsRevision:'R9'}))
  const profileBefore=structuredClone(profile)
  const repeated=pins.withBoardPinProfile(doc,t.boardId,{})
  assert.deepEqual(repeated.parts.find(p=>p.type==='board').boardProfile,profileBefore)
 }
 const uno=pins.getBenchBoardProfile('arduino-uno-r3')
 assert.equal(uno.pins.some(p=>p.id.startsWith('aux-r8-')),false)
 for(const p of pins.benchBoardProfiles.filter(p=>!proposal.targets.some(t=>t.boardId===p.id)))assert.deepEqual(pins.getBenchBoardProfile(p.id,r8.r8ContactScope),pins.getBenchBoardProfile(p.id))
})
test('R8 source nets remain passive and distinct, with no fabricated GPIO or ground merge',async()=>{
 const [r8,pins,fs,nets]=await modules()
 for(const t of proposal.targets){
  let doc=pins.withBoardPinProfile(fs.createEmptyFreestyleDoc(),t.boardId,{},r8.r8ContactScope)
  const before=JSON.stringify(doc),index=nets.createNetIndexV2(doc)
  const key=id=>'board:'+id
  for(const c of t.contacts){
   for(const id of [...c.existingSourceNetPins,...c.existingSourceNetAuxPins])assert.equal(index.netOf(key(c.pinId))?.key,index.netOf(key(id))?.key)
   assert.equal(pins.boardPartPins(doc.parts.find(p=>p.type==='board')).find(p=>p.id===c.pinId).electricalType,'bidirectional')
  }
  const g=t.contacts.find(c=>c.sourceNet==='GND'),ug=t.contacts.find(c=>c.sourceNet==='UGND')
  if(g&&ug)assert.notEqual(index.netOf(key(g.pinId))?.key,index.netOf(key(ug.pinId))?.key)
  const n=t.contacts.filter(c=>/^N\$/.test(c.sourceNet))
  for(let i=0;i<n.length;i++)for(let j=i+1;j<n.length;j++)assert.notEqual(index.netOf(key(n[i].pinId))?.key,index.netOf(key(n[j].pinId))?.key)
  assert.equal(JSON.stringify(doc),before)
 }
})
test('catalog latest and fresh bench expose the same24source-side details; old bench does not borrow them',async()=>{
 const [r8,,fs]=await modules()
 const catalog=await server.ssrLoadModule('/src/lib/boardCatalogModels.ts'),{freestylePresentation}=await server.ssrLoadModule('/src/lib/freestyle/freestylePresentation.ts')
 for(const target of proposal.targets){
  const model=await catalog.loadBoardCatalogModel(target.boardId)
  for(const c of target.contacts){const p=model.pins.find(p=>p.id===c.pinId);assert.ok(p,target.boardId+':'+c.pinId);assert.equal(p.catalog.role,'passive');assert.equal(p.surfaceSide,c.side==='back'?'bottom':'top');for(let axis=0;axis<3;axis++)assert.ok(Math.abs(p.anchor[axis]*1000-c.anchorMm[axis])<1e-9,'Metre/mm floating-point roundtrip must preserve source location');assert.match(p.safetyNote,/không phải GPIO/i)}
  assert.equal(new Set(model.pins.map(p=>p.id)).size,model.pins.length)
  const fresh=fs.defaultFreestyleWorkspace(target.boardId==='arduino-nano-classic'?'arduino-nano':target.boardId==='arduino-mega-2560-r3'?'arduino-mega-2560':target.boardId)
  const latest=freestylePresentation(fresh.boardId,fresh.pinMap,fresh.doc)
  for(const c of target.contacts)assert.ok(latest.model.pins.some(p=>p.id===c.pinId))
  const old=structuredClone(fresh);for(const p of old.doc.parts)if(p.boardProfile){delete p.boardProfile.sourceContactsRevision;delete p.boardProfile.sourceContactsSha256}
  const previous=freestylePresentation(old.boardId,old.pinMap,old.doc)
  assert.equal(previous.model.pins.some(p=>p.id.startsWith('aux-r8-')),false)
  assert.equal(previous.pinAnchors[target.contacts[0].pinId],undefined)
  const headers=await catalog.getBoardHeaderPins(target.boardId)
  assert.equal(headers.some(p=>p.id.startsWith('aux-r8-')),false)
 }
})
test('wiring an unmapped passive test net discloses the runtime boundary and never supplies a new GPIO',async()=>{
 const [r8,pins,fs]=await modules(),c=r8.r8Target('arduino-uno-r3').contacts.find(c=>c.sourceNet==='DTR')
 let doc=pins.withBoardPinProfile(fs.createEmptyFreestyleDoc(),'arduino-uno-r3',{},r8.r8ContactScope)
 doc=fs.addFreestyleWire(doc,{kind:'pin',partId:'board',pinId:c.id},{kind:'hole',holeId:'bb1:25j'})
 const result=fs.evaluateFreestyleCircuit(doc,fs.getFreestyleBoard('arduino-uno-r3').defaultPins,undefined,{},'arduino-uno-r3')
 assert.match(result.warnings.join('\n'),/tiếp điểm thụ động/i)
 assert.match(result.warnings.join('\n'),/không xác nhận điện áp thực/i)
 const p=pins.getBenchBoardProfile('arduino-uno-r3',r8.r8ContactScope).pins.find(p=>p.id===c.id)
 assert.equal(p.gpio,undefined);assert.equal(p.role,'passive')
})
