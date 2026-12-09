import data from '../data/xiaoC3BottomContactsR6.json'
import {isR5Mapping} from './xiaoC3PinRevision'
import type {BoardPin} from '../components/board/boardSceneTypes'
export const XIAO_C3_R6=data.revision
export const XIAO_C3_R6_SHA=data.approvalSha256
export const xiaoC3Bottom=data
export type XiaoC3AuxScope={auxiliaryRevision?:string;auxiliarySha256?:string}
export const r6Auxiliary={auxiliaryRevision:XIAO_C3_R6,auxiliarySha256:XIAO_C3_R6_SHA} as const
export const hasR6Auxiliary=(value:XiaoC3AuxScope|undefined)=>value?.auxiliaryRevision===XIAO_C3_R6&&value.auxiliarySha256===XIAO_C3_R6_SHA
export const auxiliaryIssue=(value:XiaoC3AuxScope)=> (value.auxiliaryRevision!==undefined||value.auxiliarySha256!==undefined)&&!hasR6Auxiliary(value)
export function bottomContact(id:string){return data.contacts.find(contact=>contact.id===id)}
export function xiaoC3BottomPins():BoardPin[]{return data.contacts.map((contact,index)=>({
 id:contact.id,label:contact.reference+'.'+contact.pad+' · '+contact.sourceNet,headerReference:contact.reference,padNumber:contact.pad,netName:contact.sourceNet,
 side:'reference',surfaceSide:'bottom',normal:contact.normal as [number,number,number],position:200+index,anchor:contact.anchorMm.map(x=>x/1000) as [number,number,number],
 plainDescription:'Tiếp điểm đồng mặt dưới theo CAD v1.3; không phải chân cắm breadboard.',
 technicalRole:contact.sameNetMainPin?'Cùng net nguồn với '+contact.sameNetMainPin:'Tên net nguồn; chưa có mô hình cấp nguồn/reset.',
 connection:contact.reference+'.'+contact.pad+' · net '+contact.sourceNet+' · '+XIAO_C3_R6,
 safetyNote:'Giá trị schematic DNP không xóa phần đồng hiện có. Chưa kiểm chứng lắp ráp hoặc khả năng tiếp cận board thật. VBAT không tự cấp nguồn; EN không thực hiện reset/flash.',
 functions:[contact.sourceNet,'Mặt dưới · solder land'],catalog:{key:'seeed-xiao-esp32c3/R6/'+contact.id,revision:XIAO_C3_R6,sourceUrl:data.sources[0].path,status:'named',role:contact.role as 'power'|'ground'|'signal'|'control'}
}))}
export function validR6Parent(value:XiaoC3AuxScope & {mappingRevision?:string;mappingSha256?:string}){return !hasR6Auxiliary(value)||isR5Mapping(value)}

/** Exact bottom-plane/rectangle hit, rather than a screen-space match to a top-side point. */
export function matchesBottomContactHit(id:string,pointMm:readonly number[]|undefined,anchorWorldMm:readonly number[]|undefined){
 const contact=bottomContact(id)
 if(!contact||!pointMm||!anchorWorldMm)return false
 return Math.abs(pointMm[1]-anchorWorldMm[1])<=.12 && Math.abs(pointMm[0]-anchorWorldMm[0])<=contact.modelExtentXzMm[0]/2+.02 && Math.abs(pointMm[2]-anchorWorldMm[2])<=contact.modelExtentXzMm[1]/2+.02
}
