import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {before,after,test} from 'node:test'
import {createServer} from 'vite'

let server,load,base,inspect,enrich
const evidence=JSON.parse(readFileSync('docs/research/2026-11-30-pico-r3-onboard-identity-evidence.json'))
const sha=path=>createHash('sha256').update(readFileSync(path)).digest('hex')
before(async()=>{
 server=await createServer({configFile:'vite.config.ts',envDir:false,logLevel:'silent',server:{middlewareMode:true}})
 load=(await server.ssrLoadModule('/src/lib/boardCatalogModels.ts')).loadBoardCatalogModel
 base=(await server.ssrLoadModule('/src/data/raspberryPiBoardModels.ts')).raspberryPiBoardModels
 inspect=await server.ssrLoadModule('/src/lib/boardInspection.ts')
 enrich=(await server.ssrLoadModule('/src/lib/picoR3InspectionIdentity.ts')).withPicoR3InspectionIdentity
})
after(async()=>{await server?.close()})

test('Pico R3 existing source bodies expose their BOM identities and source-backed roles',async()=>{
 // Verify the original identity decorator before separately approved R15/R16 layers.
 const model=enrich(base.find(m=>m.id==='raspberry-pi-pico'))
 for(const identity of evidence.identities){
  const feature=model.features.find(f=>f.id===identity.existingFeatureId)
  assert.ok(feature,identity.reference)
  assert.equal(feature.roleEvidence,'source-backed',identity.reference+' still lacks its verified source identity')
  assert.ok(feature.designator.split('/').includes(identity.reference))
  assert.ok(feature.name.includes(identity.mpn),feature.name)
  assert.match(feature.connection,/BOM.*R3.*R3a/)
  assert.match(feature.safetyNote,/chưa.*(board thật|lắp thực tế)/i)
  assert.match(feature.safetyNote,/không.*(mô phỏng|firmware)/i)
  assert.ok(inspect.boardFeatureDescription(feature).includes(identity.mpn))
  assert.equal(inspect.boardFeatureAtNode(model,identity.nodeName)?.id,feature.id)
 }
 const murata=model.features.find(f=>f.id==='component-pico-murata')
 assert.equal(murata.designator,'C1/C2')
 assert.match(murata.plainDescription,/hai tụ.*chung một nhóm/i)
 assert.match(murata.technicalRole,/47.*µF.*6,3.*V/)
 assert.match(model.features.find(f=>f.designator==='Q1').technicalRole,/rò.*ADC3/i)
 assert.match(model.features.find(f=>f.designator==='U3').technicalRole,/16 Mbit.*2 MiB/)
})

test('inspection correction never changes source geometry, contact identities, draft contracts or source manifests',async()=>{
 const original=base.find(m=>m.id==='raspberry-pi-pico'),before=JSON.stringify(original)
 const model=enrich(original)
 assert.equal(JSON.stringify(original),before,'source manifests are shared and must not be mutated')
 assert.equal(model.assetUrl,original.assetUrl)
 assert.equal(model.assetVersion,original.assetVersion)
 const originalFeatures=model.features.filter(f=>!f.id.startsWith('pico-r3-passive-'))
 assert.deepEqual(originalFeatures.map(f=>f.id),original.features.map(f=>f.id))
 assert.deepEqual(model.hotspots.filter(h=>!h.featureId.startsWith('pico-r3-passive-')),original.hotspots)
 assert.deepEqual(model.scenes.map(s=>({...s,hotspots:s.hotspots.filter(h=>!h.featureId.startsWith('pico-r3-passive-'))})),original.scenes)
 assert.deepEqual(model.signalFlows,original.signalFlows)
 assert.deepEqual(originalFeatures.map(f=>f.cadFootprint),original.features.map(f=>f.cadFootprint),'no new pad/net binding')
 const first=await load(original.id),second=await load(original.id)
 assert.deepEqual(first,second,'no duplicate provenance on repeated catalog load')
 for(const s of evidence.sources)assert.equal(sha(s.path),s.sha256,s.path)
 assert.deepEqual(model.pins, original.pins, 'R3 passive inspection leaves every catalog pin unchanged')
})

test('Pico R3 provenance and source discrepancies remain visible without leaking identities to W or Pico 2',async()=>{
 const model=await load('raspberry-pi-pico')
 const refs=model.audit.sourceRefs
 assert.ok(refs.some(r=>r.path?.endsWith('BOM-R3-PUBLIC.xlsx')&&r.sha256))
 assert.ok(refs.some(r=>r.path?.endsWith('R3-PUBLIC-SCHEMATIC.pdf')&&r.sha256))
 assert.ok(refs.some(r=>r.path?.endsWith('pico-r3-onboard-identity-evidence.json')&&r.sha256))
 assert.match(model.features.find(f=>f.designator==='D1').safetyNote,/4,2.*3,6/)
 assert.match(model.features.find(f=>f.designator==='U2').safetyNote,/0,8.*0,75/)
 for(const id of ['raspberry-pi-pico-w','raspberry-pi-pico-2','raspberry-pi-pico-2-h']){
  const other=await load(id),source=base.find(m=>m.id===id)
  assert.deepEqual(other.features,source.features,id+' must not inherit a different BOM')
 }
})

test('changed asset or source grouping fails closed and repeated enrichment stays idempotent',()=>{
 const source=base.find(m=>m.id==='raspberry-pi-pico')
 for(const changed of [
  {...source,assetVersion:'different-source'},
  {...source,assetUrl:'/models/raspberry-pi-pico-w.glb'},
  {...source,features:source.features.filter(f=>f.id!=='component-pico-richtek')},
  {...source,scenes:source.scenes.map(scene=>({...scene,hotspots:scene.hotspots.map(h=>h.featureId==='component-pico-richtek'?{...h,nodeNames:['PICO_WINBOND']}:h)}))},
 ])assert.equal(enrich(changed),changed)
 const result=enrich(source)
 assert.deepEqual(enrich(result),result)
 assert.equal(result.pins,source.pins)
 assert.equal(result.scenes,source.scenes)
 assert.equal(result.hotspots,source.hotspots)
})
