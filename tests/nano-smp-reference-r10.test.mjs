import assert from 'node:assert/strict'
import {readFileSync,existsSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {test} from 'node:test'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {registerHooks} from 'node:module'
import {transpileModule,ModuleKind,ScriptTarget,JsxEmit} from 'typescript'
import {after} from 'node:test'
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


const sha=b=>createHash('sha256').update(b).digest('hex'),bytes=p=>readFileSync(p),buffer=b=>b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength)
const proposalPath='docs/software/2026-11-30-nano-d1-smp-reference-r10-proposal.json',plan=JSON.parse(bytes(proposalPath)),approval='ff8a8f19e8f6e157476e94fa582f4633908193862afec40b0407bdad226911c8'
test('R10 approved proposal and original Nano/R9 sources are immutable',()=>{assert.equal(sha(bytes(proposalPath)),approval);for(const s of lockedSources(plan.sources))assert.equal(sha(bytes(s.path)),s.sha256)})
test('R10 derives deterministic exact STEP reference without replacing original or R9',{skip:needsResearch(plan.sources.map(s=>s.path))},async()=>{
 assert.ok(existsSync('scripts/generate-nano-smp-reference-r10.mjs'),'R10 generator missing')
 const {deriveR10Artifacts}=await import('../scripts/generate-nano-smp-reference-r10.mjs')
 const {output,metadata}=await deriveR10Artifacts();assert.equal(output.size,2)
 for(const [p,b] of output)assert.deepEqual(b,bytes(p))
 assert.equal(metadata.featureId,'component-D1');assert.equal(metadata.sourcePads[0].net,'+5V');assert.equal(metadata.sourcePads[1].net,'VUSB')
 for(const s of plan.sources)await assert.rejects(deriveR10Artifacts({readSource:p=>p===s.path?Buffer.concat([bytes(p),Buffer.from(' ')]):bytes(p)}),/source hash/)
 await assert.rejects(deriveR10Artifacts({proposalBytes:Buffer.from('{}')}),/approved proposal SHA/)
})
test('R10 actual STEP positions, normals, colors and triangles use approved proper rotation',{skip:needsResearch(plan.sources.map(s=>s.path))},async()=>{
 const {default:factory}=await import('occt-import-js'),importer=await factory(),raw=importer.ReadStepFile(new Uint8Array(bytes(plan.sources.find(s=>s.path.endsWith('.STEP')).path)),{linearUnit:'millimeter'}).meshes[0]
 const r10=await import('../src/lib/boardBodyOverlayR10.ts'),{parseBoardGlb}=await import('../src/components/board/glbParser.ts'),d=r10.boardBodyOverlayR10,overlay=parseBoardGlb(buffer(bytes('public'+d.overlayAssetPath)))
 assert.equal(overlay.nodeBounds.length,1);assert.equal(overlay.nodeBounds[0].nodeName,'REFERENCE_R10_D1')
 assert.equal(overlay.batches.reduce((n,b)=>n+b.indices.length/3,0),raw.index.array.length/3)
 for(const b of overlay.batches){
  assert.equal(b.positions.length,raw.attributes.position.array.length)
  for(let i=0;i<b.positions.length;i+=3){const p=raw.attributes.position.array.slice(i,i+3),n=raw.attributes.normal.array.slice(i,i+3),datum=plan.geometry.stepDatumXyzMm,pcb=plan.geometry.sourcePcbDatumXzMm,expected=[pcb[0]-(p[2]-datum[2]),plan.geometry.nearestBodyYmm-p[1],pcb[1]-(p[0]-datum[0])]
   for(let a=0;a<3;a++){assert.ok(Math.abs(b.positions[i+a]*1000-expected[a])<.001);assert.ok(Math.abs(b.normals[i+a]-[-n[2],-n[1],-n[0]][a])<1e-6)}
  }
  const face=raw.brep_faces.find(f=>(f.color??raw.color).every((c,a)=>Math.abs(c-b.color[a])<1e-6));assert.ok(face,'retain source face colors')
 }
 const triangles=overlay.batches.flatMap(b=>Array.from({length:b.indices.length/3},(_,i)=>[...b.indices.slice(i*3,i*3+3)].join(','))).sort()
 assert.deepEqual(triangles,Array.from({length:raw.index.array.length/3},(_,i)=>raw.index.array.slice(i*3,i*3+3).join(',')).sort())
 const faces=JSON.parse(bytes(plan.sources[0].path)).manufacturerModel.meshes[0].faces,thermal=faces.find(f=>f.i===17),small=faces.find(f=>f.i===21),datum=plan.geometry.stepDatumXyzMm,pcb=plan.geometry.sourcePcbDatumXzMm
 assert.ok(pcb[1]-((thermal.min[0]+thermal.max[0])/2-datum[0])>pcb[1]);assert.ok(pcb[1]-((small.min[0]+small.max[0])/2-datum[0])<pcb[1])
 assert.equal(d.sourceMpn,'SS1P3L-M3/84A');assert.ok(d.projectionTriangles.length>0)
})
test('R10 composition preserves R9 and rejects tampered decoded data as well as hashes',async()=>{
 const r10=await import('../src/lib/boardBodyOverlayR10.ts'),r9=await import('../src/lib/boardBodyOverlayR9.ts'),{parseBoardGlb}=await import('../src/components/board/glbParser.ts'),d=r10.boardBodyOverlayR10
 const base=parseBoardGlb(buffer(bytes('public'+d.baseAssetPath))),r9data=r9.boardBodyOverlayR9,withR9=r9.composeBoardBodyOverlayR9(base,parseBoardGlb(buffer(bytes('public'+r9data.overlayAssetPath))),d.boardId,d.baseSha256,r9data.overlaySha256),overlay=parseBoardGlb(buffer(bytes('public'+d.overlayAssetPath)))
 const compose=(o,id=d.boardId,hash=d.overlaySha256)=>r10.composeBoardBodyOverlayR10(withR9,o,id,d.baseSha256,hash),result=await compose(overlay)
 assert.equal(result.nodeBounds.length,withR9.nodeBounds.length+1);withR9.batches.forEach((b,i)=>assert.equal(result.batches[i],b));withR9.nodeBounds.forEach((n,i)=>assert.equal(result.nodeBounds[i],n))
 await assert.rejects(compose(overlay,'arduino-uno-r3'),/target/);await assert.rejects(compose(overlay,d.boardId,'0'.repeat(64)),/hash/)
 await assert.rejects(compose({...overlay,batches:overlay.batches.slice(1)}),/complete/)
 for(const key of ['positions','normals','indices']){const batches=overlay.batches.map(b=>({...b,[key]:b[key].slice()}));batches[0][key][0]+=key==='indices'?1:.01;await assert.rejects(compose({...overlay,batches}),/decoded|geometry|proof/)}
 await assert.rejects(r10.composeBoardBodyOverlayR10(result,overlay,d.boardId,d.baseSha256,d.overlaySha256),/duplicate/)
})
test('R10 latest loader and inspection expose D1 with source limits, preserving original inputs',async()=>{
 const r10=await import('../src/lib/boardBodyOverlayR10.ts'),{loadBoardGeometry}=await import('../src/components/board/loadBoardGeometry.ts'),{arduinoBoardModels}=await import('../src/data/arduinoBoardModels.ts'),saved=globalThis.fetch,calls=[]
 try{globalThis.fetch=async url=>{calls.push(url);return new Response(bytes('public'+url.split('?')[0]))};const parsed=await loadBoardGeometry(r10.boardBodyOverlayR10.baseAssetPath);assert.equal(calls.length,3);for(const n of ['REFERENCE_R9_C2','REFERENCE_R9_C5','REFERENCE_R10_D1'])assert.ok(parsed.nodeBounds.some(x=>x.nodeName===n))}finally{globalThis.fetch=saved}
 const model=arduinoBoardModels.find(m=>m.id==='arduino-nano-classic'),f=model.features.find(f=>f.id==='component-D1');assert.equal(f.cadFootprint.has3dBody,true);assert.match(f.connection,/P\$1|cathode/);assert.match(f.safetyNote,/Chưa kiểm chứng board thật/);assert.deepEqual(model.hotspots.find(h=>h.featureId===f.id).nodeNames,['REFERENCE_R10_D1'])
 for(const s of lockedSources(plan.sources))assert.equal(sha(bytes(s.path)),s.sha256)
})
