import assert from 'node:assert/strict'
import {before,after,test} from 'node:test'
import fs from 'node:fs'
import {createServer} from 'vite'
let server,c,m,p,s
before(async()=>{server=await createServer({configFile:false,envDir:false,logLevel:'silent',server:{middlewareMode:true,watch:null,hmr:false},optimizeDeps:{noDiscovery:true,include:[]}});c=await server.ssrLoadModule('/src/lib/freestyle/freestyleCircuit.ts');p=await server.ssrLoadModule('/src/lib/boardCircuitPins.ts');s=await server.ssrLoadModule('/src/lib/nanoEveryUsbTestpointsR26.ts')})
after(async()=>server?.close())
async function module(){assert.ok(fs.existsSync('src/lib/freestyle/nanoEveryR26Upgrade.ts'),'R26 reviewed-copy implementation missing');return m??=await server.ssrLoadModule('/src/lib/freestyle/nanoEveryR26Upgrade.ts')}
const legacy=()=>c.workspaceWithFreestyleBoard(c.blankFreestyleWorkspace(),'arduino-nano-every')
function memory(raw){const map=new Map([['draft',raw]]);return {map,getItem:key=>map.get(key)??null,setItem:(key,value)=>map.set(key,value),removeItem:key=>map.delete(key)}}
test('R26 preview is a pure reviewed copy with raw recovery and38 contacts; legacy stays36',async()=>{
 const u=await module(),old=legacy(),raw=JSON.stringify(old,null,2),before=JSON.stringify(old),result=u.previewNanoEveryR26Upgrade(old,raw)
 assert.ok(result.workspace,result.error);const next=result.workspace,profile=next.doc.parts.find(p=>p.type==='board').boardProfile
 assert.equal(s.hasNanoEveryR26(next.boardId,profile),true);assert.equal(p.boardPartPins(next.doc.parts.find(p=>p.type==='board')).length,38)
 assert.equal(p.getBenchBoardProfile(old.boardId).pins.length,36);assert.equal(JSON.stringify(old),before)
 assert.equal(next.nanoEveryR26Upgrade.originalRaw,raw);assert.equal(next.nanoEveryR26Upgrade.state,'review');assert.equal(next.identity.revision,1);assert.notEqual(next.identity.id,old.identity?.id)
 assert.ok(u.nanoEveryR26WorkspaceIssue(next));assert.deepEqual(c.parseFreestyleWorkspace(JSON.stringify(next)),next)
 assert.equal(c.applyFreestyleWorkspaceUpdate(next,{code:'must not edit'}),next)
 assert.equal(u.previewNanoEveryR26Upgrade({...old,code:'stale'},raw).workspace,undefined)
 assert.equal(u.previewNanoEveryR26Upgrade(next,JSON.stringify(next)).workspace,undefined)
})
test('R26 review/adoption/cancel and stored archive preserve exact original and stable wiring IDs',async()=>{
 const u=await module(),old=legacy(),raw=JSON.stringify(old,null,2),candidate=u.previewNanoEveryR26Upgrade(old,raw).workspace,storage=memory(raw)
 assert.equal(u.adoptNanoEveryR26Upgrade(candidate,false).workspace,undefined)
 const cancelled=u.cancelNanoEveryR26Upgrade(candidate);assert.equal(cancelled.raw,raw);assert.deepEqual(cancelled.workspace,c.parseFreestyleWorkspace(raw))
 const adopted=u.persistNanoEveryR26Adoption(storage,'draft',raw,candidate,true)
 assert.ok(adopted.workspace,adopted.error);assert.equal(adopted.workspace.identity.revision,2);assert.equal(adopted.workspace.nanoEveryR26Upgrade.state,'adopted');assert.equal(storage.getItem(adopted.archiveKey),raw);assert.equal(storage.getItem('draft'),adopted.raw)
 assert.deepEqual(c.parseFreestyleWorkspace(adopted.raw),adopted.workspace);assert.equal(u.nanoEveryR26WorkspaceIssue(adopted.workspace),undefined)
 assert.deepEqual(adopted.workspace.doc.wires,old.doc.wires)
 assert.equal(u.persistNanoEveryR26Adoption(storage,'draft',adopted.raw,adopted.workspace,true).workspace,undefined)
})
test('R26 parser refuses forged revision, nested recovery, missing review and foreign identity',async()=>{
 const u=await module(),old=legacy(),candidate=u.previewNanoEveryR26Upgrade(old,JSON.stringify(old)).workspace
 for(const mutate of [w=>w.nanoEveryR26Upgrade.approvalSha256='future',w=>w.nanoEveryR26Upgrade.state='future',w=>w.nanoEveryR26Upgrade.state='adopted',w=>w.nanoEveryR26Upgrade.originalRaw=JSON.stringify(candidate),w=>w.boardId='arduino-nano-classic',w=>w.doc.parts.find(p=>p.type==='board').boardProfile.nanoEveryUsbSha256='future']){
  const bad=structuredClone(candidate);mutate(bad);assert.equal(c.parseFreestyleWorkspace(JSON.stringify(bad)),null)
 }
 const wired=structuredClone(candidate);wired.doc.wires=[{id:'usb',from:{kind:'pin',partId:'board',pinId:'aux-usb-d-plus'},to:{kind:'pin',partId:'board',pinId:'aux-usb-d-minus'}}];wired.doc.expect.wireCount=1
 assert.equal(u.adoptNanoEveryR26Upgrade(wired,true).workspace,undefined)
})
test('R26 persistence refuses stale storage and quota/writeback failures without replacing another tab',async()=>{
 const u=await module(),old=legacy(),raw=JSON.stringify(old),candidate=u.previewNanoEveryR26Upgrade(old,raw).workspace
 const stale=memory('other');assert.equal(u.persistNanoEveryR26Adoption(stale,'draft',raw,candidate,true).workspace,undefined);assert.equal(stale.getItem('draft'),'other')
 const quota=memory(raw);quota.setItem=()=>{throw Error('quota')};assert.equal(u.persistNanoEveryR26Adoption(quota,'draft',raw,candidate,true).workspace,undefined);assert.equal(quota.getItem('draft'),raw)
 const concurrent=memory(raw),write=concurrent.setItem;concurrent.setItem=(key,value)=>{write(key,value);if(key!=='draft')write('draft','other tab')}
 assert.equal(u.persistNanoEveryR26Adoption(concurrent,'draft',raw,candidate,true).workspace,undefined);assert.equal(concurrent.getItem('draft'),'other tab')
})
test('R26 review cannot switch boards; adopted replacement clears only its old migration while same-board resume retains it',async()=>{
 const u=await module(),old=legacy(),candidate=u.previewNanoEveryR26Upgrade(old,JSON.stringify(old)).workspace
 assert.equal(c.workspaceWithFreestyleBoard(candidate,'arduino-uno-r3'),candidate)
 assert.equal(c.workspaceWithLatestFreestyleBoard(candidate,'arduino-uno-r3'),candidate)
 const adopted=u.adoptNanoEveryR26Upgrade(candidate,true).workspace
 assert.equal(c.workspaceWithLatestFreestyleBoard(adopted,adopted.boardId),adopted)
 const replaced=c.workspaceWithFreestyleBoard(adopted,'arduino-uno-r3')
 assert.equal(replaced.nanoEveryR26Upgrade,undefined);assert.equal(replaced.boardId,'arduino-uno-r3');assert.ok(c.parseFreestyleWorkspace(JSON.stringify(replaced)))
})

test('portable circuit retains signed R26 scope and USB wire IDs without including the original private draft',async()=>{
 const u=await module(),share=await server.ssrLoadModule('/src/lib/freestyle/freestyleShare.ts')
 const old=legacy(),candidate=u.previewNanoEveryR26Upgrade(old,JSON.stringify(old)).workspace
 await assert.rejects(share.encodeFreestyleShare(candidate),/Xác nhận bản sao/)
 const adopted=u.adoptNanoEveryR26Upgrade(candidate,true).workspace
 const from={kind:'pin',partId:'board',pinId:'aux-usb-d-plus'}
 const to={kind:'pin',partId:'board',pinId:'aux-usb-d-minus'}
 adopted.doc=c.addFreestyleWire(adopted.doc,from,to,'signal')
 assert.equal(adopted.doc.wires.length,1)
 const restored=await share.readFreestyleShare(await share.encodeFreestyleShare(adopted))
 assert.equal(restored.nanoEveryR26Upgrade,undefined)
 assert.equal(s.hasNanoEveryR26(restored.boardId,restored.doc.parts.find(part=>part.type==='board').boardProfile),true)
 assert.deepEqual(restored.doc.wires,adopted.doc.wires)
})
