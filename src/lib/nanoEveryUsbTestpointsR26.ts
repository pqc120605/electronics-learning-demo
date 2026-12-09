import data from '../data/nanoEveryUsbTestpointsR26.json'
import type {CircuitDocV2,CircuitEndpointV2} from './circuitDocV2'
import {j5CircuitRuntimeIssue} from './j5MeasurementContactsR21'
import { mandatoryOpenRuntimeIssue } from './mandatoryOpenContactsR29'
import { arduinoTestPadRuntimeIssue } from './arduinoTestPadSurfacesR38'

export const nanoEveryR26Revision='MM-NANO-EVERY-USB-TESTPOINTS-R26'
export const nanoEveryR26ApprovalSha256='200a63caaca8f8b011b200cba37c386487e82a8b4ee66882b2632c4a2411c195'
export type NanoEveryR26Scope={nanoEveryUsbRevision?:string;nanoEveryUsbSha256?:string}
export const nanoEveryR26Scope=Object.freeze({nanoEveryUsbRevision:nanoEveryR26Revision,nanoEveryUsbSha256:nanoEveryR26ApprovalSha256})
export const nanoEveryR26Target=data.target
export const nanoEveryR26Contacts=data.contacts
export const nanoEveryR26NewPins=data.newPins
/** The approved historical36 rows are also an identity boundary. The unchanged
 * base GLB alone cannot validate a future/accidentally edited contact map. */
export function matchesNanoEveryR26Baseline(pins:unknown):boolean{
 try{return JSON.stringify(pins)===JSON.stringify(data.existingPins)}catch{return false}
}

/** Absence retains the historical profile. Presence is never a best-effort
 * upgrade: incomplete, inherited, foreign and future contracts fail closed. */
export function nanoEveryR26ScopeIssue(boardId:string,value:unknown):string|undefined{
 if(!value||typeof value!=='object')return undefined
 const scope=value as NanoEveryR26Scope
 if(!('nanoEveryUsbRevision'in scope)&&!('nanoEveryUsbSha256'in scope))return undefined
 const proto=Object.getPrototypeOf(value)
 if(Array.isArray(value)||(proto!==Object.prototype&&proto!==null)
  ||!Object.hasOwn(scope,'nanoEveryUsbRevision')||!Object.hasOwn(scope,'nanoEveryUsbSha256')
  ||scope.nanoEveryUsbRevision!==nanoEveryR26Revision||scope.nanoEveryUsbSha256!==nanoEveryR26ApprovalSha256
  ||boardId!==data.target.boardId||data.revision!==nanoEveryR26Revision||data.approvalSha256!==nanoEveryR26ApprovalSha256){
  return 'Nano Every R26: revision/hash hoặc board không khớp; giữ dữ liệu gốc để khôi phục, chưa mở testpoint USB.'
 }
}

export function hasNanoEveryR26(boardId:string,value:unknown):value is Required<NanoEveryR26Scope>{
 return Boolean(value&&typeof value==='object'&&Object.hasOwn(value,'nanoEveryUsbRevision')
  &&(value as NanoEveryR26Scope).nanoEveryUsbRevision===nanoEveryR26Revision&&!nanoEveryR26ScopeIssue(boardId,value))
}

export const isNanoEveryR26Pin=(id:string)=>id==='aux-usb-d-plus'||id==='aux-usb-d-minus'

export function nanoEveryR26Contact(boardId:string|undefined,pinId:string,scope:unknown){
 return boardId&&hasNanoEveryR26(boardId,scope)?nanoEveryR26Contacts.find(contact=>contact.pinId===pinId):undefined
}

/** The same guard covers click, drag, keyboard, reconnect and history replay. */
export function nanoEveryR26WireEditIssue(previous:CircuitDocV2,next:CircuitDocV2,canReach:(partId:string,pinId:string)=>boolean):string|undefined{
 if(previous===next)return undefined
 const key=(end:CircuitEndpointV2)=>end.kind==='pin'?JSON.stringify([end.partId,end.pinId]):JSON.stringify([end.holeId])
 const pair=(wire:CircuitDocV2['wires'][number])=>[key(wire.from),key(wire.to)].sort().join('|')
 const unchanged=new Map(previous.wires.map(wire=>[wire.id,pair(wire)]))
 for(const wire of next.wires){
  if(unchanged.get(wire.id)===pair(wire))continue
  for(const end of [wire.from,wire.to]){
   if(end.kind!=='pin')continue
   const part=next.parts.find(part=>part.id===end.partId),profile=part?.boardProfile
   const contact=nanoEveryR26Contact(profile?.boardId,end.pinId,profile)
   if((contact||isNanoEveryR26Pin(end.pinId))&&(!contact||!canReach(end.partId,end.pinId))){
    return 'Chưa thể nối pad Nano Every R26. Mở mặt dưới của đúng board và kiểm tra pad đã tải, không bị che.'
   }
  }
 }
}

/** Raw/dangling IDs also refuse execution: invalid topology must not lose the
 * USB branch in an adapter and then report a successful supported fixture. */
export function nanoEveryUsbRuntimeIssue(doc:Pick<CircuitDocV2,'parts'|'wires'>):string|undefined{
 for(const wire of doc.wires)for(const end of [wire.from,wire.to]){
  if(end.kind!=='pin')continue
  if(isNanoEveryR26Pin(end.pinId))return 'USB Nano Every: chưa mô phỏng ghép nối USB/SAMD11 tại D+/D−. Giữ nguyên dây; chưa chạy mạch này.'
  for(const part of doc.parts.filter(p=>p.id===end.partId)){
   const aliases=part.boardProfile?.aliases
   let id=end.pinId
   const visited=new Set<string>()
   while(aliases&&Object.hasOwn(aliases,id)&&!visited.has(id)){
    visited.add(id);id=aliases[id]
    if(isNanoEveryR26Pin(id))return 'USB Nano Every: alias không được bỏ qua ghép nối USB chưa mô phỏng. Giữ nguyên dây; chưa chạy mạch này.'
   }
  }
 }
}

/** All circuit/fixture adapters share the conservative contact guard. The
 * J5-specific edit/adoption helpers retain their original scoped semantics. */
export function boardContactRuntimeIssue(doc:Pick<CircuitDocV2,'parts'|'wires'>):string|undefined{
 return mandatoryOpenRuntimeIssue(doc)??arduinoTestPadRuntimeIssue(doc)??boardContactRecoveryIssue(doc)
}

export function boardContactRecoveryIssue(doc:Pick<CircuitDocV2,'parts'|'wires'>):string|undefined{
 return nanoEveryUsbRuntimeIssue(doc)??j5CircuitRuntimeIssue(doc)
}
