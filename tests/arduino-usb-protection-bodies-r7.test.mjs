import assert from 'node:assert/strict'
import {readFileSync,existsSync} from 'node:fs'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {registerHooks} from 'node:module'
import {transpileModule,ModuleKind,ScriptTarget,JsxEmit} from 'typescript'
import {createHash} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import {test,after} from 'node:test'
import { lockedSources, needsResearch } from './support/locked-sources.mjs'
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

const proposalPath='docs/software/2026-11-30-arduino-usb-protection-bodies-r7-proposal.json'
const approval='63cc108379fefff952229f1eab3af4aa0da65e745f8a90a8b256d956884c7d7c'
const hash=bytes=>createHash('sha256').update(bytes).digest('hex')
const proposal=JSON.parse(readFileSync(proposalPath))
const bytes=path=>readFileSync(path)
const buffer=data=>data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength)
test('R7 locks the exact approved proposal and seven immutable primary sources',()=>{
 assert.equal(hash(bytes(proposalPath)),approval)
 for(const source of lockedSources([proposal.manufacturer.datasheet,...proposal.targets.flatMap(target=>target.sources)]))assert.equal(hash(bytes(source.path)),source.sha256)
})
test('approved R7 generator and derived separate overlays exist before missing reference bodies can display',()=>{
 assert.ok(existsSync('scripts/generate-arduino-usb-protection-bodies-r7.mjs'),'R7 generator missing')
 assert.ok(existsSync('src/data/arduinoUsbProtectionBodiesR7.json'),'R7 derived metadata missing')
 for(const target of proposal.targets)assert.ok(existsSync('public/models/'+target.boardId+'-usb-protection-r7.glb'))
})
test('R7 composition preserves base draw buffers and adds exactly two complete bounded reference bodies per board',async()=>{
 assert.ok(existsSync('src/lib/boardBodyOverlayR7.ts'),'R7 composition missing')
 const {parseBoardGlb}=await import('../src/components/board/glbParser.ts'),r7=await import('../src/lib/boardBodyOverlayR7.ts')
 for(const target of r7.boardBodyOverlayR7Targets){
  const baseBytes=bytes('public'+target.baseAssetPath),overlayBytes=bytes('public'+target.overlayAssetPath)
  const base=parseBoardGlb(buffer(baseBytes)),overlay=parseBoardGlb(buffer(overlayBytes)),before=base.nodeBounds.length
  const composed=r7.composeBoardBodyOverlayR7(base,overlay,target.boardId,hash(baseBytes),hash(overlayBytes))
  assert.equal(composed.nodeBounds.length,before+2);assert.equal(composed.batches.length,base.batches.length+6)
  for(let i=0;i<base.batches.length;i++){assert.equal(composed.batches[i],base.batches[i]);assert.equal(composed.batches[i].positions,base.batches[i].positions);assert.equal(composed.batches[i].normals,base.batches[i].normals);assert.equal(composed.batches[i].indices,base.batches[i].indices);assert.equal(composed.batches[i].materialIndex,base.batches[i].materialIndex)}
  for(const part of target.parts){
   const node=composed.nodeBounds.find(node=>node.nodeName===part.nodeName)
   for(let axis=0;axis<3;axis++){assert.ok(Math.abs(node.min[axis]*1000-part.boundsMm.min[axis])<.001);assert.ok(Math.abs(node.max[axis]*1000-part.boundsMm.max[axis])<.001)}
   assert.equal(composed.batches.filter(batch=>batch.nodeName===part.nodeName).length,3)
   assert.equal(part.featureId,'component-'+part.reference)
  }
  assert.throws(()=>r7.composeBoardBodyOverlayR7(base,overlay,target.boardId,'0'.repeat(64),hash(overlayBytes)),/hash|SHA|nguồn/i)
  assert.throws(()=>r7.composeBoardBodyOverlayR7(base,overlay,target.boardId,hash(baseBytes),'0'.repeat(64)),/hash|SHA|nguồn/i)
  assert.throws(()=>r7.composeBoardBodyOverlayR7(base,overlay,'arduino-nano-classic',hash(baseBytes),hash(overlayBytes)),/board|cấu hình|target/i)
 }
})

test('generator is deterministic and rejects source/hash/package/remapping changes before writing geometry',{skip:needsResearch([proposal.manufacturer.datasheet.path])},async()=>{
 const {deriveR7Artifacts}=await import('../scripts/generate-arduino-usb-protection-bodies-r7.mjs')
 const before=[...proposal.targets.flatMap(t=>t.sources),proposal.manufacturer.datasheet].map(source=>[source.path,hash(bytes(source.path))])
 const derived=deriveR7Artifacts()
 assert.equal(derived.output.size,3)
 for(const [path,data] of derived.output)assert.deepEqual(data,bytes(path),'deterministic byte-for-byte '+path)
 const altered=Buffer.from(bytes(proposalPath));altered[altered.length-2]^=1
 assert.throws(()=>deriveR7Artifacts({proposalBytes:altered}),/approved proposal SHA/)
 for(const source of [proposal.manufacturer.datasheet,...proposal.targets.flatMap(t=>t.sources)])assert.throws(()=>deriveR7Artifacts({readSource:path=>path===source.path?Buffer.concat([bytes(path),Buffer.from(' ')]):bytes(path)}),/source hash mismatch/)
 for(const [path,sha] of before)assert.equal(hash(bytes(path)),sha,'all originals unchanged')
 for(const target of derived.metadata.targets){
  const inventory=JSON.parse(bytes(target.sources.find(s=>s.path.includes('board-components')).path))
  for(const part of target.parts){const source=inventory.components.find(c=>c.ref===part.reference)
   assert.equal(source.footprint,part.footprint);assert.equal(source.value,part.sourceLiteralValue)
   assert.equal(source.side,'front');assert.equal(source.rotationDeg,part.rotationDeg)
   assert.ok(Math.abs(source.xMm+inventory.modelOffsetMm.x-part.sourceCentreMm[0])<1e-7)
   assert.ok(Math.abs(source.yMm+inventory.modelOffsetMm.z-part.sourceCentreMm[2])<1e-7)
  }
 }
})
test('nominal envelope and three non-overlapping solids match approved package and explicit mounting gap',async()=>{
 const {parseBoardGlb}=await import('../src/components/board/glbParser.ts'),r7=await import('../src/lib/boardBodyOverlayR7.ts')
 for(const target of r7.boardBodyOverlayR7Targets){const overlay=parseBoardGlb(buffer(bytes('public'+target.overlayAssetPath)))
  for(const part of target.parts){
   const batches=overlay.batches.filter(b=>b.nodeName===part.nodeName),rects=batches.map(batch=>{
    const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity]
    for(let i=0;i<batch.positions.length;i++){const axis=i%3;min[axis]=Math.min(min[axis],batch.positions[i]*1000);max[axis]=Math.max(max[axis],batch.positions[i]*1000)}
    return {min,max,color:batch.color}
   }).sort((a,b)=>a.min[0]-b.min[0])
   for(const [index,size] of [[0,.3],[1,1],[2,.3]]){
    assert.ok(Math.abs(rects[index].max[0]-rects[index].min[0]-size)<.001)
    assert.ok(Math.abs(rects[index].min[1]-1.595)<.001);assert.ok(Math.abs(rects[index].max[1]-2.105)<.001)
    assert.ok(Math.abs(rects[index].max[2]-rects[index].min[2]-.85)<.001)
   }
   assert.ok(Math.abs(rects[0].max[0]-rects[1].min[0])<.001);assert.ok(Math.abs(rects[1].max[0]-rects[2].min[0])<.001)
   assert.ok(Math.abs(rects[0].min[1]-proposal.package.mounting.existingGlbPadTopYmm-proposal.package.mounting.selectedGapAbovePadMm)<.001)
   const getter=r7.getReferenceBodiesR7(target.boardId).find(body=>body.reference===part.reference)
   assert.deepEqual(getter.boundsMm,part.boundsMm);assert.equal(getter.originalAssetSha256,target.baseSha256)
   assert.match(getter.disclaimer,/tham chiếu|danh định/);assert.match(getter.disclaimer,/chưa kiểm chứng board thật/)
  }
 }
})
test('missing/duplicate/mirrored/translated overlay geometry fails closed without altering the base',async()=>{
 const {parseBoardGlb}=await import('../src/components/board/glbParser.ts'),r7=await import('../src/lib/boardBodyOverlayR7.ts')
 for(const target of r7.boardBodyOverlayR7Targets){
  const baseBytes=bytes('public'+target.baseAssetPath),overlayBytes=bytes('public'+target.overlayAssetPath),base=parseBoardGlb(buffer(baseBytes)),overlay=parseBoardGlb(buffer(overlayBytes))
  const compose=overlay=>r7.composeBoardBodyOverlayR7(base,overlay,target.boardId,hash(baseBytes),hash(overlayBytes))
  assert.throws(()=>compose({...overlay,batches:overlay.batches.slice(1)}),/missing|duplicate|configuration/)
  assert.throws(()=>compose({...overlay,nodeBounds:[...overlay.nodeBounds,overlay.nodeBounds[0]]}),/missing|duplicate|configuration/)
  assert.throws(()=>compose({...overlay,nodeBounds:overlay.nodeBounds.map(node=>({...node,min:node.min.map((v,i)=>i===0?-v:v),max:node.max.map((v,i)=>i===0?-v:v)}))}),/bounds|translated|mirrored/)
  const moved={...overlay,batches:overlay.batches.map(batch=>({...batch,positions:Float32Array.from(batch.positions,(v,i)=>i%3===0?v+.002:v)}))}
  assert.throws(()=>compose(moved),/outside approved envelope/)
  assert.throws(()=>r7.composeBoardBodyOverlayR7({...base,nodeBounds:[...base.nodeBounds,overlay.nodeBounds[0]]},overlay,target.boardId,hash(baseBytes),hash(overlayBytes)),/duplicate body/)
 }
})
test('actual loader verifies original and overlay hashes, bypasses optimized substitutions and retains Feather path',async()=>{
 const {loadBoardGeometry}=await import('../src/components/board/loadBoardGeometry.ts'),r7=await import('../src/lib/boardBodyOverlayR7.ts')
 for(const target of r7.boardBodyOverlayR7Targets){
  const requested=[]
  globalThis.fetch=async url=>{requested.push(String(url));return new Response(bytes('public'+String(url).split('?')[0]),{status:200})}
  const geometry=await loadBoardGeometry(target.baseAssetPath+'?r7test=1')
  assert.deepEqual(requested.map(url=>url.split('?')[0]),[target.baseAssetPath,target.overlayAssetPath])
  for(const part of target.parts)assert.ok(geometry.nodeBounds.some(n=>n.nodeName===part.nodeName))
  const corrupted=Buffer.from(bytes('public'+target.baseAssetPath));corrupted[corrupted.length-1]^=1
  globalThis.fetch=async url=>new Response(String(url).split('?')[0]===target.baseAssetPath?corrupted:bytes('public'+String(url).split('?')[0]),{status:200})
  await assert.rejects(()=>loadBoardGeometry(target.baseAssetPath),/SHA|nguồn|khớp/)
  globalThis.fetch=async url=>new Response(String(url).split('?')[0]===target.overlayAssetPath?corrupted:bytes('public'+String(url).split('?')[0]),{status:200})
  await assert.rejects(()=>loadBoardGeometry(target.baseAssetPath),/SHA|nguồn|khớp/)
 }
 assert.equal(r7.getBoardBodyOverlayR7('/models/adafruit-feather-esp32-s3-5323.glb'),undefined)
})
test('derived manifests preserve stable IDs, pads, raw inventory and source role limits',async()=>{
 const {arduinoBoardModels}=await import('../src/data/arduinoBoardModels.ts'),{arduinoBoardCadComponents}=await import('../src/data/arduinoBoardCadComponents.ts'),r7=await import('../src/lib/boardBodyOverlayR7.ts'),{boardInspectionFeatures}=await import('../src/lib/boardInspection.ts'),{loadBoardGeometry}=await import('../src/components/board/loadBoardGeometry.ts')
 globalThis.fetch=async url=>new Response(bytes('public'+String(url).split('?')[0]),{status:200})
 for(const target of r7.boardBodyOverlayR7Targets){
  const model=arduinoBoardModels.find(m=>m.id===target.boardId),geometry=await loadBoardGeometry(target.baseAssetPath),features=boardInspectionFeatures(model,geometry.nodeBounds)
  assert.equal(new Set(model.features.map(f=>f.id)).size,model.features.length)
  for(const part of target.parts){
   const raw=arduinoBoardCadComponents[target.boardId].components.find(c=>c.reference===part.reference),feature=features.find(f=>f.id===part.featureId)
   assert.equal(raw.has3dBody,false,'raw CAD index is immutable')
   assert.equal(feature.cadFootprint.has3dBody,true);assert.equal(feature.cadFootprint.value,part.sourceLiteralValue);assert.equal(feature.cadFootprint.footprint,part.footprint)
   assert.deepEqual(feature.cadFootprint.pads,part.sourcePads.map(p=>({number:p.id,net:p.net})))
   assert.deepEqual(model.scenes[0].hotspots.find(h=>h.featureId===part.featureId).nodeNames,[part.nodeName]);assert.equal(feature.boxesMm.length,1)
   assert.match(feature.plainDescription,/danh định/);assert.match(feature.safetyNote,/chưa kiểm chứng board thật/i);assert.match(feature.technicalRole,/Không mô phỏng/)
  }
  assert.ok(model.audit.sourceRefs.some(s=>s.path==='public'+target.baseAssetPath&&s.sha256===target.baseSha256),'derived provenance must name the locked current original bytes')
  assert.ok(model.audit.sourceRefs.some(s=>s.path==='public'+target.overlayAssetPath&&s.sha256===target.overlaySha256))
 }
 const nano=arduinoBoardModels.find(m=>m.id==='arduino-nano-classic');assert.equal(r7.getReferenceBodiesR7(nano.id).length,0)
})
