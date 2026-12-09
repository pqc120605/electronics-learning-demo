import {parseBoardGlb,type GpuBatch,type ParsedBoardGlb} from '../components/board/glbParser'
import {verifiedBoardGeometryHash} from './boardPrimitiveParts'
import {getJ5R21Target,hasJ5R21,j5ScopeIssue,j5R21Revision,j5R21ApprovalSha256} from './j5MeasurementContactsR21'

type Target=NonNullable<ReturnType<typeof getJ5R21Target>>
type StateBase={boardId:string;baseSha256:string;patchSha256:string;revision:string;approvalSha256:string}
export type J5R21GeometryState=Readonly<StateBase&({state:'ready'}|{state:'unavailable';issue:string})>
const states=new WeakMap<ParsedBoardGlb,J5R21GeometryState>()
const keys=['mmJ5Board','mmJ5Source','mmJ5Revision','mmJ5Sha256','mmJ5Patch'] as const
const fail=(text:string):never=>{throw Error('J5 R21: '+text)}
const baseState=(target:Target):StateBase=>({boardId:target.boardId,baseSha256:target.baseSha256,patchSha256:target.patchSha256,revision:j5R21Revision,approvalSha256:j5R21ApprovalSha256})
export const getJ5R21GeometryState=(geometry:ParsedBoardGlb)=>states.get(geometry)

function relativeUrl(source:string){
 if(!source.startsWith('/')||source.startsWith('//')||/[\\\u0000-\u0020\u007f]/.test(source))return fail('asset request must stay on the documented local origin')
 const url=new URL(source,'https://mach-mo.invalid')
 if(url.origin!=='https://mach-mo.invalid'||url.username||url.password)return fail('foreign asset origin')
 return url
}
/** A distinct URL is also the scene cache key; never rewrite a global source asset. */
export function j5R21AssetUrl(source:string,boardId:string,scope:unknown):string{
 const issue=j5ScopeIssue(boardId,scope)
 if(issue)return fail(issue)
 if(!hasJ5R21(boardId,scope))return source
 // An existing explicit request must already be valid; never re-sign a future,
 // duplicated or foreign URL by overwriting its discriminants.
 getJ5R21GeometryRequest(source)
 const target=getJ5R21Target(boardId)!,url=relativeUrl(source)
 if(url.pathname!==target.baseAssetPath)return fail('scope/source board variant mismatch')
 const values=[boardId,target.baseSha256,j5R21Revision,j5R21ApprovalSha256,target.patchSha256]
 keys.forEach((key,i)=>url.searchParams.set(key,values[i]))
 return url.pathname+url.search+url.hash
}
export function getJ5R21GeometryRequest(source:string):Target|undefined{
 const parsed=new URL(source,'https://mach-mo.invalid'),present=[...parsed.searchParams.keys()].filter(key=>key.startsWith('mmJ5'))
 if(!present.length)return undefined
 const url=relativeUrl(source)
 if(present.length!==keys.length||present.some(key=>!keys.includes(key as typeof keys[number]))||keys.some(key=>url.searchParams.getAll(key).length!==1))return fail('incomplete or duplicate geometry scope')
 const target=getJ5R21Target(url.searchParams.get('mmJ5Board')!)
 if(!target||url.pathname!==target.baseAssetPath||url.searchParams.get('mmJ5Source')!==target.baseSha256||url.searchParams.get('mmJ5Revision')!==j5R21Revision||url.searchParams.get('mmJ5Sha256')!==j5R21ApprovalSha256||url.searchParams.get('mmJ5Patch')!==target.patchSha256)return fail('unsupported geometry identity/revision/hash')
 return target
}
async function hashView(view:ArrayBufferView){
 const copy=new Uint8Array(view.byteLength);copy.set(new Uint8Array(view.buffer,view.byteOffset,view.byteLength))
 if(!globalThis.crypto?.subtle)return fail('SHA-256 unavailable')
 return [...new Uint8Array(await crypto.subtle.digest('SHA-256',copy.buffer))].map(v=>v.toString(16).padStart(2,'0')).join('')
}
async function verifyBuffers(batches:GpuBatch[],expected:Target['patchBuffers']){
 if(batches.length!==expected.length)return fail('primitive count mismatch')
 await Promise.all(batches.map(async(batch,index)=>{
  const locked=expected[index],hashes=await Promise.all([batch.positions,batch.normals,batch.indices].map(hashView))
  if(batch.nodeName!==locked.node||hashes[0]!==locked.positions||hashes[1]!==locked.normals||hashes[2]!==locked.indices)return fail('consumer buffer identity mismatch')
 }))
}
async function sourceGeometry(buffer:ArrayBuffer,target:Target,signal?:AbortSignal){
 signal?.throwIfAborted()
 await verifiedBoardGeometryHash(buffer,target.baseSha256)
 signal?.throwIfAborted()
 const base=parseBoardGlb(buffer),pcb=base.batches.filter(b=>b.nodeName==='PCB')
 await verifyBuffers(pcb,target.sourcePcbBuffers)
 if(base.nodeBounds.filter(n=>n.nodeName==='PCB').length!==1||base.batches.some(b=>b.nodeName.startsWith('R21_J5_')))return fail('duplicate or missing source PCB identity')
 signal?.throwIfAborted()
 return base
}
/** Verified original fallback carries an unavailable state, never an activation proof. */
export async function j5R21OriginalGeometry(input:ArrayBuffer,boardId:string,signal?:AbortSignal):Promise<ParsedBoardGlb>{
 const target=getJ5R21Target(boardId)
 if(!target)return fail('unsupported source board')
 const base=await sourceGeometry(input.slice(0),target,signal)
 states.set(base,Object.freeze({...baseState(target),state:'unavailable',issue:'J5: chưa tải/xác minh được tiếp điểm. Bản gốc vẫn xem được; chưa mở nối dây J5.'}))
 return base
}
/** Parse private snapshots of verified bytes; JSON metadata cannot forge readiness. */
export async function composeJ5R21Geometry(baseInput:ArrayBuffer,patchInput:ArrayBuffer,boardId:string,signal?:AbortSignal):Promise<ParsedBoardGlb>{
 const target=getJ5R21Target(boardId)
 if(!target)return fail('unsupported target board')
 const source=baseInput.slice(0),patchBytes=patchInput.slice(0),base=await sourceGeometry(source,target,signal)
 await verifiedBoardGeometryHash(patchBytes,target.patchSha256)
 signal?.throwIfAborted()
 const patch=parseBoardGlb(patchBytes)
 await verifyBuffers(patch.batches,target.patchBuffers)
 const names=new Set(['PCB','R21_J5_1_TOP','R21_J5_1_BOTTOM','R21_J5_2_TOP','R21_J5_2_BOTTOM'])
 if(patch.nodeBounds.length!==5||new Set(patch.nodeBounds.map(n=>n.nodeName)).size!==5||patch.nodeBounds.some(n=>!names.has(n.nodeName)))return fail('replacement node identity mismatch')
 const old=base.batches.filter(b=>b.nodeName==='PCB'),pcb=patch.batches.filter(b=>b.nodeName==='PCB')
 if(pcb.length!==2||pcb.some((b,i)=>b.materialIndex!==old[i].materialIndex||JSON.stringify([b.color,b.metallic,b.roughness])!==JSON.stringify([old[i].color,old[i].metallic,old[i].roughness])))return fail('source PCB material changed')
 let index=0
 const result:ParsedBoardGlb={batches:[...base.batches.map(b=>b.nodeName==='PCB'?pcb[index++]:b),...patch.batches.filter(b=>b.nodeName!=='PCB')],nodeBounds:[...base.nodeBounds.map(n=>n.nodeName==='PCB'?patch.nodeBounds.find(p=>p.nodeName==='PCB')!:n),...patch.nodeBounds.filter(n=>n.nodeName!=='PCB')]}
 signal?.throwIfAborted()
 states.set(result,Object.freeze({...baseState(target),state:'ready'}))
 return result
}
