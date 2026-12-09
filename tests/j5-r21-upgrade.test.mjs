import assert from 'node:assert/strict'
import {before,after,test} from 'node:test'
import {createServer} from 'vite'
let server,pins,circuit,scope,faces,share,history,transfer,presentation
before(async()=>{server=await createServer({configFile:false,envDir:false,logLevel:'silent',server:{middlewareMode:true,hmr:false,watch:null},optimizeDeps:{noDiscovery:true,include:[]}});pins=await server.ssrLoadModule('/src/lib/boardCircuitPins.ts');circuit=await server.ssrLoadModule('/src/lib/freestyle/freestyleCircuit.ts');({freestylePresentation:presentation}=await server.ssrLoadModule('/src/lib/freestyle/freestylePresentation.ts'));({j5R21Scope:scope}=await server.ssrLoadModule('/src/lib/j5MeasurementContactsR21.ts'));faces=await server.ssrLoadModule('/src/lib/freestyle/j5WireContactFaces.ts');share=await server.ssrLoadModule('/src/lib/freestyle/freestyleShare.ts');history=await server.ssrLoadModule('/src/lib/freestyle/freestyleEditHistory.ts');transfer=await server.ssrLoadModule('/src/lib/freestyle/freestyleTransfer.ts')})
after(async()=>server?.close())
const ids=['esp32-c6-devkitc-1','esp32-h2-devkitm-1']
function workspace(boardId=ids[0]){
 const base=circuit.workspaceWithFreestyleBoard(circuit.blankFreestyleWorkspace(),boardId),profile=pins.getBenchBoardProfile(boardId,scope)
 const scoped=pins.withBoardPinProfile(base.doc,boardId,presentation(boardId,base.pinMap,base.doc).pinAnchors,scope)
 const doc={...scoped,wires:[{id:'j5-a',from:{kind:'pin',partId:'board',pinId:'aux-j5-1'},to:{kind:'pin',partId:'board',pinId:'aux-j5-2'}}]}
 doc.expect={partCount:doc.parts.length,wireCount:1,netCount:1}
 return {...base,doc,wireContactFaces:{version:1,byWireId:{'j5-a':{from:'top',to:'bottom'}}}}
}
test('explicit R21 adds only two passive contacts; legacy profiles and net joining stay unchanged',()=>{
 for(const id of ids){const old=pins.getBenchBoardProfile(id),before=JSON.stringify(old),next=pins.getBenchBoardProfile(id,scope);assert.equal(next.pins.length,old.pins.length+2);assert.deepEqual(next.pins.slice(0,old.pins.length),old.pins);assert.equal(JSON.stringify(old),before)
  for(const contact of next.pins.slice(-2)){assert.equal(contact.role,'passive');assert.equal(contact.gpio,undefined);assert.equal(contact.inspectionOnly,false);assert.equal(contact.header,'J5')}
  const w=workspace(id),part=w.doc.parts[0];assert.equal(pins.boardProfileIssue(part.boardProfile),undefined);assert.ok(!pins.boardPinNetJoins(part).some(pair=>pair.some(x=>x==='aux-j5-1'||x==='aux-j5-2')))
 }
})
test('scope is copied only when explicitly valid and never coerces wrong/future/foreign values',()=>{
 for(const id of ids){const base=workspace(id),profile=base.doc.parts[0].boardProfile;assert.equal(pins.boardProfileIssue({...profile,measurementContactsSha256:'bad'})?.startsWith('J5'),true)
  for(const bad of [{...profile,measurementContactsRevision:undefined},{...profile,boardId:'arduino-uno-r3'}])assert.ok(pins.boardProfileIssue(bad))
  const legacy={...base.doc,parts:base.doc.parts.map(p=>({...p,boardProfile:undefined})),wires:[]},fresh=pins.withBoardPinProfile(legacy,id,{},scope)
  assert.deepEqual(fresh.parts[0].boardProfile.measurementContactsRevision,scope.measurementContactsRevision)
  assert.equal(pins.withBoardPinProfile(legacy,id,{}).parts[0].boardProfile.measurementContactsRevision,undefined)
  assert.equal(pins.withBoardPinProfile(legacy,id,{},{measurementContactsRevision:undefined}),legacy)
 }
})
test('workspace parser, JSON transfer and portable sharing retain exact per-end faces and scope',async()=>{
 for(const id of ids){const w=workspace(id),raw=JSON.stringify(w),parsed=circuit.parseFreestyleWorkspace(raw);assert.ok(parsed,'scoped document readable');assert.deepEqual(parsed.wireContactFaces,w.wireContactFaces);assert.deepEqual(parsed.doc,w.doc)
  const imported=transfer.parseFreestyleProject(transfer.serializeFreestyleProject(w));assert.deepEqual(imported.wireContactFaces,w.wireContactFaces)
  const portable=share.portableWorkspace(w);assert.deepEqual(portable.wireContactFaces,w.wireContactFaces);assert.equal(portable.doc.parts[0].boardProfile.measurementContactsSha256,scope.measurementContactsSha256)
  const shared=await share.readFreestyleShare(await share.encodeFreestyleShare(w));assert.deepEqual(shared.wireContactFaces,w.wireContactFaces)
 }
})
test('bad presentation metadata remains intact with a recovery issue and cannot be edited or shared silently',()=>{
 const w=workspace(),bad={...w,wireContactFaces:{version:99,byWireId:{'j5-a':{from:'side'}}}},raw=JSON.stringify(bad),parsed=circuit.parseFreestyleWorkspace(raw)
 assert.ok(parsed,'electrical document retained for recovery');assert.deepEqual(parsed.doc,w.doc);assert.deepEqual(parsed.wireContactFaces,bad.wireContactFaces);assert.ok(faces.j5WireContactFacesIssue(parsed))
 assert.equal(circuit.applyFreestyleWorkspaceUpdate(parsed,{code:'changed'}),parsed)
 assert.throws(()=>share.portableWorkspace(parsed),/J5/)
 assert.equal(JSON.stringify(bad),raw)
})
test('workspace edits/history restore faces with doc and bends; full replacement cannot inherit them',()=>{
 const w={...workspace(),wireLayout:{'j5-a':{x:20,y:30}}},wire=w.doc.wires[0],doc={...w.doc,wires:[{...wire,from:wire.to,to:wire.from}]},next=circuit.applyFreestyleWorkspaceUpdate(w,{doc})
 assert.deepEqual(next.wireContactFaces,{version:1,byWireId:{'j5-a':{from:'bottom',to:'top'}}});assert.deepEqual(next.wireLayout,w.wireLayout)
 const h=history.recordCircuitEdit(history.emptyCircuitHistory(),w),undo=history.takeCircuitHistory(h,next,'undo');assert.deepEqual(undo.entry.wireContactFaces,w.wireContactFaces)
 const restored=circuit.applyFreestyleWorkspaceUpdate(next,undo.entry);assert.deepEqual(restored.wireContactFaces,w.wireContactFaces)
 const redo=history.takeCircuitHistory(undo.history,restored,'redo');assert.deepEqual(redo.entry.wireContactFaces,next.wireContactFaces)
 assert.equal(circuit.applyFreestyleWorkspaceUpdate(w,circuit.blankFreestyleWorkspace()).wireContactFaces,undefined)
})
test('every circuit adapter refuses wired J5 before engine work, including missing scope and aliases',async()=>{
 const {j5CircuitRuntimeIssue}=await server.ssrLoadModule('/src/lib/j5MeasurementContactsR21.ts'),{compileCoupledCircuit}=await server.ssrLoadModule('/src/lib/freestyle/coupledCircuit.ts'),{compileFreestyleAnalog}=await server.ssrLoadModule('/src/lib/freestyle/freestyleAnalogSpice.ts'),{buttonLedCircuit}=await server.ssrLoadModule('/src/lib/freestyle/buttonLedCircuit.ts'),{startFreestyleRun}=await server.ssrLoadModule('/src/lib/freestyle/freestyleRuntime.ts'),{traceCircuitDocV2}=await server.ssrLoadModule('/src/lib/logicTraceV2.ts')
 for(const id of ids){const w=workspace(id),base=w.doc.parts[0],aliased={...w.doc,parts:[{...base,boardProfile:{...base.boardProfile,aliases:{...base.boardProfile.aliases,vcc:'aux-j5-1'}}}],wires:[{...w.doc.wires[0],from:{kind:'pin',partId:'board',pinId:'vcc'}}]},legacy={...w.doc,parts:[{...base,boardProfile:undefined}]}
  for(const doc of [w.doc,legacy,aliased]){
   assert.match(j5CircuitRuntimeIssue(doc),/J5/)
   assert.match(compileCoupledCircuit(doc,id,w.pinMap).issues.join(' '),/J5/)
   assert.match(compileFreestyleAnalog(doc,'3.3 V',25).issues.join(' '),/J5/)
   assert.match(buttonLedCircuit('a3',9).validate(doc).join(' '),/J5/)
   assert.match(circuit.evaluateFreestyleCircuit(doc,w.pinMap,undefined,{},id).warnings.join(' '),/J5/)
   assert.equal(traceCircuitDocV2({doc,lessonId:'blink',active:true,hasCircuitErrors:false}).supported,false)
   let error;assert.equal(await startFreestyleRun({boardId:id,language:'cpp',code:'void setup(){} void loop(){}',tools:null,inputs:[],circuit:doc,onError:e=>error=e,onFrame(){},onStatus(){},onStopped(){}}),null);assert.match(error,/J5/)
  }
  assert.equal(j5CircuitRuntimeIssue({...w.doc,wires:[]}),undefined)
 }
})
function memory(initial={}){const map=new Map(Object.entries(initial));return {map,get length(){return map.size},key:i=>[...map.keys()][i]??null,getItem:key=>map.get(key)??null,setItem:(key,value)=>map.set(key,value),removeItem:key=>map.delete(key)}}
test('reviewed-copy preview is pure, retains raw source and has a new identity/revision1',async()=>{
 const m=await server.ssrLoadModule('/src/lib/freestyle/j5R21Upgrade.ts')
 for(const id of ids){const original=circuit.workspaceWithFreestyleBoard(circuit.blankFreestyleWorkspace(),id),raw=JSON.stringify(original,null,2),before=JSON.stringify(original),result=m.previewJ5R21Upgrade(original,raw)
  assert.ok(result.workspace,result.error);assert.equal(JSON.stringify(original),before);assert.equal(result.workspace.identity.revision,1);assert.notEqual(result.workspace.identity.id,original.identity?.id);assert.equal(result.workspace.j5R21Upgrade.originalRaw,raw);assert.equal(result.workspace.j5R21Upgrade.state,'review');assert.ok(m.j5R21WorkspaceIssue(result.workspace));assert.ok(circuit.parseFreestyleWorkspace(JSON.stringify(result.workspace)))
  assert.equal(m.previewJ5R21Upgrade(result.workspace,JSON.stringify(result.workspace)).workspace,undefined)
  assert.equal(m.previewJ5R21Upgrade({...original,code:'stale'},raw).workspace,undefined)
 }
})
test('adoption requires review, verifies recovery and commits once with archive/CAS/readback',async()=>{
 const m=await server.ssrLoadModule('/src/lib/freestyle/j5R21Upgrade.ts'),old=circuit.workspaceWithFreestyleBoard(circuit.blankFreestyleWorkspace(),ids[0]),raw=JSON.stringify(old,null,2),candidate=m.previewJ5R21Upgrade(old,raw).workspace,key='draft',storage=memory({[key]:raw})
 assert.equal(m.adoptJ5R21Upgrade(candidate,false).workspace,undefined);assert.equal(storage.getItem(key),raw)
 const adopted=m.persistJ5R21Adoption(storage,key,raw,candidate,true);assert.ok(adopted.workspace,adopted.error);assert.equal(adopted.workspace.identity.revision,2);assert.equal(adopted.workspace.j5R21Upgrade.state,'adopted');assert.equal(storage.getItem(adopted.archiveKey),raw);assert.equal(storage.getItem(key),adopted.raw);assert.ok(circuit.parseFreestyleWorkspace(adopted.raw));assert.equal(m.j5R21WorkspaceIssue(adopted.workspace),undefined)
 assert.equal(m.persistJ5R21Adoption(storage,key,adopted.raw,adopted.workspace,true).workspace,undefined)
 const portable=share.portableWorkspace(adopted.workspace);assert.equal(portable.j5R21Upgrade.originalRaw,raw);assert.equal(transfer.parseFreestyleProject(transfer.serializeFreestyleProject(portable)).j5R21Upgrade.state,'adopted')
})
test('stale tab, quota, readback mismatch and forged recovery never silently replace the original',async()=>{
 const m=await server.ssrLoadModule('/src/lib/freestyle/j5R21Upgrade.ts'),old=circuit.workspaceWithFreestyleBoard(circuit.blankFreestyleWorkspace(),ids[1]),raw=JSON.stringify(old),candidate=m.previewJ5R21Upgrade(old,raw).workspace,key='draft'
 const stale=memory({[key]:'other-tab'});assert.equal(m.persistJ5R21Adoption(stale,key,raw,candidate,true).workspace,undefined);assert.equal(stale.getItem(key),'other-tab')
 const quota=memory({[key]:raw});quota.setItem=()=>{throw Error('quota')};assert.equal(m.persistJ5R21Adoption(quota,key,raw,candidate,true).workspace,undefined);assert.equal(quota.getItem(key),raw)
 const mismatch=memory({[key]:raw}),get=mismatch.getItem;let fail=false;mismatch.setItem=(k,v)=>{mismatch.map.set(k,v);if(k===key)fail=true};mismatch.getItem=k=>{if(k===key&&fail){fail=false;return 'wrong readback'}return get(k)};assert.equal(m.persistJ5R21Adoption(mismatch,key,raw,candidate,true).workspace,undefined);assert.equal(get(key),raw)
 const forged=structuredClone(candidate);forged.j5R21Upgrade.originalRaw=JSON.stringify({...old,boardId:ids[0]});assert.equal(circuit.parseFreestyleWorkspace(JSON.stringify(forged)),null)
 assert.equal(JSON.stringify(old),raw)
})
test('cancel restores exact raw/identity; changing an unwired adopted board clears provenance and faces',async()=>{
 const m=await server.ssrLoadModule('/src/lib/freestyle/j5R21Upgrade.ts'),old={...circuit.workspaceWithFreestyleBoard(circuit.blankFreestyleWorkspace(),ids[0]),identity:{id:'old-id',revision:4}},raw=JSON.stringify(old,null,2),candidate=m.previewJ5R21Upgrade(old,raw).workspace
 const cancelled=m.cancelJ5R21Upgrade(candidate);assert.equal(cancelled.raw,raw);assert.deepEqual(cancelled.workspace.identity,old.identity);assert.equal(cancelled.workspace.j5R21Upgrade,undefined)
 const adopted=m.adoptJ5R21Upgrade(candidate,true).workspace,next=circuit.workspaceWithFreestyleBoard(adopted,ids[1]);assert.equal(next.j5R21Upgrade,undefined);assert.equal(next.wireContactFaces,undefined);assert.ok(circuit.parseFreestyleWorkspace(JSON.stringify(next)))
})
test('CAS immediately after archive detects a concurrent tab without overwriting it',async()=>{
 const m=await server.ssrLoadModule('/src/lib/freestyle/j5R21Upgrade.ts'),old=circuit.workspaceWithFreestyleBoard(circuit.blankFreestyleWorkspace(),ids[0]),raw=JSON.stringify(old),candidate=m.previewJ5R21Upgrade(old,raw).workspace,key='draft',storage=memory({[key]:raw}),set=storage.setItem
 storage.setItem=(k,v)=>{set(k,v);if(k!==key)storage.map.set(key,'other-tab-after-archive')}
 const result=m.persistJ5R21Adoption(storage,key,raw,candidate,true);assert.equal(result.workspace,undefined);assert.equal(storage.getItem(key),'other-tab-after-archive');assert.equal(storage.getItem(result.archiveKey),raw);assert.ok(circuit.parseFreestyleWorkspace(JSON.stringify(candidate)))
})
test('R4 bus/sensor and R5 circuit/measurement adapters cannot ignore an unrelated wired J5',async()=>{
 const {createR4Lab}=await server.ssrLoadModule('/src/simulation/catalogR4Lab.ts'),{createR5Circuit}=await server.ssrLoadModule('/src/simulation/catalogR5Circuit.ts'),{measureR5}=await server.ssrLoadModule('/src/simulation/catalogR5Lab.ts'),doc=workspace().doc,lab=createR4Lab(doc)
 assert.match(lab.exercise('unselected',0).text,/J5/);assert.match(lab.thermostat(30).text,/J5/);assert.match(lab.i2c(0x48,[],1).error,/J5/);assert.match(lab.oneWire('unselected',480,[]).error,/J5/);assert.match(lab.serial('unselected',0n).text,/J5/)
 assert.deepEqual(lab.trace(),[]);assert.deepEqual(lab.channels('unselected'),[])
 assert.throws(()=>createR5Circuit(doc,'unselected'),/J5/);assert.match(measureR5(doc,'unselected').text,/J5/)
})
test('review identity is revision1',async()=>{
 const m=await server.ssrLoadModule('/src/lib/freestyle/j5R21Upgrade.ts'),old=circuit.workspaceWithFreestyleBoard(circuit.blankFreestyleWorkspace(),ids[0]),raw=JSON.stringify(old),candidate=m.previewJ5R21Upgrade(old,raw).workspace
 const forged=structuredClone(candidate);forged.identity.revision=12;assert.equal(circuit.parseFreestyleWorkspace(JSON.stringify(forged)),null)
})
test('an oversized embedded recovery never produces an unimportable copy',async()=>{
 const m=await server.ssrLoadModule('/src/lib/freestyle/j5R21Upgrade.ts'),old=circuit.workspaceWithFreestyleBoard(circuit.blankFreestyleWorkspace(),ids[0]),raw=JSON.stringify(old)
 const padded=' '.repeat(transfer.projectFileLimit-raw.length-1)+raw;assert.equal(m.previewJ5R21Upgrade(old,padded).workspace,undefined)
})
test('unverified geometry never renders the empty drill centre as a pin or permits a new physical wire',async()=>{
 const m=await server.ssrLoadModule('/src/lib/j5MeasurementContactsR21.ts'),w=workspace(),view=presentation(w.boardId,w.pinMap,w.doc),before={...w.doc,wires:[]}
 for(const id of ['aux-j5-1','aux-j5-2'])assert.equal(view.pinAnchors[id],undefined)
 assert.match(m.j5UnverifiedWireEditIssue(before,w.doc),/J5/)
 assert.equal(m.j5UnverifiedWireEditIssue(w.doc,{...w.doc,wires:w.doc.wires.map(x=>({...x,role:'ground'}))}),undefined)
 assert.equal(m.j5UnverifiedWireEditIssue(w.doc,before),undefined)
})
test('a candidate from A cannot overwrite current B by accepting B as a new CAS expectation',async()=>{
 const m=await server.ssrLoadModule('/src/lib/freestyle/j5R21Upgrade.ts'),a=circuit.workspaceWithFreestyleBoard(circuit.blankFreestyleWorkspace(),ids[0]),rawA=JSON.stringify(a),candidate=m.previewJ5R21Upgrade(a,rawA).workspace,rawB=JSON.stringify({...a,code:'// different unsaved source B'}),storage=memory({draft:rawB})
 const result=m.persistJ5R21Adoption(storage,'draft',rawB,candidate,true);assert.equal(result.workspace,undefined);assert.equal(storage.getItem('draft'),rawB)
})
test('imported review candidates remain unchanged until adoption and cannot initialize a runtime',async()=>{
 const m=await server.ssrLoadModule('/src/lib/freestyle/j5R21Upgrade.ts'),old=circuit.workspaceWithFreestyleBoard(circuit.blankFreestyleWorkspace(),ids[0]),candidate=m.previewJ5R21Upgrade(old,JSON.stringify(old)).workspace,restored=circuit.parseFreestyleWorkspace(JSON.stringify(candidate))
 assert.equal(circuit.applyFreestyleWorkspaceUpdate(restored,{code:'// premature edit'}),restored)
 const {startFreestyleRun}=await server.ssrLoadModule('/src/lib/freestyle/freestyleRuntime.ts');let error
 const controller=await startFreestyleRun({boardId:restored.boardId,language:'cpp',code:'void setup() {} void loop() {}',tools:null,inputs:[],circuit:restored.doc,workspace:restored,onFrame(){},onError:e=>error=e,onStatus(){},onStopped(){}})
 assert.equal(controller,null);assert.match(error,/J5.*rà soát/)
})
test('unused R21 scope preserves ordinary A3 firmware topology; wrong aliases and J5 wiring stay rejected',async()=>{
 const a=await server.ssrLoadModule('/src/lib/freestyle/a3EspFixture.ts')
 for(const id of ids){const fixture=a.buildA3Fixture(a.getA3Board(id).fixtureId),raw=JSON.stringify(fixture),doc=pins.withBoardPinProfile(fixture.doc,id,presentation(id,fixture.pinMap,fixture.doc).pinAnchors,scope)
  assert.deepEqual(a.validateA3Circuit(fixture.doc,id,fixture.pinMap),[])
  assert.deepEqual(a.validateA3Circuit(doc,id,fixture.pinMap),[])
  const board=doc.parts.find(p=>p.type==='board'),physical={...doc,wires:doc.wires.map(w=>({...w,from:w.from.kind==='pin'&&w.from.partId==='board'?{...w.from,pinId:board.boardProfile.aliases[w.from.pinId]??w.from.pinId}:w.from,to:w.to.kind==='pin'&&w.to.partId==='board'?{...w.to,pinId:board.boardProfile.aliases[w.to.pinId]??w.to.pinId}:w.to}))}
  assert.deepEqual(a.validateA3Circuit(physical,id,fixture.pinMap),[])
  const forged=structuredClone(doc);forged.parts.find(p=>p.type==='board').boardProfile.aliases.input=board.boardProfile.aliases.ledOut;assert.notDeepEqual(a.validateA3Circuit(forged,id,fixture.pinMap),[])
  const wired={...doc,wires:[...doc.wires,{id:'unsupported-J5',from:{kind:'pin',partId:'board',pinId:'aux-j5-1'},to:{kind:'pin',partId:'board',pinId:'gnd'}}]};assert.match(a.validateA3Circuit(wired,id,fixture.pinMap).join(' '),/J5/)
  assert.equal(JSON.stringify(fixture),raw)
 }
})

test('an imported exact review copy can be adopted while both stored-review bytes and embedded original are archived',async()=>{
 const m=await server.ssrLoadModule('/src/lib/freestyle/j5R21Upgrade.ts'),old=circuit.workspaceWithFreestyleBoard(circuit.blankFreestyleWorkspace(),ids[0]),raw=JSON.stringify(old,null,2),candidate=m.previewJ5R21Upgrade(old,raw).workspace,key='draft',storedReview=JSON.stringify(candidate,null,2),storage=memory({[key]:storedReview});const result=m.persistJ5R21Adoption(storage,key,storedReview,candidate,true);assert.ok(result.workspace,result.error);assert.equal(storage.getItem(key),result.raw);assert.equal(storage.getItem(result.archiveKey),raw);assert.equal(storage.getItem(result.reviewArchiveKey),storedReview);assert.equal(result.workspace.identity.id,candidate.identity.id);assert.equal(result.workspace.identity.revision,candidate.identity.revision+1)
 const unrelated={...candidate,identity:{...candidate.identity,id:'other-review'}};const foreign=JSON.stringify(unrelated),other=memory({[key]:foreign});assert.equal(Boolean(m.persistJ5R21Adoption(other,key,foreign,candidate,true).workspace),false);assert.equal(other.getItem(key),foreign)
})

test('imported review archive quota, concurrent tab and readback failure retain all recoverable bytes',async()=>{
 const m=await server.ssrLoadModule('/src/lib/freestyle/j5R21Upgrade.ts'),old=circuit.workspaceWithFreestyleBoard(circuit.blankFreestyleWorkspace(),ids[1]),source=JSON.stringify(old),candidate=m.previewJ5R21Upgrade(old,source).workspace,raw=JSON.stringify(candidate,null,2),key='draft'
 for(const scenario of ['second-archive-quota','concurrent-review-archive','readback']){const storage=memory({[key]:raw}),get=storage.getItem,set=storage.setItem;let archives=0,badRead=false;storage.setItem=(k,v)=>{if(k!==key){archives++;if(archives===2&&scenario==='second-archive-quota')throw Error('quota')}set(k,v);if(archives===2&&k!==key&&scenario==='concurrent-review-archive')set(key,'other-tab-during-archive');if(k===key&&scenario==='readback')badRead=true};storage.getItem=k=>{if(k===key&&badRead){badRead=false;return 'wrong readback'}return get(k)};const result=m.persistJ5R21Adoption(storage,key,raw,candidate,true);assert.equal(Boolean(result.workspace),false,scenario);assert.equal(get(key),scenario==='concurrent-review-archive'?'other-tab-during-archive':raw,scenario);assert.ok([...storage.map.values()].includes(source));assert.equal(candidate.j5R21Upgrade.state,'review')}
})


test('Blue Pill SWD connector J5 is not the C6/H2 R21 power contact family',async()=>{
 const m=await server.ssrLoadModule('/src/lib/j5MeasurementContactsR21.ts'),edit=await server.ssrLoadModule('/src/lib/freestyle/j5VerifiedWireEditR21.ts')
 const w=circuit.workspaceWithFreestyleBoard(circuit.blankFreestyleWorkspace(),'stm32-blue-pill-f103');w.doc=pins.withBoardPinProfile(w.doc,w.boardId,presentation(w.boardId,w.pinMap,w.doc).pinAnchors);const part=w.doc.parts.find(p=>p.type==='board'),endpoint={kind:'pin',partId:part.id,pinId:'aux-j5-1'},wire={id:'lookup-only',from:endpoint,to:{kind:'pin',partId:part.id,pinId:'aux-j5-2'}},d={...w.doc,wires:[wire]}
 assert.equal(m.isJ5R21Endpoint(d,endpoint),false)
 assert.equal(m.j5CircuitRuntimeIssue(d),undefined,'do not describe Blue Pill SWD as an internal power jumper')
 assert.equal(edit.j5VerifiedWireEditIssue({...w,doc:d},d,undefined),undefined,'R21 guard does not redefine another board connector')
 const profile=pins.getBenchBoardProfile(w.boardId,part.boardProfile);for(const id of ['aux-j5-1','aux-j5-2','aux-j5-3','aux-j5-4']){const pin=profile.pins.find(p=>p.id===id);assert.ok(pin);assert.notEqual(pin.status,'named','signals remain unverified, not assigned by this fix')}
 for(const changed of [{parts:[]},{parts:[{...part,boardProfile:undefined}]},{parts:[{...part,boardProfile:{...part.boardProfile,boardId:'unknown'}}]},{parts:[{...part,boardProfile:{...part.boardProfile,measurementContactsRevision:'future'}}]}])assert.equal(m.isJ5R21Endpoint({...d,...changed},endpoint),true,'unknown/future context remains failclosed')
})
