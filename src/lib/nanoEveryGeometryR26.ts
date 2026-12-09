import data from '../data/nanoEveryUsbTestpointsR26.json'
import {parseBoardGlb,type ParsedBoardGlb} from '../components/board/glbParser'
import {verifiedBoardGeometryHash} from './boardPrimitiveParts'
import {nanoEveryR26Revision,nanoEveryR26ApprovalSha256,nanoEveryR26ScopeIssue,hasNanoEveryR26} from './nanoEveryUsbTestpointsR26'

export type NanoEveryR26GeometryState=Readonly<{
 boardId:string;revision:string;approvalSha256:string;baseSha256:string;patchSha256:string
}&({state:'ready'}|{state:'unavailable';issue:string})>
const states=new WeakMap<ParsedBoardGlb,NanoEveryR26GeometryState>()
const fail=(reason:string):never=>{throw Error('Nano Every R26: '+reason)}
const identity=()=>({boardId:data.target.boardId,revision:nanoEveryR26Revision,approvalSha256:nanoEveryR26ApprovalSha256,baseSha256:data.target.baseAssetSha256,patchSha256:data.patchSha256})
export const getNanoEveryR26GeometryState=(geometry:ParsedBoardGlb)=>states.get(geometry)
const assetPath='/models/board-catalog-remaining-1/arduino-nano-every.glb'
const keys=['mmNanoEveryR26Board','mmNanoEveryR26Source','mmNanoEveryR26Revision','mmNanoEveryR26Sha256','mmNanoEveryR26Patch'] as const
function localUrl(source:string){
 if(!source.startsWith('/')||source.startsWith('//')||/[\\\u0000-\u0020\u007f]/.test(source))return fail('Asset phải ở nguồn local đã khai báo.')
 const url=new URL(source,'https://mach-mo.invalid')
 if(url.origin!=='https://mach-mo.invalid'||url.username||url.password)return fail('Nguồn asset không hợp lệ.')
 return url
}
/** A versioned cache identity is explicit; legacy URLs never acquire scope. */
export function nanoEveryR26AssetUrl(source:string,boardId:string,scope:unknown):string{
 const issue=nanoEveryR26ScopeIssue(boardId,scope)
 if(issue)return fail(issue)
 if(!hasNanoEveryR26(boardId,scope))return source
 getNanoEveryR26GeometryRequest(source)
 const url=localUrl(source)
 if(url.pathname!==assetPath)return fail('Model nguồn không đúng Nano Every V4.0.')
 const values=[boardId,data.target.baseAssetSha256,nanoEveryR26Revision,nanoEveryR26ApprovalSha256,data.patchSha256]
 keys.forEach((key,i)=>url.searchParams.set(key,values[i]))
 return url.pathname+url.search+url.hash
}
export function getNanoEveryR26GeometryRequest(source:string){
 const parsed=new URL(source,'https://mach-mo.invalid'),present=[...parsed.searchParams.keys()].filter(key=>key.startsWith('mmNanoEveryR26'))
 if(!present.length)return undefined
 const url=localUrl(source)
 if(present.length!==keys.length||present.some(key=>!keys.includes(key as typeof keys[number]))||keys.some(key=>url.searchParams.getAll(key).length!==1))return fail('Scope hình học thiếu, trùng hoặc không nhận diện được.')
 const values=[data.target.boardId,data.target.baseAssetSha256,nanoEveryR26Revision,nanoEveryR26ApprovalSha256,data.patchSha256]
 if(url.pathname!==assetPath||keys.some((key,i)=>url.searchParams.get(key)!==values[i]))return fail('Định danh/revision/hash hình học không khớp.')
 return {...data.target,baseAssetPath:assetPath,patchAssetPath:data.patchAssetPath,patchSha256:data.patchSha256}
}

async function hashView(view:ArrayBufferView){
 const copy=new Uint8Array(view.byteLength);copy.set(new Uint8Array(view.buffer,view.byteOffset,view.byteLength))
 if(!globalThis.crypto?.subtle)return fail('SHA-256 chưa sẵn sàng.')
 return [...new Uint8Array(await crypto.subtle.digest('SHA-256',copy.buffer))].map(n=>n.toString(16).padStart(2,'0')).join('')
}
async function verifiedSource(buffer:ArrayBuffer,signal?:AbortSignal){
 signal?.throwIfAborted()
 if(data.revision!==nanoEveryR26Revision||data.approvalSha256!==nanoEveryR26ApprovalSha256)return fail('Cấu hình nguồn không khớp.')
 await verifiedBoardGeometryHash(buffer,data.target.baseAssetSha256)
 signal?.throwIfAborted()
 const base=parseBoardGlb(buffer)
 if(base.batches.some(b=>b.nodeName.startsWith('R26_')))return fail('Không phải model gốc riêng biệt.')
 return base
}

/** The unavailable source remains viewable but is not a geometry activation
 * proof. Callers may recover/inspect legacy contacts without enabling R26. */
export async function nanoEveryR26OriginalGeometry(input:ArrayBuffer,signal?:AbortSignal):Promise<ParsedBoardGlb>{
 const base=await verifiedSource(input.slice(0),signal)
 states.set(base,Object.freeze({...identity(),state:'unavailable',issue:'Chưa tải/xác minh được đồng mặt dưới Nano Every R26. Bản gốc vẫn xem được; chưa mở dây testpoint USB.'}))
 return base
}

/** Private byte snapshots and exact artifact hashes; never mutate the global
 * base geometry or let JSON metadata manufacture a readiness capability. */
export async function composeNanoEveryR26Geometry(baseInput:ArrayBuffer,patchInput:ArrayBuffer,signal?:AbortSignal):Promise<ParsedBoardGlb>{
 const sourceBytes=baseInput.slice(0),patchBytes=patchInput.slice(0)
 const base=await verifiedSource(sourceBytes,signal)
 await verifiedBoardGeometryHash(patchBytes,data.patchSha256)
 signal?.throwIfAborted()
 const patch=parseBoardGlb(patchBytes)
 const names=new Set(data.contacts.map(c=>c.copperGeometry.nodeName))
 if(patch.batches.length!==8||patch.nodeBounds.length!==8||new Set(patch.nodeBounds.map(n=>n.nodeName)).size!==8
  ||patch.nodeBounds.some(n=>!names.has(n.nodeName))||data.patchBuffers.length!==8)return fail('Không đủ tám thân đồng nguồn riêng biệt.')
 await Promise.all(patch.batches.map(async batch=>{
  const expected=data.patchBuffers.find(p=>p.node===batch.nodeName),contact=data.contacts.find(c=>c.copperGeometry.nodeName===batch.nodeName)
  if(!expected||!contact)return fail('Không xác nhận được định danh đồng.')
  const hashes=await Promise.all([batch.positions,batch.normals,batch.indices].map(hashView))
  if(hashes[0]!==expected.positions||hashes[1]!==expected.normals||hashes[2]!==expected.indices)return fail('Buffer đồng không khớp cấu hình.')
  if(batch.color.some((n,i)=>Math.abs(n-contact.copperGeometry.colour[i])>1e-7)
   ||batch.metallic!==contact.copperGeometry.metallic||batch.roughness!==contact.copperGeometry.roughness)return fail('Vật liệu tham chiếu không khớp.')
 }))
 signal?.throwIfAborted()
 const result:ParsedBoardGlb={batches:[...base.batches,...patch.batches],nodeBounds:[...base.nodeBounds,...patch.nodeBounds]}
 states.set(result,Object.freeze({...identity(),state:'ready'}))
 return result
}

type Vec=[number,number,number]
export type NanoEveryR26ContactHit={boardId:string;pinId:string;face:'bottom';sourcePointMm:Vec;distance:number}
const subtract=(a:readonly number[],b:readonly number[]):Vec=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]]
const cross=(a:Vec,b:Vec):Vec=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]
const dot=(a:Vec,b:Vec)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
/** Scale-relative triangle test: a fixed scene epsilon would miss the fine
 * radial triangles of these 1 mm contacts. No widened proximity target. */
function contactTriangle(origin:readonly number[],direction:Vec,a:Vec,b:Vec,c:Vec){
 const e1=subtract(b,a),e2=subtract(c,a),normal=cross(e1,e2),area=Math.hypot(...normal),p=cross(direction,e2),det=dot(e1,p)
 if(!Number.isFinite(area)||area===0||Math.abs(det)<=area*1e-12)return undefined
 const delta=subtract(origin,a),u=dot(delta,p)/det,q=cross(delta,e1),v=dot(direction,q)/det
 const epsilon=1e-9/Math.max(Math.hypot(...e1),Math.hypot(...e2))
 if(u< -epsilon||v< -epsilon||u+v>1+epsilon)return undefined
 const distance=dot(e2,q)/det
 return Number.isFinite(distance)&&distance>1e-9?{distance,normal:normal.map(n=>n/area) as Vec}:undefined
}
/** Select only the nearest real, outward bottom-copper surface of a privately
 * verified geometry. The caller must also check other assembly occluders. */
export function pickNanoEveryR26Contact(geometry:ParsedBoardGlb,origin:readonly number[],direction:readonly number[]):NanoEveryR26ContactHit|undefined{
 const state=states.get(geometry),length=Math.hypot(...direction)
 if(state?.state!=='ready'||origin.length!==3||direction.length!==3||!origin.every(Number.isFinite)||!direction.every(Number.isFinite)||!Number.isFinite(length)||length<=1e-12)return undefined
 const d=direction.map(n=>n/length) as Vec
 let closest:{distance:number;normal:Vec;node:string}|undefined
 for(const batch of geometry.batches)for(let i=0;i<batch.indices.length;i+=3){
  const point=(index:number):Vec=>[batch.positions[index*3],batch.positions[index*3+1],batch.positions[index*3+2]]
  const hit=contactTriangle(origin,d,point(batch.indices[i]),point(batch.indices[i+1]),point(batch.indices[i+2]))
  if(hit&&(!closest||hit.distance<closest.distance))closest={...hit,node:batch.nodeName}
 }
 if(!closest||closest.normal[1]>-.999||-dot(d,closest.normal)<=1e-5)return undefined
 const contact=data.contacts.find(c=>c.copperGeometry.nodeName===closest!.node)
 if(!contact)return undefined
 const sourcePointMm=origin.map((n,i)=>(n+d[i]*closest!.distance)*1000) as Vec
 if(Math.abs(sourcePointMm[1]+contact.copperGeometry.heightMm)>1e-5)return undefined
 return {boardId:state.boardId,pinId:contact.pinId,face:'bottom',sourcePointMm,distance:closest.distance}
}
