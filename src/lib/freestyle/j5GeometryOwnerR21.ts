import {j5R21Revision,j5R21ApprovalSha256} from '../j5MeasurementContactsR21'
import {getJ5R21GeometryRequest,getJ5R21GeometryState} from '../j5GeometryR21'
import type {ParsedBoardGlb} from '../../components/board/glbParser'
import type {J5WireGeometryBinding,J5CurrentGeometry} from './j5VerifiedWireEditR21'

export type J5GeometryContextR21={partId:string;boardId:string;assetUrl:string;view:'breadboard'|'3d';identity:string}
export type J5GeometryContextTokenR21={readonly key:string}
export type J5GeometryLoadTicketR21={readonly context:J5GeometryContextTokenR21}

/** Live view ownership is separate from the immutable source hash proof.
 * A previously verified object is not authority for a different/current scene.
 * Tokens are compared by object identity; serialized tokens cannot revive work.
 */
export class J5GeometryOwnerR21 {
 private context?:J5GeometryContextR21
 private token?:J5GeometryContextTokenR21
 private load?:J5GeometryLoadTicketR21
 private loaded?:J5WireGeometryBinding
 private scene?:{token:J5GeometryContextTokenR21;get:J5CurrentGeometry}
 configure(value:J5GeometryContextR21|undefined):J5GeometryContextTokenR21|undefined{
  let valid=false
  try{valid=Boolean(value?.partId&&typeof value.identity==='string'&&(value.view==='breadboard'||value.view==='3d')&&getJ5R21GeometryRequest(value.assetUrl)?.boardId===value.boardId)}catch{/* Unknown/foreign/future scopes remain unavailable. */}
  const key=valid&&value?JSON.stringify([value.partId,value.boardId,value.assetUrl,value.view,value.identity]):undefined
  if(key===this.token?.key)return this.token
  this.context=key&&value?{...value}:undefined
  this.token=key?Object.freeze({key}):undefined
  this.load=undefined;this.loaded=undefined;this.scene=undefined
  return this.token
 }
 begin2D():J5GeometryLoadTicketR21|undefined{
  if(this.context?.view!=='breadboard'||!this.token)return undefined
  this.loaded=undefined
  this.load=Object.freeze({context:this.token})
  return this.load
 }
 complete2D(ticket:J5GeometryLoadTicketR21|undefined,geometry:ParsedBoardGlb):boolean{
  if(!ticket||ticket!==this.load||ticket.context!==this.token||this.context?.view!=='breadboard')return false
  const {partId,boardId,assetUrl}=this.context,binding={partId,boardId,assetUrl,geometry}
  this.loaded=this.matches(binding)?binding:undefined
  return Boolean(this.loaded)
 }
 cancel2D(ticket:J5GeometryLoadTicketR21|undefined):void{
  if(ticket&&ticket===this.load){this.load=undefined;this.loaded=undefined}
 }
 register3D(token:J5GeometryContextTokenR21|undefined,get:J5CurrentGeometry):()=>void{
  if(!token||token!==this.token||this.context?.view!=='3d')return()=>{}
  const lease={token,get};this.scene=lease
  return()=>{if(this.scene===lease)this.scene=undefined}
 }
 private matches(binding:J5WireGeometryBinding|undefined):binding is J5WireGeometryBinding{
  const c=this.context
  if(!c||!binding||binding.partId!==c.partId||binding.boardId!==c.boardId||binding.assetUrl!==c.assetUrl)return false
  const request=getJ5R21GeometryRequest(c.assetUrl),state=getJ5R21GeometryState(binding.geometry)
  return Boolean(request&&state?.state==='ready'&&state.boardId===c.boardId&&state.baseSha256===request.baseSha256&&state.patchSha256===request.patchSha256&&state.revision===j5R21Revision&&state.approvalSha256===j5R21ApprovalSha256)
 }
 get=(partId:string):J5WireGeometryBinding|undefined=>{
  if(!this.context||partId!==this.context.partId)return undefined
  try{
   const scene=this.scene
   const binding=this.context.view==='breadboard'?this.loaded:scene&&scene.token===this.token?scene.get(partId):undefined
   return this.matches(binding)?binding:undefined
  }catch{return undefined}
 }
}
