import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { createServer } from 'vite'
let server, api, circuits
const revision = 'mm-lesson-resistor-presets-r1'
const hash = 'c4a2aefd7e8c39641606edde13be9166a678ce1399d8ebc9e34f89028997151d'
const legacy = { schemaVersion: 1, title: 'Original', boardId: 'esp32-devkit', lessonIds: ['blink'], stationCount: 3, quantityOverrides: { resistor: 17 }, configurationLicense: 'private' }
before(async () => { server = await createServer({ configFile: 'vite.config.ts', logLevel: 'silent', server: { middlewareMode: true } }); api = await server.ssrLoadModule('/src/lib/classroomKit.ts'); circuits = await server.ssrLoadModule('/src/data/lessonCircuits.ts') })
after(async () => { await server?.close() })
test('fresh presets assign all sixteen approved omissions without changing topology or explicit values', () => {
 const proposal = JSON.parse(readFileSync('docs/software/2026-11-30-lesson-resistor-presets-r1-proposal.json', 'utf8'))
 assert.equal(createHash('sha256').update(readFileSync('docs/software/2026-11-30-lesson-resistor-presets-r1-proposal.json')).digest('hex'), hash)
 for (const item of proposal.assignments) assert.equal(circuits.circuitForLesson(item.lessonId).placed.find(p=>p.id===item.partId).value, '220 Ω')
 for (const item of proposal.unchangedExplicitValues) assert.equal(circuits.circuitForLesson(item.lessonId).placed.find(p=>p.id===item.partId).value, circuits.circuitForLessonLegacy(item.lessonId).placed.find(p=>p.id===item.partId).value)
 for (const id of new Set(proposal.assignments.map(p=>p.lessonId))) {
  const fresh=circuits.circuitForLesson(id), old=circuits.circuitForLessonLegacy(id)
  assert.deepEqual(fresh.wires, old.wires)
  assert.deepEqual(fresh.placed.map(({value,...part})=>part), old.placed.map(({value,...part})=>part))
 }
})
test('new LDR and all lessons produce distinct reusable nominal variants at three stations', () => {
 const plan={...api.createDefaultClassroomKitBundle(),lessonIds:['analog-ldr'],stationCount:3}
 assert.equal(plan.schemaVersion,3); assert.equal(plan.presetRevision,revision); assert.equal(plan.configurationSHA256,hash)
 const rows=api.getKitInventoryForBundle(plan)
 assert.deepEqual(rows.filter(r=>r.bomKey).map(r=>[r.value,r.quantity]).sort((a,b)=>a[0]-b[0]),[[220,3],[10000,3]])
 assert.equal(rows.some(r=>r.componentId==='resistor'),false)
 const all={...plan,lessonIds:['blink','button-led','ir-alert','ultrasonic-distance','analog-potentiometer','analog-ldr','source-led','buck-boost-concept','dc-motor-driver','mosfet-switch','seven-segment-counter']}
 assert.deepEqual(api.getKitInventoryForBundle(all).filter(r=>r.bomKey).map(r=>[r.value,r.quantity]).sort((a,b)=>a[0]-b[0]),[[220,21],[1000,3],[2000,3],[10000,3]])
})
test('legacy exports and family overrides stay frozen while copy adoption requires a choice even with one variant', () => {
 const original=JSON.stringify(legacy)
 assert.equal(api.getKitInventoryForBundle(legacy).find(r=>r.componentId==='resistor').quantity,17)
 const preview=api.previewClassroomKitUpgrade(legacy)
 assert.equal(preview.requiresOverrideChoice,true)
 assert.equal(preview.before.find(r=>r.componentId==='resistor').quantity,17)
 assert.equal(preview.after.find(r=>r.value===220).quantity,3)
 assert.throws(()=>api.createUpdatedClassroomKitCopy(legacy),/lựa chọn/i)
 const copy=api.createUpdatedClassroomKitCopy(legacy,{kind:'map',bomKey:'resistor:ohm:220'})
 assert.equal(copy.schemaVersion,3); assert.equal(copy.planRevision,1); assert.ok(copy.planId)
 assert.equal(api.getKitInventoryForBundle(copy).find(r=>r.value===220).quantity,17)
 assert.notEqual(api.createUpdatedClassroomKitCopy(legacy,{kind:'leave-old'}).planId,copy.planId)
 assert.equal(JSON.stringify(legacy),original)
 assert.equal(api.getKitInventoryForBundle(legacy).some(r=>r.value===220),false)
})
test('v2 copy preserves unrelated family and custom variant overrides', () => {
 const old={...legacy,schemaVersion:2,quantityOverrides:{resistor:17,led:20},variantOverrides:{'resistor:ohm:330':{value:330,unit:'ohm',package:'custom',quantity:9}}}
 const next=api.createUpdatedClassroomKitCopy(old,{kind:'leave-old'})
 assert.deepEqual(next.quantityOverrides,{led:20})
 assert.deepEqual(next.variantOverrides,old.variantOverrides)
 assert.equal(old.quantityOverrides.resistor,17)
})
test('v3 JSON CSV and share packs retain revision hash identity and reject unsupported revisions', () => {
 const plan={...api.createDefaultClassroomKitBundle(),lessonIds:['analog-ldr'],stationCount:3}
 for(const source of [api.serializeClassroomKitBundle(plan),api.serializeClassroomKitCsv(plan,api.getKitInventoryForBundle(plan)),api.serializeClassroomKitSharePack(plan)]) assert.deepEqual(api.parseClassroomKitImport(source),plan)
 for (const patch of [{presetRevision:'future'},{configurationSHA256:'0'.repeat(64)},{planId:''},{planRevision:0}]) assert.throws(()=>api.parseClassroomKitBundle(JSON.stringify({...plan,...patch})))
 const pack=JSON.parse(api.serializeClassroomKitSharePack(plan))
 assert.ok(pack.inventory.some(r=>r.value===220 && r.package==='unknown'))
 assert.match(pack.limitations.join(' '),/220|giáo dục/)
})

test('updated copy storage writes preserve exact originals across success and quota failure', () => {
 const original='  '+JSON.stringify(legacy)+'\n'
 const entries=new Map([[api.CLASSROOM_KIT_STORAGE_KEY,original]])
 const storage={getItem:k=>entries.get(k)??null,setItem:(k,v)=>{entries.set(k,v)}}
 const copy=api.createUpdatedClassroomKitCopy(legacy,{kind:'leave-old'})
 api.storeUpdatedClassroomKitCopy(storage,original,copy,original)
 assert.equal(JSON.parse(entries.get(api.CLASSROOM_KIT_ORIGINALS_KEY))[0],original)
 assert.equal(JSON.parse(entries.get(api.CLASSROOM_KIT_STORAGE_KEY)).planId,copy.planId)
 entries.set(api.CLASSROOM_KIT_STORAGE_KEY,original)
 const quota={...storage,setItem:(k,v)=>{if(k===api.CLASSROOM_KIT_STORAGE_KEY)throw new Error('QuotaExceededError'); entries.set(k,v)}}
 assert.throws(()=>api.storeUpdatedClassroomKitCopy(quota,original,copy,original),/Quota/)
 assert.equal(entries.get(api.CLASSROOM_KIT_STORAGE_KEY),original)
 assert.equal(JSON.parse(entries.get(api.CLASSROOM_KIT_ORIGINALS_KEY))[0],original)
 entries.delete(api.CLASSROOM_KIT_ORIGINALS_KEY)
 const backupQuota={...storage,setItem:()=>{throw new Error('backup quota')}}
 assert.throws(()=>api.storeUpdatedClassroomKitCopy(backupQuota,original,copy,original),/quota/)
 assert.equal(entries.get(api.CLASSROOM_KIT_STORAGE_KEY),original)
})

test('copy rejects malformed override decisions and a corrupt archive never overwrites the original', () => {
 for(const choice of [{},{kind:'discard'},{kind:'map',bomKey:'resistor:ohm:999'}]) assert.throws(()=>api.createUpdatedClassroomKitCopy(legacy,choice),/lựa chọn|preview/i)
 const original=JSON.stringify(legacy), entries=new Map([[api.CLASSROOM_KIT_STORAGE_KEY,original],[api.CLASSROOM_KIT_ORIGINALS_KEY,'not-json']])
 const storage={getItem:k=>entries.get(k)??null,setItem:(k,v)=>entries.set(k,v)}
 assert.throws(()=>api.storeUpdatedClassroomKitCopy(storage,original,api.createUpdatedClassroomKitCopy(legacy,{kind:'leave-old'}),original))
 assert.equal(entries.get(api.CLASSROOM_KIT_STORAGE_KEY),original)
 assert.equal(entries.get(api.CLASSROOM_KIT_ORIGINALS_KEY),'not-json')
})

test('legacy project import and v4 migration preserve missing/custom resistance code and endpoints', async () => {
 const project=await server.ssrLoadModule('/src/lib/projectBundle.ts')
 const storageApi=await server.ssrLoadModule('/src/lib/circuitStorageV5.ts')
 const oldCircuit=circuits.circuitForLessonLegacy('blink')
 const placed=[...oldCircuit.placed,{id:'custom-r',type:'resistor',x:30,y:30,value:'330 Ω'}]
 const workspace={schemaVersion:4,lesson:'blink',simBoard:'esp32-devkit',placed,wires:oldCircuit.wires,code:'// giữ bản nháp riêng\nvoid setup(){}\nvoid loop(){}'}
 const bundle={format:'mach-mo-project',version:1,exportedAt:'2026-11-30T00:00:00.000Z',workspace,lessonDrafts:{},branchSession:{},branchDrafts:{}}
 const imported=project.parseProjectBundle(JSON.stringify(bundle))
 assert.equal(imported.workspace.placed.find(p=>p.id==='res-1').value,undefined)
 assert.equal(imported.workspace.placed.find(p=>p.id==='custom-r').value,'330 Ω')
 assert.deepEqual(imported.workspace.wires,workspace.wires)
 assert.equal(imported.workspace.code,workspace.code)
 const raw=JSON.stringify(workspace), entries=new Map([['machmo-builder-session',raw]])
 const storage={getItem:k=>entries.get(k)??null,setItem:(k,v)=>entries.set(k,v)}
 const preview=storageApi.readWorkspace(storage)
 assert.equal(preview.status,'v4')
 const result=storageApi.acceptV4Migration(storage,preview.preview)
 assert.equal(result.status,'saved')
 assert.equal(entries.get('machmo-builder-session'),raw)
 const again=storageApi.readWorkspace(storage)
 assert.equal(again.status,'v5')
 assert.equal(again.value.circuit.parts.find(p=>p.id==='res-1').value,undefined)
 assert.equal(again.value.circuit.parts.find(p=>p.id==='custom-r').value.label,'330 Ω')
})

test('stale copy adoption refuses newer stored bytes instead of overwriting a second tab', () => {
 const loaded=JSON.stringify(legacy), newer=JSON.stringify({...legacy,quantityOverrides:{resistor:23}})
 const entries=new Map([[api.CLASSROOM_KIT_STORAGE_KEY,newer]])
 const storage={getItem:k=>entries.get(k)??null,setItem:(k,v)=>entries.set(k,v)}
 const copy=api.createUpdatedClassroomKitCopy(legacy,{kind:'leave-old'})
 assert.throws(()=>api.storeUpdatedClassroomKitCopy(storage,loaded,copy,loaded),error=>error instanceof api.ClassroomKitStorageConflict && error.currentSource===newer && error.expectedSource===loaded)
 assert.equal(entries.get(api.CLASSROOM_KIT_STORAGE_KEY),newer)
 assert.equal(entries.get(api.CLASSROOM_KIT_ORIGINALS_KEY),undefined)
})
test('autosave uses a captured base, preserves it on authorized replacement, and rejects stale edits without retry', () => {
 const loaded=JSON.stringify(legacy), newer=JSON.stringify({...legacy,quantityOverrides:{resistor:23}})
 const entries=new Map([[api.CLASSROOM_KIT_STORAGE_KEY,loaded]])
 const storage={getItem:k=>entries.get(k)??null,setItem:(k,v)=>entries.set(k,v)}
 const changed={...legacy,title:'Edited in tab A'}
 const saved=api.saveClassroomKitBundle(storage,changed,loaded,['imported raw source'])
 assert.equal(saved,entries.get(api.CLASSROOM_KIT_STORAGE_KEY))
 assert.deepEqual(JSON.parse(entries.get(api.CLASSROOM_KIT_ORIGINALS_KEY)),['imported raw source',loaded])
 entries.set(api.CLASSROOM_KIT_STORAGE_KEY,newer)
 for(let i=0;i<2;i++) assert.throws(()=>api.saveClassroomKitBundle(storage,{...changed,title:'Retry '+i},saved),error=>error instanceof api.ClassroomKitStorageConflict)
 assert.equal(entries.get(api.CLASSROOM_KIT_STORAGE_KEY),newer)
 assert.throws(()=>api.saveClassroomKitBundle(storage,changed,undefined),/base|nền|đọc/i)
})
test('new-plan first save and StrictMode repeat use the last successful persisted base', () => {
 const entries=new Map(), storage={getItem:k=>entries.get(k)??null,setItem:(k,v)=>entries.set(k,v)}
 const plan=api.createDefaultClassroomKitBundle()
 const first=api.saveClassroomKitBundle(storage,plan,null)
 assert.equal(api.saveClassroomKitBundle(storage,plan,first),first)
 const imported='  '+JSON.stringify(legacy)+'\n'
 const second=api.saveClassroomKitBundle(storage,legacy,first,[imported])
 assert.equal(entries.get(api.CLASSROOM_KIT_STORAGE_KEY),second)
 const copy=api.createUpdatedClassroomKitCopy(legacy,{kind:'leave-old'})
 api.storeUpdatedClassroomKitCopy(storage,imported,copy,second)
 assert.ok(JSON.parse(entries.get(api.CLASSROOM_KIT_ORIGINALS_KEY)).includes(imported))
})
test('a main-plan change during backup is caught again before committing the replacement', () => {
 const loaded=JSON.stringify(legacy), newer=JSON.stringify({...legacy,title:'Updated during backup'})
 const entries=new Map([[api.CLASSROOM_KIT_STORAGE_KEY,loaded]])
 const storage={getItem:k=>entries.get(k)??null,setItem:(k,v)=>{entries.set(k,v);if(k===api.CLASSROOM_KIT_ORIGINALS_KEY)entries.set(api.CLASSROOM_KIT_STORAGE_KEY,newer)}}
 assert.throws(()=>api.saveClassroomKitBundle(storage,{...legacy,title:'Tab A edit'},loaded),error=>error instanceof api.ClassroomKitStorageConflict)
 assert.equal(entries.get(api.CLASSROOM_KIT_STORAGE_KEY),newer)
})

test('an import with identical canonical plan bytes still preserves the distinct raw source', () => {
 const canonical=api.serializeClassroomKitBundle(legacy), raw=' '+canonical+'\n'
 const entries=new Map([[api.CLASSROOM_KIT_STORAGE_KEY,canonical]])
 const storage={getItem:k=>entries.get(k)??null,setItem:(k,v)=>entries.set(k,v)}
 api.saveClassroomKitBundle(storage,legacy,canonical,[raw])
 assert.ok(JSON.parse(entries.get(api.CLASSROOM_KIT_ORIGINALS_KEY)).includes(raw))
 assert.equal(entries.get(api.CLASSROOM_KIT_STORAGE_KEY),canonical)
})
