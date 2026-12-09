import data from '../data/xiaoC3Q1ReferenceBodyR12.json'
import approved from '../../docs/software/2026-11-30-xiao-c3-q1-sot883-reference-r12-1-proposal.json'
import type {ParsedBoardGlb} from '../components/board/glbParser'
import type {BoardModelManifest} from '../components/board/boardSceneTypes'
export const boardBodyOverlayR12=data
export const boardBodyOverlayR12Approval='d736dec730f5540176d33391ae3c76e934d776290494c54b7739b443a46b24cb'
export const getReferenceBodyR12=(id:string)=>id===data.boardId||id.split(/[?#]/,1)[0]===data.baseAssetPath?data:undefined
export const r12BodyNote='R12.1 · Q1 SOT883: thân tham chiếu danh định 1,00 × 0,60 × 0,48 mm theo LRC. Chiều cao khác tên footprint cũ 0,35 mm. Hộp, màu, vùng kim loại và khe hàn giản lược; không phải STEP hay đo board thật. Không gán lại D/G/S hoặc mô phỏng mạch nguồn.'
export function withR12Inspection(model:BoardModelManifest):BoardModelManifest{
 if(model.id!==data.boardId)return model
 const features=model.features.map(f=>f.id!==data.featureId?f:{...f,name:'Q1 · LP0404N3T5G · thân SOT883 tham chiếu R12.1',plainDescription:'MOSFET kênh P theo BOM LP0404N3T5G. Bổ sung thân danh định và ba vùng tiếp xúc theo bản vẽ package hãng.',technicalRole:'Tra cứu package SOT883; tên net CAD giữ nguyên: 1=VBAT, 2=USB_FUSED_5V, 3=VIN. Không thực thi power-path hoặc gán chức năng D/G/S theo suy đoán.',safetyNote:r12BodyNote,cadFootprint:f.cadFootprint?{...f.cadFootprint,has3dBody:true}:undefined})
 const scenes=model.scenes.map(s=>s.id!=='pcb'?s:{...s,hotspots:s.hotspots.map(h=>h.featureId===data.featureId?{...h,label:features.find(f=>f.id===data.featureId)!.name,nodeNames:[data.nodeName]}:h),note:(s.note??'')+' '+r12BodyNote})
 return {...model,features,scenes,hotspots:model.hotspots.map(h=>h.featureId===data.featureId?{...h,nodeNames:[data.nodeName]}:h),audit:model.audit?{...model.audit,sourceRefs:[...model.audit.sourceRefs,{path:'docs/software/2026-11-30-xiao-c3-q1-sot883-reference-r12-1-proposal.json',sha256:boardBodyOverlayR12Approval,role:'User-approved nominal reference R12.1; cad-q1 identity preserved'},{path:'public'+data.overlayAssetPath,sha256:data.overlaySha256,role:'Separate Q1 reference overlay; original unchanged'}]}:model.audit}
}
const fail=(s:string):never=>{throw Error('R12 reference body: '+s)},near=(a:number,b:number)=>Math.abs(a-b)<.001
export function composeBoardBodyOverlayR12(base:ParsedBoardGlb,overlay:ParsedBoardGlb,id:string,baseHash:string,overlayHash:string):ParsedBoardGlb{
 if(id!==data.boardId||data.revision!==approved.id||data.approvalSha256!==boardBodyOverlayR12Approval||baseHash!==data.baseSha256||overlayHash!==data.overlaySha256)fail('configuration/source hash mismatch')
 if(base.nodeBounds.some(n=>n.nodeName===data.nodeName||n.nodeName===data.reference)||overlay.nodeBounds.length!==1||overlay.nodeBounds[0].nodeName!==data.nodeName||overlay.batches.length!==data.solids.length)fail('incomplete/duplicate body')
 const bound=overlay.nodeBounds[0];for(let a=0;a<3;a++)if(!near(bound.min[a]*1000,data.boundsMm.min[a])||!near(bound.max[a]*1000,data.boundsMm.max[a]))fail('envelope mismatch')
 overlay.batches.forEach((b,i)=>{const s=data.solids[i];if(b.nodeName!==data.nodeName||b.positions.length!==72||b.normals.length!==72||b.indices.length!==36||b.indices.some(v=>v>=24)||b.color.some((v,a)=>Math.abs(v-s.color[a])>1e-6))fail('incomplete solid')
  const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];for(let j=0;j<b.positions.length;j++){const a=j%3,v=b.positions[j]*1000;if(!Number.isFinite(v)||!Number.isFinite(b.normals[j])||(!near(v,s.min[a])&&!near(v,s.max[a])))fail('solid outside approved envelope');min[a]=Math.min(min[a],v);max[a]=Math.max(max[a],v)}if(min.some((v,a)=>!near(v,s.min[a])||!near(max[a],s.max[a])))fail('collapsed solid')
 })
 return{batches:[...base.batches,...overlay.batches],nodeBounds:[...base.nodeBounds,...overlay.nodeBounds]}
}
