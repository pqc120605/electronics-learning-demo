import assert from 'node:assert/strict'
import fs from 'node:fs'
import {createHash} from 'node:crypto'
import {before,after,test} from 'node:test'
import {createServer} from 'vite'
const proposal=JSON.parse(fs.readFileSync('docs/software/2026-12-01-c6-h2-j5-solder-contacts-r21-proposal.json'))
const sha=b=>createHash('sha256').update(b).digest('hex'),buffer=b=>b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength)
let server,rayTriangle
before(async()=>{server=await createServer({configFile:false,envDir:false,logLevel:'silent',server:{middlewareMode:true,hmr:false,watch:null},optimizeDeps:{noDiscovery:true,include:[]}});({rayTriangle}=await server.ssrLoadModule('/src/components/board/sceneMath.ts'))})
after(async()=>server?.close())
async function build(target){assert.ok(fs.existsSync('src/lib/j5ContactGeometryR21.ts'),'approved J5 geometry producer missing');const{createJ5ReplacementR21}=await server.ssrLoadModule('/src/lib/j5ContactGeometryR21.ts'),bytes=fs.readFileSync('public'+target.baseAssetPath),before=sha(bytes),result=await createJ5ReplacementR21(buffer(bytes),target.boardId);assert.equal(sha(bytes),before);return result}
function hits(batches,origin,direction){const out=[];for(const b of batches)for(let i=0;i<b.indices.length;i+=3){const points=[0,1,2].map(k=>Array.from(b.positions.slice(b.indices[i+k]*3,b.indices[i+k]*3+3))),distance=rayTriangle(origin,direction,...points);if(distance!==null)out.push({distance,batch:b,normal:Array.from(b.normals.slice(b.indices[i]*3,b.indices[i]*3+3))})}return out.sort((a,b)=>a.distance-b.distance)}
test('R21 preserves the exact approved configuration',()=>{
 assert.equal(sha(fs.readFileSync('docs/software/2026-12-01-c6-h2-j5-solder-contacts-r21-proposal.json')),'67dd2fbde5d67e4a81351cc724712caea0981157acec81bf614f6aab57b2c83c')
})
const researchArchives=proposal.researchEvidence.map(input=>({...input,path:'docs/software/evidence/2026-12-02-'+input.path.split('/').at(-1)}))
test('R21 verifies every locked source and research input',{
 skip:[...proposal.sources,...researchArchives].every(input=>fs.existsSync(input.path))?false:'Requires the original R21 drawings and research files.',
},()=>{
 for(const source of proposal.sources)assert.equal(sha(fs.readFileSync(source.path)),source.sha256)
 for(const input of researchArchives)assert.equal(sha(fs.readFileSync(input.path)),input.sha256)
})
for(const target of proposal.targets)test(target.boardId+' has two source-material perforated layers and four outward copper rings',async()=>{
 const{patch,audit}=await build(target),pcb=patch.batches.filter(b=>b.nodeName==='PCB'),copper=patch.batches.filter(b=>b.nodeName.startsWith('R21_J5_'))
 assert.equal(pcb.length,2);assert.equal(copper.length,4);assert.equal(patch.nodeBounds.filter(n=>n.nodeName==='PCB').length,1)
 for(const contact of target.contacts){
  const [x,z]=contact.sourceCentreModelXzMm.map(v=>v/1000),[rx,rz]=contact.drillSizeXzMm.map(v=>v/2000)
  for(const [dx,dz]of [[0,0],[rx*.8,0],[0,rz*.8],[-rx*.5,rz*.5]])for(const side of [1,-1])assert.equal(hits(patch.batches,[x+dx,side*.01,z+dz],[0,-side,0]).length,0,contact.id+' open through both PCB layers/copper')
  for(const [face,side]of [['top',1],['bottom',-1]]){
   const p=contact.viewSurfaceContactPointsMm[face].map(v=>v/1000),hit=hits(patch.batches,[p[0],side*.01,p[2]],[0,-side,0])[0]
   assert.ok(hit,contact.id+'/'+face);assert.equal(hit.batch.nodeName,`R21_J5_${contact.pad}_${face.toUpperCase()}`);assert.ok(hit.normal[1]*side>.999)
   assert.ok(Math.abs((side*.01-side*hit.distance)-p[1])<1e-8)
  }
  const corner=hits(patch.batches,[x+contact.landSizeXzMm[0]*.00045,.01,z+contact.landSizeXzMm[1]*.00045],[0,-1,0])[0]
  assert.ok(corner);assert.equal(corner.batch.nodeName,contact.landShape==='rectangle'?`R21_J5_${contact.pad}_TOP`:'PCB','source rectangle/circle distinction')
  for(const face of ['TOP','BOTTOM']){const batch=copper.find(b=>b.nodeName===`R21_J5_${contact.pad}_${face}`);for(const axis of [0,2]){const values=Array.from(batch.positions).filter((_,i)=>i%3===axis),centre=contact.sourceCentreModelXzMm[axis===0?0:1]/1000,radius=contact.landSizeXzMm[axis===0?0:1]/2000;assert.ok(Math.abs(Math.min(...values)-(centre-radius))<1e-8);assert.ok(Math.abs(Math.max(...values)-(centre+radius))<1e-8)}}
  const angles=audit.anglesByPin[contact.id],sorted=[...angles].sort((a,b)=>a-b),gaps=sorted.map((a,i)=>(sorted[(i+1)%sorted.length]+(i===sorted.length-1?Math.PI*2:0))-a),radius=Math.max(...contact.landSizeXzMm)/2
  assert.ok(sorted.length>=68);assert.ok(radius*(1-Math.cos(Math.max(...gaps)/2))<=.001)
 }
 for(let i=0;i<2;i++){
  assert.equal(pcb[i].materialIndex,target.existingPcb.primitives[i].sourceMaterial)
  for(let axis=0;axis<3;axis++){const values=Array.from(pcb[i].positions).filter((_,index)=>index%3===axis);assert.equal(Math.min(...values),target.existingPcb.primitives[i].positions.min[axis]);assert.equal(Math.max(...values),target.existingPcb.primitives[i].positions.max[axis])}
 }
})
test('each separate source layer and copper ring is closed with finite outward triangles',async()=>{
 for(const target of proposal.targets){const{patch}=await build(target)
  for(const batch of patch.batches){const edges=new Map();let signedVolume=0
   for(let i=0;i<batch.indices.length;i+=3){const p=[0,1,2].map(k=>Array.from(batch.positions.slice(batch.indices[i+k]*3,batch.indices[i+k]*3+3))),u=p[1].map((v,a)=>v-p[0][a]),v=p[2].map((v,a)=>v-p[0][a]),cross=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]],area=Math.hypot(...cross)
    assert.ok(Number.isFinite(area)&&area>1e-20,'nondegenerate triangle '+batch.nodeName)
    const normal=Array.from(batch.normals.slice(batch.indices[i]*3,batch.indices[i]*3+3));assert.ok(Math.abs(Math.hypot(...normal)-1)<1e-5);assert.ok(cross.reduce((sum,x,a)=>sum+x*normal[a],0)>0)
    signedVolume+=(p[0][0]*(p[1][1]*p[2][2]-p[1][2]*p[2][1])+p[0][1]*(p[1][2]*p[2][0]-p[1][0]*p[2][2])+p[0][2]*(p[1][0]*p[2][1]-p[1][1]*p[2][0]))/6
    for(let a=0;a<3;a++){const key=[p[a].join(','),p[(a+1)%3].join(',')].sort().join('|');edges.set(key,(edges.get(key)??0)+1)}
   }
   for(const count of edges.values())assert.equal(count,2,'watertight per primitive '+batch.nodeName)
   assert.ok(signedVolume>0,'outward closed shell '+batch.nodeName)
  }
 }
})
test('unknown variants, mutated original buffers and cancellation fail before geometry creation',async()=>{
 assert.ok(fs.existsSync('src/lib/j5ContactGeometryR21.ts'),'approved J5 geometry producer missing')
 const{createJ5ReplacementR21}=await server.ssrLoadModule('/src/lib/j5ContactGeometryR21.ts'),bytes=fs.readFileSync('public'+proposal.targets[0].baseAssetPath),changed=Buffer.from(bytes);changed[changed.length-1]^=1
 await assert.rejects(createJ5ReplacementR21(buffer(changed),proposal.targets[0].boardId));await assert.rejects(createJ5ReplacementR21(buffer(bytes),'other-board'))
 const controller=new AbortController();controller.abort();await assert.rejects(createJ5ReplacementR21(buffer(bytes),proposal.targets[0].boardId,controller.signal),e=>e.name==='AbortError')
})
