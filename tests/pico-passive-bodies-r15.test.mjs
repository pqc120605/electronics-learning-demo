import assert from 'node:assert/strict'
import{readFileSync,existsSync}from'node:fs'
import{createHash}from'node:crypto'
import{before,after,test}from'node:test'
import{createServer}from'vite'
import path from 'node:path'
import { lockedSources } from './support/locked-sources.mjs'
const bytes=p=>readFileSync(p),hash=b=>createHash('sha256').update(b).digest('hex'),buffer=b=>b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength)
const proposal='docs/software/2026-11-30-pico-r3-passive-bodies-r15-proposal.json',approval='4986ff628f7fbb1eb70d1ac9edb61fe0b35ef4523faa59963e2334e5ce959b12',plan=JSON.parse(bytes(proposal))
let server,load,parse
before(async()=>{const archivedId=path.resolve('src/lib/__r14_source_for_r15.ts').replaceAll('\\','/');server=await createServer({configFile:'vite.config.ts',envDir:false,logLevel:'silent',server:{middlewareMode:true,hmr:false,watch:null},plugins:[{name:'r15-historical-pin-baseline',enforce:'pre',resolveId(id){if(id.endsWith('/src/lib/__r14_source_for_r15.ts'))return archivedId},load(id){if(id===archivedId)return bytes('docs/software/evidence/2026-12-02-board-circuit-pins-r14-baseline.ts.txt').toString('utf8')}}]});load=(await server.ssrLoadModule('/src/lib/boardCatalogModels.ts')).loadBoardCatalogModel;parse=(await server.ssrLoadModule('/src/components/board/glbParser.ts')).parseBoardGlb})
after(async()=>{await server?.close()})
test('R15 approval and seven source inputs match exact user configuration',()=>{
 assert.equal(hash(bytes(proposal)),approval)
 for(const s of plan.sources)assert.equal(hash(bytes(s.path)),s.sha256,s.path)
 assert.equal(plan.bodies.length,29);assert.equal(plan.bodies.filter(p=>p.reference.startsWith('C')).length,16)
 assert.deepEqual(plan.excluded.map(p=>p.ref),['C1','C2','R4','R15'])
})
test('R15 generator derives only two deterministic new files and rejects changed configuration or sources',async()=>{
 assert.ok(existsSync('scripts/generate-pico-passive-bodies-r15.mjs'),'approved R15 generator missing')
 const {deriveR15Artifacts}=await import('../scripts/generate-pico-passive-bodies-r15.mjs')
 const {output,metadata}=deriveR15Artifacts()
 assert.deepEqual([...output.keys()],['public/models/raspberry-pi-pico-passives-r15.glb','src/data/picoPassiveReferenceBodiesR15.json'])
 for(const [p,b]of output)assert.deepEqual(b,bytes(p))
 assert.equal(metadata.approvalSha256,approval)
 for(const s of plan.sources)assert.throws(()=>deriveR15Artifacts({readSource:p=>p===s.path?Buffer.concat([bytes(p),Buffer.from(' ')]):bytes(p)}),/source hash/)
 assert.throws(()=>deriveR15Artifacts({proposalBytes:Buffer.from('{}')}),/approved.*SHA/)
})
test('Pico inspection exposes every approved passive without changing original group or contact identity',async()=>{
 const model=await load('raspberry-pi-pico'),original=(await server.ssrLoadModule('/src/data/raspberryPiBoardModels.ts')).raspberryPiBoardModels.find(m=>m.id===model.id)
 const added=model.features.filter(f=>f.id.startsWith('pico-r3-passive-'))
 assert.equal(added.length,29,'R15 has not reached the actual catalog/bench model')
 assert.deepEqual(model.features.filter(f=>!f.id.startsWith('pico-r3-passive-')&&!['pico-r3-source-c1','pico-r3-source-c2'].includes(f.id)).map(f=>f.id),original.features.map(f=>f.id))
 assert.deepEqual(model.features.filter(f=>f.id.startsWith('pico-r3-source-')).map(f=>f.id),['pico-r3-source-c1','pico-r3-source-c2'],'approved R16 keeps two existing source bodies distinct')
 for(const p of plan.bodies){const f=added.find(f=>f.id===p.featureId);assert.ok(f);assert.equal(f.designator,p.reference);assert.ok(f.name.includes(p.mpn));assert.equal(f.roleEvidence,'source-backed');assert.match(f.safetyNote,/tham chiếu|danh định/);assert.match(f.safetyNote,/không.*(mô phỏng|firmware)/i);assert.equal(f.cadFootprint,undefined,'reference envelope must not invent a new footprint or pad assignment')}
 const before=await load(model.id),again=await load(model.id);assert.deepEqual(before,again)
 // Preserve the old source lock; the approved R21 shared-registry extension is
 // separate evidence, and must not alter this Pico profile or R15 geometry.
 const r14=JSON.parse(bytes('docs/software/2026-11-30-named-pin-inspection-roles-r14-proposal.json')),extension=JSON.parse(bytes('docs/software/2026-12-02-j5-r21-shared-registry-extension.json'))
 assert.equal(extension.approval.sha256,'67dd2fbde5d67e4a81351cc724712caea0981157acec81bf614f6aab57b2c83c');assert.equal(hash(bytes(extension.approval.path)),extension.approval.sha256)
 for(const s of lockedSources(r14.sources))assert.equal(hash(bytes(s.path===extension.baseline.originalPath?extension.baseline.archivePath:s.path)),s.sha256)
 assert.equal(extension.extension.path,extension.baseline.originalPath)
 const historical=await server.ssrLoadModule('/src/lib/__r14_source_for_r15.ts'),current=await server.ssrLoadModule('/src/lib/boardCircuitPins.ts')
 assert.deepEqual(current.getBenchBoardProfile('raspberry-pi-pico'),historical.getBenchBoardProfile('raspberry-pi-pico'))
})
test('R15 composition keeps source buffers, validates each oriented envelope and rejects corrupt or duplicate solids',async()=>{
 assert.ok(existsSync('src/lib/boardBodyOverlayR15.ts'),'R15 composition module missing')
 const r15=await server.ssrLoadModule('/src/lib/boardBodyOverlayR15.ts'),data=r15.boardBodyOverlayR15,base=parse(buffer(bytes('public'+data.baseAssetPath))),overlay=parse(buffer(bytes('public'+data.overlayAssetPath))),compose=o=>r15.composeBoardBodyOverlayR15(base,o,data.boardId,data.baseSha256,data.overlaySha256),result=compose(overlay)
 assert.equal(result.batches.length,base.batches.length+29);assert.equal(result.nodeBounds.length,base.nodeBounds.length+29)
 base.batches.forEach((b,i)=>assert.equal(result.batches[i],b));base.nodeBounds.forEach((n,i)=>assert.equal(result.nodeBounds[i],n))
 for(const p of plan.bodies){const batches=overlay.batches.filter(b=>b.nodeName===p.nodeName);assert.equal(batches.length,1);const batch=batches[0],{basisModel:axes,centerModelMm:center,lengthHeightWidthMm:size}=p.referenceBody
  for(let i=0;i<batch.positions.length;i+=3){const v=[0,1,2].map(a=>batch.positions[i+a]*1000-center[a]);for(const [a,axis]of [axes.length,axes.height,axes.width].entries()){const projected=v.reduce((sum,x,j)=>sum+x*axis[j],0);assert.ok(Math.abs(Math.abs(projected)-size[a]/2)<.00001,p.reference+' body axis '+a)}}
  const node=overlay.nodeBounds.find(n=>n.nodeName===p.nodeName);assert.ok(Math.abs(node.min[1]*1000-.5)<.00001)
 }
 assert.throws(()=>r15.composeBoardBodyOverlayR15(base,overlay,'raspberry-pi-pico-w',data.baseSha256,data.overlaySha256),/target/)
 assert.throws(()=>r15.composeBoardBodyOverlayR15(base,overlay,data.boardId,'0'.repeat(64),data.overlaySha256),/hash/)
 assert.throws(()=>compose({...overlay,batches:overlay.batches.slice(1)}),/incomplete|count/)
 assert.throws(()=>compose({...overlay,nodeBounds:[...overlay.nodeBounds,overlay.nodeBounds[0]]}),/duplicate|count/)
 const displaced=overlay.batches.map((b,i)=>i?b:{...b,positions:Float32Array.from(b.positions,(v,j)=>j%3===0?v+.001:v)})
 assert.throws(()=>compose({...overlay,batches:displaced}),/envelope|corner/)
 const collapsed=overlay.batches.map((b,i)=>i?b:{...b,indices:new Uint16Array(b.indices.length)})
 assert.throws(()=>compose({...overlay,batches:collapsed}),/triangle|degenerate/)
})
test('R15 loader verifies both exact assets and projection follows the45degree source axis',async()=>{
 const r15=await server.ssrLoadModule('/src/lib/boardBodyOverlayR15.ts'),{loadBoardGeometry}=await server.ssrLoadModule('/src/components/board/loadBoardGeometry.ts'),{getBoardTopView,projectTopViewPoint}=await server.ssrLoadModule('/src/lib/boardTopView.ts'),saved=globalThis.fetch,calls=[]
 try{
  globalThis.fetch=async url=>{assert.ok(typeof url==='string'&&url.startsWith('/models/'));calls.push(url);return new Response(bytes('public'+url.split('?')[0]))}
  const geometry=await loadBoardGeometry(r15.boardBodyOverlayR15.baseAssetPath)
  assert.equal(geometry.nodeBounds.filter(n=>n.nodeName.startsWith('REFERENCE_R15_')).length,29)
  assert.equal(calls.length,2);assert.ok(calls[1].includes(r15.boardBodyOverlayR15.overlaySha256.slice(0,12)))
  globalThis.fetch=async()=>new Response(new Uint8Array([1,2,3]));await assert.rejects(loadBoardGeometry(r15.boardBodyOverlayR15.baseAssetPath),/hash|SHA|nguồn/i)
 }finally{globalThis.fetch=saved}
 const top=getBoardTopView('raspberry-pi-pico'),frame={x:50,y:80,width:600,height:1200},p=plan.bodies.find(p=>p.reference==='C6'),body=r15.boardBodyOverlayR15.parts.find(p=>p.reference==='C6'),polygon=r15.projectPicoPassiveBodyR15(top,body,frame)
 assert.equal(polygon.length,4)
 const {basisModel:axes,lengthHeightWidthMm:size,centerModelMm:center}=p.referenceBody
 const expected=[[-1,-1],[-1,1],[1,1],[1,-1]].map(([l,w])=>projectTopViewPoint(top.boundsMm,frame,center.map((v,a)=>v+axes.length[a]*l*size[0]/2+axes.width[a]*w*size[2]/2)))
 polygon.forEach((point,i)=>{assert.ok(Math.abs(point.x-expected[i].x)<1e-6);assert.ok(Math.abs(point.y-expected[i].y)<1e-6)})
 assert.ok(Math.abs(polygon[1].x-polygon[0].x)>.1&&Math.abs(polygon[1].y-polygon[0].y)>.1,'C6 must not become an axis-aligned bbox')
 assert.equal(r15.projectPicoPassiveBodyR15({...top,id:'raspberry-pi-pico-w'},body,frame),null)
 assert.equal(r15.projectPicoPassiveBodyR15({...top,assetSha256:'wrong'},body,frame),null)
 for(const id of ['raspberry-pi-pico-w','raspberry-pi-pico-2','raspberry-pi-pico-2-h'])assert.equal(r15.getBoardBodyOverlayR15(id),undefined)
})
