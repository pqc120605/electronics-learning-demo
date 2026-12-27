import assert from 'node:assert/strict'
import {readFileSync,existsSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {before,after,test} from 'node:test'
import {createServer} from 'vite'
import path from 'node:path'
import { lockedSources } from './support/locked-sources.mjs'
let server,baseline
before(async()=>{
 const archivedId=path.resolve('src/lib/__r14_legacy_baseline.ts').replaceAll('\\','/')
 server=await createServer({configFile:'vite.config.ts',envDir:false,logLevel:'silent',server:{middlewareMode:true,hmr:false,watch:null},plugins:[{name:'r14-historical-baseline',enforce:'pre',resolveId(id){if(id.endsWith('/src/lib/__r14_legacy_baseline.ts'))return archivedId},load(id){if(id===archivedId)return readFileSync('docs/software/evidence/2026-12-02-board-circuit-pins-r14-baseline.ts.txt','utf8')}}]})
 const catalog=await server.ssrLoadModule('/src/lib/boardCatalogModels.ts'),{indexBoardHeaderPins}=await server.ssrLoadModule('/src/lib/boardHeaderPins.ts'),{withA2DebugFunctions}=await server.ssrLoadModule('/src/lib/boardAuxConnectors.ts'),{boards}=await server.ssrLoadModule('/src/data/boards.ts'),{esp32DevkitModel}=await server.ssrLoadModule('/src/data/esp32DevkitModel.ts')
 const models=[]
 for(const id of catalog.boardCatalogModelIds){const family=catalog.boardCatalogModelFamilies.find(f=>f.ids.includes(id)),raw=id==='esp32-devkit'?esp32DevkitModel:(await family.load()).find(m=>m.id===id),revision=boards.find(b=>b.id===id)?.revision??raw.audit?.revision??'Phiên bản chưa xác định';models.push({id,model:{...raw,pins:withA2DebugFunctions(id,indexBoardHeaderPins(raw,revision))}})}
 const {benchBoardProfiles}=await server.ssrLoadModule('/src/lib/boardCircuitPins.ts');baseline={models,benchProfiles:JSON.parse(JSON.stringify(benchBoardProfiles))}
})
after(async()=>{await server?.close()})
const proposalPath='docs/software/2026-12-01-named-pin-inspection-roles-r14-1-proposal.json'
const proposal=JSON.parse(readFileSync(proposalPath))
const sha=p=>createHash('sha256').update(readFileSync(p)).digest('hex')
async function adapter(){assert.ok(existsSync('src/lib/namedPinInspectionR14.ts'),'R14.1 approved descriptive overlay is missing');return server.ssrLoadModule('/src/lib/namedPinInspectionR14.ts')}
const clone=value=>structuredClone(value)
test('exact R14.1 historical inputs remain locked; approved R21 shared-source extension is recorded separately',()=>{
 assert.equal(sha(proposalPath),'d830006055fff61587e7cec6033777f428efff84f8d5b4ea5fd736cb0ab0c573')
 const extension=JSON.parse(readFileSync('docs/software/2026-12-02-j5-r21-shared-registry-extension.json'))
 assert.equal(extension.approval.sha256,'67dd2fbde5d67e4a81351cc724712caea0981157acec81bf614f6aab57b2c83c');assert.equal(sha(extension.approval.path),extension.approval.sha256)
 for(const s of lockedSources(proposal.sources))assert.equal(sha(s.path===extension.baseline.originalPath?extension.baseline.archivePath:s.path),s.sha256,s.path)
 // The R21 record pins the registry bytes of its approval date; the next test guards today's behaviour.
 assert.equal(extension.extension.path,extension.baseline.originalPath)
})
test('current shared registry retains historical default and old scoped profile behaviour across all boards',async()=>{
 const old=await server.ssrLoadModule('/src/lib/__r14_legacy_baseline.ts'),now=await server.ssrLoadModule('/src/lib/boardCircuitPins.ts'),scopes=[undefined,{},(await server.ssrLoadModule('/src/lib/xiaoC3PinRevision.ts')).r5Mapping,(await server.ssrLoadModule('/src/lib/arduinoFlatContactsR8.ts')).r8ContactScope,{...(await server.ssrLoadModule('/src/lib/arduinoFlatContactsR8.ts')).r8ContactScope,...(await server.ssrLoadModule('/src/lib/unoAnnularContactsR11.ts')).r11ContactScope}]
 assert.deepEqual(now.benchBoardProfiles,old.benchBoardProfiles)
 for(const board of old.benchBoardProfiles)for(const scope of scopes)assert.deepEqual(now.getBenchBoardProfile(board.id,scope),old.getBenchBoardProfile(board.id,scope),board.id)
})
test('all21 exact contacts gain approved descriptions and display roles without changing source identity or input objects',async()=>{
 const {withNamedPinInspectionR14}=await adapter();let contacts=0
 for(const {id,model} of baseline.models){const before=JSON.stringify(model),out=withNamedPinInspectionR14(model),changes=proposal.assignments.filter(a=>a.boardId===id)
  assert.equal(JSON.stringify(model),before,'no input mutation '+id)
  if(!changes.length){assert.equal(out,model,id);continue}
  assert.deepEqual(Object.keys(out),Object.keys(model));assert.equal(out.pins.length,model.pins.length)
  for(const key of Object.keys(model).filter(k=>k!=='pins'))assert.deepEqual(out[key],model[key],id+'/'+key)
  for(const pin of model.pins){const changed=changes.find(a=>a.pinId===pin.id),next=out.pins.find(p=>p.id===pin.id)
   if(!changed){assert.equal(next,pin,id+'/'+pin.id);continue}
   assert.equal(next.catalog.role,changed.newInspectionRole)
   assert.ok(next.technicalRole.includes(changed.roleExplanation));assert.ok(next.technicalRole.startsWith(pin.technicalRole))
   assert.deepEqual(next.catalog,{...pin.catalog,role:changed.newInspectionRole})
   for(const key of Object.keys(pin).filter(k=>!['technicalRole','functions','catalog'].includes(k)))assert.deepEqual(next[key],pin[key],id+'/'+pin.id+'/'+key)
   assert.deepEqual(next.functions.slice(0,pin.functions.length),pin.functions);contacts++
  }
  assert.deepEqual(withNamedPinInspectionR14(out),out,'idempotent '+id)
 }
 assert.equal(contacts,21)
})
test('unexpected board revision, pin identity, duplicate, missing, NC/reserved or GPIO never gains an overlay',async()=>{
 const {withNamedPinInspectionR14}=await adapter(),base=baseline.models.find(m=>m.id==='arduino-nano-classic').model,target=proposal.assignments.find(a=>a.boardId===base.id)
 const alterations=[m=>m.id='another-board',m=>m.audit.revision+=' changed',m=>m.pins.push(clone(m.pins.find(p=>p.id===target.pinId))),m=>m.pins=m.pins.filter(p=>p.id!==target.pinId)]
 for(const [key,value] of [['label','OTHER'],['headerReference','J999'],['padNumber','99'],['netName','OTHER'],['gpio',99],['anchor',[0,0,0]],['inspectionOnly',true]])alterations.push(m=>m.pins.find(p=>p.id===target.pinId)[key]=value)
 for(const status of ['nc','reserved','unresolved'])alterations.push(m=>m.pins.find(p=>p.id===target.pinId).catalog.status=status)
 alterations.push(m=>m.pins.find(p=>p.id===target.pinId).catalog.role='power')
 for(const alter of alterations){const model=clone(base);alter(model);const before=JSON.stringify(model),out=withNamedPinInspectionR14(model);assert.deepEqual(out.pins,model.pins);assert.equal(JSON.stringify(model),before);if(model.id===base.id)assert.match(out.pinoutEvidence.summary,/R14\.1.*không khớp/)}
})
test('partial or forged already-applied descriptions cannot suppress source mismatch checks',async()=>{
 const {withNamedPinInspectionR14}=await adapter(),base=clone(baseline.models.find(m=>m.id==='raspberry-pi-pico').model)
 const out=withNamedPinInspectionR14(base);out.pins.find(p=>p.id==='j0-35').netName='VDD';const next=withNamedPinInspectionR14(out)
 assert.deepEqual(next.pins,out.pins);assert.match(next.pinoutEvidence.summary,/không khớp/)
})
test('catalog integration enriches all8 boards while original stored bench electrical profiles are byte-equivalent',async()=>{
 const {loadBoardCatalogModel}=await server.ssrLoadModule('/src/lib/boardCatalogModels.ts'),{benchBoardProfiles}=await server.ssrLoadModule('/src/lib/boardCircuitPins.ts');let count=0
 assert.deepEqual(JSON.parse(JSON.stringify(benchBoardProfiles)),baseline.benchProfiles)
 for(const a of proposal.assignments){const m=await loadBoardCatalogModel(a.boardId),pin=m.pins.find(p=>p.id===a.pinId);assert.equal(pin.catalog.role,a.newInspectionRole);assert.ok(pin.technicalRole.includes(a.roleExplanation));count++}
 assert.equal(count,21)
})
