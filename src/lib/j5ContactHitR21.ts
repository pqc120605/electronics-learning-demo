import type {ParsedBoardGlb} from '../components/board/glbParser'
import {getJ5R21GeometryState} from './j5GeometryR21'
import {getJ5R21Target} from './j5MeasurementContactsR21'
import type {J5ContactFace} from './freestyle/j5WireContactFaces'

type Vec=[number,number,number]
export type J5R21SurfaceHit={boardId:string;pinId:string;face:J5ContactFace;sourcePointMm:Vec;/** Metres along the normalized source-model ray. */distance:number}
const sub=(a:readonly number[],b:readonly number[]):Vec=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]]
const cross=(a:readonly number[],b:readonly number[]):Vec=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]
const dot=(a:readonly number[],b:readonly number[])=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]

/** Scale-aware test for the sub-mm copper triangles, without widening a hole into a hit target. */
function triangle(origin:readonly number[],direction:Vec,a:Vec,b:Vec,c:Vec){
 const edge1=sub(b,a),edge2=sub(c,a),normal=cross(edge1,edge2),area=Math.hypot(...normal)
 if(!Number.isFinite(area)||area===0)return undefined
 const p=cross(direction,edge2),det=dot(edge1,p)
 if(Math.abs(det)<=area*1e-12)return undefined
 const delta=sub(origin,a),u=dot(delta,p)/det,q=cross(delta,edge1),v=dot(direction,q)/det
 // One nanometre in source coordinates covers float32 edge rounding only.
 const epsilon=1e-9/Math.max(Math.hypot(...edge1),Math.hypot(...edge2))
 if(u< -epsilon||v< -epsilon||u+v>1+epsilon)return undefined
 const distance=dot(edge2,q)/det
 return Number.isFinite(distance)&&distance>1e-9?{distance,normal:normal.map(n=>n/area) as Vec}:undefined
}
/** Nearest real triangle wins, including non-contact occluders and bore/land walls. */
export function pickJ5ContactR21(geometry:ParsedBoardGlb,origin:readonly number[],direction:readonly number[]):J5R21SurfaceHit|undefined{
 const state=getJ5R21GeometryState(geometry)
 if(state?.state!=='ready'||origin.length!==3||direction.length!==3||!origin.every(Number.isFinite)||!direction.every(Number.isFinite))return undefined
 const length=Math.hypot(...direction)
 if(!Number.isFinite(length)||length<=1e-12)return undefined
 const d=direction.map(n=>n/length) as Vec
 let closest:{distance:number;normal:Vec;node:string}|undefined
 for(const batch of geometry.batches)for(let i=0;i<batch.indices.length;i+=3){
  const point=(vertex:number):Vec=>[batch.positions[vertex*3],batch.positions[vertex*3+1],batch.positions[vertex*3+2]]
  const hit=triangle(origin,d,point(batch.indices[i]),point(batch.indices[i+1]),point(batch.indices[i+2]))
  if(hit&&(!closest||hit.distance<closest.distance))closest={...hit,node:batch.nodeName}
 }
 if(!closest)return undefined
 const match=/^R21_J5_([12])_(TOP|BOTTOM)$/.exec(closest.node),target=getJ5R21Target(state.boardId),contact=target?.contacts.find(c=>c.pad===match?.[1])
 if(!match||!contact)return undefined
 const face:J5ContactFace=match[2]==='TOP'?'top':'bottom',side=face==='top'?1:-1
 if(closest.normal[1]*side<.999||-dot(d,closest.normal)<=1e-5)return undefined
 const point=origin.map((n,i)=>(n+d[i]*closest!.distance)*1000) as Vec
 if(Math.abs(point[1]-contact.viewSurfaceContactPointsMm[face][1])>1e-5)return undefined
 return {boardId:state.boardId,pinId:contact.id,face,sourcePointMm:point,distance:closest.distance}
}
