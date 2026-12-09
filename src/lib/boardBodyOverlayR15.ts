import data from '../data/picoPassiveReferenceBodiesR15.json'
import type{BoardFeature,BoardModelManifest}from'../components/board/boardSceneTypes'
import type{ParsedBoardGlb}from'../components/board/glbParser'
import{projectTopViewPoint,type BoardTopView}from'./boardTopView'
export const boardBodyOverlayR15=data
export const boardBodyOverlayR15Approval='4986ff628f7fbb1eb70d1ac9edb61fe0b35ef4523faa59963e2334e5ce959b12'
const baseSha='aa1b6f4bb7b95187569451feb6f5d1f0ff4eb2b5ab42791d68a25c9e320f2671'
export type PicoPassiveBodyR15=typeof data.parts[number]
export const getBoardBodyOverlayR15=(id:string)=>id===data.boardId||id.split(/[?#]/,1)[0]===data.baseAssetPath?data:undefined
const note='R15 · Thân hộp tham chiếu theo kích thước BOM; màu và khoảng hàn0mm là quy ước danh định, không phải STEP hãng hoặc đo board thật. PCB R3a và STEP/BOM/schematic R3 chưa xác minh cùng revision sản xuất. Không thêm mô phỏng điện, nguồn, firmware hoặc chân nối dây.'
/** Only descriptive inspection data is added. Existing circuit/pad identities are untouched. */
export function withPicoPassiveInspectionR15(model:BoardModelManifest):BoardModelManifest{
 if(model.id!==data.boardId||model.assetUrl.split(/[?#]/,1)[0]!==data.baseAssetPath||model.assetVersion!==baseSha.slice(0,12))return model
 const ids=new Set(data.parts.map(p=>p.featureId)),present=model.features.filter(f=>ids.has(f.id))
 if(present.length){if(present.length===29&&new Set(present.map(f=>f.id)).size===29)return model;throw Error('R15 incomplete/duplicate inspection metadata')}
 const features:BoardFeature[]=data.parts.map(p=>({id:p.featureId,designator:p.reference,name:`${p.reference} · ${p.mpn} · thân tham chiếu R15`,plainDescription:`${p.reference.startsWith('C')?'Tụ điện':'Điện trở'} ${p.valueLiteral} theo BOM ${p.manufacturer}; kích thước vỏ hộp danh định lấy từ BOM nguồn.`,technicalRole:p.inspectionRole,connection:`CAD R3a giữ nguyên: ${p.sourceFootprint.padsUnchanged.map(pad=>'pad '+pad.number+' = '+pad.net).join(' · ')}. Chỉ tra cứu; không tạo đầu nối mới.`,safetyNote:note,placementReason:'Tâm từ footprint CAD; trục dài theo cặp pad nguồn. Không dời pad hoặc tự đổi dây.',placementEvidence:'cad',roleEvidence:'source-backed',relatedLessonPartIds:[]}))
 const hotspots=data.parts.map(p=>({id:p.featureId,featureId:p.featureId,label:features.find(f=>f.id===p.featureId)!.name,nodeNames:[p.nodeName]}))
 return {...model,features:[...model.features,...features],hotspots:[...model.hotspots,...hotspots],scenes:model.scenes.map(scene=>scene.id!=='pcb'?scene:{...scene,hotspots:[...scene.hotspots,...hotspots]}),audit:model.audit?{...model.audit,sourceRefs:[...model.audit.sourceRefs,{path:'docs/software/2026-11-30-pico-r3-passive-bodies-r15-proposal.json',sha256:boardBodyOverlayR15Approval,role:'Exact user-approved29 nominal reference envelopes; no physical assembly validation'},{path:'public'+data.overlayAssetPath,sha256:data.overlaySha256,role:'Separate R15 view overlay; original assets unchanged'}],auditNotes:[...model.audit.auditNotes,note]}:model.audit}
}
/** Top face polygon retains the actual approved body axes, including45degreeC6. */
export function projectPicoPassiveBodyR15(top:BoardTopView,body:PicoPassiveBodyR15,frame={x:0,y:0,width:top.width,height:top.height}){
 if(top.id!==data.boardId||top.assetSha256!==baseSha||!data.parts.some(p=>p.featureId===body.featureId))return null
 const points=body.topCornersMm.map(point=>projectTopViewPoint(top.boundsMm,frame,point))
 return points.every((point):point is {x:number;y:number}=>point!==null)?points:null
}
const fail=(s:string):never=>{throw Error('R15 reference body: '+s)},near=(a:number,b:number)=>Math.abs(a-b)<.00001
export function composeBoardBodyOverlayR15(base:ParsedBoardGlb,overlay:ParsedBoardGlb,id:string,sourceHash:string,overlayHash:string):ParsedBoardGlb{
 if(id!==data.boardId)fail('wrong target')
 if(data.version!==1||data.revision!=='MM-PICO-R3-PASSIVE-REFERENCE-BODIES-R15'||data.approvalSha256!==boardBodyOverlayR15Approval||data.baseSha256!==baseSha||sourceHash!==baseSha||overlayHash!==data.overlaySha256)fail('configuration/source hash mismatch')
 if(data.parts.length!==29||new Set(data.parts.map(p=>p.featureId)).size!==29||new Set(data.parts.map(p=>p.nodeName)).size!==29||overlay.batches.length!==29||overlay.nodeBounds.length!==29||new Set(overlay.nodeBounds.map(n=>n.nodeName)).size!==29)fail('incomplete/duplicate count')
 for(const part of data.parts){
  if(base.nodeBounds.some(n=>n.nodeName===part.nodeName))fail('duplicate base body')
  const nodes=overlay.nodeBounds.filter(n=>n.nodeName===part.nodeName),batches=overlay.batches.filter(b=>b.nodeName===part.nodeName),spec=part.referenceBody
  if(nodes.length!==1||batches.length!==1)fail('incomplete body')
  for(let a=0;a<3;a++)if(!near(nodes[0].min[a]*1000,part.boundsMm.min[a])||!near(nodes[0].max[a]*1000,part.boundsMm.max[a]))fail('envelope mismatch')
  const batch=batches[0],axes=[spec.basisModel.length,spec.basisModel.height,spec.basisModel.width],size=spec.lengthHeightWidthMm
  if(batch.positions.length!==72||batch.normals.length!==72||batch.indices.length!==36||batch.indices.some(i=>i<0||i>=24)||batch.color.some((v,a)=>Math.abs(v-spec.colorRgba[a])>1e-6))fail('incomplete solid/color')
  const vertices:number[][]=[]
  for(let i=0;i<72;i+=3){
   const position=Array.from(batch.positions.slice(i,i+3),v=>v*1000),normal=Array.from(batch.normals.slice(i,i+3)),relative=position.map((v,a)=>v-spec.centerModelMm[a]);vertices.push(position)
   if([...position,...normal].some(v=>!Number.isFinite(v)))fail('nonfinite solid')
   const local=axes.map(axis=>axis.reduce((sum,v,a)=>sum+v*relative[a],0)),n=axes.map(axis=>axis.reduce((sum,v,a)=>sum+v*normal[a],0))
   if(local.some((v,a)=>!near(Math.abs(v),size[a]/2)))fail('corner outside approved envelope')
   if(n.filter(v=>near(Math.abs(v),1)).length!==1||n.some(v=>!near(v,0)&&!near(Math.abs(v),1)))fail('normal outside approved basis')
  }
  let area=0
  for(let i=0;i<36;i+=3){const [a,b,c]=Array.from(batch.indices.slice(i,i+3),id=>vertices[id]),ab=b.map((v,j)=>v-a[j]),ac=c.map((v,j)=>v-a[j]),cross=[ab[1]*ac[2]-ab[2]*ac[1],ab[2]*ac[0]-ab[0]*ac[2],ab[0]*ac[1]-ab[1]*ac[0]],normal=Array.from(batch.normals.slice(batch.indices[i]*3,batch.indices[i]*3+3)),magnitude=Math.hypot(...cross)
   if(magnitude<1e-7||cross.reduce((sum,v,a)=>sum+v*normal[a],0)<=0)fail('degenerate/reversed triangle');area+=magnitude/2
  }
  if(Math.abs(area-2*(size[0]*size[1]+size[1]*size[2]+size[0]*size[2]))>.0001)fail('incomplete triangle surface')
 }
 return{batches:[...base.batches,...overlay.batches],nodeBounds:[...base.nodeBounds,...overlay.nodeBounds]}
}
