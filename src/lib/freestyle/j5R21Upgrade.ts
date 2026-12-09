import {parseFreestyleWorkspace,type FreestyleWorkspace} from './freestyleCircuit'
import {getJ5R21Target,hasJ5R21,j5R21Revision,j5R21ApprovalSha256,j5R21Scope,j5CircuitRuntimeIssue} from '../j5MeasurementContactsR21'
import {j5WireContactFacesIssue} from './j5WireContactFaces'
import {withBoardPinProfile} from '../boardCircuitPins'
import {freestylePresentation} from './freestylePresentation'
import {archiveFreestyle} from './freestyleDrafts'
import {projectFileLimit,serializeFreestyleProject} from './freestyleTransfer'

export type J5R21Upgrade={version:1;revision:string;approvalSha256:string;state:'review'|'adopted';originalRaw:string;reviewed?:boolean}
type Result={workspace?:FreestyleWorkspace;error?:string}
type StoragePort=Pick<Storage,'getItem'|'setItem'|'removeItem'>
export const j5R21WorkspaceIssue=(workspace:FreestyleWorkspace)=>workspace.j5R21Upgrade?.state==='review'?'Bản sao J5 R21 đang rà soát: chưa chấp nhận, chưa nối dây mới hoặc chạy mạch.':undefined

/** Pure preview: no storage, no mutation, and raw recovery remains byte-for-byte. */
export function previewJ5R21Upgrade(workspace:FreestyleWorkspace,raw:string):Result{
 const original=raw.length<=2*1024*1024?parseFreestyleWorkspace(raw):null,current=parseFreestyleWorkspace(JSON.stringify(workspace))
 if(!original||!current||!getJ5R21Target(workspace.boardId)||JSON.stringify(original)!==JSON.stringify(current)||original.j5R21Upgrade
  ||j5WireContactFacesIssue(original)||original.doc.parts.filter(p=>p.type==='board').length!==1
  ||hasJ5R21(original.boardId,original.doc.parts.find(p=>p.type==='board')?.boardProfile))return {error:'Không xác nhận được bản gốc J5. Xuất và mở lại bản nháp trước khi tạo bản sao.'}
 const copy=structuredClone(original),doc=withBoardPinProfile(copy.doc,copy.boardId,freestylePresentation(copy.boardId,copy.pinMap,copy.doc).pinAnchors,{...copy.doc.parts.find(p=>p.type==='board')?.boardProfile,...j5R21Scope})
 if(!hasJ5R21(copy.boardId,doc.parts.find(p=>p.type==='board')?.boardProfile))return {error:'Chưa đối chiếu được bộ chân nguồn; dữ liệu gốc giữ nguyên.'}
 const candidate:FreestyleWorkspace={...copy,doc,identity:{id:crypto.randomUUID(),revision:1},j5R21Upgrade:{version:1,revision:j5R21Revision,approvalSha256:j5R21ApprovalSha256,state:'review',originalRaw:raw},updatedAt:new Date().toISOString()}
 if(serializeFreestyleProject(candidate).length>projectFileLimit)return {error:'Dữ liệu gốc nhúng làm bản sao vượt giới hạn tệp khôi phục 2 MiB; chưa tạo bản sao hoặc thay bản gốc.'}
 return parseFreestyleWorkspace(JSON.stringify(candidate))?{workspace:candidate}:{error:'Bản sao J5 chưa hợp lệ; bản gốc giữ nguyên.'}
}
export function adoptJ5R21Upgrade(workspace:FreestyleWorkspace,reviewed:boolean):Result{
 const profile=workspace.doc.parts.find(p=>p.type==='board')?.boardProfile
 if(!reviewed||workspace.j5R21Upgrade?.state!=='review'||!workspace.identity||!hasJ5R21(workspace.boardId,profile)||j5WireContactFacesIssue(workspace)||j5CircuitRuntimeIssue(workspace.doc)
  ||!parseFreestyleWorkspace(JSON.stringify(workspace)))return {error:'Cần rà soát và xác nhận bản sao J5 hợp lệ, chưa có dây J5 mới.'}
 const adopted:FreestyleWorkspace={...workspace,identity:{...workspace.identity,revision:workspace.identity.revision+1},j5R21Upgrade:{...workspace.j5R21Upgrade,state:'adopted',reviewed:true},updatedAt:new Date().toISOString()}
 return parseFreestyleWorkspace(JSON.stringify(adopted))?{workspace:adopted}:{error:'Bản sao J5 chưa hợp lệ; bản gốc giữ nguyên.'}
}
export function cancelJ5R21Upgrade(workspace:FreestyleWorkspace):Result&{raw?:string}{
 const migration=workspace.j5R21Upgrade
 if(!migration||migration.revision!==j5R21Revision||migration.approvalSha256!==j5R21ApprovalSha256)return {error:'Không xác nhận được dữ liệu gốc J5; giữ bản hiện tại để xuất khôi phục.'}
 const original=parseFreestyleWorkspace(migration.originalRaw)
 if(!original||original.boardId!==workspace.boardId||original.j5R21Upgrade||j5WireContactFacesIssue(original)||hasJ5R21(original.boardId,original.doc.parts.find(p=>p.type==='board')?.boardProfile))return {error:'Bản gốc J5 chưa hợp lệ; không tự thay dữ liệu.'}
 return {workspace:original,raw:migration.originalRaw}
}
export function persistJ5R21Adoption(storage:StoragePort,key:string,expectedRaw:string|null,workspace:FreestyleWorkspace,reviewed:boolean):Result&{raw?:string;archiveKey?:string;reviewArchiveKey?:string}{
 // A stored review may be adopted only if it is this exact validated candidate,
 // including identity/recovery. An unrelated draft remains an absolute CAS barrier.
 const savedReview=expectedRaw!==null&&expectedRaw.length<=projectFileLimit?parseFreestyleWorkspace(expectedRaw):null,current=parseFreestyleWorkspace(JSON.stringify(workspace))
 const importedReview=Boolean(savedReview&&current&&savedReview.j5R21Upgrade?.state==='review'&&JSON.stringify(savedReview)===JSON.stringify(current))
 if(expectedRaw!==null&&expectedRaw!==workspace.j5R21Upgrade?.originalRaw&&!importedReview)return {error:'Nguồn bản sao J5 khác bản đang lưu; chưa ghi đè. Mở lại bản hiện tại và tạo bản sao mới.'}
 const adopted=adoptJ5R21Upgrade(workspace,reviewed)
 if(!adopted.workspace)return adopted
 const raw=JSON.stringify(adopted.workspace)
 let archiveKey:string|undefined,reviewArchiveKey:string|undefined,wrote=false
 try{
  if(storage.getItem(key)!==expectedRaw)return {error:'Bản nháp đã đổi ở tab khác; chưa ghi bản sao J5.'}
  const archive=archiveFreestyle(storage,workspace.j5R21Upgrade!.originalRaw)
  if(!archive.ok)return {error:'Chưa sao lưu/xác minh được bản gốc J5; giữ bản sao để tải tệp khôi phục.'}
  archiveKey=archive.key
  if(importedReview&&expectedRaw!==null){
   const reviewArchive=archiveFreestyle(storage,expectedRaw)
   if(!reviewArchive.ok)return {error:'Chưa sao lưu/xác minh được bản sao đang lưu; chưa ghi đè.',archiveKey}
   reviewArchiveKey=reviewArchive.key
  }
  if(storage.getItem(key)!==expectedRaw)return {error:'Tab khác đã đổi bản nháp; bản gốc đã được sao lưu, chưa ghi đè.',archiveKey}
  wrote=true;storage.setItem(key,raw)
  if(storage.getItem(key)!==raw)throw Error('readback')
  return {...adopted,raw,archiveKey,reviewArchiveKey}
 }catch{
  // Revert only our own candidate; never overwrite a different tab's value.
  try{if(wrote&&storage.getItem(key)===raw){if(expectedRaw===null)storage.removeItem(key);else storage.setItem(key,expectedRaw)}}catch{/* Verified archive and embedded original remain recovery sources. */}
  return {error:'Chưa lưu/xác minh được J5; giữ bản sao rà soát và dữ liệu gốc để tải trước khi đóng.',archiveKey}
 }
}
