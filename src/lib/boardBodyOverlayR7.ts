import data from '../data/arduinoUsbProtectionBodiesR7.json'
import approved from '../../docs/software/2026-11-30-arduino-usb-protection-bodies-r7-proposal.json'
import type {ParsedBoardGlb} from '../components/board/glbParser'
export const boardBodyOverlayR7Revision='MM-ARDUINO-USB-PROTECTION-BODIES-R7'
export const boardBodyOverlayR7Approval='63cc108379fefff952229f1eab3af4aa0da65e745f8a90a8b256d956884c7d7c'
export const boardBodyOverlayR7Manufacturer=data.manufacturer
export const boardBodyOverlayR7Targets=data.targets
export const getBoardBodyOverlayR7=(boardIdOrPath:string)=>data.targets.find(target=>target.boardId===boardIdOrPath||target.baseAssetPath===boardIdOrPath.split(/[?#]/,1)[0])
/** Global source X/Z bounds for root's 2D body-outline integration. Footprint lands are separate. */
export function getBoardBodyR7(boardId:string,reference:string){return getBoardBodyOverlayR7(boardId)?.parts.find(part=>part.reference===reference)}
export function getReferenceBodiesR7(boardId:string){
 const target=getBoardBodyOverlayR7(boardId)
 return target?.parts.map(part=>({...part,centreMm:part.boundsMm.min.map((value,axis)=>(value+part.boundsMm.max[axis])/2),
   originalAssetSha256:target.baseSha256,overlaySha256:target.overlaySha256,nominalSizeXyzMm:data.package.nominalOverallSizeXyz,
   endTerminationLengthMm:data.package.nominalEndTerminationLength,referenceGapAbovePadMm:data.package.mounting.selectedGapAbovePadMm,
   colors:data.package.visualColors,
   disclaimer:'R7 · Thân tham chiếu kích thước danh định từ Bourns; không phải STEP hoặc bản quét hãng. Khe hở và màu là quy ước hiển thị; chưa kiểm chứng board thật.'}))??[]
}
function fail(message:string):never {throw Error('R7 reference body: '+message)}
const near=(a:number,b:number)=>Math.abs(a-b)<=.001
export function composeBoardBodyOverlayR7(base:ParsedBoardGlb,overlay:ParsedBoardGlb,boardId:string,verifiedBaseSha256:string,verifiedOverlaySha256:string):ParsedBoardGlb {
 const target=getBoardBodyOverlayR7(boardId),plan=approved.targets.find(target=>target.boardId===boardId)
 if(!target||!plan||target.boardId!==boardId)fail('unsupported target board')
 if(data.version!==1||data.revision!==boardBodyOverlayR7Revision||data.approvalSha256!==boardBodyOverlayR7Approval)fail('configuration provenance mismatch')
 if(target.baseSha256!==plan.sources.find(source=>source.path.endsWith('.glb'))?.sha256||target.baseSha256!==verifiedBaseSha256||target.overlaySha256!==verifiedOverlaySha256)fail('source/overlay SHA hash mismatch')
 if(target.parts.length!==2||new Set(target.parts.map(part=>part.nodeName)).size!==2||overlay.nodeBounds.length!==2||overlay.batches.length!==6)fail('missing or duplicate body configuration')
 const names=new Set(target.parts.map(part=>part.nodeName))
 if(overlay.nodeBounds.some(node=>!names.has(node.nodeName))||overlay.batches.some(batch=>!names.has(batch.nodeName)))fail('unexpected overlay body')
 for(const part of target.parts){
  const source=plan.sites.find(site=>site.reference===part.reference)
  if(!source||part.featureId!==source.featureId||part.nodeName!=='REFERENCE_R7_'+source.reference||part.sourceLiteralValue!==source.sourceLiteralValue||part.footprint!==source.footprint||part.rotationDeg!==source.rotationDeg||part.side!==source.side||JSON.stringify(part.sourcePads)!==JSON.stringify(source.sourcePads))fail('designator/package/source identity mismatch')
  if(base.nodeBounds.some(node=>node.nodeName===part.nodeName||node.nodeName===part.reference))fail('duplicate body in source base')
  const nodes=overlay.nodeBounds.filter(node=>node.nodeName===part.nodeName),batches=overlay.batches.filter(batch=>batch.nodeName===part.nodeName)
  if(nodes.length!==1||batches.length!==3)fail('missing or duplicate complete body')
  const [x,z]=source.sourcePcbCentreXzMm,[length,height,width]=approved.package.nominalOverallSizeXyz,lower=approved.package.mounting.bodyLowerYmm
  const expectedMin=[x-length/2,lower,z-width/2],expectedMax=[x+length/2,lower+height,z+width/2]
  for(let axis=0;axis<3;axis++){
   if(!near(part.boundsMm.min[axis],expectedMin[axis])||!near(part.boundsMm.max[axis],expectedMax[axis])||!near(nodes[0].min[axis]*1000,expectedMin[axis])||!near(nodes[0].max[axis]*1000,expectedMax[axis]))fail('translated/mirrored body bounds or mounting plane mismatch')
  }
  for(const batch of batches){
   if(batch.positions.length!==72||batch.normals.length!==72||batch.indices.length!==36)fail('incomplete nominal body solid')
   for(const index of batch.indices)if(index>=24)fail('invalid nominal body index')
   for(let index=0;index<batch.positions.length;index++){const coordinate=batch.positions[index]*1000,axis=index%3;if(!Number.isFinite(coordinate)||coordinate<expectedMin[axis]-.001||coordinate>expectedMax[axis]+.001)fail('body geometry outside approved envelope')}
  }
 }
 // Append only: original batch objects, typed buffers, colors, materials and draw order retain identity.
 return {batches:[...base.batches,...overlay.batches],nodeBounds:[...base.nodeBounds,...overlay.nodeBounds]}
}
