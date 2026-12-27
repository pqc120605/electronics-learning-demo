import assert from 'node:assert/strict'
import {test} from 'node:test'
import {existsSync,readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {registerHooks} from 'node:module'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {transpileModule,ModuleKind,ScriptTarget,JsxEmit} from 'typescript'
import {after} from 'node:test'
import { lockedSources, needsResearch } from './support/locked-sources.mjs'
const root=fileURLToPath(new URL('../',import.meta.url)),originalFetch=globalThis.fetch
const hook=registerHooks({resolve(specifier,context,next){if(specifier.startsWith('.')&&context.parentURL?.startsWith('file:')){const path=fileURLToPath(new URL(specifier,context.parentURL));if(path.startsWith(root)&&!/[.](?:ts|tsx|mjs|js|json)$/.test(path))for(const ext of ['.ts','.tsx','.json'])if(existsSync(path+ext))return{url:pathToFileURL(path+ext).href,shortCircuit:true}}return next(specifier,context)},load(url,context,next){if(url.startsWith('file:')){const path=fileURLToPath(url);if(path.startsWith(root)&&/\.(?:ts|tsx|json)$/.test(path)){const text=readFileSync(path,'utf8');return{format:'module',source:path.endsWith('.json')?'export default JSON.parse('+JSON.stringify(text)+');':transpileModule(text,{compilerOptions:{module:ModuleKind.ESNext,target:ScriptTarget.ES2022,jsx:JsxEmit.ReactJSX},fileName:path}).outputText,shortCircuit:true}}}return next(url,context)}})
after(()=>{hook.deregister();globalThis.fetch=originalFetch})
const sha=b=>createHash('sha256').update(b).digest('hex'),path='docs/software/2026-11-30-xiao-c3-q1-sot883-reference-r12-1-proposal.json'
test('R12.1 keeps exact approved sources and existing cad-q1 identity',()=>{
 const p=JSON.parse(readFileSync(path));assert.equal(sha(readFileSync(path)),'d736dec730f5540176d33391ae3c76e934d776290494c54b7739b443a46b24cb');for(const s of lockedSources(p.sources))assert.equal(sha(readFileSync(s.path)),s.sha256)
 assert.equal(p.target.stableFeatureId,'cad-q1');assert.deepEqual(p.geometry.overallSizeXyzMm,[.6,.48,1])
})
test('R12.1 deterministic generator preserves original and rejects mutated source',{skip:needsResearch(JSON.parse(readFileSync(path)).sources.map(s=>s.path))},async()=>{
 assert.ok(existsSync('scripts/generate-xiao-c3-q1-reference-r12.mjs'),'R12 generator missing')
 const {deriveR12Artifacts}=await import('../scripts/generate-xiao-c3-q1-reference-r12.mjs'),{output,metadata}=deriveR12Artifacts()
 for(const [path,b] of output)assert.deepEqual(readFileSync(path),b)
 assert.equal(metadata.featureId,'cad-q1');assert.equal(metadata.terminations.length,3)
 assert.throws(()=>deriveR12Artifacts({proposalBytes:Buffer.from('{}')}),/approved proposal/)
 const p=JSON.parse(readFileSync(path));for(const s of p.sources)assert.throws(()=>deriveR12Artifacts({readSource:path=>path===s.path?Buffer.concat([readFileSync(path),Buffer.from(' ')]):readFileSync(path)}),/source hash/)
})
test('R12.1 complete partition has correct envelope, volume,3 metal regions and no overlap',async()=>{
 const d=JSON.parse(readFileSync('src/data/xiaoC3Q1ReferenceBodyR12.json'))
 const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,`${a} vs ${b}`)
 d.boundsMm.max.forEach((v,i)=>near(v-d.boundsMm.min[i],[.6,.48,1][i]));near(d.boundsMm.min[1],1.595)
 assert.equal(d.solids.filter(s=>s.kind.startsWith('metal')).length,3)
 let volume=0;for(const s of d.solids){volume+=s.min.reduce((v,n,i)=>v*(s.max[i]-n),1);s.min.forEach((v,i)=>assert.ok(v>=d.boundsMm.min[i]-1e-9&&s.max[i]<=d.boundsMm.max[i]+1e-9))}
 near(volume,.6*.48)
 for(let i=0;i<d.solids.length;i++)for(let j=i+1;j<d.solids.length;j++)assert.ok(d.solids[i].min.some((v,a)=>Math.min(d.solids[i].max[a],d.solids[j].max[a])-Math.max(v,d.solids[j].min[a])<1e-9),'Overlapping solids')
 const {parseBoardGlb}=await import('../src/components/board/glbParser.ts'),{composeBoardBodyOverlayR12}=await import('../src/lib/boardBodyOverlayR12.ts'),load=path=>{const b=readFileSync('public'+path);return parseBoardGlb(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength))},base=load(d.baseAssetPath),overlay=load(d.overlayAssetPath),out=composeBoardBodyOverlayR12(base,overlay,d.boardId,d.baseSha256,d.overlaySha256)
 assert.equal(overlay.nodeBounds.length,1);assert.equal(overlay.batches.length,d.solids.length);base.batches.forEach((b,i)=>assert.equal(out.batches[i],b));base.nodeBounds.forEach((b,i)=>assert.equal(out.nodeBounds[i],b))
 assert.throws(()=>composeBoardBodyOverlayR12(base,overlay,'other',d.baseSha256,d.overlaySha256),/hash/);assert.throws(()=>composeBoardBodyOverlayR12(base,{...overlay,batches:overlay.batches.slice(1)},d.boardId,d.baseSha256,d.overlaySha256),/incomplete/)
 assert.throws(()=>composeBoardBodyOverlayR12(out,overlay,d.boardId,d.baseSha256,d.overlaySha256),/duplicate/)
 const bad={...overlay,batches:overlay.batches.map((b,i)=>i?b:{...b,positions:new Float32Array(b.positions)})};bad.batches[0].positions[0]+=.001;assert.throws(()=>composeBoardBodyOverlayR12(base,bad,d.boardId,d.baseSha256,d.overlaySha256),/outside/)
})
test('R12.1 catalog/loader preserve old feature IDs, pads,22 contacts and source buffers',async()=>{
 const {seeedXiaoEsp32C3BoardModel:original}=await import('../src/data/seeedXiaoEsp32C3BoardModel.ts'),before=JSON.stringify(original),{withR12Inspection,boardBodyOverlayR12:d}=await import('../src/lib/boardBodyOverlayR12.ts'),updated=withR12Inspection(original)
 assert.equal(JSON.stringify(original),before);assert.deepEqual(updated.features.map(f=>f.id),original.features.map(f=>f.id));assert.deepEqual(updated.pins,original.pins)
 const old=original.features.find(f=>f.id==='cad-q1'),q=updated.features.find(f=>f.id==='cad-q1');assert.equal(old.cadFootprint.has3dBody,false);assert.equal(q.cadFootprint.has3dBody,true);assert.deepEqual(q.cadFootprint.pads,old.cadFootprint.pads);assert.match(q.safetyNote,/0,48|0,35/);assert.deepEqual(updated.scenes[0].hotspots.find(h=>h.featureId==='cad-q1').nodeNames,[d.nodeName])
 const catalog=await import('../src/lib/boardCatalogModels.ts'),model=await catalog.loadBoardCatalogModel(d.boardId);assert.equal(model.pins.length,22);assert.deepEqual(model.pins.map(p=>p.id).sort(),[...new Set(model.pins.map(p=>p.id))].sort())
 const calls=[];globalThis.fetch=async url=>{calls.push(String(url));const path='public'+String(url).split('?')[0],b=readFileSync(path);return {ok:true,arrayBuffer:async()=>b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength)}}
 const {loadBoardGeometry}=await import('../src/components/board/loadBoardGeometry.ts'),result=await loadBoardGeometry(d.baseAssetPath);assert.equal(calls.filter(url=>url.split('?')[0]===d.baseAssetPath).length,1);assert.equal(calls.filter(url=>url.split('?')[0]===d.overlayAssetPath).length,1);assert.equal(result.nodeBounds.filter(n=>n.nodeName===d.nodeName).length,1)
})
