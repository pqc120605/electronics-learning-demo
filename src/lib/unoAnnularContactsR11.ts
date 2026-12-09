import data from '../data/unoAnnularContactsR11.json'
import {hasR8Contacts,type ArduinoR8Scope} from './arduinoFlatContactsR8'
import type {BoardPin} from '../components/board/boardSceneTypes'
export const unoR11=data
export const ARDUINO_R11=data.revision
export const ARDUINO_R11_SHA=data.approvalSha256
export type ArduinoR11Scope={annularContactsRevision?:string;annularContactsSha256?:string}
export const r11ContactScope={annularContactsRevision:ARDUINO_R11,annularContactsSha256:ARDUINO_R11_SHA} as const
export const hasR11Contacts=(scope:ArduinoR11Scope|undefined)=>scope?.annularContactsRevision===ARDUINO_R11&&scope.annularContactsSha256===ARDUINO_R11_SHA
export const r11ScopeIssue=(id:string,scope:ArduinoR11Scope&ArduinoR8Scope)=>(scope.annularContactsRevision!==undefined||scope.annularContactsSha256!==undefined)&&(!hasR11Contacts(scope)||id!==data.boardId||!hasR8Contacts(scope))
export const r11Contact=(boardId:string,id:string)=>boardId===data.boardId?data.contacts.find(c=>c.id===id):undefined
export const r11SourceNote='R11 · Tiếp điểm thụ động theo pad/net nguồn; không thêm GPIO, USB, clock hay nguồn điện. Tâm lỗ là vị trí logic của dây, không phải mặt đồng. Chọn 3D trên vành đồng thật; không xác nhận khả năng cắm hoặc tiếp cận board thật.'
export function r11BoardPins(boardId:string):BoardPin[]{return boardId===data.boardId?data.contacts.map((c,i)=>({id:c.id,label:c.canonicalReference+'.'+c.canonicalPad+' · '+c.sourceNet,headerReference:c.canonicalReference,padNumber:c.canonicalPad,netName:c.sourceNet,side:'reference',surfaceSide:'bottom',normal:[0,-1,0],position:500+i,anchor:c.anchorMm.map(x=>x/1000) as [number,number,number],plainDescription:'Tiếp điểm mặt dưới theo CAD; '+c.aliases.map(a=>a.reference).join(' / '),technicalRole:r11SourceNote,connection:'Net '+c.sourceNet+'; alias nguồn '+c.aliases.map(a=>a.reference+(a.deltaToCanonicalXzMm.some(v=>v!==0)?' (annotation lệch '+a.deltaToCanonicalXzMm.join(', ')+' mm)':'')).join(' / '),safetyNote:r11SourceNote,functions:[c.sourceNet,'Tiếp điểm thụ động','Vành đồng mặt dưới'],catalog:{key:data.boardId+'/R11/'+c.id,revision:ARDUINO_R11,sourceUrl:'https://docs.arduino.cc/hardware/uno-rev3',status:'named',role:'passive'}})):[]}
/** This tests a source-copper hit supplied by the renderer, never an estimated probe point. */
export function matchesR11ContactHit(boardId:string,id:string,pointMm:readonly number[]|undefined,anchorMm:readonly number[]|undefined){
 const c=r11Contact(boardId,id)
 if(!c||!pointMm||!anchorMm||pointMm.length!==3||anchorMm.length!==3||[...pointMm,...anchorMm].some(v=>!Number.isFinite(v)))return false
 const r=Math.hypot(pointMm[0]-anchorMm[0],pointMm[2]-anchorMm[2])
 return Math.abs(pointMm[1]-anchorMm[1])<=.002&&r>=c.interactionRegion.innerRadiusMm-.001&&r<=c.interactionRegion.outerRadiusMm+.001
}
export function matchesR11SourceHit(boardId:string,id:string,pointMm:readonly number[]|undefined,anchorMm:readonly number[]|undefined,nodeName:string|undefined){
 const c=r11Contact(boardId,id)
 return Boolean(c&&nodeName&&c.sourceCopperNodes.includes(nodeName)&&matchesR11ContactHit(boardId,id,pointMm,anchorMm))
}
