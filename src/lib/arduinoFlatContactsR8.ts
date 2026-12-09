import data from '../data/arduinoFlatContactsR8.json'
import type {BoardPin} from '../components/board/boardSceneTypes'
export const ARDUINO_R8=data.revision
export const ARDUINO_R8_SHA=data.approvalSha256
export type ArduinoR8Scope={sourceContactsRevision?:string;sourceContactsSha256?:string}
export const r8ContactScope={sourceContactsRevision:ARDUINO_R8,sourceContactsSha256:ARDUINO_R8_SHA} as const
const canonical:Record<string,string>={'arduino-nano':'arduino-nano-classic','arduino-mega-2560':'arduino-mega-2560-r3'}
export const r8Target=(id:string)=>data.targets.find(t=>t.boardId===(canonical[id]??id))
export const hasR8Contacts=(scope:ArduinoR8Scope|undefined)=>scope?.sourceContactsRevision===ARDUINO_R8&&scope.sourceContactsSha256===ARDUINO_R8_SHA
export const r8ScopeIssue=(boardId:string,scope:ArduinoR8Scope)=> (scope.sourceContactsRevision!==undefined||scope.sourceContactsSha256!==undefined)&&(!hasR8Contacts(scope)||!r8Target(boardId))
export const r8Contact=(boardId:string,id:string)=>r8Target(boardId)?.contacts.find(c=>c.id===id)
export const r8SourceUrl=(boardId:string)=>'https://docs.arduino.cc/hardware/'+(r8Target(boardId)?.boardId==='arduino-uno-r3'?'uno-rev3':r8Target(boardId)?.boardId==='arduino-mega-2560-r3'?'mega-2560':'nano')
export const r8SourceNote='Tiếp điểm hàn/test thụ động theo net CAD; không phải GPIO hay chân cắm breadboard. Không tự cấp nguồn, reset, USB hoặc đóng jumper. Chưa đo board thật.'
export function r8BoardPins(boardId:string):BoardPin[]{
 const target=r8Target(boardId)
 return target?.contacts.map((c,index)=>({id:c.id,label:c.sourceReference+' · '+c.sourceNet,headerReference:c.reference,padNumber:c.pad,netName:c.sourceNet,
  side:'reference',surfaceSide:c.side==='back'?'bottom':'top',normal:c.normal as [number,number,number],position:400+index,anchor:c.anchorMm.map(x=>x/1000) as [number,number,number],
  plainDescription:'Tiếp điểm '+(c.side==='back'?'mặt dưới':'mặt trên')+' · '+c.sourceReference,technicalRole:r8SourceNote,connection:'Net nguồn: '+c.sourceNet,
  safetyNote:r8SourceNote,functions:[c.sourceNet,'Tiếp điểm thụ động'],catalog:{key:target.boardId+'/R8/'+c.id,revision:ARDUINO_R8,sourceUrl:r8SourceUrl(boardId),status:'named',role:'passive'}
 }))??[]
}
/** Actual source-side surface hit, never a label-distance-only backside selection. */
export function matchesR8ContactHit(boardId:string,id:string,pointMm:readonly number[]|undefined,anchorMm:readonly number[]|undefined){
 const c=r8Contact(boardId,id)
 if(!c||!pointMm||!anchorMm||pointMm.length!==3||anchorMm.length!==3||[...pointMm,...anchorMm].some(x=>!Number.isFinite(x)))return false
 return Math.abs(pointMm[1]-anchorMm[1])<=.12&&Math.abs(pointMm[0]-anchorMm[0])<=c.sourcePadSizeMm[0]/2+.02&&Math.abs(pointMm[2]-anchorMm[2])<=c.sourcePadSizeMm[1]/2+.02
}
