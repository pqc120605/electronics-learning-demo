import {FREESTYLE_STORAGE_KEY,parseFreestyleWorkspace,type FreestyleWorkspace} from './freestyleCircuit'
import {ARDUINO_R11,ARDUINO_R11_SHA,hasR11Contacts,unoR11,r11ContactScope} from '../unoAnnularContactsR11'
import {hasR8Contacts} from '../arduinoFlatContactsR8'
import {getBenchBoardProfile,withBoardPinProfile} from '../boardCircuitPins'
import {freestylePresentation} from './freestylePresentation'
import {validateCircuitDoc} from '../circuitDocV2'
import {createNetIndexV2} from '../circuitNetsV2'
import {archiveFreestyle} from './freestyleDrafts'
export type ArduinoR11Upgrade={version:1;revision:string;approvalSha256:string;state:'review'|'adopted';originalRaw:string;reviewed?:boolean}
type Result={workspace?:FreestyleWorkspace;error?:string}
export const arduinoR11WorkspaceIssue=(w:FreestyleWorkspace)=>w.arduinoR11Upgrade?.state==='review'?'Bản sao R11 đang rà soát: kiểm tra tiếp điểm và net, rồi chấp nhận trước khi chạy.':undefined
export function previewArduinoR11Upgrade(workspace:FreestyleWorkspace,raw:string):Result{
 const original=parseFreestyleWorkspace(raw),profile=original?.doc.parts.find(p=>p.type==='board')?.boardProfile
 if(!original||workspace.boardId!==unoR11.boardId||!hasR8Contacts(profile)||original?.arduinoR8Upgrade?.state==='review'||original.boardId!==workspace.boardId||original.arduinoR11Upgrade||hasR11Contacts(profile)
  ||JSON.stringify(original.doc)!==JSON.stringify(workspace.doc)||original.code!==workspace.code||JSON.stringify(original.pinMap)!==JSON.stringify(workspace.pinMap)||JSON.stringify(original.wireLayout)!==JSON.stringify(workspace.wireLayout))return {error:'Không xác nhận được bản gốc. Xuất và mở lại bản nháp trước khi tạo bản sao R11.'}
 const copy=structuredClone(workspace)
 const doc=withBoardPinProfile(copy.doc,copy.boardId,freestylePresentation(copy.boardId,copy.pinMap,copy.doc).pinAnchors,{...profile,...r11ContactScope})
 if(!hasR11Contacts(doc.parts.find(p=>p.type==='board')?.boardProfile))return {error:'Chưa đối chiếu được bộ chân cũ; bản gốc giữ nguyên, chưa tạo bản sao R11.'}
 const candidate:FreestyleWorkspace={...copy,doc,identity:{id:crypto.randomUUID(),revision:1},arduinoR11Upgrade:{version:1,revision:ARDUINO_R11,approvalSha256:ARDUINO_R11_SHA,state:'review',originalRaw:raw},updatedAt:new Date().toISOString()}
 return parseFreestyleWorkspace(JSON.stringify(candidate))?{workspace:candidate}:{error:'Bản sao R11 chưa hợp lệ; bản gốc được giữ nguyên.'}
}
export function adoptArduinoR11Upgrade(workspace:FreestyleWorkspace,reviewed:boolean):Result{
 if(!reviewed||workspace.arduinoR11Upgrade?.state!=='review'||!workspace.identity||!hasR11Contacts(workspace.doc.parts.find(p=>p.type==='board')?.boardProfile))return {error:'Cần xác nhận đã rà soát các tiếp điểm, net và giới hạn R11.'}
 const errors=validateCircuitDoc(workspace.doc).filter(i=>i.severity==='error')
 if(errors.length)return {error:errors.map(i=>i.message).join(' ')}
 const adopted:FreestyleWorkspace={...workspace,identity:{...workspace.identity,revision:workspace.identity.revision+1},arduinoR11Upgrade:{...workspace.arduinoR11Upgrade,state:'adopted',reviewed:true},updatedAt:new Date().toISOString()}
 return parseFreestyleWorkspace(JSON.stringify(adopted))?{workspace:adopted}:{error:'Bản sao R11 không hợp lệ; bản gốc giữ nguyên.'}
}
export function persistArduinoR11Adoption(storage:Pick<Storage,'getItem'|'setItem'|'removeItem'>,key:string,expectedRaw:string|null,workspace:FreestyleWorkspace,reviewed:boolean):Result&{raw?:string;archiveKey?:string}{
 const adopted=adoptArduinoR11Upgrade(workspace,reviewed);if(!adopted.workspace)return adopted
 const raw=JSON.stringify(adopted.workspace);let archiveKey:string|undefined
 try{
  if(storage.getItem(key)!==expectedRaw)return {error:'Bản nháp đã đổi ở tab khác; tải bản sao R11 trước khi tiếp tục.'}
  const archive=archiveFreestyle(storage,workspace.arduinoR11Upgrade!.originalRaw)
  if(!archive.ok)return {error:'Chưa sao lưu được dữ liệu gốc R11; giữ phiên rà soát và tải tệp để khôi phục.'}
  archiveKey=archive.key
  if(storage.getItem(key)!==expectedRaw)return {error:'Tab khác đã đổi bản nháp; bản gốc đã được sao lưu, chưa ghi đè.',archiveKey}
  storage.setItem(key,raw);if(storage.getItem(key)!==raw)throw Error('read-back mismatch')
  return {...adopted,raw,archiveKey}
 }catch{
  try{if(storage.getItem(key)===raw){if(expectedRaw===null)storage.removeItem(key);else storage.setItem(key,expectedRaw)}}catch{/* Raw recovery stays embedded in review/export. */}
  return {error:'Chưa lưu được R11; giữ bản sao rà soát và dữ liệu gốc. Tải tệp trước khi đóng.',archiveKey}
 }
}
export function preserveArduinoR11ReviewOriginal(storage:Pick<Storage,'getItem'|'setItem'|'length'|'key'>,workspace:FreestyleWorkspace):boolean{
 if(workspace.arduinoR11Upgrade?.state!=='review')return true
 const raw=workspace.arduinoR11Upgrade.originalRaw
 try{for(let i=0;i<storage.length;i++){const key=storage.key(i);if(key?.startsWith(FREESTYLE_STORAGE_KEY+':previous:')&&storage.getItem(key)===raw)return true}return archiveFreestyle(storage,raw).ok}catch{return false}
}
export function arduinoR11ContactReview(workspace:FreestyleWorkspace){
 const original=workspace.arduinoR11Upgrade?parseFreestyleWorkspace(workspace.arduinoR11Upgrade.originalRaw):undefined
 if(!original)return []
 const prior=createNetIndexV2(original.doc),after=createNetIndexV2(workspace.doc),board=workspace.doc.parts.find(p=>p.type==='board'),old=original.doc.parts.find(p=>p.type==='board')
 const summary=(i:ReturnType<typeof createNetIndexV2>,key:string)=>{const net=i.netOf(key);return net?[...net.endpoints,...net.holes].sort().join(', '):'Chưa có tiếp điểm trong phiên bản cũ'}
 const oldPins=old?.boardProfile?getBenchBoardProfile(original.boardId,old.boardProfile)?.pins??[]:[]
 return unoR11.contacts.map(c=>({...c,beforeNet:oldPins.filter(p=>p.net===c.sourceNet).map(p=>summary(prior,old?.id+':'+p.id)).join('; ')||'Không có liên kết đã khai báo với chân cũ',afterNet:summary(after,board?.id+':'+c.id)}))
}
