import assert from 'node:assert/strict'
import {readFileSync,existsSync} from 'node:fs'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {registerHooks} from 'node:module'
import {transpileModule,ModuleKind,ScriptTarget,JsxEmit} from 'typescript'
import {createHash} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import {test,after} from 'node:test'
// Load actual local TS modules without Vite's transport or reading .env.
const root=fileURLToPath(new URL('../',import.meta.url)),savedFetch=globalThis.fetch
const hooks=registerHooks({
 resolve(specifier,context,next){
  if((specifier.startsWith('.')||specifier.startsWith('/'))&&context.parentURL?.startsWith('file:')){
   const url=new URL(specifier,context.parentURL),path=fileURLToPath(url)
   if(path.startsWith(root)&&!/[.](?:ts|tsx|js|mjs|json)$/.test(path))for(const ext of ['.ts','.tsx','.json'])if(existsSync(path+ext))return {url:pathToFileURL(path+ext).href,shortCircuit:true}
  }
  return next(specifier,context)
 },
 load(url,context,next){
  if(url.startsWith('file:')){
   const path=fileURLToPath(url)
   if(path.startsWith(root)&&/\.(?:ts|tsx|json)$/.test(path)){
    const text=readFileSync(path,'utf8')
    return {format:'module',source:path.endsWith('.json')?'export default JSON.parse('+JSON.stringify(text)+');':transpileModule(text,{compilerOptions:{module:ModuleKind.ESNext,target:ScriptTarget.ES2022,jsx:JsxEmit.ReactJSX},fileName:path}).outputText,shortCircuit:true}
   }
  }
  return next(url,context)
 }
})
after(()=>{globalThis.fetch=savedFetch;hooks.deregister()})
const {loadBoardGeometry}=await import('../src/components/board/loadBoardGeometry.ts')
const {parseBoardGlb}=await import('../src/components/board/glbParser.ts')
const assets=[
 {id:'adafruit-feather-esp32-s3-5323',sha256:'b655f774699e598c7f9102ecb8832b73eb503a0ea5ed0b6e118ac1f9102dda36',refs:['X1','CONN1','U1']},
 {id:'adafruit-feather-esp32-s3-tft-5483',sha256:'f4136a50fb5621bbc5546fbc1c32adaf65f6de24acb23dea68db6b461200184b',refs:['X1','CONN1','U6']},
]
const data=asset=>readFileSync(new URL('../public/models/'+asset.id+'.glb',import.meta.url))
const hash=bytes=>createHash('sha256').update(bytes).digest('hex')
for(const asset of assets)test(asset.id+' public geometry loading identifies its three exact existing source bodies',async()=>{
 const bytes=data(asset);assert.equal(hash(bytes),asset.sha256)
 globalThis.fetch=async()=>new Response(bytes,{status:200})
 const geometry=await loadBoardGeometry('/models/'+asset.id+'.glb')
 for(const ref of asset.refs){
  const name='CAD_PART_'+ref
  assert.ok(geometry.nodeBounds.some(node=>node.nodeName===name),asset.id+':'+name)
  assert.ok(geometry.batches.some(batch=>batch.nodeName===name),asset.id+':'+name+' must be a pickable draw batch')
 }
 assert.ok(geometry.nodeBounds.some(node=>node.nodeName==='CAD_GEOMETRY_UNIDENTIFIED'),'Unmatched geometry remains honestly identified as a group')
})
test('changed Feather bytes keep source geometry visible and refuse both layers of fine ownership',async()=>{
 const asset=assets[0],bytes=Buffer.from(data(asset)),length=bytes.readUInt32LE(12),text=bytes.subarray(20,20+length).toString('utf8'),match=/"generator"\s*:\s*"([^"]+)"/.exec(text)
 assert.ok(match,'Source fixture must contain ignored generator metadata')
 const at=20+Buffer.byteLength(text.slice(0,match.index+match[0].indexOf(match[1])),'utf8');bytes[at]=bytes[at]===88?89:88
 assert.notEqual(hash(bytes),asset.sha256)
 // This is a valid GLB with identical geometry; only its provenance bytes differ.
 const original=parseBoardGlb(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength))
 const {inspectionDisplayGeometry,hasVerifiedSourceInspection}=await import('../src/lib/sourcePrimitiveInspection.ts')
 globalThis.fetch=async()=>new Response(bytes,{status:200})
 const fallback=await loadBoardGeometry('/models/'+asset.id+'.glb')
 assert.deepEqual(fallback,original)
 assert.equal(inspectionDisplayGeometry(fallback),fallback)
 assert.equal(hasVerifiedSourceInspection(fallback),false)
 assert.ok(fallback.batches.some(batch=>batch.nodeName==='CAD_GEOMETRY_UNIDENTIFIED'))
 assert.ok(!fallback.batches.some(batch=>batch.nodeName.startsWith('CAD_PART_')))
})

test('source grouping preserves all draw buffers, materials and order while computing exact separate bounds',async()=>{
 const {classifyBoardPrimitiveParts,getBoardPrimitiveMapping}=await import('../src/lib/boardPrimitiveParts.ts')
 for(const asset of assets){
  const bytes=data(asset),raw=parseBoardGlb(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength)),classified=classifyBoardPrimitiveParts(raw,hash(bytes)),mapping=getBoardPrimitiveMapping(asset.id)
  assert.equal(classifyBoardPrimitiveParts(raw,'0'.repeat(64)),raw,'Unknown assets must not receive borrowed source identities')
  assert.equal(classified.batches.length,raw.batches.length)
  for(let index=0;index<raw.batches.length;index++){
   const a=raw.batches[index],b=classified.batches[index]
   assert.equal(b.positions,a.positions,'No coordinate or buffer copy')
   assert.equal(b.normals,a.normals);assert.equal(b.indices,a.indices)
   assert.equal(b.materialIndex,a.materialIndex);assert.deepEqual(b.color,a.color)
   assert.equal(b.metallic,a.metallic);assert.equal(b.roughness,a.roughness)
  }
  for(const part of mapping.parts){
   const box=classified.nodeBounds.find(box=>box.nodeName===part.nodeName)
   for(let axis=0;axis<3;axis++){
    assert.ok(Math.abs(box.min[axis]*1000-part.boundsMm.min[axis])<.001)
    assert.ok(Math.abs(box.max[axis]*1000-part.boundsMm.max[axis])<.001)
   }
  }
  const missing={...raw,batches:raw.batches.filter(b=>b.nodeName!==mapping.sourceNode||b.materialIndex!==mapping.parts[0].materialRange[0])}
  assert.throws(()=>classifyBoardPrimitiveParts(missing,hash(bytes)),/khớp/,'Missing source solids cannot silently acquire a partial part identity')
 }
})

test('all six stable information features now have distinct2D3D boxes and keep unknown footprints honest',async()=>{
 const {boardInspectionFeatures}=await import('../src/lib/boardInspection.ts')
 const {classifyBoardPrimitiveParts,getBoardPrimitiveMapping}=await import('../src/lib/boardPrimitiveParts.ts')
 const [{adafruitFeatherEsp32S3BoardModel:plain},{adafruitFeatherEsp32S3TftBoardModel:tft}]=await Promise.all([
  import('../src/data/adafruitFeatherEsp32S3Models.ts'),import('../src/data/adafruitFeatherEsp32S3TftModels.ts')])
 for(const [asset,model] of [[assets[0],plain],[assets[1],tft]]){
  const bytes=data(asset),geometry=classifyBoardPrimitiveParts(parseBoardGlb(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength)),hash(bytes))
  const inspected=boardInspectionFeatures(model,geometry.nodeBounds),mapping=getBoardPrimitiveMapping(asset.id)
  assert.equal(new Set(model.features.map(f=>f.id)).size,model.features.length,'No duplicate bodies/information IDs')
  for(const ref of asset.refs){
   const feature=inspected.find(f=>f.designator===ref),part=mapping.parts.find(p=>p.reference===ref)
   assert.equal(feature.id,'cad-'+ref.toLowerCase(),'Preserve existing list-only identity')
   assert.equal(feature.cadFootprint.has3dBody,true)
   assert.equal(feature.boxesMm.length,1)
   assert.equal(feature.boxesMm[0].nodeName,part.nodeName)
   assert.match(feature.placementReason,/STEP/)
   assert.match(feature.safetyNote,/chưa kiểm chứng board thật/)
   const hotspot=model.scenes[0].hotspots.find(h=>h.featureId===feature.id)
   assert.deepEqual(hotspot.nodeNames,[part.nodeName])
  }
  const cad=readFileSync(mapping.cadSource.path),lf=cad.toString('utf8').replace(/\r\n/g,'\n')
  assert.equal(hash(cad),mapping.cadSource.rawSha256)
  assert.equal(hash(lf),mapping.cadSource.normalizedLfSha256)
  assert.notEqual(hash(cad),hash(lf))
  assert.ok(model.audit.sourceRefs.some(s=>s.path===mapping.cadSource.path&&s.sha256===hash(cad)&&/raw/.test(s.role)))
  assert.ok(model.audit.sourceRefs.some(s=>s.path===mapping.cadSource.path&&s.sha256===hash(lf)&&/normalized/.test(s.role)))
 }
 const optional=plain.features.find(f=>f.designator==='U4')
 assert.match(optional.plainDescription,/không lắp sẵn/)
 assert.equal(optional.cadFootprint.has3dBody,false)
})

test('Feather stock U4 is a footprint, not a shipped sensor or a claim about a specific lot',async()=>{
 const {adafruitFeatherEsp32S3BoardModel:plain}=await import('../src/data/adafruitFeatherEsp32S3Models.ts')
 const {adafruitFeatherEsp32S3TftBoardModel:tft}=await import('../src/data/adafruitFeatherEsp32S3TftModels.ts')
 const {withFeatherOnboardPadLookupR17,getFeatherPadLookupR17}=await import('../src/lib/featherOnboardPadLookupR17.ts')
 const load=async()=>JSON.parse(readFileSync('src/data/featherOnboardPadLookupR17.json','utf8'))
 for(const [model,pid,slug] of [[tft,'5483','adafruit-esp32-s3-tft-feather'],[plain,'5323','adafruit-esp32-s3-feather']]){
  const enriched=await withFeatherOnboardPadLookupR17(model,load)
  const u4=enriched.features.find(f=>f.designator==='U4')
  assert.equal(u4.id,'cad-u4')
  assert.match(u4.plainDescription,new RegExp('#'+pid+'.*không lắp sẵn.*BME280'))
  assert.match(u4.technicalRole,/lô sản xuất/)
  assert.ok(model.audit.sourceRefs.some(s=>s.url==='https://learn.adafruit.com/'+slug+'/pinouts'&&s.role.includes('BME280')))
  assert.equal(u4.cadFootprint.has3dBody,false)
  assert.deepEqual(model.scenes[0].hotspots.find(h=>h.featureId===u4.id).nodeNames,[])
  assert.equal(getFeatherPadLookupR17(u4,model.id).pads.length,8)
  assert.deepEqual(enriched.pins,model.pins)
  const ic2=enriched.features.find(f=>f.designator==='IC2')
  if(model===plain){assert.equal(ic2,undefined);continue}
  assert.equal(ic2.id,'cad-ic2')
  assert.equal(ic2.cadFootprint.value,'BME680')
  assert.match(ic2.plainDescription,/U4/)
  assert.match(ic2.technicalRole,/chưa xác nhận/i)
  assert.equal(ic2.cadFootprint.has3dBody,false)
  assert.equal(getFeatherPadLookupR17(ic2,model.id).pads.length,8)
  for(const key of ['x','y','side'])assert.equal(ic2.cadFootprint[key],u4.cadFootprint[key])
 }
})

test('six body assignments reference actual STEP entity IDs and the exact GLB primitive/material ranges',async()=>{
 const {getBoardPrimitiveMapping}=await import('../src/lib/boardPrimitiveParts.ts')
 for(const asset of assets){
  const mapping=getBoardPrimitiveMapping(asset.id),step=readFileSync(mapping.stepSource.path)
  assert.equal(hash(step),mapping.stepSource.sha256)
  const entities=new Map([...step.toString('utf8').matchAll(/^#(\d+)\s*=([\s\S]*?);/gm)].map(m=>[Number(m[1]),m[2].replace(/\s+/g,' ')]))
  const bytes=data(asset),gltf=JSON.parse(bytes.subarray(20,20+bytes.readUInt32LE(12)).toString('utf8'))
  assert.ok(gltf.nodes.some(n=>n.name===mapping.sourceNode&&n.mesh===mapping.meshIndex))
  const primitives=gltf.meshes[mapping.meshIndex].primitives
  for(const part of mapping.parts){
   assert.match(entities.get(part.stepOccurrenceEntityId),/^NEXT_ASSEMBLY_USAGE_OCCURRENCE\(/)
   assert.ok(entities.get(part.stepOccurrenceEntityId).includes(':'+part.reference+"'"))
   assert.match(entities.get(part.stepTransformationEntityId),/^ITEM_DEFINED_TRANSFORMATION\(/)
   assert.match(entities.get(part.stepShapeRepresentationEntityId),/^SHAPE_REPRESENTATION\(/)
   const brep=entities.get(part.stepBrepRepresentationEntityId)
   assert.match(brep,/^ADVANCED_BREP_SHAPE_REPRESENTATION\(/)
   const count=part.stepSolidEntityIdRange[1]-part.stepSolidEntityIdRange[0]+1
   assert.equal(count,part.primitiveRange[1]-part.primitiveRange[0]+1)
   assert.equal(count,part.materialRange[1]-part.materialRange[0]+1)
   for(let offset=0;offset<count;offset++){
    const solid=part.stepSolidEntityIdRange[0]+offset
    assert.match(entities.get(solid),/^MANIFOLD_SOLID_BREP\(/)
    assert.ok(new RegExp('#'+solid+'(?:,|\\))').test(brep),'STEP BREP must contain actual #'+solid)
    assert.equal(primitives[part.primitiveRange[0]+offset].material,part.materialRange[0]+offset)
   }
  }
 }
})

test('read-only exporter preflight accepts only the recorded raw or LF-normalized source convention without changing anchors',()=>{
 const paths=assets.map(asset=>'src/data/'+asset.id+'.pin-anchors.json'),before=paths.map(path=>hash(readFileSync(path)))
 const records=execFileSync(process.execPath,['scripts/export-adafruit-feather-esp32-s3-pin-anchors.mjs','--verify-source'],{cwd:root,encoding:'utf8'}).trim().split(/\r?\n/).map(line=>JSON.parse(line))
 assert.equal(records.length,2)
 for(let index=0;index<assets.length;index++){
  assert.equal(records[index].boardId,assets[index].id)
  assert.equal(records[index].glbSha256,assets[index].sha256)
  assert.equal(records[index].mode,'read-only')
  assert.equal(hash(readFileSync(paths[index])),before[index],'Preflight must never regenerate approved pin coordinates')
 }
})
