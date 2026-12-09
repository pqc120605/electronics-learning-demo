import data from '../data/nanoTajReferenceBodiesR9.json'
import approved from '../../docs/software/2026-11-30-nano-taj-reference-bodies-r9-proposal.json'
import type {ParsedBoardGlb} from '../components/board/glbParser'
import {projectTopViewPoint,type BoardTopView} from './boardTopView'
export const boardBodyOverlayR9=data
export const boardBodyOverlayR9Approval='0f07026a3836ecf0b063da282daf4782a9b0825cd33e70c456c4b53c1d7d2615'
export const getBoardBodyOverlayR9=(idOrPath:string)=>idOrPath===data.boardId||idOrPath.split(/[?#]/,1)[0]===data.baseAssetPath?data:undefined
export function getReferenceBodiesR9(boardId:string){return boardId===data.boardId?data.parts.map(p=>({...p,originalAssetSha256:data.baseSha256,disclaimer:'R9 · Thân TAJ case A kích thước danh định 3,20 × 1,60 × 1,60 mm. Hộp, màu, chân giản lược và khe hở là quy ước tham chiếu; không phải STEP hãng. Chưa kiểm chứng board thật.'})):[]}
export type NanoTajBody=ReturnType<typeof getReferenceBodiesR9>[number]
/** Catalog is a mirrored bottom view; bench contact overlay retains its existing source-XZ frame. */
export function projectNanoTajBody(top:BoardTopView,body:{originalAssetSha256?:string;side:string;boundsMm:{min:readonly number[];max:readonly number[]}},back:boolean,frame={x:0,y:0,width:top.width,height:top.height},mirror=true){
 if(!back||body.side!=='back'||body.originalAssetSha256!==top.assetSha256)return null
 const {min,max}=body.boundsMm
 if(min.length!==3||max.length!==3||[...min,...max].some(v=>!Number.isFinite(v))||max.some((v,i)=>v<=min[i]))return null
 const a=projectTopViewPoint(top.boundsMm,frame,min),b=projectTopViewPoint(top.boundsMm,frame,max)
 return a&&b?{x:mirror?frame.x+frame.width-(b.x-frame.x):a.x,y:a.y,width:b.x-a.x,height:b.y-a.y}:null
}
const fail=(s:string):never=>{throw Error('R9 reference body: '+s)},near=(a:number,b:number)=>Math.abs(a-b)<.001
export function composeBoardBodyOverlayR9(base:ParsedBoardGlb,overlay:ParsedBoardGlb,boardId:string,baseHash:string,overlayHash:string):ParsedBoardGlb{
 if(boardId!==data.boardId)fail('wrong target')
 if(data.version!==1||data.revision!==approved.id||data.approvalSha256!==boardBodyOverlayR9Approval||baseHash!==data.baseSha256||baseHash!==approved.preservation.originalGlbSha256||overlayHash!==data.overlaySha256)fail('configuration/source hash mismatch')
 if(overlay.batches.length!==8||overlay.nodeBounds.length!==2)fail('incomplete or duplicate geometry')
 for(const part of data.parts){
  const plan=approved.targets.find(p=>p.reference===part.reference)
  if(!plan||part.featureId!==plan.stableFeatureId||part.nodeName!==plan.overlayNode||part.sourceSide!=='back'||JSON.stringify(part.sourcePads)!==JSON.stringify(plan.sourcePads))fail('source identity mismatch')
  if(base.nodeBounds.some(n=>n.nodeName===part.nodeName||n.nodeName===part.reference))fail('duplicate base body')
  const nodes=overlay.nodeBounds.filter(n=>n.nodeName===part.nodeName),batches=overlay.batches.filter(b=>b.nodeName===part.nodeName)
  if(nodes.length!==1||batches.length!==4)fail('incomplete complete-body geometry')
  for(let axis=0;axis<3;axis++)if(!near(nodes[0].min[axis]*1000,part.boundsMm.min[axis])||!near(nodes[0].max[axis]*1000,part.boundsMm.max[axis]))fail('envelope mismatch')
  for(let s=0;s<4;s++){
   const b=batches[s],solid=part.solids[s]
   if(b.positions.length!==72||b.normals.length!==72||b.indices.length!==36||b.indices.some(i=>i>=24))fail('incomplete solid')
   if(solid.color.some((v,a)=>Math.abs(v-b.color[a])>1e-6))fail('solid color mismatch')
   const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity]
   for(let i=0;i<b.positions.length;i++){const v=b.positions[i]*1000,a=i%3;if(!Number.isFinite(v)||!Number.isFinite(b.normals[i])||(!near(v,solid.min[a])&&!near(v,solid.max[a])))fail('solid outside approved envelope');min[a]=Math.min(min[a],v);max[a]=Math.max(max[a],v)}
   if(min.some((v,a)=>!near(v,solid.min[a])||!near(max[a],solid.max[a])))fail('collapsed solid')
  }
 }
 return{batches:[...base.batches,...overlay.batches],nodeBounds:[...base.nodeBounds,...overlay.nodeBounds]}
}
