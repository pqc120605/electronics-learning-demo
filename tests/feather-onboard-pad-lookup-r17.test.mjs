import assert from 'node:assert/strict'
import fs from 'node:fs'
import {createHash} from 'node:crypto'
import {test,after} from 'node:test'
import { lockedSources, needsResearch } from './support/locked-sources.mjs'
const proposal='docs/software/2026-12-01-feather-onboard-pad-lookup-r17-proposal.json',approval='1f461cc9636634ebb755f1ac8a5676f2ec8144621ada490367a599a407f2a7b0',bytes=p=>fs.readFileSync(p),sha=b=>createHash('sha256').update(b).digest('hex'),plan=JSON.parse(bytes(proposal))
let server
async function context(){if(!server){const {createServer}=await import('vite');server=await createServer({configFile:'vite.config.ts',envDir:false,cacheDir:'.tmp/r17-native-vite-cache',logLevel:'silent',server:{middlewareMode:true,hmr:false}})}return server}
after(async()=>{await server?.close()})

test('R17 exact approved proposal and14sources remain immutable, descriptive-only and variant-specific',()=>{
 assert.equal(sha(bytes(proposal)),approval);assert.equal(plan.sources.length,14)
 for(const s of lockedSources(plan.sources))assert.equal(sha(bytes(s.path)),s.sha256,s.path)
 assert.equal(plan.scope.cadDesignatorRecords,101);assert.equal(plan.scope.padRows,496)
 assert.equal(plan.scope.boardSchematicNetNameMatches,440);assert.equal(plan.scope.noNetInEitherSource,56)
 for(const field of ['newPhysicalPins','newMarkers','newWireEndpoints','newGeometry','newFirmwareOrSolver'])assert.equal(plan.scope[field],0)
 assert.deepEqual(plan.boards.map(b=>b.boardId),['adafruit-feather-esp32-s3-5323','adafruit-feather-esp32-s3-tft-5483'])
})

test('R17 generator derives one deterministic dataset with all101identities/496exact source rows and no hardware position fields',{skip:needsResearch(plan.sources.map(s=>s.path))},async()=>{
 const {deriveFeatherPadLookupR17}=await import('../scripts/generate-feather-onboard-pad-lookup-r17.mjs')
 const before=plan.sources.map(s=>sha(bytes(s.path))),first=deriveFeatherPadLookupR17({proposalBytes:bytes(proposal)}),second=deriveFeatherPadLookupR17({proposalBytes:bytes(proposal)})
 assert.equal(first.path,'src/data/featherOnboardPadLookupR17.json');assert.deepEqual(first.bytes,second.bytes)
 const data=JSON.parse(first.bytes);assert.equal(data.approvalSha256,approval);assert.equal(data.models.length,2)
 let pads=0,matched=0,unconnected=0
 for(const board of plan.boards){
  const model=data.models.find(m=>m.boardId===board.boardId);assert.equal(model.records.length,board.records)
  assert.equal(model.assetSha256,board.baseSha256);assert.equal(model.assetPath,board.baseAssetPath)
  for(const part of board.parts){
   const record=model.records.find(r=>r.featureId===part.featureId);assert.ok(record);assert.equal(record.reference,part.reference);assert.equal(record.package,part.package)
   assert.deepEqual(record.pads,part.pads)
   for(const row of record.pads){pads++;if(row.crosscheck==='exact-cad-schematic-net-name-match')matched++;else{unconnected++;assert.equal(row.net,null)}}
   for(const key of ['x','y','z','anchor','position','gpio','pinId','wireEndpoint'])assert.equal(Object.hasOwn(record,key),false)
  }
 }
 assert.equal(pads,496);assert.equal(matched,440);assert.equal(unconnected,56)
 assert.deepEqual(plan.sources.map(s=>sha(bytes(s.path))),before,'no source mutation')
})

test('R17 generator rejects changed approved configuration and changed primary/evidence sources',async()=>{
 const {deriveFeatherPadLookupR17}=await import('../scripts/generate-feather-onboard-pad-lookup-r17.mjs')
 assert.throws(()=>deriveFeatherPadLookupR17({proposalBytes:Buffer.from('{}')}),/approved|SHA|configuration/i)
 for(const target of [plan.sources[0].path,...plan.sources.filter(s=>/\.(?:brd|sch)$/.test(s.path)).map(s=>s.path)]){
  assert.throws(()=>deriveFeatherPadLookupR17({proposalBytes:bytes(proposal),readSource:p=>p===target?Buffer.concat([bytes(p),Buffer.from('changed')]):bytes(p)}),/source|SHA|hash/i,target)
 }
})

test('R17 adapter enriches every actual Feather source feature and preserves existing source objects and contact identities',async()=>{
 const v=await context(),r17=await v.ssrLoadModule('/src/lib/featherOnboardPadLookupR17.ts'),family=await v.ssrLoadModule('/src/data/adafruitBoardModels.ts')
 let records=0,pads=0
 for(const board of plan.boards){
  const base=family.adafruitBoardModels.find(m=>m.id===board.boardId),before=JSON.stringify(base),model=await r17.withFeatherOnboardPadLookupR17(base)
  assert.equal(JSON.stringify(base),before);assert.equal(model.pins,base.pins);assert.equal(model.hotspots,base.hotspots);assert.equal(model.scenes,base.scenes)
  assert.deepEqual(model.features.map(f=>f.id),base.features.map(f=>f.id))
  for(const expected of board.parts){
   const f=model.features.find(f=>f.id===expected.featureId),original=base.features.find(item=>item.id===expected.featureId),lookup=r17.getFeatherPadLookupR17(f,board.boardId)
   assert.ok(lookup);assert.deepEqual(lookup.pads,expected.pads);records++;pads+=lookup.pads.length
   assert.equal(f.cadFootprint,original.cadFootprint);assert.equal(f.name,original.name);assert.equal(f.connection,original.connection)
   assert.ok(Object.isFrozen(lookup)&&Object.isFrozen(lookup.pads))
   assert.equal(r17.getFeatherPadLookupR17(f,'adafruit-qtpy-esp32-c3-5405'),undefined)
   assert.equal(r17.getFeatherPadLookupR17({...f,designator:'other'},board.boardId),undefined)
  }
  assert.equal(await r17.withFeatherOnboardPadLookupR17(model),model,'idempotent enrichment')
 }
 assert.equal(records,101);assert.equal(pads,496)
})

test('R17 payload validation rejects tampering, target/package mismatch and partial or duplicate feature identities',async()=>{
 const v=await context(),r17=await v.ssrLoadModule('/src/lib/featherOnboardPadLookupR17.ts'),family=await v.ssrLoadModule('/src/data/adafruitBoardModels.ts'),data=JSON.parse(bytes('src/data/featherOnboardPadLookupR17.json')),base=family.adafruitBoardModels.find(m=>m.id===plan.boards[0].boardId)
 assert.equal(r17.featherPadLookupR17Approval,approval)
 assert.equal(r17.featherPadLookupR17DataSha256,sha(bytes('src/data/featherOnboardPadLookupR17.json')))
 await r17.validateFeatherPadLookupR17(data)
 for(const mutate of [d=>{d.approvalSha256='changed'},d=>{d.models[0].records[0].pads[0].net='fake'},d=>{d.models[0].records.pop()},d=>{d.models[0].records.push(d.models[0].records[0])}]){const changed=structuredClone(data);mutate(changed);await assert.rejects(r17.validateFeatherPadLookupR17(changed),/R17|hash|SHA|source/i)}
 await assert.rejects(r17.withFeatherOnboardPadLookupR17({...base,assetVersion:'wrong'}),/R17|asset|source/i)
 const first=plan.boards[0].parts[0]
 await assert.rejects(r17.withFeatherOnboardPadLookupR17({...base,features:base.features.map(f=>f.id===first.featureId?{...f,cadFootprint:{...f.cadFootprint,footprint:'wrong'}}:f)}),/R17|package|source/i)
 await assert.rejects(r17.withFeatherOnboardPadLookupR17({...base,features:base.features.filter(f=>f.id!==first.featureId)}),/R17|missing|source/i)
 const enriched=await r17.withFeatherOnboardPadLookupR17(base)
 const partial={...enriched,features:enriched.features.map(f=>f.id===first.featureId?base.features.find(original=>original.id===first.featureId):f)}
 await assert.rejects(r17.withFeatherOnboardPadLookupR17(partial),/R17|partial|source/i)
 const forged={...enriched,features:enriched.features.map(f=>f.id===first.featureId?{...f,sourcePadLookupR17:{...f.sourcePadLookupR17,pads:[{...f.sourcePadLookupR17.pads[0],net:'forged'}]}}:f)}
 await assert.rejects(r17.withFeatherOnboardPadLookupR17(forged),/R17|source|metadata/i)
})

test('R17 keeps the payload behind the two-board boundary and annotates lookup failure without removing board geometry',async()=>{
 const v=await context(),r17=await v.ssrLoadModule('/src/lib/featherOnboardPadLookupR17.ts'),family=await v.ssrLoadModule('/src/data/adafruitBoardModels.ts'),qt=family.adafruitBoardModels.find(m=>m.id==='adafruit-qtpy-esp32-c3-5405')
 let calls=0;assert.equal(await r17.withFeatherOnboardPadLookupR17(qt,async()=>{calls++;throw Error('must not load')}),qt);assert.equal(calls,0)
 assert.equal(r17.getFeatherPadLookupR17(qt.features[0],qt.id),undefined)
 const base=family.adafruitBoardModels.find(m=>m.id===plan.boards[0].boardId),failed=r17.withFeatherPadLookupFailureR17(base)
 assert.equal(failed.pins,base.pins);assert.equal(failed.scenes,base.scenes);assert.equal(failed.assetUrl,base.assetUrl)
 assert.ok(r17.getFeatherPadLookupFailureR17(failed.features.find(f=>f.designator==='U1'),base.id))
 assert.equal(r17.getFeatherPadLookupR17(failed.features.find(f=>f.designator==='U1'),base.id),undefined)
})

test('R17 catalog boundary returns all101lookup records while preserving the28board/1469contact registry',async()=>{
 const v=await context(),r17=await v.ssrLoadModule('/src/lib/featherOnboardPadLookupR17.ts'),catalog=await v.ssrLoadModule('/src/lib/boardCatalogModels.ts'),aux=await v.ssrLoadModule('/src/lib/boardAuxConnectors.ts'),baselinePath='.tmp/agent-checks/all-board-contact-selection-verified.json',previous=fs.existsSync(baselinePath)?JSON.parse(bytes(baselinePath)):undefined
 let contacts=0,records=0,pads=0
 assert.equal(catalog.boardCatalogModelIds.size,28)
 for(const id of catalog.boardCatalogModelIds){const model=await catalog.loadBoardCatalogModel(id),ids=[...model.pins,...aux.getAnchoredAuxPins(id,model.audit?.revision??'')].map(p=>p.id).sort(),reference=previous?.rows.find(r=>r.boardId===id).reference,old=reference&&fs.existsSync(reference)?JSON.parse(bytes(reference)):undefined;contacts+=ids.length;assert.equal(new Set(ids).size,ids.length);if(old)assert.deepEqual(ids,[...old.selected2D].sort());if(old)assert.deepEqual(ids,[...old.selected3D].sort())
  for(const f of model.features){const lookup=r17.getFeatherPadLookupR17(f,id);if(lookup){records++;pads+=lookup.pads.length}}
 }
 assert.equal(contacts,1469);assert.equal(records,101);assert.equal(pads,496)
})
