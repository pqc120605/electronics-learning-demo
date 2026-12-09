import assert from 'node:assert/strict'
import {test,before,after} from 'node:test'
import {createServer} from 'vite'
let s,fs,pins,r11,upgrade,share
before(async()=>{
 s=await createServer({configFile:'vite.config.ts',envDir:false,logLevel:'silent',server:{middlewareMode:true}})
 ;[fs,pins,r11,upgrade,share]=await Promise.all(['/src/lib/freestyle/freestyleCircuit.ts','/src/lib/boardCircuitPins.ts','/src/lib/unoAnnularContactsR11.ts','/src/lib/freestyle/arduinoR11Upgrade.ts','/src/lib/freestyle/freestyleShare.ts'].map(p=>s.ssrLoadModule(p)))
})
after(async()=>{await s?.close()})
const legacy=id=>{const w=fs.defaultFreestyleWorkspace(id);for(const p of w.doc.parts)if(p.boardProfile){delete p.boardProfile.annularContactsRevision;delete p.boardProfile.annularContactsSha256}return w}
function storage(raw){const data=new Map([[fs.FREESTYLE_STORAGE_KEY,raw]]);return{data,get length(){return data.size},key:i=>[...data.keys()][i]??null,getItem:k=>data.get(k)??null,setItem(k,v){data.set(k,v)},removeItem:k=>data.delete(k)}}
test('freshR11 is explicit while old unmarked/imported/future boards retain their original scope',()=>{
 for(const id of ['arduino-uno-r3']){
  const fresh=fs.defaultFreestyleWorkspace(id),profile=fresh.doc.parts.find(p=>p.type==='board').boardProfile
  assert.equal(r11.hasR11Contacts(profile),true)
  assert.ok(fs.parseFreestyleWorkspace(JSON.stringify(fresh)))
  const old=legacy(id),raw=JSON.stringify(old,null,2),parsed=fs.parseFreestyleWorkspace(raw)
  assert.ok(parsed);assert.equal(r11.hasR11Contacts(parsed.doc.parts.find(p=>p.type==='board').boardProfile),false)
  for(const mutate of [p=>p.annularContactsRevision='future',p=>delete p.annularContactsSha256]){const bad=structuredClone(fresh);mutate(bad.doc.parts.find(p=>p.type==='board').boardProfile);assert.equal(fs.parseFreestyleWorkspace(JSON.stringify(bad)),null)}
 }
})
test('review/adoption preserves exact raw, code, IDs, source joins and requires explicit confirmation',()=>{
 for(const id of ['arduino-uno-r3']){
  const old=legacy(id),raw=JSON.stringify(old,null,2),result=upgrade.previewArduinoR11Upgrade(old,raw),copy=result.workspace
  assert.ok(copy,result.error);assert.equal(JSON.stringify(old,null,2),raw)
  assert.equal(copy.arduinoR11Upgrade.originalRaw,raw);assert.equal(copy.arduinoR11Upgrade.state,'review')
  assert.deepEqual(copy.doc.wires,old.doc.wires);assert.equal(copy.code,old.code);assert.deepEqual(copy.pinMap,old.pinMap)
  assert.notEqual(copy.identity.id,old.identity?.id)
  assert.ok(upgrade.arduinoR11WorkspaceIssue(copy))
  assert.ok(upgrade.adoptArduinoR11Upgrade(copy,false).error)
  const adopted=upgrade.adoptArduinoR11Upgrade(copy,true)
  assert.ok(adopted.workspace,adopted.error);assert.equal(upgrade.arduinoR11WorkspaceIssue(adopted.workspace),undefined)
  assert.equal(upgrade.arduinoR11ContactReview(copy).length,r11.unoR11.contacts.length)
  const moved=structuredClone(old);moved.code+='\n//edited';assert.ok(upgrade.previewArduinoR11Upgrade(moved,raw).error)
 }
})
test('CAS/quota preserve both generations and never overwrite a different tab',()=>{
 const old=legacy('arduino-uno-r3'),raw=JSON.stringify(old),copy=upgrade.previewArduinoR11Upgrade(old,raw).workspace,key=fs.FREESTYLE_STORAGE_KEY
 const stale=storage('other-tab');assert.ok(upgrade.persistArduinoR11Adoption(stale,key,raw,copy,true).error);assert.equal(stale.getItem(key),'other-tab')
 const full=storage(raw);full.setItem=()=>{throw Error('quota')};assert.ok(upgrade.persistArduinoR11Adoption(full,key,raw,copy,true).error);assert.equal(full.getItem(key),raw);assert.equal(copy.arduinoR11Upgrade.originalRaw,raw)
 const ok=storage(raw),result=upgrade.persistArduinoR11Adoption(ok,key,raw,copy,true)
 assert.ok(result.workspace,result.error);assert.equal(ok.getItem(result.archiveKey),raw);assert.equal(ok.getItem(key),result.raw)
 assert.equal(upgrade.preserveArduinoR11ReviewOriginal(ok,copy),true)
})
test('project/share/reload keeps the marker and raw recovery; nested/forged review cannot execute',async()=>{
 const old=legacy('arduino-uno-r3'),raw=JSON.stringify(old,null,2),copy=upgrade.previewArduinoR11Upgrade(old,raw).workspace
 const portable=share.portableWorkspace(copy)
 const parsed=fs.parseFreestyleWorkspace(JSON.stringify(portable));assert.ok(parsed);assert.equal(parsed.arduinoR11Upgrade.originalRaw,raw)
 assert.equal(r11.hasR11Contacts(parsed.doc.parts.find(p=>p.type==='board').boardProfile),true)
 const encoded=await share.encodeFreestyleShare(copy),decoded=await share.readFreestyleShare(encoded)
 assert.equal(decoded.arduinoR11Upgrade.originalRaw,raw)
 for(const mutate of [w=>w.arduinoR11Upgrade.approvalSha256='0'.repeat(64),w=>w.arduinoR11Upgrade.originalRaw=JSON.stringify(copy),w=>w.arduinoR11Upgrade.state='adopted']){const bad=structuredClone(copy);mutate(bad);assert.equal(fs.parseFreestyleWorkspace(JSON.stringify(bad)),null)}
 const blank=fs.applyFreestyleWorkspaceUpdate(copy,fs.blankFreestyleWorkspace());assert.equal(blank.arduinoR11Upgrade,undefined)
})

test('R11 preserves an adopted R8 recovery chain and refuses unreviewed or missing R8 parent',async()=>{
 const old=legacy('arduino-uno-r3'),bare=structuredClone(old),profile=bare.doc.parts.find(p=>p.type==='board').boardProfile
 delete profile.sourceContactsRevision;delete profile.sourceContactsSha256
 const raw=JSON.stringify(bare),r8Upgrade=await s.ssrLoadModule('/src/lib/freestyle/arduinoR8Upgrade.ts'),r8Review=r8Upgrade.previewArduinoR8Upgrade(bare,raw).workspace
 assert.ok(r8Review);assert.ok(upgrade.previewArduinoR11Upgrade(r8Review,JSON.stringify(r8Review)).error)
 assert.ok(upgrade.previewArduinoR11Upgrade(bare,raw).error)
 const r8Adopted=r8Upgrade.adoptArduinoR8Upgrade(r8Review,true).workspace,r8Raw=JSON.stringify(r8Adopted,null,2),r11Review=upgrade.previewArduinoR11Upgrade(r8Adopted,r8Raw).workspace
 assert.ok(r11Review);assert.deepEqual(r11Review.arduinoR8Upgrade,r8Adopted.arduinoR8Upgrade);assert.equal(r11Review.arduinoR11Upgrade.originalRaw,r8Raw)
 assert.ok(fs.parseFreestyleWorkspace(JSON.stringify(r11Review)))
 const altered=structuredClone(r11Review);altered.arduinoR8Upgrade.originalRaw+=' ';assert.equal(fs.parseFreestyleWorkspace(JSON.stringify(altered)),null)
 const blocked=storage(r8Raw);blocked.getItem=()=>{throw Error('blocked')};assert.ok(upgrade.persistArduinoR11Adoption(blocked,fs.FREESTYLE_STORAGE_KEY,r8Raw,r11Review,true).error);assert.equal(blocked.data.get(fs.FREESTYLE_STORAGE_KEY),r8Raw)
})
