import {FREESTYLE_STORAGE_KEY,parseFreestyleWorkspace,type FreestyleWorkspace} from './freestyleCircuit'
import {ARDUINO_R8,ARDUINO_R8_SHA,hasR8Contacts,r8Target,r8ContactScope} from '../arduinoFlatContactsR8'
import {withBoardPinProfile} from '../boardCircuitPins'
import {freestylePresentation} from './freestylePresentation'
import {validateCircuitDoc} from '../circuitDocV2'
import {createNetIndexV2} from '../circuitNetsV2'
import {archiveFreestyle} from './freestyleDrafts'
export type ArduinoR8Upgrade={version:1;revision:string;approvalSha256:string;state:'review'|'adopted';originalRaw:string;reviewed?:boolean}
type Result={workspace?:FreestyleWorkspace;error?:string}
export const arduinoR8WorkspaceIssue=(w:FreestyleWorkspace)=>w.arduinoR8Upgrade?.state==='review'?'Bản sao R8 đang rà soát: kiểm tra tiếp điểm và net, rồi chấp nhận trước khi chạy.':undefined
export function previewArduinoR8Upgrade(workspace:FreestyleWorkspace,raw:string):Result{
 const original=parseFreestyleWorkspace(raw),profile=original?.doc.parts.find(p=>p.type==='board')?.boardProfile
 if(!original||!r8Target(workspace.boardId)||original.boardId!==workspace.boardId||original.arduinoR8Upgrade||hasR8Contacts(profile)
  ||JSON.stringify(original.doc)!==JSON.stringify(workspace.doc)||original.code!==workspace.code||JSON.stringify(original.pinMap)!==JSON.stringify(workspace.pinMap)||JSON.stringify(original.wireLayout)!==JSON.stringify(workspace.wireLayout))return {error:'Không xác nhận được bản gốc. Xuất và mở lại bản nháp trước khi tạo bản sao R8.'}
 const copy=structuredClone(workspace)
 const doc=withBoardPinProfile(copy.doc,copy.boardId,freestylePresentation(copy.boardId,copy.pinMap,copy.doc).pinAnchors,r8ContactScope)
 if(!hasR8Contacts(doc.parts.find(p=>p.type==='board')?.boardProfile))return {error:'Chưa đối chiếu được bộ chân cũ; bản gốc giữ nguyên, chưa tạo bản sao R8.'}
 const candidate:FreestyleWorkspace={...copy,doc,identity:{id:crypto.randomUUID(),revision:1},arduinoR8Upgrade:{version:1,revision:ARDUINO_R8,approvalSha256:ARDUINO_R8_SHA,state:'review',originalRaw:raw},updatedAt:new Date().toISOString()}
 return parseFreestyleWorkspace(JSON.stringify(candidate))?{workspace:candidate}:{error:'Bản sao R8 chưa hợp lệ; bản gốc được giữ nguyên.'}
}
export function adoptArduinoR8Upgrade(workspace:FreestyleWorkspace,reviewed:boolean):Result{
 if(!reviewed||workspace.arduinoR8Upgrade?.state!=='review'||!workspace.identity||!hasR8Contacts(workspace.doc.parts.find(p=>p.type==='board')?.boardProfile))return {error:'Cần xác nhận đã rà soát các tiếp điểm, net và giới hạn R8.'}
 const errors=validateCircuitDoc(workspace.doc).filter(i=>i.severity==='error')
 if(errors.length)return {error:errors.map(i=>i.message).join(' ')}
 const adopted:FreestyleWorkspace={...workspace,identity:{...workspace.identity,revision:workspace.identity.revision+1},arduinoR8Upgrade:{...workspace.arduinoR8Upgrade,state:'adopted',reviewed:true},updatedAt:new Date().toISOString()}
 return parseFreestyleWorkspace(JSON.stringify(adopted))?{workspace:adopted}:{error:'Bản sao R8 không hợp lệ; bản gốc giữ nguyên.'}
}
export function persistArduinoR8Adoption(storage:Pick<Storage,'getItem'|'setItem'|'removeItem'>,key:string,expectedRaw:string|null,workspace:FreestyleWorkspace,reviewed:boolean):Result&{raw?:string;archiveKey?:string}{
 const adopted=adoptArduinoR8Upgrade(workspace,reviewed);if(!adopted.workspace)return adopted
 const raw=JSON.stringify(adopted.workspace);let archiveKey:string|undefined
 try{
  if(storage.getItem(key)!==expectedRaw)return {error:'Bản nháp đã đổi ở tab khác; tải bản sao R8 trước khi tiếp tục.'}
  const archive=archiveFreestyle(storage,workspace.arduinoR8Upgrade!.originalRaw)
  if(!archive.ok)return {error:'Chưa sao lưu được dữ liệu gốc R8; giữ phiên rà soát và tải tệp để khôi phục.'}
  archiveKey=archive.key
  if(storage.getItem(key)!==expectedRaw)return {error:'Tab khác đã đổi bản nháp; bản gốc đã được sao lưu, chưa ghi đè.',archiveKey}
  storage.setItem(key,raw);if(storage.getItem(key)!==raw)throw Error('read-back mismatch')
  return {...adopted,raw,archiveKey}
 }catch{
  try{if(storage.getItem(key)===raw){if(expectedRaw===null)storage.removeItem(key);else storage.setItem(key,expectedRaw)}}catch{/* Raw recovery stays embedded in review/export. */}
  return {error:'Chưa lưu được R8; giữ bản sao rà soát và dữ liệu gốc. Tải tệp trước khi đóng.',archiveKey}
 }
}
export function preserveArduinoR8ReviewOriginal(storage:Pick<Storage,'getItem'|'setItem'|'length'|'key'>,workspace:FreestyleWorkspace):boolean{
 if(workspace.arduinoR8Upgrade?.state!=='review')return true
 const raw=workspace.arduinoR8Upgrade.originalRaw
 try{for(let i=0;i<storage.length;i++){const key=storage.key(i);if(key?.startsWith(FREESTYLE_STORAGE_KEY+':previous:')&&storage.getItem(key)===raw)return true}return archiveFreestyle(storage,raw).ok}catch{return false}
}
export function arduinoR8ContactReview(workspace:FreestyleWorkspace){
 const original=workspace.arduinoR8Upgrade?parseFreestyleWorkspace(workspace.arduinoR8Upgrade.originalRaw):undefined
 if(!original)return []
 const prior=createNetIndexV2(original.doc),after=createNetIndexV2(workspace.doc),board=workspace.doc.parts.find(p=>p.type==='board'),old=original.doc.parts.find(p=>p.type==='board')
 const summary=(i:ReturnType<typeof createNetIndexV2>,key:string)=>{const net=i.netOf(key);return net?[...net.endpoints,...net.holes].sort().join(', '):'Chưa có tiếp điểm trong phiên bản cũ'}
 return r8Target(workspace.boardId)!.contacts.map(c=>({...c,beforeNet:[...c.existingSourceNetPins,...c.existingSourceNetAuxPins].map(id=>summary(prior,old?.id+':'+id)).join('; ')||'Không có liên kết đã khai báo với chân cũ',afterNet:summary(after,board?.id+':'+c.id)}))
}
