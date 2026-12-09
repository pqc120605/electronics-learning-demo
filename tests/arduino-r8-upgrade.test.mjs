import assert from 'node:assert/strict'
import {test,before,after} from 'node:test'
import {createServer} from 'vite'
let s,fs,pins,r8,upgrade,share
before(async()=>{
 s=await createServer({configFile:'vite.config.ts',envDir:false,logLevel:'silent',server:{middlewareMode:true}})
 ;[fs,pins,r8,upgrade,share]=await Promise.all(['/src/lib/freestyle/freestyleCircuit.ts','/src/lib/boardCircuitPins.ts','/src/lib/arduinoFlatContactsR8.ts','/src/lib/freestyle/arduinoR8Upgrade.ts','/src/lib/freestyle/freestyleShare.ts'].map(p=>s.ssrLoadModule(p)))
})
after(async()=>{await s?.close()})
// A pre-R8 draft predates R11 too. Keeping R11 while deleting its R8 parent is
// deliberately invalid and is covered by the R11 parent-negative cases.
const legacy=id=>{const w=fs.defaultFreestyleWorkspace(id);for(const p of w.doc.parts)if(p.boardProfile){delete p.boardProfile.sourceContactsRevision;delete p.boardProfile.sourceContactsSha256;delete p.boardProfile.annularContactsRevision;delete p.boardProfile.annularContactsSha256}return w}
function storage(raw){const data=new Map([[fs.FREESTYLE_STORAGE_KEY,raw]]);return{data,get length(){return data.size},key:i=>[...data.keys()][i]??null,getItem:k=>data.get(k)??null,setItem(k,v){data.set(k,v)},removeItem:k=>data.delete(k)}}
test('freshR8 is explicit while old unmarked/imported/future boards retain their original scope',()=>{
 for(const id of ['arduino-uno-r3','arduino-nano','arduino-mega-2560']){
  const fresh=fs.defaultFreestyleWorkspace(id),profile=fresh.doc.parts.find(p=>p.type==='board').boardProfile
  assert.equal(r8.hasR8Contacts(profile),true)
  assert.ok(fs.parseFreestyleWorkspace(JSON.stringify(fresh)))
  const old=legacy(id),raw=JSON.stringify(old,null,2),parsed=fs.parseFreestyleWorkspace(raw)
  assert.ok(parsed);assert.equal(r8.hasR8Contacts(parsed.doc.parts.find(p=>p.type==='board').boardProfile),false)
  for(const mutate of [p=>p.sourceContactsRevision='future',p=>delete p.sourceContactsSha256]){const bad=structuredClone(fresh);mutate(bad.doc.parts.find(p=>p.type==='board').boardProfile);assert.equal(fs.parseFreestyleWorkspace(JSON.stringify(bad)),null)}
 }
})
test('review/adoption preserves exact raw, code, IDs, source joins and requires explicit confirmation',()=>{
 for(const id of ['arduino-uno-r3','arduino-nano','arduino-mega-2560']){
  const old=legacy(id),raw=JSON.stringify(old,null,2),result=upgrade.previewArduinoR8Upgrade(old,raw),copy=result.workspace
  assert.ok(copy,result.error);assert.equal(JSON.stringify(old,null,2),raw)
  assert.equal(copy.arduinoR8Upgrade.originalRaw,raw);assert.equal(copy.arduinoR8Upgrade.state,'review')
  assert.deepEqual(copy.doc.wires,old.doc.wires);assert.equal(copy.code,old.code);assert.deepEqual(copy.pinMap,old.pinMap)
  assert.notEqual(copy.identity.id,old.identity?.id)
  assert.ok(upgrade.arduinoR8WorkspaceIssue(copy))
  assert.ok(upgrade.adoptArduinoR8Upgrade(copy,false).error)
  const adopted=upgrade.adoptArduinoR8Upgrade(copy,true)
  assert.ok(adopted.workspace,adopted.error);assert.equal(upgrade.arduinoR8WorkspaceIssue(adopted.workspace),undefined)
  assert.equal(upgrade.arduinoR8ContactReview(copy).length,r8.r8Target(id).contacts.length)
  const moved=structuredClone(old);moved.code+='\n//edited';assert.ok(upgrade.previewArduinoR8Upgrade(moved,raw).error)
 }
})
test('CAS/quota preserve both generations and never overwrite a different tab',()=>{
 const old=legacy('arduino-uno-r3'),raw=JSON.stringify(old),copy=upgrade.previewArduinoR8Upgrade(old,raw).workspace,key=fs.FREESTYLE_STORAGE_KEY
 const stale=storage('other-tab');assert.ok(upgrade.persistArduinoR8Adoption(stale,key,raw,copy,true).error);assert.equal(stale.getItem(key),'other-tab')
 const full=storage(raw);full.setItem=()=>{throw Error('quota')};assert.ok(upgrade.persistArduinoR8Adoption(full,key,raw,copy,true).error);assert.equal(full.getItem(key),raw);assert.equal(copy.arduinoR8Upgrade.originalRaw,raw)
 const ok=storage(raw),result=upgrade.persistArduinoR8Adoption(ok,key,raw,copy,true)
 assert.ok(result.workspace,result.error);assert.equal(ok.getItem(result.archiveKey),raw);assert.equal(ok.getItem(key),result.raw)
 assert.equal(upgrade.preserveArduinoR8ReviewOriginal(ok,copy),true)
})
test('project/share/reload keeps the marker and raw recovery; nested/forged review cannot execute',async()=>{
 const old=legacy('arduino-mega-2560'),raw=JSON.stringify(old,null,2),copy=upgrade.previewArduinoR8Upgrade(old,raw).workspace
 const portable=share.portableWorkspace(copy)
 const parsed=fs.parseFreestyleWorkspace(JSON.stringify(portable));assert.ok(parsed);assert.equal(parsed.arduinoR8Upgrade.originalRaw,raw)
 assert.equal(r8.hasR8Contacts(parsed.doc.parts.find(p=>p.type==='board').boardProfile),true)
 const encoded=await share.encodeFreestyleShare(copy),decoded=await share.readFreestyleShare(encoded)
 assert.equal(decoded.arduinoR8Upgrade.originalRaw,raw)
 for(const mutate of [w=>w.arduinoR8Upgrade.approvalSha256='0'.repeat(64),w=>w.arduinoR8Upgrade.originalRaw=JSON.stringify(copy),w=>w.arduinoR8Upgrade.state='adopted']){const bad=structuredClone(copy);mutate(bad);assert.equal(fs.parseFreestyleWorkspace(JSON.stringify(bad)),null)}
 const blank=fs.applyFreestyleWorkspaceUpdate(copy,fs.blankFreestyleWorkspace());assert.equal(blank.arduinoR8Upgrade,undefined)
})
