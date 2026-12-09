import data from '../data/j5MeasurementContactsR21.json'
import type {CircuitDocV2} from './circuitDocV2'
export const j5R21Revision='MM-C6-H2-J5-SOLDER-CONTACTS-R21'
export const j5R21ApprovalSha256='67dd2fbde5d67e4a81351cc724712caea0981157acec81bf614f6aab57b2c83c'
export type J5R21Scope={measurementContactsRevision?:string;measurementContactsSha256?:string}
export const j5R21Scope=Object.freeze({measurementContactsRevision:j5R21Revision,measurementContactsSha256:j5R21ApprovalSha256})
export function getJ5R21Target(boardId:string){return data.revision===j5R21Revision&&data.approvalSha256===j5R21ApprovalSha256?data.targets.find(t=>t.boardId===boardId):undefined}
export function j5ScopeIssue(boardId:string,value:unknown):string|undefined{
 if(!value||typeof value!=='object')return undefined
 const scope=value as J5R21Scope,hasRevision='measurementContactsRevision'in scope,hasHash='measurementContactsSha256'in scope
 if(!hasRevision&&!hasHash)return undefined
 const proto=Object.getPrototypeOf(scope)
 if(Array.isArray(scope)||(proto!==Object.prototype&&proto!==null)||!Object.hasOwn(scope,'measurementContactsRevision')||!Object.hasOwn(scope,'measurementContactsSha256')||scope.measurementContactsRevision!==j5R21Revision||scope.measurementContactsSha256!==j5R21ApprovalSha256||!getJ5R21Target(boardId))return 'J5 R21: scope/revision/hash chưa hợp lệ; giữ dữ liệu gốc để khôi phục, không mở tiếp điểm mới.'
 return undefined
}
export function hasJ5R21(boardId:string,value:unknown):value is Required<J5R21Scope>{
 return Boolean(value&&typeof value==='object'&&Object.hasOwn(value,'measurementContactsRevision')&&(value as J5R21Scope).measurementContactsRevision===j5R21Revision&&!j5ScopeIssue(boardId,value))
}
/** Connector references are board-local. Blue Pill's existing J5 is its
 * unresolved SWD connector, not either R21 power contact. Unknown identities
 * and any attempted R21 scope retain the conservative R21 refusal path.
 */
export function isJ5R21Pin(boardId:string|undefined,pinId:string,profile?:unknown):boolean{
 if(!/^aux-j5-/.test(pinId))return false
 const scoped=Boolean(profile&&typeof profile==='object'&&('measurementContactsRevision'in profile||'measurementContactsSha256'in profile))
 return boardId!=='stm32-blue-pill-f103'||scoped
}
export function isJ5R21Endpoint(doc:Pick<CircuitDocV2,'parts'>,end:CircuitDocV2['wires'][number]['from']):boolean{
 if(end.kind!=='pin')return false
 const parts=doc.parts.filter(p=>p.id===end.partId),profile=parts.length===1&&parts[0].type==='board'?parts[0].boardProfile:undefined
 return isJ5R21Pin(profile?.boardId,end.pinId,profile)
}
/** Circuit entrypoint guard; source net labels do not emulate the internal power path. */
export function j5CircuitRuntimeIssue(doc:Pick<CircuitDocV2,'parts'|'wires'>):string|undefined{
 const blocked=(id:string)=>id==='aux-j5-1'||id==='aux-j5-2'
 for(const wire of doc.wires)for(const end of [wire.from,wire.to]){
  if(end.kind!=='pin')continue
  // Also reject unknown-scope/missing-part attempts, never drop the wire then run.
  if(isJ5R21Endpoint(doc,end)&&blocked(end.pinId))return 'J5: chưa mô phỏng đường nguồn nội bộ hoặc phép đo dòng. Giữ nguyên dây; chưa chạy mạch này.'
  const aliases=doc.parts.find(p=>p.id===end.partId)?.boardProfile?.aliases
  let id=end.pinId
  const visited=new Set<string>()
  while(aliases&&Object.hasOwn(aliases,id)&&!visited.has(id)){
   visited.add(id);id=aliases[id]
   if(isJ5R21Endpoint(doc,{...end,pinId:id})&&blocked(id))return 'J5: alias không được bỏ qua đường nguồn nội bộ chưa mô phỏng. Giữ nguyên dây; chưa chạy mạch này.'
  }
 }
}
/** Until source geometry is verified, stored J5 wires may be inspected/deleted, not newly attached. */
export function j5UnverifiedWireEditIssue(before:Pick<CircuitDocV2,'parts'|'wires'>,after:Pick<CircuitDocV2,'parts'|'wires'>):string|undefined{
 const endpointKey=(e:CircuitDocV2['wires'][number]['from'])=>e.kind==='pin'?JSON.stringify(['pin',e.partId,e.pinId]):JSON.stringify(['hole',e.holeId])
 const pair=(w:CircuitDocV2['wires'][number])=>[endpointKey(w.from),endpointKey(w.to)].sort().join('|')
 for(const wire of after.wires){
  if(!j5CircuitRuntimeIssue({parts:after.parts,wires:[wire]}))continue
  const old=before.wires.find(w=>w.id===wire.id)
  if(!old||pair(old)!==pair(wire))return 'J5: tiếp điểm chưa sẵn sàng để nối dây. Giữ bản nháp và đợi mô hình nguồn được xác minh.'
 }
}
