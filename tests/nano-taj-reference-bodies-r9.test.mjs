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
const approval='0f07026a3836ecf0b063da282daf4782a9b0825cd33e70c456c4b53c1d7d2615'
const plan=JSON.parse(bytes('docs/software/2026-11-30-nano-taj-reference-bodies-r9-proposal.json'))
test('R9 approved configuration and all immutable inputs are locked',()=>{
 assert.equal(sha(bytes('docs/software/2026-11-30-nano-taj-reference-bodies-r9-proposal.json')),approval)
 for(const s of lockedSources(plan.sources))assert.equal(sha(bytes(s.path)),s.sha256)
})
test('R9 deterministic separate generator exists and rejects changed source before writing',{skip:needsResearch(plan.sources.map(s=>s.path))},async()=>{
 assert.ok(existsSync('scripts/generate-nano-taj-reference-bodies-r9.mjs'),'R9 generator missing')
 const {deriveR9Artifacts}=await import('../scripts/generate-nano-taj-reference-bodies-r9.mjs')
 const {output,metadata}=deriveR9Artifacts();assert.equal(output.size,2)
 for(const [p,b] of output)assert.deepEqual(b,bytes(p))
 assert.deepEqual(metadata.parts.map(p=>p.reference),['C2','C5'])
 for(const s of plan.sources)assert.throws(()=>deriveR9Artifacts({readSource:p=>p===s.path?Buffer.concat([bytes(p),Buffer.from(' ')]):bytes(p)}),/source hash/)
 assert.throws(()=>deriveR9Artifacts({proposalBytes:Buffer.from('{}')}),/approved proposal SHA/)
})
test('R9 preserves original source buffers and two four-solid bottom reference bodies',async()=>{
 const r9=await import('../src/lib/boardBodyOverlayR9.ts'),{parseBoardGlb}=await import('../src/components/board/glbParser.ts')
 const target=r9.boardBodyOverlayR9,base=parseBoardGlb(buffer(bytes('public'+target.baseAssetPath))),overlay=parseBoardGlb(buffer(bytes('public'+target.overlayAssetPath)))
 const result=r9.composeBoardBodyOverlayR9(base,overlay,target.boardId,target.baseSha256,target.overlaySha256)
 assert.equal(result.batches.length,base.batches.length+8);assert.equal(result.nodeBounds.length,base.nodeBounds.length+2)
 base.batches.forEach((batch,i)=>assert.equal(result.batches[i],batch));base.nodeBounds.forEach((node,i)=>assert.equal(result.nodeBounds[i],node))
 for(const p of target.parts){
  const node=overlay.nodeBounds.find(n=>n.nodeName===p.nodeName)
  assert.equal(overlay.batches.filter(b=>b.nodeName===p.nodeName).length,4)
  assert.ok(Math.abs(node.max[1]*1000-plan.geometry.nearestBodyYmm)<.001)
  assert.ok(Math.abs(node.min[1]*1000-plan.geometry.farthestBodyYmm)<.001)
  const d=plan.targets.find(t=>t.reference===p.reference)
  assert.deepEqual(p.sourcePads,d.sourcePads);assert.equal(p.sourcePartNumberLiteral,'TAJA475MO16RNJ')
  for(let i=0;i<3;i++)assert.ok(Math.abs((node.min[i]+node.max[i])*500-d.bodyCenterXyzMm[i])<.001)
  // Band must be toward pad1, independently of body centre or footprint rotation.
  const band=p.solids.find(s=>s.kind==='anode-band'),c=band.min.map((v,i)=>(v+band.max[i])/2)
  assert.ok((c[0]-d.bodyDatumXzMm[0])*d.anodeDirectionXz[0]+(c[2]-d.bodyDatumXzMm[1])*d.anodeDirectionXz[1]>0)
  for(let i=0;i<p.solids.length;i++)for(let j=i+1;j<p.solids.length;j++)assert.ok(p.solids[i].max.some((v,a)=>v<=p.solids[j].min[a]+1e-9||p.solids[j].max[a]<=p.solids[i].min[a]+1e-9),'no overlapping solids')
 }
 const compose=o=>r9.composeBoardBodyOverlayR9(base,o,target.boardId,target.baseSha256,target.overlaySha256)
 assert.throws(()=>r9.composeBoardBodyOverlayR9(base,overlay,'arduino-uno-r3',target.baseSha256,target.overlaySha256),/target/)
 assert.throws(()=>r9.composeBoardBodyOverlayR9(base,overlay,target.boardId,'0'.repeat(64),target.overlaySha256),/hash/)
 assert.throws(()=>compose({...overlay,batches:overlay.batches.slice(1)}),/complete/)
 assert.throws(()=>compose({...overlay,nodeBounds:[...overlay.nodeBounds,overlay.nodeBounds[0]]}),/complete/)
 for(const transform of [p=>p.map((v,i)=>i%3===1?-v:v),p=>p.map((v,i)=>i%3===0?v+.001:v)]){
  const batches=overlay.batches.map(b=>({...b,positions:Float32Array.from(transform([...b.positions]))}))
  assert.throws(()=>compose({...overlay,batches}),/solid|envelope/)
 }
 const swapped=overlay.batches.map(b=>({...b,color:[...b.color]}));[swapped[0].color,swapped[1].color]=[swapped[1].color,swapped[0].color]
 assert.throws(()=>compose({...overlay,batches:swapped}),/color|solid/)
})
test('R9 exact loader composes Nano only and rejects hash mismatch',async()=>{
 const {loadBoardGeometry}=await import('../src/components/board/loadBoardGeometry.ts'),r9=await import('../src/lib/boardBodyOverlayR9.ts'),saved=globalThis.fetch,calls=[]
 try{
  globalThis.fetch=async url=>{calls.push(url);return new Response(bytes('public'+url.split('?')[0]))}
  const model=await loadBoardGeometry(r9.boardBodyOverlayR9.baseAssetPath)
  assert.equal(model.nodeBounds.filter(n=>n.nodeName.startsWith('REFERENCE_R9_')).length,2)
  assert.equal(calls.length,3)
  assert.ok(calls.some(p=>p.includes('smp-reference-r10.glb')),'latest loader also composes approved R10, preserving both R9 bodies')
  globalThis.fetch=async()=>new Response(new Uint8Array([1,2,3]))
  await assert.rejects(loadBoardGeometry(r9.boardBodyOverlayR9.baseAssetPath),/hash|SHA|nguồn/i)
 }finally{globalThis.fetch=saved}
})
test('R9 feature identity, original inventory and mirrored source projection remain explicit',async()=>{
 const {arduinoBoardModels}=await import('../src/data/arduinoBoardModels.ts'),r9=await import('../src/lib/boardBodyOverlayR9.ts'),{getBoardTopView}=await import('../src/lib/boardTopView.ts')
 const model=arduinoBoardModels.find(m=>m.id==='arduino-nano-classic'),top=getBoardTopView(model.id)
 for(const p of r9.getReferenceBodiesR9(model.id)){
  const f=model.features.find(f=>f.id===p.featureId),h=model.hotspots.find(h=>h.featureId===p.featureId)
  assert.equal(f.cadFootprint.has3dBody,true);assert.deepEqual(h.nodeNames,[p.nodeName]);assert.match(f.safetyNote,/Chưa kiểm chứng board thật/);assert.match(f.connection,/TAJA475MO16RNJ/)
  assert.equal(r9.projectNanoTajBody(top,p,false),null)
  const rect=r9.projectNanoTajBody(top,p,true),centerX=(p.boundsMm.min[0]+p.boundsMm.max[0])/2
  assert.ok(Math.abs(rect.x+rect.width/2-(top.width-(centerX-top.boundsMm.minX)/(top.boundsMm.maxX-top.boundsMm.minX)*top.width))<1e-7)
  assert.equal(r9.projectNanoTajBody({...top,assetSha256:'wrong'},p,true),null)
 }
 for(const s of lockedSources(plan.sources))assert.equal(sha(bytes(s.path)),s.sha256,'immutable input '+s.path)
 assert.equal(r9.getReferenceBodiesR9('arduino-uno-r3').length,0)
})
