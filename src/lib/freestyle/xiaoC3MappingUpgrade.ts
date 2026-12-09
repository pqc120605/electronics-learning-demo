import { FREESTYLE_STORAGE_KEY, parseFreestyleWorkspace, type FreestyleWorkspace } from './freestyleCircuit'
import { XIAO_C3, XIAO_C3_R5, XIAO_C3_R5_SHA, r5Mapping, xiaoC3DocIssue } from '../xiaoC3PinRevision'
import { getBenchBoardProfile, withBoardPinProfile } from '../boardCircuitPins'
import { c49Contacts, c49Position, createC49Seat, C49_R2 } from '../c49BoardMount'
import { freestylePresentation } from './freestylePresentation'
import { validateCircuitDoc } from '../circuitDocV2'
import { createNetIndexV2 } from '../circuitNetsV2'
import { archiveFreestyle } from './freestyleDrafts'
export type XiaoC3Upgrade = { version: 1; revision: string; approvalSha256: string; state: 'review' | 'adopted'; originalRaw: string; reviewed?: boolean }
type Result = { workspace?: FreestyleWorkspace; error?: string }
export function xiaoC3WorkspaceIssue(workspace: FreestyleWorkspace): string | undefined {
  return xiaoC3DocIssue(workspace.doc,workspace.boardId) ?? (workspace.xiaoC3Upgrade?.state === 'review'
    ? 'Bản sao R5 đang rà soát: nối lại dây nếu cần, kiểm tra bảng net rồi chấp nhận bản sao trước khi chạy.' : undefined)
}
export function previewXiaoC3Upgrade(workspace: FreestyleWorkspace, raw: string): Result {
  const original = parseFreestyleWorkspace(raw)
  if (workspace.boardId !== XIAO_C3 || !original || original.xiaoC3Upgrade || !xiaoC3WorkspaceIssue(original)
    || original.code !== workspace.code || JSON.stringify(original.doc) !== JSON.stringify(workspace.doc)
    || JSON.stringify(original.pinMap) !== JSON.stringify(workspace.pinMap)
    || JSON.stringify(original.wireLayout) !== JSON.stringify(workspace.wireLayout)) return { error:'Không xác nhận được bản gốc. Xuất và mở lại bản nháp trước khi tạo bản sao R5.' }
  const copy = structuredClone(workspace)
  const base = getBenchBoardProfile(XIAO_C3)!
  const marked = { ...copy.doc, parts: copy.doc.parts.map(part => part.type === 'board' ? { ...part,
    boardProfile: { version:1 as const,boardId:XIAO_C3,revision:base.revision,aliases:{},...r5Mapping },
    ...(part.boardSeat ? { boardSeat:createC49Seat({boardId:XIAO_C3,column:part.boardSeat.column},copy.pinMap) } : {}) } : part) }
  const doc = withBoardPinProfile(marked,XIAO_C3,freestylePresentation(XIAO_C3,copy.pinMap,marked).pinAnchors,r5Mapping)
  // Stable pin endpoints and every hole endpoint remain byte-for-byte identical. Hole wires require human review.
  doc.expect = { ...doc.expect, netCount:createNetIndexV2(doc).netsList().length }
  const candidate: FreestyleWorkspace = { ...copy,doc,identity:{id:crypto.randomUUID(),revision:1},
    xiaoC3Upgrade:{version:1,revision:XIAO_C3_R5,approvalSha256:XIAO_C3_R5_SHA,state:'review',originalRaw:raw},updatedAt:new Date().toISOString() }
  if (!parseFreestyleWorkspace(JSON.stringify(candidate))) return { error:'Chưa tạo được bản sao R5 hợp lệ; bản gốc được giữ nguyên.' }
  return {workspace:candidate}
}
export function adoptXiaoC3Upgrade(workspace: FreestyleWorkspace, reviewed: boolean): Result {
  if (!reviewed || workspace.xiaoC3Upgrade?.state !== 'review' || !workspace.identity || xiaoC3DocIssue(workspace.doc,workspace.boardId)) return {error:'Cần xác nhận đã rà soát chân, net và nối lại dây trên bản sao R5.'}
  const errors=validateCircuitDoc(workspace.doc).filter(issue=>issue.severity==='error')
  if(errors.length)return {error:errors.map(issue=>issue.message).join(' ')}
  const adopted:FreestyleWorkspace={...workspace,identity:{...workspace.identity,revision:workspace.identity.revision+1},
    xiaoC3Upgrade:{...workspace.xiaoC3Upgrade,state:'adopted',reviewed:true},updatedAt:new Date().toISOString()}
  return parseFreestyleWorkspace(JSON.stringify(adopted)) ? {workspace:adopted} : {error:'Bản sao không hợp lệ; bản gốc được giữ nguyên.'}
}

/** Compare-and-write protects another tab. Exact original bytes remain both embedded and in a raw archive. */
export function persistXiaoC3Adoption(storage:Pick<Storage,'getItem'|'setItem'|'removeItem'>,key:string,expectedRaw:string|null,workspace:FreestyleWorkspace,reviewed:boolean): Result & {raw?:string;archiveKey?:string} {
  const result=adoptXiaoC3Upgrade(workspace,reviewed)
  if(!result.workspace)return result
  let archived:string|undefined
  const raw=JSON.stringify(result.workspace)
  try {
    if(storage.getItem(key)!==expectedRaw)return {error:'Bản nháp đã đổi ở tab khác; tải bản sao R5 ra tệp trước khi tiếp tục.'}
    const backup=archiveFreestyle(storage,workspace.xiaoC3Upgrade!.originalRaw)
    if(!backup.ok)return {error:'Chưa sao lưu được bản gốc; bộ nhớ không đủ hoặc không khả dụng. Tải bản sao ra tệp để giữ công việc.'}
    archived=backup.key
    if(storage.getItem(key)!==expectedRaw)return {error:'Bản nháp đã đổi ở tab khác; bản gốc đã được sao lưu, chưa ghi đè.'}
    storage.setItem(key,raw)
    if(storage.getItem(key)!==raw)throw Error('verification failed')
    return {...result,raw,archiveKey:archived}
  }catch{
    // A failed setItem leaves the old value intact. Roll back only our own completed write.
    try{if(storage.getItem(key)===raw){if(expectedRaw===null)storage.removeItem(key);else storage.setItem(key,expectedRaw)}}catch{ /* exact raw original remains in candidate/export */ }
    return {error:'Chưa lưu được bản sao R5; giữ nguyên phiên rà soát và bản gốc. Tải tệp để sao lưu.',archiveKey:archived}
  }
}

export function xiaoC3ContactReview(workspace:FreestyleWorkspace) {
  const raw=workspace.xiaoC3Upgrade?.originalRaw
  const original=raw?parseFreestyleWorkspace(raw):workspace
  if(!original)return []
  const board=workspace.doc.parts.find(part=>part.type==='board')
  const before=original.doc.parts.find(part=>part.type==='board')
  const oldIndex=createNetIndexV2(original.doc),newIndex=createNetIndexV2(workspace.doc)
  const summary=(index:ReturnType<typeof createNetIndexV2>,key:string)=>{
    const net=index.netOf(key)
    return net?[...net.endpoints,...net.holes].sort().join(', '):'Chưa nối'
  }
  const oldContacts=before?.boardSeat?c49Contacts({...c49Position(before.boardSeat),profile:C49_R2}):[]
  const newContacts=board?.boardSeat?c49Contacts(c49Position(board.boardSeat)):[]
  return getBenchBoardProfile(XIAO_C3)!.pins.filter(pin=>!pin.auxiliary).map(pin=>({
    id:pin.id,label:pin.label,oldHole:oldContacts.find(contact=>contact.id===pin.id)?.exposedHoleId,
    newHole:newContacts.find(contact=>contact.id===pin.id)?.exposedHoleId,
    beforeNet:summary(oldIndex,`${before?.id}:${pin.id}`),afterNet:summary(newIndex,`${board?.id}:${pin.id}`),
    oldAnchor:pin.anchorMm,newAnchor:getBenchBoardProfile(XIAO_C3,r5Mapping)!.pins.find(candidate=>candidate.id===pin.id)!.anchorMm,
  }))
}

/** Preserve the exact raw source independently before a review copy is left. */
export function preserveXiaoC3ReviewOriginal(storage:Pick<Storage,'getItem'|'setItem'|'length'|'key'>,workspace:FreestyleWorkspace):boolean {
  if(workspace.xiaoC3Upgrade?.state!=='review')return true
  const raw=workspace.xiaoC3Upgrade.originalRaw
  try{
    for(let index=0;index<storage.length;index++){
      const key=storage.key(index)
      if(key?.startsWith(FREESTYLE_STORAGE_KEY+':previous:') && storage.getItem(key)===raw)return true
    }
    return archiveFreestyle(storage,raw).ok
  }catch{return false}
}
