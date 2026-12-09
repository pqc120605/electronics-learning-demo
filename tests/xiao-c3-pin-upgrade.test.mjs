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
test('fresh C3 samples explicitly carry approved R5 while loaded unmarked drafts stay legacy',()=>{
  const fresh=circuit.defaultFreestyleWorkspace('seeed-xiao-esp32c3')
  assert.ok(circuit.parseFreestyleWorkspace(JSON.stringify(fresh)),'fresh R5 sample reopens')
  assert.equal(fresh.doc.parts[0].boardProfile?.mappingRevision,'MM-XIAO-C3-PIN-SEAT-CORRECTION-R5')
  const legacy=structuredClone(fresh);delete legacy.doc.parts[0].boardProfile
  const raw=JSON.stringify(legacy), loaded=circuit.parseFreestyleWorkspace(raw)
  assert.ok(loaded)
  assert.equal(pins.withBoardPinProfile(loaded.doc,loaded.boardId,{}),loaded.doc)
  assert.equal(JSON.stringify(legacy),raw)
})
test('R5 seats select all fourteen corrected contacts and reject an absent or forged hash',()=>{
  const seat=seats.createC49Seat({boardId:'seeed-xiao-esp32c3',column:8},circuit.getFreestyleBoard('seeed-xiao-esp32c3').defaultPins)
  assert.equal(seat.profile,'MM-XIAO-C3-PIN-SEAT-CORRECTION-R5')
  const contacts=seats.c49Contacts(seats.c49Position(seat))
  assert.equal(contacts.length,14)
  assert.equal(contacts.find(p=>p.id==='j1-6').exposedHoleId,'bb1:13b')
  assert.equal(contacts.find(p=>p.id==='j1-2').exposedHoleId,'bb1:9b')
  assert.equal(seats.isC49Seat({...seat,mappingSha256:undefined}),false)
  assert.equal(seats.isC49Seat({...seat,mappingSha256:'future'}),false)
})
test('legacy migration preserves raw original and endpoint meanings until explicitly reviewed adoption',async()=>{
  const migration=await import('../src/lib/freestyle/xiaoC3MappingUpgrade.ts')
  const legacy=circuit.defaultFreestyleWorkspace('seeed-xiao-esp32c3')
  delete legacy.doc.parts[0].boardProfile
  legacy.code+='\n// custom code'
  legacy.doc.parts.find(part=>part.type==='resistor').value={ohm:470}
  const raw=JSON.stringify(legacy,null,2)
  const preview=migration.previewXiaoC3Upgrade(legacy,raw)
  assert.ok(preview.workspace,preview.error)
  assert.equal(preview.workspace.xiaoC3Upgrade.state,'review')
  assert.equal(preview.workspace.xiaoC3Upgrade.originalRaw,raw)
  assert.deepEqual(preview.workspace.doc.wires,legacy.doc.wires)
  assert.equal(preview.workspace.code,legacy.code)
  assert.ok(migration.xiaoC3WorkspaceIssue(preview.workspace))
  assert.equal(migration.adoptXiaoC3Upgrade(preview.workspace,false).workspace,undefined)
  const adopted=migration.adoptXiaoC3Upgrade(preview.workspace,true).workspace
  assert.ok(adopted)
  assert.equal(migration.xiaoC3WorkspaceIssue(adopted),undefined)
  assert.equal(circuit.parseFreestyleWorkspace(JSON.stringify(adopted)).xiaoC3Upgrade.originalRaw,raw)
  assert.equal(adopted.identity.id,preview.workspace.identity.id)
  assert.equal(adopted.identity.revision,2)
})

function legacySeated() {
  const initial=circuit.workspaceWithFreestyleBoard(circuit.blankFreestyleWorkspace(),'seeed-xiao-esp32c3')
  let state={...initial,doc:circuit.withFreestyleBreadboard(initial.doc,seats.C49_SPEC)}
  state={...state,...circuit.changeC49BoardSeat(state,8)}
  const r=circuit.placePart(state.doc,'resistor',{col:39,row:2}),led=circuit.placePart(r.doc,'led',{col:49,row:2})
  const doc=structuredClone(led.doc),board=doc.parts.find(p=>p.type==='board')
  delete board.boardProfile.mappingRevision;delete board.boardProfile.mappingSha256;delete board.boardProfile.auxiliaryRevision;delete board.boardProfile.auxiliarySha256
  board.boardSeat={profile:seats.C49_R2,boardId:state.boardId,column:8,pinMap:state.pinMap}
  doc.parts.find(p=>p.id===r.partId).value={ohm:470}
  doc.wires=[{id:'out',from:{kind:'hole',holeId:'bb1:11b'},to:{kind:'pin',partId:r.partId,pinId:'a'}},
    {id:'link',from:{kind:'pin',partId:r.partId,pinId:'b'},to:{kind:'pin',partId:led.partId,pinId:'anode'}},
    {id:'return',from:{kind:'pin',partId:led.partId,pinId:'cathode'},to:{kind:'hole',holeId:'bb1:9b'}}]
  doc.expect={...doc.expect,wireCount:3}
  return {...state,doc,code:'void setup() {} void loop() {} // user',wireLayout:{return:{x:400,y:250}}}
}
test('custom seated legacy has editable R5 copy, changed-net table and no blind 9b repair',async()=>{
  const m=await import('../src/lib/freestyle/xiaoC3MappingUpgrade.ts'),old=legacySeated()
  assert.ok(circuit.parseFreestyleWorkspace(JSON.stringify(old)))
  const raw=JSON.stringify(old,null,2),copy=m.previewXiaoC3Upgrade(old,raw).workspace
  assert.ok(copy)
  assert.deepEqual(copy.doc.wires,old.doc.wires)
  assert.deepEqual(copy.wireLayout,old.wireLayout)
  const rows=m.xiaoC3ContactReview(copy)
  assert.equal(rows.length,14)
  const gnd=rows.find(row=>row.id==='j1-6')
  assert.equal(gnd.oldHole,'bb1:9b');assert.equal(gnd.newHole,'bb1:13b')
  assert.match(gnd.beforeNet,/cathode/);assert.doesNotMatch(gnd.afterNet,/cathode/)
  const wire=copy.doc.wires.find(wire=>wire.id==='return')
  wire.to={kind:'hole',holeId:'bb1:13b'}
  assert.match(m.xiaoC3ContactReview(copy).find(row=>row.id==='j1-6').afterNet,/cathode/)
  const adopted=m.adoptXiaoC3Upgrade(copy,true).workspace
  assert.ok(adopted)
  assert.equal(adopted.xiaoC3Upgrade.originalRaw,raw)
  assert.equal(JSON.stringify(old,null,2),raw)
  assert.equal(circuit.evaluateFreestyleCircuit(old.doc,old.pinMap,{10:{digital:true,mode:'output'}},{},old.boardId).litPartIds.size,0)
  assert.ok(circuit.changeC49BoardSeat(old,9).error)
})
test('quota failure and another-tab change cannot replace the original; successful save retains exact raw',async()=>{
  const m=await import('../src/lib/freestyle/xiaoC3MappingUpgrade.ts'),old=legacySeated(),raw=JSON.stringify(old,null,2)
  const preview=m.previewXiaoC3Upgrade(old,raw).workspace
  const map=new Map([['draft',raw]])
  let writes=0,quota=false
  const storage={getItem:key=>map.get(key)??null,setItem:(key,value)=>{writes++;if(quota&&key==='draft')throw Error('QuotaExceededError');map.set(key,value)},removeItem:key=>map.delete(key)}
  map.set('draft','other tab')
  assert.equal(m.persistXiaoC3Adoption(storage,'draft',raw,preview,true).workspace,undefined)
  assert.equal(writes,0);assert.equal(map.get('draft'),'other tab')
  map.set('draft',raw);quota=true
  assert.equal(m.persistXiaoC3Adoption(storage,'draft',raw,preview,true).workspace,undefined)
  assert.equal(map.get('draft'),raw)
  quota=false
  const saved=m.persistXiaoC3Adoption(storage,'draft',raw,preview,true)
  assert.ok(saved.workspace,saved.error);assert.equal(map.get(saved.archiveKey),raw)
  assert.equal(circuit.parseFreestyleWorkspace(map.get('draft')).xiaoC3Upgrade.originalRaw,raw)
})
test('future/mixed revisions reject, review survives project/share roundtrip, and marker removal stays legacy blocked',async()=>{
  const m=await import('../src/lib/freestyle/xiaoC3MappingUpgrade.ts'),share=await import('../src/lib/freestyle/freestyleShare.ts'),transfer=await import('../src/lib/freestyle/freestyleTransfer.ts')
  const old=legacySeated(),copy=m.previewXiaoC3Upgrade(old,JSON.stringify(old)).workspace
  const restored=transfer.parseFreestyleProject(transfer.serializeFreestyleProject(copy))
  assert.equal(restored.xiaoC3Upgrade.state,'review');assert.ok(m.xiaoC3WorkspaceIssue(restored))
  const portable=share.portableWorkspace(copy)
  assert.equal(circuit.parseFreestyleWorkspace(JSON.stringify(portable)).xiaoC3Upgrade.state,'review')
  assert.deepEqual(portable.identity,copy.identity)
  for(const mutate of [value=>value.doc.parts[0].boardProfile.mappingRevision='future',value=>delete value.doc.parts[0].boardProfile.mappingSha256,value=>value.doc.parts[0].boardSeat.profile=seats.C49_R2,value=>value.identity.revision=0]){
    const forged=structuredClone(copy);mutate(forged);assert.equal(circuit.parseFreestyleWorkspace(JSON.stringify(forged)),null)
  }
  const demoted=structuredClone(copy);delete demoted.xiaoC3Upgrade
  delete demoted.doc.parts[0].boardProfile.mappingRevision;delete demoted.doc.parts[0].boardProfile.mappingSha256
  demoted.doc.parts[0].boardSeat={...old.doc.parts[0].boardSeat}
  const legacy=circuit.parseFreestyleWorkspace(JSON.stringify(demoted))
  assert.ok(legacy);assert.ok(m.xiaoC3WorkspaceIssue(legacy))
})
test('all fourteen corrected 2D and 3D main-PTH markers agree with approved holes and preserve other 27 profiles',async()=>{
  const presentation=await import('../src/lib/freestyle/freestylePresentation.ts'),diagram=await import('../src/lib/breadboardDiagram.ts'),assembly=await import('../src/lib/freestyle/freestyleAssembly.ts'),layout=await import('../src/lib/assemblyLayout.ts'),r=await import('../src/lib/xiaoC3PinRevision.ts')
  const state=circuit.workspaceWithFreestyleBoard(circuit.blankFreestyleWorkspace(),'seeed-xiao-esp32c3')
  const current={...state,doc:circuit.withFreestyleBreadboard(state.doc,seats.C49_SPEC)}
  const mounted={...current,...circuit.changeC49BoardSeat(current,8)}
  const view=presentation.freestylePresentation(mounted.boardId,mounted.pinMap,mounted.doc),plan=assembly.freestyleAssembly(mounted.doc,mounted.boardId,mounted.pinMap),drawing=diagram.buildBreadboardDiagram(mounted.doc,view)
  assert.equal(drawing.boardPins.filter(pin=>!pin.pinId.startsWith('aux-')).length,14)
  for(const contact of seats.c49Contacts(seats.c49Position(mounted.doc.parts[0].boardSeat))){
    assert.deepEqual(view.pinAnchors[contact.id],contact.anchorMm)
    assert.equal(drawing.boardPins.find(pin=>pin.pinId===contact.id).holeId,contact.holeId)
    const [x,,z]=layout.assemblyHolePoint(contact.holeId,plan.grid),[actualX,,actualZ]=plan.pinPoints['board:'+contact.id]
    assert.ok(Math.hypot(x-actualX,z-actualZ)<1e-6,contact.id)
  }
  assert.equal(pins.benchBoardProfiles.length,28);assert.equal(seats.c49R2Profiles.length,19)
  for(const board of pins.benchBoardProfiles.filter(board=>board.id!==r.XIAO_C3))assert.equal(pins.getBenchBoardProfile(board.id,r.r5Mapping),board)
})

test('fresh A3 C3 fixture installs R5 explicitly without changing logical code/pins',async()=>{
  const a3=await import('../src/lib/freestyle/a3EspFixture.ts')
  const fresh=a3.buildA3Fixture('a3-xiao-c3-button-led')
  assert.ok(fresh)
  assert.equal(fresh.doc.parts.find(part=>part.type==='board').boardProfile?.mappingRevision,'MM-XIAO-C3-PIN-SEAT-CORRECTION-R5')
  assert.deepEqual(a3.validateA3Circuit(fresh.doc,fresh.boardId,fresh.pinMap),[])
  assert.ok(circuit.parseFreestyleWorkspace(JSON.stringify({version:1,...fresh,language:'cpp',code:''})))
  for(const mutate of [doc=>doc.parts[0].boardProfile.aliases.input='j2-2',doc=>doc.parts[0].boardProfile.mappingRevision='future',doc=>doc.parts[0].boardSeat={profile:seats.C49_R2,boardId:fresh.boardId,column:8,pinMap:fresh.pinMap}]){
    const forged=structuredClone(fresh.doc);mutate(forged)
    assert.ok(a3.validateA3Circuit(forged,fresh.boardId,fresh.pinMap).length,'forged aliases/revisions rejected before topology projection')
  }
})

test('board switch and full blank/import/restore replacements do not leak prior C3 migration metadata',async()=>{
  const m=await import('../src/lib/freestyle/xiaoC3MappingUpgrade.ts')
  const old=circuit.defaultFreestyleWorkspace('seeed-xiao-esp32c3');delete old.doc.parts[0].boardProfile
  const review=m.previewXiaoC3Upgrade(old,JSON.stringify(old)).workspace,adopted=m.adoptXiaoC3Upgrade(review,true).workspace
  for(const source of [review,adopted]){
    const changed=circuit.workspaceWithFreestyleBoard(source,'arduino-uno-r3')
    assert.equal(changed.xiaoC3Upgrade,undefined,'board switch clears C3-only migration metadata')
    assert.ok(circuit.parseFreestyleWorkspace(JSON.stringify(changed)))
    for(const replacement of [circuit.blankFreestyleWorkspace(),circuit.defaultFreestyleWorkspace('esp32-devkit')]){
      const next=circuit.applyFreestyleWorkspaceUpdate(source,replacement)
      assert.equal(next.xiaoC3Upgrade,undefined,'replacement cannot inherit previous migration state')
      assert.equal(next.identity,undefined,'fresh blank/import cannot inherit previous copy identity')
      assert.ok(circuit.parseFreestyleWorkspace(JSON.stringify(next)))
    }
    const edit=circuit.applyFreestyleWorkspaceUpdate(source,{code:source.code+' // edit'})
    assert.deepEqual(edit.xiaoC3Upgrade,source.xiaoC3Upgrade,'ordinary edits retain the migration/recovery contract')
  }
})

test('leaving review preserves the exact raw original separately and archive failure keeps the review recoverable',async()=>{
  const m=await import('../src/lib/freestyle/xiaoC3MappingUpgrade.ts'),old=legacySeated(),raw=JSON.stringify(old,null,2)
  const review=m.previewXiaoC3Upgrade(old,raw).workspace,map=new Map()
  let fail=false,writes=0
  const storage={get length(){return map.size},key:index=>[...map.keys()][index]??null,getItem:key=>map.get(key)??null,setItem:(key,value)=>{if(fail)throw Error('quota');writes++;map.set(key,value)}}
  fail=true
  assert.equal(m.preserveXiaoC3ReviewOriginal(storage,review),false)
  assert.equal(review.xiaoC3Upgrade.originalRaw,raw)
  fail=false
  assert.equal(m.preserveXiaoC3ReviewOriginal(storage,review),true)
  assert.ok([...map.values()].includes(raw))
  assert.equal(m.preserveXiaoC3ReviewOriginal(storage,review),true)
  assert.equal(writes,1,'same exact original is archived once')
})
