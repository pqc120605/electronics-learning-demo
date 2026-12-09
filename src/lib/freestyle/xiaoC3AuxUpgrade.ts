import { FREESTYLE_STORAGE_KEY, parseFreestyleWorkspace, type FreestyleWorkspace } from './freestyleCircuit'
import { XIAO_C3, xiaoC3DocIssue } from '../xiaoC3PinRevision'
import {XIAO_C3_R6,XIAO_C3_R6_SHA,r6Auxiliary,hasR6Auxiliary,xiaoC3Bottom} from '../xiaoC3AuxRevision'
import { validateCircuitDoc } from '../circuitDocV2'
import { createNetIndexV2 } from '../circuitNetsV2'
import { archiveFreestyle } from './freestyleDrafts'
export type XiaoC3AuxUpgrade = { version: 1; revision: string; approvalSha256: string; state: 'review' | 'adopted'; originalRaw: string; reviewed?: boolean }
type Result = { workspace?: FreestyleWorkspace; error?: string }
export function xiaoC3AuxWorkspaceIssue(workspace: FreestyleWorkspace): string | undefined {
  return xiaoC3DocIssue(workspace.doc,workspace.boardId) ?? (workspace.xiaoC3AuxUpgrade?.state === 'review'
    ? 'Bản sao R6 đang rà soát: nối lại dây nếu cần, kiểm tra bảng net rồi chấp nhận bản sao trước khi chạy.' : undefined)
}
export function previewXiaoC3AuxUpgrade(workspace: FreestyleWorkspace, raw: string): Result {
  const original = parseFreestyleWorkspace(raw)
  if (workspace.boardId !== XIAO_C3 || !original || original.xiaoC3AuxUpgrade || xiaoC3DocIssue(original.doc,original.boardId) || original.xiaoC3Upgrade?.state==='review' || hasR6Auxiliary(original.doc.parts.find(part=>part.type==='board')?.boardProfile)
    || original.code !== workspace.code || JSON.stringify(original.doc) !== JSON.stringify(workspace.doc)
    || JSON.stringify(original.pinMap) !== JSON.stringify(workspace.pinMap)
    || JSON.stringify(original.wireLayout) !== JSON.stringify(workspace.wireLayout)) return { error:'Không xác nhận được bản gốc. Xuất và mở lại bản nháp trước khi tạo bản sao R6.' }
  const copy = structuredClone(workspace)
  const doc={...copy.doc,parts:copy.doc.parts.map(part=>part.type==='board'&&part.boardProfile?{...part,boardProfile:{...part.boardProfile,...r6Auxiliary}}:part)}
  const candidate: FreestyleWorkspace = { ...copy,doc,identity:{id:crypto.randomUUID(),revision:1},
    xiaoC3AuxUpgrade:{version:1,revision:XIAO_C3_R6,approvalSha256:XIAO_C3_R6_SHA,state:'review',originalRaw:raw},updatedAt:new Date().toISOString() }
  if (!parseFreestyleWorkspace(JSON.stringify(candidate))) return { error:'Chưa tạo được bản sao R6 hợp lệ; bản gốc được giữ nguyên.' }
  return {workspace:candidate}
}
export function adoptXiaoC3AuxUpgrade(workspace: FreestyleWorkspace, reviewed: boolean): Result {
  if (!reviewed || workspace.xiaoC3AuxUpgrade?.state !== 'review' || !workspace.identity || xiaoC3DocIssue(workspace.doc,workspace.boardId) || !hasR6Auxiliary(workspace.doc.parts.find(part=>part.type==='board')?.boardProfile)) return {error:'Cần xác nhận đã rà soát chân, net và nối lại dây trên bản sao R6.'}
  const errors=validateCircuitDoc(workspace.doc).filter(issue=>issue.severity==='error')
  if(errors.length)return {error:errors.map(issue=>issue.message).join(' ')}
  const adopted:FreestyleWorkspace={...workspace,identity:{...workspace.identity,revision:workspace.identity.revision+1},
    xiaoC3AuxUpgrade:{...workspace.xiaoC3AuxUpgrade,state:'adopted',reviewed:true},updatedAt:new Date().toISOString()}
  return parseFreestyleWorkspace(JSON.stringify(adopted)) ? {workspace:adopted} : {error:'Bản sao không hợp lệ; bản gốc được giữ nguyên.'}
}

/** Compare-and-write protects another tab. Exact original bytes remain both embedded and in a raw archive. */
export function persistXiaoC3AuxAdoption(storage:Pick<Storage,'getItem'|'setItem'|'removeItem'>,key:string,expectedRaw:string|null,workspace:FreestyleWorkspace,reviewed:boolean): Result & {raw?:string;archiveKey?:string} {
  const result=adoptXiaoC3AuxUpgrade(workspace,reviewed)
  if(!result.workspace)return result
  let archived:string|undefined
  const raw=JSON.stringify(result.workspace)
  try {
    if(storage.getItem(key)!==expectedRaw)return {error:'Bản nháp đã đổi ở tab khác; tải bản sao R6 ra tệp trước khi tiếp tục.'}
    const backup=archiveFreestyle(storage,workspace.xiaoC3AuxUpgrade!.originalRaw)
    if(!backup.ok)return {error:'Chưa sao lưu được bản gốc; bộ nhớ không đủ hoặc không khả dụng. Tải bản sao ra tệp để giữ công việc.'}
    archived=backup.key
    if(storage.getItem(key)!==expectedRaw)return {error:'Bản nháp đã đổi ở tab khác; bản gốc đã được sao lưu, chưa ghi đè.'}
    storage.setItem(key,raw)
    if(storage.getItem(key)!==raw)throw Error('verification failed')
    return {...result,raw,archiveKey:archived}
  }catch{
    // A failed setItem leaves the old value intact. Roll back only our own completed write.
    try{if(storage.getItem(key)===raw){if(expectedRaw===null)storage.removeItem(key);else storage.setItem(key,expectedRaw)}}catch{ /* exact raw original remains in candidate/export */ }
    return {error:'Chưa lưu được bản sao R6; giữ nguyên phiên rà soát và bản gốc. Tải tệp để sao lưu.',archiveKey:archived}
  }
}

export function xiaoC3AuxContactReview(workspace:FreestyleWorkspace){
 const raw=workspace.xiaoC3AuxUpgrade?.originalRaw,original=raw?parseFreestyleWorkspace(raw):undefined
 if(!original)return []
 const board=workspace.doc.parts.find(part=>part.type==='board'),old=original.doc.parts.find(part=>part.type==='board')
 const before=createNetIndexV2(original.doc),after=createNetIndexV2(workspace.doc)
 const summary=(index:ReturnType<typeof createNetIndexV2>,key:string)=>{const net=index.netOf(key);return net?[...net.endpoints,...net.holes].sort().join(', '):'Chưa có tiếp điểm trong phạm vi R5'}
 return xiaoC3Bottom.contacts.map(contact=>({id:contact.id,label:contact.reference+'.'+contact.pad,net:contact.sourceNet,side:contact.side,anchorMm:contact.anchorMm,
  beforeNet:contact.sameNetMainPin?summary(before,old?.id+':'+contact.sameNetMainPin):'Không nối nguồn/reset tự động',afterNet:summary(after,board?.id+':'+contact.id)}))
}

/** Preserve the exact raw source independently before a review copy is left. */
export function preserveXiaoC3AuxReviewOriginal(storage:Pick<Storage,'getItem'|'setItem'|'length'|'key'>,workspace:FreestyleWorkspace):boolean {
  if(workspace.xiaoC3AuxUpgrade?.state!=='review')return true
  const raw=workspace.xiaoC3AuxUpgrade.originalRaw
  try{
    for(let index=0;index<storage.length;index++){
      const key=storage.key(index)
      if(key?.startsWith(FREESTYLE_STORAGE_KEY+':previous:') && storage.getItem(key)===raw)return true
    }
    return archiveFreestyle(storage,raw).ok
  }catch{return false}
}
