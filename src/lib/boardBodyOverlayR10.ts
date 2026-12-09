import data from '../data/nanoSmpReferenceBodyR10.json'
import type {ParsedBoardGlb} from '../components/board/glbParser'
export const boardBodyOverlayR10=data
export const boardBodyOverlayR10Approval='ff8a8f19e8f6e157476e94fa582f4633908193862afec40b0407bdad226911c8'
export const getReferenceBodyR10=(id:string)=>id===data.boardId?data:undefined
const fail=(s:string):never=>{throw Error('R10 reference body: '+s)}
async function arraySha(array:Float32Array|Uint16Array|Uint32Array){const bytes=new Uint8Array(array.byteLength);bytes.set(new Uint8Array(array.buffer,array.byteOffset,array.byteLength));return [...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(v=>v.toString(16).padStart(2,'0')).join('')}
/** Hash each decoded buffer as well as the downloaded GLB. Original and R9 objects remain untouched. */
export async function composeBoardBodyOverlayR10(base:ParsedBoardGlb,overlay:ParsedBoardGlb,boardId:string,baseHash:string,overlayHash:string):Promise<ParsedBoardGlb>{
 if(boardId!==data.boardId)fail('wrong target')
 if(data.version!==1||data.approvalSha256!==boardBodyOverlayR10Approval||data.revision!=='MM-NANO-D1-SMP-REFERENCE-R10'||baseHash!==data.baseSha256||overlayHash!==data.overlaySha256)fail('configuration/source hash mismatch')
 if(base.nodeBounds.some(n=>n.nodeName===data.nodeName||n.nodeName==='D1'))fail('duplicate base body')
 if(overlay.nodeBounds.length!==1||overlay.nodeBounds[0].nodeName!==data.nodeName||overlay.batches.length!==data.geometryProof.length)fail('incomplete geometry')
 const node=overlay.nodeBounds[0]
 if(node.min.some((v,a)=>Math.abs(v*1000-data.boundsMm.min[a])>.001||Math.abs(node.max[a]*1000-data.boundsMm.max[a])>.001))fail('geometry envelope mismatch')
 for(let i=0;i<overlay.batches.length;i++){
  const b=overlay.batches[i],proof=data.geometryProof[i]
  if(b.nodeName!==data.nodeName||b.color.some((v,a)=>Math.abs(v-proof.color[a])>1e-6))fail('decoded geometry color mismatch')
  if(await arraySha(b.positions)!==proof.positions||await arraySha(b.normals)!==proof.normals||await arraySha(b.indices)!==proof.indices)fail('decoded geometry proof mismatch')
 }
 return{batches:[...base.batches,...overlay.batches],nodeBounds:[...base.nodeBounds,...overlay.nodeBounds]}
}
