import {getJ5R21Target,hasJ5R21} from '../j5MeasurementContactsR21'
import type {CircuitDocV2,CircuitEndpointV2} from '../circuitDocV2'

export type J5ContactFace='top'|'bottom'
export type J5WireContactFaces={version:1;byWireId:Record<string,{from?:J5ContactFace;to?:J5ContactFace}>}
type ContactDoc=Pick<CircuitDocV2,'parts'|'wires'>
type End='from'|'to'
type ReadResult={ok:true;value?:J5WireContactFaces}|{ok:false;issue:string;raw:unknown}
const issue='J5: mặt tiếp xúc không hợp lệ; giữ dữ liệu gốc để xuất/khôi phục, không tự lưu đè.'
const forbidden=new Set(['__proto__','prototype','constructor'])
// Input may come from direct callers as well as JSON. Never execute accessors.
function dataRecord(value:unknown):value is Record<string,unknown>{
 if(!value||typeof value!=='object'||Array.isArray(value))return false
 const proto=Object.getPrototypeOf(value)
 return (proto===Object.prototype||proto===null)&&Reflect.ownKeys(value).every(key=>{const descriptor=Object.getOwnPropertyDescriptor(value,key)!;return typeof key==='string'&&!forbidden.has(key)&&descriptor.enumerable&&Object.hasOwn(descriptor,'value')})
}
function contactKey(doc:ContactDoc,end:CircuitEndpointV2):string|undefined{
 if(end.kind!=='pin')return undefined
 const parts=doc.parts.filter(p=>p.id===end.partId),part=parts.length===1?parts[0]:undefined,profile=part?.boardProfile
 if(part?.type!=='board'||!profile||!hasJ5R21(profile.boardId,profile))return undefined
 const target=getJ5R21Target(profile.boardId)
 return target?.contacts.some(c=>c.id===end.pinId)?JSON.stringify([end.partId,profile.boardId,end.pinId,profile.measurementContactsRevision,profile.measurementContactsSha256]):undefined
}
function uniqueWires(doc:ContactDoc){return new Set(doc.wires.map(w=>w.id)).size===doc.wires.length}
/** Discriminated result: callers must retain rejected raw bytes, never normalize them. */
export function readJ5WireContactFaces(raw:unknown,doc:ContactDoc):ReadResult{
 if(raw===undefined)return {ok:true}
 const invalid=():ReadResult=>({ok:false,issue,raw})
 if(!dataRecord(raw)||Object.keys(raw).length!==2||raw.version!==1||!dataRecord(raw.byWireId)||!uniqueWires(doc))return invalid()
 const entries=Object.entries(raw.byWireId)
 if(entries.length>500)return invalid()
 const result:J5WireContactFaces={version:1,byWireId:{}}
 for(const [id,ends] of entries){
  const wire=doc.wires.find(w=>w.id===id)
  if(!wire||!dataRecord(ends)||!Object.keys(ends).length||Object.keys(ends).some(key=>key!=='from'&&key!=='to'))return invalid()
  const copied:{from?:J5ContactFace;to?:J5ContactFace}={}
  for(const end of ['from','to'] as const)if(Object.hasOwn(ends,end)){
   const face=ends[end]
   if((face!=='top'&&face!=='bottom')||!contactKey(doc,wire[end]))return invalid()
   copied[end]=face
  }
  result.byWireId[id]=copied
 }
 return {ok:true,value:result}
}
export function j5WireContactFacesIssue(workspace:{doc:ContactDoc;wireContactFaces?:unknown}):string|undefined{
 const result=readJ5WireContactFaces(workspace.wireContactFaces,workspace.doc)
 return result.ok?undefined:result.issue
}
/** Default top is meaningful only for an otherwise valid scoped endpoint. */
export function j5WireContactFace(doc:ContactDoc,raw:unknown,wireId:string,end:End):J5ContactFace|undefined{
 if(!uniqueWires(doc))return undefined
 const wire=doc.wires.find(w=>w.id===wireId)
 if(!wire||!contactKey(doc,wire[end]))return undefined
 const read=readJ5WireContactFaces(raw,doc)
 return read.ok?(read.value?.byWireId[wireId]?.[end]??'top'):undefined
}
/** Source-model mm, resolved for one particular wire end; never the logical hole centre. */
export function j5WireSurfacePoint(doc:ContactDoc,raw:unknown,wireId:string,end:End):{face:J5ContactFace;pointMm:[number,number,number]}|undefined{
 const face=j5WireContactFace(doc,raw,wireId,end),endpoint=doc.wires.find(w=>w.id===wireId)?.[end]
 if(!face||endpoint?.kind!=='pin')return undefined
 const profile=doc.parts.find(p=>p.id===endpoint.partId)?.boardProfile,contact=profile&&getJ5R21Target(profile.boardId)?.contacts.find(c=>c.id===endpoint.pinId)
 if(!contact)return undefined
 const p=contact.viewSurfaceContactPointsMm[face],pointMm:[number,number,number]=[p[0],p[1],p[2]]
 return {face,pointMm}
}
/** Preserve only the same physical endpoint. A deliberate full reversal swaps hints. */
export function reconcileJ5WireContactFaces(raw:unknown,before:ContactDoc,after:ContactDoc):J5WireContactFaces|undefined{
 const read=readJ5WireContactFaces(raw,before)
 if(!read.ok)throw Error(issue)
 if(!read.value)return undefined
 if(!uniqueWires(after))throw Error(issue)
 const result:J5WireContactFaces={version:1,byWireId:{}}
 for(const [id,faces]of Object.entries(read.value.byWireId)){
  const old=before.wires.find(w=>w.id===id),next=after.wires.find(w=>w.id===id)
  if(!old||!next)continue
  const key=(d:ContactDoc,e:CircuitEndpointV2)=>contactKey(d,e),equal=(a:CircuitEndpointV2,b:CircuitEndpointV2)=>a.kind==='pin'?b.kind==='pin'&&a.partId===b.partId&&a.pinId===b.pinId:b.kind==='hole'&&a.holeId===b.holeId
  const reversed=equal(old.from,next.to)&&equal(old.to,next.from)&&!equal(old.from,old.to)
  const kept:{from?:J5ContactFace;to?:J5ContactFace}={}
  for(const end of ['from','to']as const){const prior=reversed?(end==='from'?'to':'from'):end,oldKey=key(before,old[prior]);if(faces[prior]&&oldKey&&oldKey===key(after,next[end]))kept[end]=faces[prior]}
  if(Object.keys(kept).length)result.byWireId[id]=kept
 }
 return Object.keys(result.byWireId).length?result:undefined
}
export type J5ContactChoiceR21={endpoint:CircuitEndpointV2;face:J5ContactFace}
/** Build only presentation metadata; execution/edit authorization is checked separately. */
export function j5FacesForWireEdit(raw:unknown,before:ContactDoc,after:ContactDoc,wireId:string,choices:Partial<Record<End,J5ContactChoiceR21>>):J5WireContactFaces|undefined{
 const kept=reconcileJ5WireContactFaces(raw,before,after)
 const wire=after.wires.find(w=>w.id===wireId)
 if(!wire)throw Error(issue)
 const result:J5WireContactFaces=kept??{version:1,byWireId:{}}
 for(const end of ['from','to'] as const){
  const choice=choices[end]
  if(!choice)continue
  const endpoint=wire[end],physical=contactKey(after,endpoint)
  if(!physical||contactKey(after,choice.endpoint)!==physical||(choice.face!=='top'&&choice.face!=='bottom'))throw Error(issue)
  result.byWireId[wireId]={...result.byWireId[wireId],[end]:choice.face}
 }
 const read=readJ5WireContactFaces(result,after)
 if(!read.ok)throw Error(issue)
 return Object.keys(result.byWireId).length?read.value:undefined
}
