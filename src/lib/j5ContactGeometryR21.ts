import spec from '../../docs/software/2026-12-01-c6-h2-j5-solder-contacts-r21-proposal.json'
import {parseBoardGlb,type GpuBatch,type NodeBounds,type ParsedBoardGlb} from '../components/board/glbParser'

type Point=[number,number]
type Vec=[number,number,number]
type Contact=typeof spec.targets[number]['contacts'][number]
type Angle={theta:number;outer?:Point}
const TAU=Math.PI*2,EPS=1e-10
export const j5R21ApprovalSha256='67dd2fbde5d67e4a81351cc724712caea0981157acec81bf614f6aab57b2c83c'
const fail=(message:string):never=>{throw Error('J5 R21: '+message)}
const normalAngle=(theta:number)=>(theta%TAU+TAU)%TAU
function addAngle(angles:Angle[],theta:number,outer?:Point){
 theta=normalAngle(theta)
 const existing=angles.find(a=>Math.min(Math.abs(a.theta-theta),TAU-Math.abs(a.theta-theta))<EPS)
 if(existing){if(outer)existing.outer=outer;return}
 angles.push({theta,...outer?{outer}:{}})
}
function outerOnBox(c:Point,rx:number,rz:number,theta:number,box:[number,number,number,number]):Point{
 const dx=rx*Math.cos(theta),dz=rz*Math.sin(theta),[x0,z0,x1,z1]=box
 const tx=Math.abs(dx)<1e-14?Infinity:((dx>0?x1:x0)-c[0])/dx,tz=Math.abs(dz)<1e-14?Infinity:((dz>0?z1:z0)-c[1])/dz,t=Math.min(tx,tz)
 return [tx<=tz?(dx>0?x1:x0):c[0]+dx*t,tz<=tx?(dz>0?z1:z0):c[1]+dz*t]
}
function cornerAngles(angles:Angle[],c:Point,rx:number,rz:number,box:[number,number,number,number],retainOuter:boolean){
 for(const x of [box[0],box[2]])for(const z of [box[1],box[3]])addAngle(angles,Math.atan2((z-c[1])/rz,(x-c[0])/rx),retainOuter?[x,z]:undefined)
}
class Mesh{
 positions:number[]=[];normals:number[]=[];indices:number[]=[]
 triangle(a:Vec,b:Vec,c:Vec,outward:Vec){
  const u=b.map((v,i)=>v-a[i]),v=c.map((v,i)=>v-a[i]),n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]],length=Math.hypot(...n)
  if(!Number.isFinite(length)||length<1e-14)fail('degenerate derived triangle')
  if(n.reduce((sum,value,i)=>sum+value*outward[i],0)<0){[b,c]=[c,b];for(let i=0;i<3;i++)n[i]*=-1}
  const index=this.positions.length/3
  this.positions.push(...a,...b,...c);this.normals.push(...n.map(v=>v/length),...n.map(v=>v/length),...n.map(v=>v/length));this.indices.push(index,index+1,index+2)
 }
 quad(a:Vec,b:Vec,c:Vec,d:Vec,outward:Vec){this.triangle(a,b,c,outward);this.triangle(a,c,d,outward)}
 batch(nodeName:string,materialIndex:number,material:Pick<GpuBatch,'color'|'metallic'|'roughness'>):GpuBatch{
  return {nodeName,materialIndex,color:[...material.color],metallic:material.metallic,roughness:material.roughness,positions:new Float32Array(this.positions.map(v=>v/1000)),normals:new Float32Array(this.normals),indices:new Uint32Array(this.indices)}
 }
}
function ring(mesh:Mesh,contact:Contact,angles:Angle[],outer:Point[],y0:number,y1:number,outerWall:(a:Point,b:Point)=>Vec|undefined){
 const c=contact.sourceCentreModelXzMm as Point,[rx,rz]=contact.drillSizeXzMm.map(v=>v/2),inner=angles.map(a=>[c[0]+rx*Math.cos(a.theta),c[1]+rz*Math.sin(a.theta)] as Point),at=(p:Point,y:number):Vec=>[p[0],y,p[1]]
 for(let i=0;i<angles.length;i++){
  const j=(i+1)%angles.length,mid:Point=[(inner[i][0]+inner[j][0])/2,(inner[i][1]+inner[j][1])/2]
  mesh.quad(at(inner[i],y1),at(outer[i],y1),at(outer[j],y1),at(inner[j],y1),[0,1,0])
  mesh.quad(at(inner[i],y0),at(outer[i],y0),at(outer[j],y0),at(inner[j],y0),[0,-1,0])
  mesh.quad(at(inner[i],y0),at(inner[i],y1),at(inner[j],y1),at(inner[j],y0),[c[0]-mid[0],0,c[1]-mid[1]])
  const wall=outerWall(outer[i],outer[j]);if(wall)mesh.quad(at(outer[i],y0),at(outer[i],y1),at(outer[j],y1),at(outer[j],y0),wall)
 }
}
function bounds(batches:GpuBatch[]):NodeBounds[]{
 const groups=new Map<string,{min:Vec;max:Vec}>()
 for(const b of batches){const group=groups.get(b.nodeName)??{min:[Infinity,Infinity,Infinity] as Vec,max:[-Infinity,-Infinity,-Infinity] as Vec};for(let i=0;i<b.positions.length;i++){const axis=i%3;group.min[axis]=Math.min(group.min[axis],b.positions[i]);group.max[axis]=Math.max(group.max[axis],b.positions[i])}groups.set(b.nodeName,group)}
 return [...groups].map(([nodeName,{min,max}])=>({nodeName,min,max,center:min.map((v,i)=>(v+max[i])/2) as Vec,radius:Math.hypot(...max.map((v,i)=>v-min[i]))/2}))
}

/** Build a separate reference patch, only from the exact original bytes approved by the user. */
export async function createJ5ReplacementR21(source:ArrayBuffer,boardId:string,signal?:AbortSignal):Promise<{patch:ParsedBoardGlb;audit:{boardId:string;sourceHash:string;approvalSha256:string;anglesByPin:Record<string,number[]>}}>{
 signal?.throwIfAborted()
 const target=spec.targets.find(t=>t.boardId===boardId);if(!target)return fail('unknown board variant')
 const sourceHash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',source))).map(v=>v.toString(16).padStart(2,'0')).join('')
 signal?.throwIfAborted();if(sourceHash!==target.baseSha256)fail('original source hash mismatch')
 const parsed=parseBoardGlb(source),pcb=parsed.batches.filter(b=>b.nodeName===target.existingPcb.nodeName)
 if(pcb.length!==2)fail('expected exactly two original PCB primitives')
 const outerMin=target.existingPcb.primitives[0].positions.min.map(v=>v*1000),outerMax=target.existingPcb.primitives[0].positions.max.map(v=>v*1000),split=(target.contacts[0].sourceCentreModelXzMm[0]+target.contacts[1].sourceCentreModelXzMm[0])/2
 const cells=[...target.contacts].sort((a,b)=>a.sourceCentreModelXzMm[0]-b.sourceCentreModelXzMm[0]).map((contact,index)=>{
  const c=contact.sourceCentreModelXzMm as Point,[rx,rz]=contact.drillSizeXzMm.map(v=>v/2),box:[number,number,number,number]=[index?split:outerMin[0],outerMin[2],index?outerMax[0]:split,outerMax[2]],angles:Angle[]=[]
  for(let k=0;k<68;k++)addAngle(angles,k*TAU/68)
  if(contact.landShape==='rectangle'){const [lx,lz]=contact.landSizeXzMm.map(v=>v/2);cornerAngles(angles,c,rx,rz,[c[0]-lx,c[1]-lz,c[0]+lx,c[1]+lz],false)}
  cornerAngles(angles,c,rx,rz,box,true)
  return {contact,c,rx,rz,box,angles}
 })
 // Both cells use the same physical seam vertices: no hidden T-junctions between hole fans.
 const seam=new Set<number>([outerMin[2],outerMax[2]])
 for(const cell of cells)for(const a of cell.angles){const p=a.outer??outerOnBox(cell.c,cell.rx,cell.rz,a.theta,cell.box);if(Math.abs(p[0]-split)<EPS)seam.add(p[1])}
 for(const cell of cells)for(const z of seam)addAngle(cell.angles,Math.atan2((z-cell.c[1])/cell.rz,(split-cell.c[0])/cell.rx),[split,z])
 for(const cell of cells)cell.angles.sort((a,b)=>a.theta-b.theta)
 const anglesByPin:Record<string,number[]>={}
 for(const {contact,angles}of cells){
  const maxGap=Math.max(...angles.map((a,i)=>(angles[(i+1)%angles.length].theta+(i===angles.length-1?TAU:0))-a.theta)),radius=Math.max(...contact.landSizeXzMm,...contact.drillSizeXzMm)/2
  if(angles.length<68||radius*(1-Math.cos(maxGap/2))>spec.geometry.tessellation.maximumCircleSagittaMm)fail('tessellation error bound exceeded')
  anglesByPin[contact.id]=angles.map(a=>a.theta)
 }
 const batches:GpuBatch[]=[]
 for(let index=0;index<2;index++){
  const original=pcb[index],expected=target.existingPcb.primitives[index]
  if(original.materialIndex!==expected.sourceMaterial||original.positions.length!==expected.positions.count*3||original.indices.length!==expected.indexCount)fail('source primitive layout mismatch')
  for(let axis=0;axis<3;axis++){const values=Array.from(original.positions).filter((_,i)=>i%3===axis);if(Math.min(...values)!==expected.positions.min[axis]||Math.max(...values)!==expected.positions.max[axis])fail('source primitive bounds mismatch')}
  const mesh=new Mesh(),y0=expected.positions.min[1]*1000,y1=expected.positions.max[1]*1000
  for(const cell of cells)ring(mesh,cell.contact,cell.angles,cell.angles.map(a=>a.outer??outerOnBox(cell.c,cell.rx,cell.rz,a.theta,cell.box)),y0,y1,(a,b)=>{
   if(Math.abs(a[0]-outerMin[0])<EPS&&Math.abs(b[0]-outerMin[0])<EPS)return [-1,0,0]
   if(Math.abs(a[0]-outerMax[0])<EPS&&Math.abs(b[0]-outerMax[0])<EPS)return [1,0,0]
   if(Math.abs(a[1]-outerMin[2])<EPS&&Math.abs(b[1]-outerMin[2])<EPS)return [0,0,-1]
   if(Math.abs(a[1]-outerMax[2])<EPS&&Math.abs(b[1]-outerMax[2])<EPS)return [0,0,1]
   return undefined
  })
  batches.push(mesh.batch('PCB',original.materialIndex,original))
 }
 for(const contact of target.contacts){
  const cell=cells.find(c=>c.contact.id===contact.id)!,[lx,lz]=contact.landSizeXzMm.map(v=>v/2),outer=cell.angles.map(a=>contact.landShape==='rectangle'?outerOnBox(cell.c,cell.rx,cell.rz,a.theta,[cell.c[0]-lx,cell.c[1]-lz,cell.c[0]+lx,cell.c[1]+lz]):[cell.c[0]+lx*Math.cos(a.theta),cell.c[1]+lz*Math.sin(a.theta)] as Point)
  for(const [face,y0,y1]of [['TOP',spec.geometry.copper.topPlaneYmm,spec.geometry.copper.topOuterYmm],['BOTTOM',spec.geometry.copper.bottomOuterYmm,spec.geometry.copper.bottomPlaneYmm]] as const){
   const mesh=new Mesh();ring(mesh,contact,cell.angles,outer,y0,y1,(a,b)=>[(a[0]+b[0])/2-cell.c[0],0,(a[1]+b[1])/2-cell.c[1]])
   // Reuse the established source material defaults; colour is the approved nominal convention.
   batches.push(mesh.batch(`R21_J5_${contact.pad}_${face}`,batches.length,{color:spec.geometry.copper.colorRgb as Vec,metallic:pcb[0].metallic,roughness:pcb[0].roughness}))
  }
 }
 signal?.throwIfAborted()
 return {patch:{batches,nodeBounds:bounds(batches)},audit:{boardId,sourceHash,approvalSha256:j5R21ApprovalSha256,anglesByPin}}
}
