import assert from 'node:assert/strict'
import fs from 'node:fs'
import {createHash} from 'node:crypto'
import {test,after} from 'node:test'
import { lockedSources, needsResearch } from './support/locked-sources.mjs'
const path='docs/software/2026-12-01-qtpy-c3-onboard-pad-lookup-r18-proposal.json',bytes=p=>fs.readFileSync(p),sha=b=>createHash('sha256').update(b).digest('hex'),approval='a9f36d0c673b984f673677aed35e7160f84a517dd0c023fc2315ed3e6b75fe9d',config=JSON.parse(bytes(path))
let server
async function context(){if(!server){const {createServer}=await import('vite');server=await createServer({configFile:'vite.config.ts',envDir:false,cacheDir:'.tmp/r18-native-vite-cache',logLevel:'silent',server:{middlewareMode:true,hmr:false}})}return server}
after(async()=>{await server?.close()})

test('R18 catalog selected-board boundary enriches46records and preserves all1469contact IDs',async()=>{
 const v=await context(),api=await v.ssrLoadModule('/src/lib/qtPyOnboardPadLookupR18.ts'),catalog=await v.ssrLoadModule('/src/lib/boardCatalogModels.ts'),aux=await v.ssrLoadModule('/src/lib/boardAuxConnectors.ts'),baselinePath='.tmp/agent-checks/all-board-contact-selection-verified.json',previous=fs.existsSync(baselinePath)?JSON.parse(bytes(baselinePath)):undefined;let contacts=0,records=0
 for(const id of catalog.boardCatalogModelIds){const model=await catalog.loadBoardCatalogModel(id),ids=[...model.pins,...aux.getAnchoredAuxPins(id,model.audit?.revision??'')].map(p=>p.id).sort(),reference=previous?.rows.find(r=>r.boardId===id).reference,old=reference&&fs.existsSync(reference)?JSON.parse(bytes(reference)):undefined;contacts+=ids.length;if(old)assert.deepEqual(ids,[...old.selected2D].sort());if(old)assert.deepEqual(ids,[...old.selected3D].sort());for(const f of model.features)if(api.getQtPyPadLookupR18(f,id))records++}
 assert.equal(contacts,1469);assert.equal(records,46)
})

test('R18 actual model gains46authenticated lookups and11list-only rows without moving contacts or geometry',async()=>{
 const v=await context(),api=await v.ssrLoadModule('/src/lib/qtPyOnboardPadLookupR18.ts'),family=await v.ssrLoadModule('/src/data/adafruitBoardModels.ts'),base=family.adafruitBoardModels.find(m=>m.id===config.board.boardId),before=JSON.stringify(base),model=await api.withQtPyOnboardPadLookupR18(base)
 assert.equal(JSON.stringify(base),before);assert.equal(model.features.length,48)
 for(const field of ['pins','hotspots','scenes','signalFlows'])assert.equal(model[field],base[field],field)
 assert.deepEqual(base.features.map(f=>f.id).sort(),JSON.parse(bytes('src/data/qtPyOnboardPadLookupR18.json')).board.originalFeatureIds)
 let pads=0
 for(const record of config.board.parts){const f=model.features.find(f=>f.id===record.featureId),lookup=api.getQtPyPadLookupR18(f,base.id);assert.ok(lookup,record.reference);assert.deepEqual(lookup.pads,record.pads);pads+=lookup.pads.length;assert.ok(Object.isFrozen(lookup.pads))
  const original=base.features.find(o=>o.id===f.id)
  if(original){assert.equal(f.cadFootprint,original.cadFootprint);for(const key of ['name','connection','technicalRole','roleEvidence'])assert.equal(f[key],original[key],key)}
  else {assert.equal(f.cadFootprint.has3dBody,false);assert.equal(f.roleEvidence,'unverified');assert.equal(base.hotspots.some(h=>h.featureId===f.id),false);assert.equal(model.scenes.some(s=>s.hotspots.some(h=>h.featureId===f.id)),false)}
  assert.equal(api.getQtPyPadLookupR18(f,'esp32-devkit'),undefined)
  assert.equal(api.getQtPyPadLookupR18({...f,designator:'other'},base.id),undefined)
 }
 assert.equal(pads,164);assert.equal(await api.withQtPyOnboardPadLookupR18(model),model)
})

test('R18 exact dataset/variant/identity validation rejects stale partial and forged metadata; unrelated boards never load it',async()=>{
 const v=await context(),api=await v.ssrLoadModule('/src/lib/qtPyOnboardPadLookupR18.ts'),family=await v.ssrLoadModule('/src/data/adafruitBoardModels.ts'),base=family.adafruitBoardModels.find(m=>m.id===config.board.boardId),data=JSON.parse(bytes('src/data/qtPyOnboardPadLookupR18.json'))
 assert.equal(api.qtPyPadLookupR18DataSha256,sha(bytes('src/data/qtPyOnboardPadLookupR18.json')))
 for(const mutate of [d=>d.board.records.pop(),d=>{d.board.records[0].pads[0].net='fake'},d=>{d.approvalSha256='bad'}]){const changed=structuredClone(data);mutate(changed);await assert.rejects(api.validateQtPyPadLookupR18(changed),/R18|SHA|source/i)}
 await assert.rejects(api.withQtPyOnboardPadLookupR18({...base,assetVersion:'wrong'}),/R18|asset/i)
 await assert.rejects(api.withQtPyOnboardPadLookupR18({...base,features:[...base.features,base.features[0]]}),/R18|identity/i)
 await assert.rejects(api.withQtPyOnboardPadLookupR18({...base,features:base.features.slice(1)}),/R18|missing|identity/i)
 const enriched=await api.withQtPyOnboardPadLookupR18(base),first=enriched.features.find(f=>f.sourcePadLookupR18)
 const partial={...enriched,features:enriched.features.filter(f=>f.id!==first.id)}
 await assert.rejects(api.withQtPyOnboardPadLookupR18(partial),/R18|partial|missing|identity/i)
 const forged={...enriched,features:enriched.features.map(f=>f===first?{...f,sourcePadLookupR18:{...f.sourcePadLookupR18}}:f)}
 assert.equal(api.getQtPyPadLookupR18(forged.features.find(f=>f.id===first.id),base.id),undefined)
 await assert.rejects(api.withQtPyOnboardPadLookupR18(forged),/R18|partial|metadata/i)
 let calls=0;const other={...base,id:'other'};assert.equal(await api.withQtPyOnboardPadLookupR18(other,async()=>{calls++;throw Error('unrelated')}),other);assert.equal(calls,0)
 const failed=api.withQtPyPadLookupFailureR18(base);for(const field of ['pins','hotspots','scenes'])assert.equal(failed[field],base[field]);assert.ok(api.getQtPyPadLookupFailureR18(failed.features.find(f=>f.designator==='U1'),base.id));assert.equal(api.getQtPyPadLookupR18(failed.features[0],base.id),undefined)
})

test('R18 exact approved configuration and13sources remain locked, including raw and LF provenance',()=>{
 assert.equal(sha(bytes(path)),approval);assert.equal(config.sources.length,13)
 for(const source of lockedSources(config.sources))assert.equal(sha(bytes(source.path)),source.sha256,source.path)
 const p=config.board.cadByteProvenance;assert.equal(sha(bytes(p.path)),p.actualCheckoutByteSha256)
 assert.equal(sha(Buffer.from(bytes(p.path).toString('utf8').replace(/\r\n/g,'\n'))),p.inventoryRecordedLfTextSha256)
 for(const key of ['newPhysicalPins','newWireEndpoints','newMarkers','newGeometry','newGpioBindings','newFirmwareOrSolver'])assert.equal(config.scope[key],0)
})

test('R18 deterministic generator retains all46records/164exact rows,11list-only records and literal source layer distinctions',{skip:needsResearch(config.sources.map(s=>s.path))},async()=>{
 const {deriveQtPyPadLookupR18}=await import('../scripts/generate-qtpy-pad-lookup-r18.mjs'),before=config.sources.map(s=>sha(bytes(s.path))),a=deriveQtPyPadLookupR18(),b=deriveQtPyPadLookupR18()
 assert.equal(a.path,'src/data/qtPyOnboardPadLookupR18.json');assert.deepEqual(a.bytes,b.bytes)
 const d=JSON.parse(a.bytes);assert.equal(d.approvalSha256,approval);assert.equal(d.board.boardId,config.board.boardId);assert.equal(d.board.assetSha256,config.board.baseSha256)
 assert.equal(d.board.records.length,46);assert.equal(d.board.records.filter(r=>!r.existingFeature).length,11);assert.equal(new Set(d.board.records.map(r=>r.featureId)).size,46)
 let rows=0,matched=0,noNet=0
 for(const p of config.board.parts){const record=d.board.records.find(r=>r.reference===p.reference);assert.equal(record.featureId,p.featureId);assert.equal(record.package,p.package);assert.equal(record.valueLiteral,p.valueLiteral);assert.deepEqual(record.pads,p.pads);rows+=record.pads.length
  for(const pad of record.pads){if(pad.crosscheck==='exact-cad-schematic-net-name-match')matched++;else{noNet++;assert.equal(pad.net,null)}}
  for(const field of ['anchor','gpio','pinId','wireEndpoint','nodeNames'])assert.equal(Object.hasOwn(record,field),false)
 }
 assert.equal(rows,164);assert.equal(matched,144);assert.equal(noNet,20)
 const revision=d.board.records.find(r=>r.reference==='U$12');assert.deepEqual(revision.sourceLayers,['21']);assert.equal(revision.sourcePlacement.side,'back');assert.equal(revision.sourcePlacement.rotationLiteral,'MR0')
 for(const [ref,layer]of [['U$3','200'],['U$18','201']]){const row=d.board.records.find(r=>r.reference===ref);assert.deepEqual(row.sourceLayers,[layer]);assert.equal(row.pads.length,0);assert.match(row.recordClass,/documentation-drawing/)}
 assert.deepEqual(config.sources.map(s=>sha(bytes(s.path))),before)
})

test('R18 generator rejects changed approval or any pinned primary/research source',{skip:needsResearch(config.sources.map(s=>s.path))},async()=>{
 const {deriveQtPyPadLookupR18}=await import('../scripts/generate-qtpy-pad-lookup-r18.mjs')
 assert.throws(()=>deriveQtPyPadLookupR18({proposalBytes:Buffer.from('{}')}),/approved|configuration|SHA/i)
 for(const source of config.sources)assert.throws(()=>deriveQtPyPadLookupR18({readSource:p=>p===source.path?Buffer.concat([bytes(p),Buffer.from('changed')]):bytes(p)}),/source|SHA|hash/i,source.path)
})
