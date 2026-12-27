import assert from 'node:assert/strict'
import fs from 'node:fs'
import {createHash} from 'node:crypto'
import {test,after} from 'node:test'
import {readEsp32InspectionR19Source} from '../scripts/esp32InspectionR19DocumentationSource.mjs'
import { lockedSources, needsResearch } from './support/locked-sources.mjs'
const path='docs/software/2026-12-01-esp32-clone-individual-inspection-r19-1-proposal.json',bytes=p=>fs.readFileSync(p),sha=b=>createHash('sha256').update(b).digest('hex'),approval='cdc3f3227c716c40b7187f4c7d27ac5b1bcfd3d1acda57e00b52cb2f7252b7d5',config=JSON.parse(bytes(path))
let server
async function context(){if(!server){const {createServer}=await import('vite');server=await createServer({configFile:'vite.config.ts',envDir:false,cacheDir:'.tmp/r19-native-vite-cache',logLevel:'silent',server:{middlewareMode:true,hmr:false}})}return server}
after(async()=>{await server?.close()})

test('R19 catalog alias loads exact legacy model with all26source identities',async()=>{
 const v=await context(),api=await v.ssrLoadModule('/src/lib/esp32IndividualInspectionR19.ts'),catalog=await v.ssrLoadModule('/src/lib/boardCatalogModels.ts'),model=await catalog.loadBoardCatalogModel('esp32-devkit')
 assert.equal(model.id,'esp32-devkit-v1-30pin');assert.equal(model.features.filter(f=>api.getEsp32PadLookupR19(f,'esp32-devkit')).length,26)
})

test('R19 actual source model retains15IDs, adds16exact-body children and2list-only records,172PCBrows and30pins',async()=>{
 const v=await context(),api=await v.ssrLoadModule('/src/lib/esp32IndividualInspectionR19.ts'),{esp32DevkitModel:base}=await v.ssrLoadModule('/src/data/esp32DevkitModel.ts'),{parseBoardGlb}=await v.ssrLoadModule('/src/components/board/glbParser.ts'),before=JSON.stringify(base),model=await api.withEsp32IndividualInspectionR19(base)
 assert.equal(JSON.stringify(base),before);assert.equal(model.id,'esp32-devkit-v1-30pin');assert.equal(model.features.length,33);assert.equal(model.pins,base.pins);assert.equal(model.pins.length,30);assert.equal(model.signalFlows,base.signalFlows)
 assert.deepEqual(base.features.map(f=>f.id),JSON.parse(bytes('src/data/esp32IndividualInspectionR19.json')).board.originalFeatureIds)
 let rows=0
 for(const part of config.parts){const feature=model.features.find(f=>f.id===part.featureId),lookup=api.getEsp32PadLookupR19(feature,'esp32-devkit');assert.ok(lookup,part.reference);rows+=lookup.sourcePads.length;assert.deepEqual(lookup.sourcePads,part.sourcePads);assert.ok(Object.isFrozen(lookup.sourcePads));assert.equal(feature.cadFootprint.footprint,part.footprint);assert.equal(feature.cadFootprint.x,part.sourcePcbPlacement.xMm)
  if(part.recordMode==='enrich-existing-single-body-identity'){const original=base.features.find(f=>f.id===part.featureId);for(const key of ['name','plainDescription','connection','technicalRole','roleEvidence'])assert.equal(feature[key],original[key],key)}
  if(part.recordMode==='new-list-only-source-graphic'){assert.equal(feature.cadFootprint.has3dBody,false);assert.equal(model.hotspots.some(h=>h.featureId===part.featureId),false)}
  assert.equal(api.getEsp32PadLookupR19(feature,'seeed-xiao-esp32c3'),undefined)
 }
 assert.equal(rows,172)
 for(const scene of model.scenes){const original=base.scenes.find(s=>s.id===scene.id);assert.equal(scene.assetUrl,original.assetUrl);assert.equal(scene.assetVersion,original.assetVersion);for(const spot of original.hotspots)assert.ok(scene.hotspots.includes(spot),'original group hotspot object retained')
  const source=config.scenes.find(s=>s.sceneId===scene.id),buffer=bytes(source.path),parsed=parseBoardGlb(buffer.buffer.slice(buffer.byteOffset,buffer.byteOffset+buffer.byteLength))
  for(const body of source.bodies){const spot=scene.hotspots.find(h=>h.nodeNames.includes(body.nodeName));assert.equal(spot.featureId,config.parts.find(p=>p.reference===body.reference).featureId);const bounds=parsed.nodeBounds.filter(n=>n.nodeName===body.nodeName);assert.ok(bounds.length);for(let axis=0;axis<3;axis++){assert.ok(Math.abs(Math.min(...bounds.map(b=>b.min[axis]))*1000-body.boundsMm.min[axis])<1e-6);assert.ok(Math.abs(Math.max(...bounds.map(b=>b.max[axis]))*1000-body.boundsMm.max[axis])<1e-6)}}
 }
 for(const parent of ['board-passives','pin-headers','boot-reset-control'])assert.equal(model.features.find(f=>f.id===parent),base.features.find(f=>f.id===parent))
 assert.equal(await api.withEsp32IndividualInspectionR19(model),model)
})

test('R19 rejects changed source asset, missing parent/node, partial and forged metadata and wrong variants',async()=>{
 const v=await context(),api=await v.ssrLoadModule('/src/lib/esp32IndividualInspectionR19.ts'),{esp32DevkitModel:base}=await v.ssrLoadModule('/src/data/esp32DevkitModel.ts'),data=JSON.parse(bytes('src/data/esp32IndividualInspectionR19.json'))
 assert.equal(api.esp32InspectionR19DataSha256,sha(bytes('src/data/esp32IndividualInspectionR19.json')))
 for(const mutate of [d=>d.board.records.pop(),d=>{d.board.records[0].sourcePads[0].net='fake'},d=>{d.scenes[0].bodies[0].nodeName='fake'}]){const changed=structuredClone(data);mutate(changed);await assert.rejects(api.validateEsp32InspectionR19(changed),/R19|SHA/i)}
 await assert.rejects(api.withEsp32IndividualInspectionR19({...base,assetVersion:'wrong'}),/R19|asset/i)
 await assert.rejects(api.withEsp32IndividualInspectionR19({...base,features:base.features.filter(f=>f.id!=='board-passives')}),/R19|identity|parent/i)
 await assert.rejects(api.withEsp32IndividualInspectionR19({...base,scenes:base.scenes.map(s=>({...s,hotspots:s.hotspots.filter(h=>h.featureId!=='pin-headers')}))}),/R19|node|parent/i)
 const model=await api.withEsp32IndividualInspectionR19(base),child=model.features.find(f=>f.id==='esp32-r19-source-c1')
 await assert.rejects(api.withEsp32IndividualInspectionR19({...model,features:model.features.filter(f=>f!==child)}),/R19|partial|metadata/i)
 const forged={...child,sourcePadLookupR19:{...child.sourcePadLookupR19}};assert.equal(api.getEsp32PadLookupR19(forged,'esp32-devkit'),undefined)
 await assert.rejects(api.withEsp32IndividualInspectionR19({...model,features:model.features.map(f=>f===child?forged:f)}),/R19|partial|metadata/i)
 let calls=0;const other={...base,id:'esp32-devkit'};assert.equal(await api.withEsp32IndividualInspectionR19(other,async()=>{calls++;throw Error('wrong')}),other);assert.equal(calls,0)
 const failed=api.withEsp32InspectionFailureR19(base);assert.equal(failed.pins,base.pins);assert.equal(failed.scenes,base.scenes);assert.ok(api.getEsp32InspectionFailureR19(failed.features[0],'esp32-devkit'))
})

test('R19 child overlap removes only its own preserved parent, retaining unrelated and parent-only selections',async()=>{
 const api=await (await context()).ssrLoadModule('/src/lib/esp32IndividualInspectionR19.ts'),f=id=>({id})
 for(const [child,parent]of [['esp32-r19-source-c1','board-passives'],['esp32-r19-source-q1','boot-reset-control'],['esp32-r19-source-j2','pin-headers']]){
  const entries=[f(child),f(parent),f('unrelated'),f('wroom-module')];assert.deepEqual(api.prioritizeEsp32SourceChildrenR19(entries).map(f=>f.id),[child,'unrelated','wroom-module']);assert.deepEqual(api.prioritizeEsp32SourceChildrenR19([f(parent)]).map(f=>f.id),[parent])
 }
})

test('R19.1 exact approved13sources, two source scene hashes and no new electrical/contact state',()=>{
 assert.equal(sha(bytes(path)),approval);assert.equal(config.sources.length,13)
 for(const source of lockedSources(config.sources))assert.equal(sha(readEsp32InspectionR19Source(source.path)),source.sha256,source.path)
 for(const scene of config.scenes){assert.equal(sha(bytes(scene.path)),scene.sha256);assert.equal(scene.bodies.length,24)}
 for(const key of ['newPhysicalPins','newMarkersForSourcePads','newGeometry','newGpioAliases','newFirmwareOrSolver','newDraftFields'])assert.equal(config.scope[key],0)
 assert.equal(config.target.catalogId,'esp32-devkit');assert.equal(config.target.legacyModelId,'esp32-devkit-v1-30pin')
})

test('R19.1 deterministic generator preserves26records/172rows and exact source body bounds without new geometry',{skip:needsResearch(config.sources.map(s=>s.path))},async()=>{
 const {deriveEsp32InspectionR19}=await import('../scripts/generate-esp32-individual-inspection-r19.mjs'),before=config.sources.map(s=>sha(bytes(s.path))),a=deriveEsp32InspectionR19(),b=deriveEsp32InspectionR19()
 assert.equal(a.path,'src/data/esp32IndividualInspectionR19.json');assert.deepEqual(a.bytes,b.bytes)
 const d=JSON.parse(a.bytes);assert.equal(d.approvalSha256,approval);assert.equal(d.board.records.length,26);assert.deepEqual(d.scenes,config.scenes)
 assert.equal(d.board.originalFeatureIds.length,15);assert.equal(d.board.records.filter(r=>r.recordMode==='new-child-of-existing-group').length,16);assert.equal(d.board.records.filter(r=>r.recordMode==='enrich-existing-single-body-identity').length,8);assert.equal(d.board.records.filter(r=>r.recordMode==='new-list-only-source-graphic').length,2)
 let rows=0
 for(const p of config.parts){const record=d.board.records.find(r=>r.reference===p.reference);assert.equal(record.featureId,p.featureId);assert.equal(record.footprint,p.footprint);assert.equal(record.valueLiteral,p.valueLiteral);assert.deepEqual(record.sourcePads,p.sourcePads);assert.deepEqual(record.sourcePcbPlacement,p.sourcePcbPlacement);rows+=record.sourcePads.length
  assert.deepEqual(record.sourcePads.map(p=>p.sourceRow),record.sourcePads.map((_,i)=>i+1));for(const field of ['anchor','gpio','wireEndpoint','buffers','material'])assert.equal(Object.hasOwn(record,field),false)
 }
 assert.equal(rows,172)
 for(const [ref,number,count]of [['J1','6',6],['U1','39',22],['U2','2',2]])assert.equal(d.board.records.find(r=>r.reference===ref).sourcePads.filter(p=>p.number===number).length,count)
 assert.deepEqual(config.sources.map(s=>sha(bytes(s.path))),before)
})

test('R19.1 generator rejects changed approval and every pinned source, including common inspection/version files',async()=>{
 const {deriveEsp32InspectionR19}=await import('../scripts/generate-esp32-individual-inspection-r19.mjs')
 assert.throws(()=>deriveEsp32InspectionR19({proposalBytes:Buffer.from('{}')}),/approved|configuration|SHA/i)
 for(const source of config.sources)assert.throws(()=>deriveEsp32InspectionR19({readSource:p=>p===source.path?Buffer.concat([bytes(p),Buffer.from('changed')]):bytes(p)}),/source|SHA|hash/i,source.path)
})
