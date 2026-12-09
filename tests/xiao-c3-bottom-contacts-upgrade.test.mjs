import assert from 'node:assert/strict'
import { before, after, test } from 'node:test'
import { registerHooks } from 'node:module'
import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
// Local TS/JSON loader: these data/runtime tests do not require a browser or Vite transport.
const hooks=registerHooks({
 resolve(specifier,context,next){
  if(specifier.startsWith('.')&&context.parentURL){
   const url=new URL(specifier,context.parentURL)
   for(const suffix of ['', '.ts','.tsx','.json'])if(existsSync(fileURLToPath(url)+suffix))return {url:url.href+suffix,shortCircuit:true}
  }
  return next(specifier,context)
 },
 load(url,context,next){
  const asset = new URL(url)
  if(asset.pathname.endsWith('.json') && asset.searchParams.has('url')) {
   return {format:'module',source:'export default '+JSON.stringify(asset.pathname.slice(asset.pathname.lastIndexOf('/src/'))),shortCircuit:true}
  }
  if(asset.pathname.endsWith('.json'))return {format:'module',source:'export default JSON.parse('+JSON.stringify(readFileSync(new URL(url),'utf8'))+')',shortCircuit:true}
  if(/\.tsx?$/.test(url))return {format:'module',source:ts.transpileModule(readFileSync(new URL(url),'utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText,shortCircuit:true}
  return next(url,context)
 }
})
let server, pins, seats, circuit, upgrade, revision
before(async()=>{
  pins=await import('../src/lib/boardCircuitPins.ts')
  seats=await import('../src/lib/c49BoardMount.ts')
  circuit=await import('../src/lib/freestyle/freestyleCircuit.ts')
})
after(()=>hooks.deregister())

test('fresh C3 explicitly exposes22 while R5 without auxiliary marker remains14',()=>{
 const state=circuit.defaultFreestyleWorkspace('seeed-xiao-esp32c3'),profile=state.doc.parts[0].boardProfile
 assert.equal(profile.auxiliaryRevision,'MM-XIAO-C3-BOTTOM-CONTACTS-R6')
 assert.equal(pins.getBenchBoardProfile(state.boardId,profile).pins.length,22)
 const legacy=structuredClone(state);delete legacy.doc.parts[0].boardProfile.auxiliaryRevision;delete legacy.doc.parts[0].boardProfile.auxiliarySha256
 const raw=JSON.stringify(legacy),parsed=circuit.parseFreestyleWorkspace(raw)
 assert.ok(parsed);assert.equal(pins.getBenchBoardProfile(parsed.boardId,parsed.doc.parts[0].boardProfile).pins.length,14)
 assert.equal(JSON.stringify(legacy),raw)
 for(const mutate of [p=>p.auxiliaryRevision='future',p=>delete p.auxiliarySha256,p=>delete p.mappingRevision]){const bad=structuredClone(state);mutate(bad.doc.parts[0].boardProfile);assert.equal(circuit.parseFreestyleWorkspace(JSON.stringify(bad)),null)}
})

test('R6 review copy preserves prior R5 recovery, code/IDs/wires and cannot execute until explicit adoption',async()=>{
 const m=await import('../src/lib/freestyle/xiaoC3AuxUpgrade.ts')
 const old=circuit.defaultFreestyleWorkspace('seeed-xiao-esp32c3');delete old.doc.parts[0].boardProfile.auxiliaryRevision;delete old.doc.parts[0].boardProfile.auxiliarySha256
 const raw=JSON.stringify(old,null,2),result=m.previewXiaoC3AuxUpgrade(old,raw),copy=result.workspace
 assert.ok(copy,result.error);assert.equal(copy.xiaoC3AuxUpgrade.originalRaw,raw)
 assert.ok(m.xiaoC3AuxWorkspaceIssue(copy));assert.deepEqual(copy.doc.wires,old.doc.wires)
 assert.equal(m.adoptXiaoC3AuxUpgrade(copy,false).workspace,undefined)
 const adopted=m.adoptXiaoC3AuxUpgrade(copy,true).workspace;assert.ok(adopted)
 assert.equal(m.xiaoC3AuxWorkspaceIssue(adopted),undefined);assert.equal(adopted.identity.revision,2)
 assert.ok(circuit.parseFreestyleWorkspace(JSON.stringify(adopted)))
})

function r5Workspace(){const state=circuit.defaultFreestyleWorkspace('seeed-xiao-esp32c3');delete state.doc.parts[0].boardProfile.auxiliaryRevision;delete state.doc.parts[0].boardProfile.auxiliarySha256;return state}
test('8 exact sites join only6 proven main nets, VBAT and EN never energize or reset',async()=>{
 const rev=await import('../src/lib/xiaoC3AuxRevision.ts'),nets=await import('../src/lib/circuitNetsV2.ts'),docs=await import('../src/lib/circuitDocV2.ts')
 const state=circuit.defaultFreestyleWorkspace('seeed-xiao-esp32c3'),board=state.doc.parts[0],index=nets.createNetIndexV2(state.doc)
 assert.equal(pins.boardPartPins(board).filter(p=>p.id.startsWith('aux-')).length,8)
 for(const site of rev.xiaoC3Bottom.contacts){
   const profile=pins.getBenchBoardProfile(state.boardId,board.boardProfile).pins.find(pin=>pin.id===site.id)
   assert.deepEqual(profile.anchorMm,site.anchorMm);assert.equal(profile.side,'bottom');assert.equal(profile.anchorMm[1],-.04)
   if(site.sameNetMainPin)assert.equal(index.netOf('board:'+site.id).key,index.netOf('board:'+site.sameNetMainPin).key)
   else for(const id of ['j1-5','j1-7','j1-6','j2-3'])assert.notEqual(index.netOf('board:'+site.id).key,index.netOf('board:'+id).key)
 }
 state.doc=circuit.addFreestyleWire(state.doc,{kind:'pin',partId:'board',pinId:'aux-bat0-1'},{kind:'pin',partId:'board',pinId:'aux-tp6-t'})
 assert.equal(docs.validateCircuitDoc(state.doc).some(i=>i.severity==='error'),false)
 const result=circuit.evaluateFreestyleCircuit(state.doc,state.pinMap,{4:{mode:'output',level:true}},{},state.boardId)
 assert.ok(result.warnings.some(w=>w.includes('aux-bat0-1')));assert.ok(result.warnings.some(w=>w.includes('aux-tp6-t')))
 const bat=nets.createNetIndexV2(state.doc).netOf('board:aux-bat0-1').key
 assert.notEqual(result.netLevels.get(bat)?.rail,'vcc')
})
test('R6 preserves22 exact2D/3D anchors, only14 seats and no cachedcatalog leak into R5',async()=>{
 const view=await import('../src/lib/freestyle/freestylePresentation.ts'),draw=await import('../src/lib/breadboardDiagram.ts'),assembly=await import('../src/lib/freestyle/freestyleAssembly.ts'),rev=await import('../src/lib/xiaoC3AuxRevision.ts'),catalog=await import('../src/lib/boardCatalogModels.ts')
 const old=r5Workspace(),fresh=circuit.defaultFreestyleWorkspace('seeed-xiao-esp32c3')
 assert.equal((await catalog.loadBoardCatalogModel(fresh.boardId)).pins.length,22)
 assert.equal(view.freestylePresentation(old.boardId,old.pinMap,old.doc).model.pins.length,14)
 const latest=view.freestylePresentation(fresh.boardId,fresh.pinMap,fresh.doc)
 assert.equal(latest.model.pins.length,22);assert.equal(draw.buildBreadboardDiagram(fresh.doc,latest).boardPins.length,22)
 const plan=assembly.freestyleAssembly(fresh.doc,fresh.boardId,fresh.pinMap)
 for(const site of rev.xiaoC3Bottom.contacts){assert.deepEqual(latest.pinAnchors[site.id],site.anchorMm);assert.ok(plan.pinPoints['board:'+site.id])}
 let seatState=circuit.workspaceWithFreestyleBoard(circuit.blankFreestyleWorkspace(),fresh.boardId)
 seatState.doc=circuit.withFreestyleBreadboard(seatState.doc,seats.C49_SPEC);seatState={...seatState,...circuit.changeC49BoardSeat(seatState,8)}
 assert.equal(seats.c49Contacts(seats.c49Position(seatState.doc.parts[0].boardSeat)).length,14)
 assert.equal(draw.buildBreadboardDiagram(seatState.doc,view.freestylePresentation(seatState.boardId,seatState.pinMap,seatState.doc)).boardPins.length,22)
 assert.equal(rev.matchesBottomContactHit('aux-tp2-t',[151.9936,1.55,103.7336],[151.9936,-.04,103.7336]),false)
 assert.equal(rev.matchesBottomContactHit('aux-tp2-t',[151.9936,-.04,103.7336],[151.9936,-.04,103.7336]),true)
})
test('R6 project/share/reload retain both generations of raw recovery and copy metadata',async()=>{
 const r5=await import('../src/lib/freestyle/xiaoC3MappingUpgrade.ts'),r6=await import('../src/lib/freestyle/xiaoC3AuxUpgrade.ts'),share=await import('../src/lib/freestyle/freestyleShare.ts'),transfer=await import('../src/lib/freestyle/freestyleTransfer.ts')
 const unmarked=r5Workspace();delete unmarked.doc.parts[0].boardProfile
 const legacyRaw=JSON.stringify(unmarked,null,2),review5=r5.previewXiaoC3Upgrade(unmarked,legacyRaw).workspace,adopted5=r5.adoptXiaoC3Upgrade(review5,true).workspace
 const r5raw=JSON.stringify(adopted5,null,2),preview=r6.previewXiaoC3AuxUpgrade(adopted5,r5raw).workspace
 assert.ok(preview);assert.equal(preview.xiaoC3Upgrade.originalRaw,legacyRaw);assert.equal(preview.xiaoC3AuxUpgrade.originalRaw,r5raw)
 const original=JSON.stringify(adopted5)
 for(const candidate of [preview,r6.adoptXiaoC3AuxUpgrade(preview,true).workspace]){
   const reopened=transfer.parseFreestyleProject(transfer.serializeFreestyleProject(candidate));assert.ok(reopened)
   const portable=circuit.parseFreestyleWorkspace(JSON.stringify(share.portableWorkspace(candidate)));assert.ok(portable)
   for(const restored of [reopened,portable]){assert.equal(restored.xiaoC3AuxUpgrade.originalRaw,r5raw);assert.equal(restored.xiaoC3Upgrade.originalRaw,legacyRaw);assert.deepEqual(restored.identity,candidate.identity)}
 }
 assert.equal(JSON.stringify(adopted5),original)
 const switched=circuit.workspaceWithFreestyleBoard(preview,'arduino-uno-r3');assert.equal(switched.xiaoC3AuxUpgrade,undefined);assert.ok(circuit.parseFreestyleWorkspace(JSON.stringify(switched)))
 const fresh=circuit.applyFreestyleWorkspaceUpdate(preview,circuit.blankFreestyleWorkspace());assert.equal(fresh.xiaoC3AuxUpgrade,undefined)
})
test('R6 quota/CAS refusal leaves oldR5 and review recoverable; success archives exact source',async()=>{
 const m=await import('../src/lib/freestyle/xiaoC3AuxUpgrade.ts'),old=r5Workspace(),raw=JSON.stringify(old,null,2),preview=m.previewXiaoC3AuxUpgrade(old,raw).workspace
 const map=new Map([['draft',raw]]);let fail=false
 const storage={getItem:key=>map.get(key)??null,setItem:(key,value)=>{if(fail&&key==='draft')throw Error('quota');map.set(key,value)},removeItem:key=>map.delete(key)}
 fail=true;assert.equal(m.persistXiaoC3AuxAdoption(storage,'draft',raw,preview,true).workspace,undefined);assert.equal(map.get('draft'),raw)
 fail=false;map.set('draft','other tab');assert.equal(m.persistXiaoC3AuxAdoption(storage,'draft',raw,preview,true).workspace,undefined);assert.equal(map.get('draft'),'other tab')
 map.set('draft',raw);const saved=m.persistXiaoC3AuxAdoption(storage,'draft',raw,preview,true);assert.ok(saved.workspace);assert.equal(map.get(saved.archiveKey),raw)
 assert.equal(circuit.parseFreestyleWorkspace(map.get('draft')).xiaoC3AuxUpgrade.originalRaw,raw)
})
test('source-proven TP2 equivalence runs approved A3, other GPIO/VBAT/EN topologies remain rejected',async()=>{
 const a3=await import('../src/lib/freestyle/a3EspFixture.ts'),fresh=a3.buildA3Fixture('a3-xiao-c3-button-led')
 const replace=id=>({...fresh.doc,wires:fresh.doc.wires.map(wire=>({...wire,from:wire.from.kind==='pin'&&wire.from.partId==='board'&&wire.from.pinId==='input'?{...wire.from,pinId:id}:wire.from}))})
 assert.deepEqual(a3.validateA3Circuit(replace('aux-tp2-t'),fresh.boardId,fresh.pinMap),[])
 for(const id of ['aux-tp3-t','aux-bat0-1','aux-tp6-t'])assert.ok(a3.validateA3Circuit(replace(id),fresh.boardId,fresh.pinMap).length,id)
 const legacy=structuredClone(fresh.doc);delete legacy.parts[0].boardProfile.auxiliaryRevision;delete legacy.parts[0].boardProfile.auxiliarySha256
 assert.ok(a3.validateA3Circuit({...legacy,wires:replace('aux-tp2-t').wires},fresh.boardId,fresh.pinMap).length)
})
