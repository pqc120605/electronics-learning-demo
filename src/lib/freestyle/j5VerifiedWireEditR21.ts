import type {ParsedBoardGlb} from '../../components/board/glbParser'
import type {CircuitDocV2,CircuitEndpointV2} from '../circuitDocV2'
import {boardProfileIssue} from '../boardCircuitPins'
import {getJ5R21Target,hasJ5R21,j5CircuitRuntimeIssue,isJ5R21Endpoint} from '../j5MeasurementContactsR21'
import {getJ5R21GeometryRequest,getJ5R21GeometryState} from '../j5GeometryR21'
import {j5WireContactFace,readJ5WireContactFaces} from './j5WireContactFaces'
import type {FreestyleWorkspace} from './freestyleCircuit'

export type J5WireGeometryBinding={partId:string;boardId:string;assetUrl:string;geometry:ParsedBoardGlb}
/** Must query the currently owned view/context at commit time; never serialize this provider. */
export type J5CurrentGeometry=(partId:string)=>J5WireGeometryBinding|undefined
type Workspace=Pick<FreestyleWorkspace,'boardId'|'doc'|'wireContactFaces'>
const issue='J5: tiếp điểm chưa sẵn sàng để nối dây. Giữ bản nháp và xác minh đúng board, nguồn hình học và mặt tiếp xúc hiện hành.'
const key=(end:CircuitEndpointV2)=>end.kind==='pin'?JSON.stringify(['pin',end.partId,end.pinId]):JSON.stringify(['hole',end.holeId])
const pair=(wire:CircuitDocV2['wires'][number])=>[key(wire.from),key(wire.to)].sort().join('|')

function context(doc:CircuitDocV2,end:CircuitEndpointV2,boardId:string){
 if(end.kind!=='pin')return undefined
 const matches=doc.parts.filter(p=>p.id===end.partId),part=matches.length===1?matches[0]:undefined,profile=part?.boardProfile,target=profile&&getJ5R21Target(profile.boardId),contact=target?.contacts.find(c=>c.id===end.pinId)
 if(part?.type!=='board'||!profile||profile.boardId!==boardId||!contact||!hasJ5R21(boardId,profile)||boardProfileIssue(profile))return undefined
 const signature=JSON.stringify([part.id,profile.boardId,profile.revision,profile.measurementContactsRevision,profile.measurementContactsSha256,end.pinId,Object.entries(profile.aliases).sort(([a],[b])=>a.localeCompare(b))])
 return {part,profile,target:target!,contact,signature}
}

/** Default-deny authorization for changed physical contacts; no mutation or runtime permission. */
export function j5VerifiedWireEditIssue(current:Workspace,next:CircuitDocV2,nextFaces:unknown,getCurrent?:J5CurrentGeometry):string|undefined{
 const beforeFaces=readJ5WireContactFaces(current.wireContactFaces,current.doc),afterFaces=readJ5WireContactFaces(nextFaces,next)
 if(!beforeFaces.ok)return beforeFaces.issue
 if(!afterFaces.ok)return afterFaces.issue
 if(new Set(next.wires.map(w=>w.id)).size!==next.wires.length||new Set(next.parts.map(p=>p.id)).size!==next.parts.length)return issue
 for(const wire of next.wires){
  const endpoints=[wire.from,wire.to],physical=endpoints.map(end=>isJ5R21Endpoint(next,end))
  if(!physical.some(Boolean)&&!j5CircuitRuntimeIssue({parts:next.parts,wires:[wire]}))continue
  // Logical aliases may not stand in for a particular source solder contact.
  if(endpoints.some((end,i)=>!physical[i]&&j5CircuitRuntimeIssue({parts:next.parts,wires:[{...wire,from:end,to:end}]})))return issue
  const contexts=endpoints.map((end,i)=>physical[i]?context(next,end,current.boardId):undefined)
  if(physical.some((p,i)=>p&&!contexts[i])||key(wire.from)===key(wire.to))return issue
  const old=current.doc.wires.find(w=>w.id===wire.id)
  let needsProof=!old||pair(old)!==pair(wire)
  for(const [i,endName] of (['from','to'] as const).entries()){
   const c=contexts[i]
   if(!c)continue
   const oldEnd=old&&(['from','to'] as const).find(side=>key(old[side])===key(wire[endName])),previous=oldEnd&&context(current.doc,old![oldEnd],current.boardId)
   if(!previous||previous.signature!==c.signature||!oldEnd||j5WireContactFace(current.doc,current.wireContactFaces,wire.id,oldEnd)!==j5WireContactFace(next,nextFaces,wire.id,endName))needsProof=true
  }
  if(!needsProof)continue
  if(!getCurrent)return issue
  for(const c of contexts){
   if(!c)continue
   try{
    const binding=getCurrent(c.part.id),request=binding&&getJ5R21GeometryRequest(binding.assetUrl),state=binding&&getJ5R21GeometryState(binding.geometry)
    if(!binding||binding.partId!==c.part.id||binding.boardId!==c.profile.boardId||request?.boardId!==c.profile.boardId||state?.state!=='ready'||state.boardId!==c.profile.boardId||state.baseSha256!==c.target.baseSha256||state.patchSha256!==c.target.patchSha256||state.revision!==c.profile.measurementContactsRevision||state.approvalSha256!==c.profile.measurementContactsSha256)return issue
   }catch{return issue}
  }
 }
}
