import {parseFreestyleWorkspace,type FreestyleWorkspace} from './freestyleCircuit'
import {hasNanoEveryR26,nanoEveryR26Revision,nanoEveryR26ApprovalSha256,nanoEveryR26Scope,nanoEveryUsbRuntimeIssue} from '../nanoEveryUsbTestpointsR26'
import {withBoardPinProfile} from '../boardCircuitPins'
import {freestylePresentation} from './freestylePresentation'
import {archiveFreestyle} from './freestyleDrafts'
import {projectFileLimit,serializeFreestyleProject} from './freestyleTransfer'

export type NanoEveryR26Upgrade={version:1;revision:string;approvalSha256:string;state:'review'|'adopted';originalRaw:string;reviewed?:boolean}
type Result={workspace?:FreestyleWorkspace;error?:string}
type StoragePort=Pick<Storage,'getItem'|'setItem'|'removeItem'>
export const nanoEveryR26WorkspaceIssue=(workspace:FreestyleWorkspace)=>workspace.nanoEveryR26Upgrade?.state==='review'?'Bản sao Nano Every R26 đang rà soát: cần xác nhận trước khi sửa dây hoặc chạy mạch.':undefined

/** No storage side effects; the original raw bytes remain a recovery source. */
export function previewNanoEveryR26Upgrade(workspace:FreestyleWorkspace,raw:string):Result{
 const original=raw.length<=projectFileLimit?parseFreestyleWorkspace(raw):null,current=parseFreestyleWorkspace(JSON.stringify(workspace))
 if(!original||!current||workspace.boardId!=='arduino-nano-every'||JSON.stringify(original)!==JSON.stringify(current)||original.nanoEveryR26Upgrade
  ||original.doc.parts.filter(p=>p.type==='board').length!==1||hasNanoEveryR26(original.boardId,original.doc.parts.find(p=>p.type==='board')?.boardProfile))return {error:'Không xác nhận được bản gốc Nano Every; xuất và mở lại bản nháp trước khi tạo bản sao.'}
 const copy=structuredClone(original),doc=withBoardPinProfile(copy.doc,copy.boardId,freestylePresentation(copy.boardId,copy.pinMap,copy.doc).pinAnchors,{...copy.doc.parts.find(p=>p.type==='board')?.boardProfile,...nanoEveryR26Scope})
 if(!hasNanoEveryR26(copy.boardId,doc.parts.find(p=>p.type==='board')?.boardProfile))return {error:'Chưa đối chiếu được bộ chân R26; giữ bản gốc.'}
 const candidate:FreestyleWorkspace={...copy,doc,identity:{id:crypto.randomUUID(),revision:1},nanoEveryR26Upgrade:{version:1,revision:nanoEveryR26Revision,approvalSha256:nanoEveryR26ApprovalSha256,state:'review',originalRaw:raw},updatedAt:new Date().toISOString()}
 if(serializeFreestyleProject(candidate).length>projectFileLimit)return {error:'Bản sao có dữ liệu khôi phục vượt 2 MiB; chưa thay bản gốc.'}
 return parseFreestyleWorkspace(JSON.stringify(candidate))?{workspace:candidate}:{error:'Bản sao R26 chưa hợp lệ; giữ bản gốc.'}
}
export function adoptNanoEveryR26Upgrade(workspace:FreestyleWorkspace,reviewed:boolean):Result{
 if(!reviewed||workspace.nanoEveryR26Upgrade?.state!=='review'||!workspace.identity||!hasNanoEveryR26(workspace.boardId,workspace.doc.parts.find(p=>p.type==='board')?.boardProfile)
  ||nanoEveryUsbRuntimeIssue(workspace.doc)||!parseFreestyleWorkspace(JSON.stringify(workspace)))return {error:'Cần rà soát và xác nhận bản sao R26 hợp lệ, chưa mắc dây USB mới.'}
 const next:FreestyleWorkspace={...workspace,identity:{...workspace.identity,revision:workspace.identity.revision+1},nanoEveryR26Upgrade:{...workspace.nanoEveryR26Upgrade,state:'adopted',reviewed:true},updatedAt:new Date().toISOString()}
 return parseFreestyleWorkspace(JSON.stringify(next))?{workspace:next}:{error:'Chưa xác minh được bản sao R26.'}
}
export function cancelNanoEveryR26Upgrade(workspace:FreestyleWorkspace):Result&{raw?:string}{
 const migration=workspace.nanoEveryR26Upgrade
 if(!migration||migration.revision!==nanoEveryR26Revision||migration.approvalSha256!==nanoEveryR26ApprovalSha256)return {error:'Không xác nhận được bản gốc R26; giữ bản hiện tại để xuất khôi phục.'}
 const original=parseFreestyleWorkspace(migration.originalRaw)
 if(!original||original.boardId!==workspace.boardId||original.nanoEveryR26Upgrade||hasNanoEveryR26(original.boardId,original.doc.parts.find(p=>p.type==='board')?.boardProfile))return {error:'Dữ liệu gốc R26 không hợp lệ; chưa thay bản hiện tại.'}
 return {workspace:original,raw:migration.originalRaw}
}
export function persistNanoEveryR26Adoption(storage:StoragePort,key:string,expectedRaw:string|null,workspace:FreestyleWorkspace,reviewed:boolean):Result&{raw?:string;archiveKey?:string;reviewArchiveKey?:string}{
 const saved=expectedRaw!==null&&expectedRaw.length<=projectFileLimit?parseFreestyleWorkspace(expectedRaw):null,current=parseFreestyleWorkspace(JSON.stringify(workspace))
 const imported=Boolean(saved&&current&&saved.nanoEveryR26Upgrade?.state==='review'&&JSON.stringify(saved)===JSON.stringify(current))
 if(expectedRaw!==null&&expectedRaw!==workspace.nanoEveryR26Upgrade?.originalRaw&&!imported)return {error:'Nguồn bản sao R26 khác bản đang lưu; chưa ghi đè.'}
 const adopted=adoptNanoEveryR26Upgrade(workspace,reviewed)
 if(!adopted.workspace)return adopted
 const raw=JSON.stringify(adopted.workspace)
 let archiveKey:string|undefined,reviewArchiveKey:string|undefined,wrote=false
 try{
  if(storage.getItem(key)!==expectedRaw)return {error:'Bản nháp đã đổi ở tab khác; chưa ghi R26.'}
  const archive=archiveFreestyle(storage,workspace.nanoEveryR26Upgrade!.originalRaw)
  if(!archive.ok)return {error:'Chưa sao lưu/xác minh được bản gốc R26; giữ bản sao để tải tệp khôi phục.'}
  archiveKey=archive.key
  if(imported&&expectedRaw!==null){const reviewArchive=archiveFreestyle(storage,expectedRaw);if(!reviewArchive.ok)return {error:'Chưa sao lưu được bản rà soát R26.',archiveKey};reviewArchiveKey=reviewArchive.key}
  if(storage.getItem(key)!==expectedRaw)return {error:'Tab khác đã đổi bản nháp; bản gốc đã sao lưu, chưa ghi đè.',archiveKey}
  wrote=true;storage.setItem(key,raw)
  if(storage.getItem(key)!==raw)throw Error('readback')
  return {...adopted,raw,archiveKey,reviewArchiveKey}
 }catch{
  try{if(wrote&&storage.getItem(key)===raw){if(expectedRaw===null)storage.removeItem(key);else storage.setItem(key,expectedRaw)}}catch{/* Embedded source and verified archive remain recoverable. */}
  return {error:'Chưa lưu/xác minh được R26; giữ dữ liệu gốc và bản rà soát để xuất trước khi đóng.',archiveKey}
 }
}
