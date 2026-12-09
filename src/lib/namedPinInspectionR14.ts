import data from '../data/namedPinInspectionR14.json'
import type {BoardModelManifest,BoardPin} from '../components/board/boardSceneTypes'

export const namedPinInspectionR14Approval='d830006055fff61587e7cec6033777f428efff84f8d5b4ea5fd736cb0ab0c573'
const roleNames={signal:'Tín hiệu',power:'Nguồn',passive:'Tham chiếu ADC',control:'Điều khiển nguồn'} as const
const suffix=(explanation:string)=>' R14.1 · '+explanation
const equalAnchor=(a:BoardPin['anchor'],b:number[])=>a?.length===3&&a.every((v,i)=>v===b[i])

/** Inspection metadata only. Never feed display roles into stored circuit profiles or aliases. */
export function withNamedPinInspectionR14(model:BoardModelManifest):BoardModelManifest{
 const assignments=data.assignments.filter(a=>a.boardId===model.id)
 if(!assignments.length)return model
 const matches=assignments.every(a=>{
  const pins=model.pins.filter(p=>p.id===a.pinId),p=pins[0],e=a.expected
  if(pins.length!==1||!p||p.inspectionOnly||model.audit?.revision!==a.boardRevision)return false
  const applied=p.catalog?.role===a.newInspectionRole&&p.technicalRole.endsWith(suffix(a.roleExplanation))
  return p.label===e.label&&p.headerReference===e.header&&p.padNumber===e.pad&&p.netName===e.net
   &&(p.gpio??null)===e.gpio&&equalAnchor(p.anchor,e.anchor)&&p.catalog?.status===e.catalogStatus
   &&(p.catalog.role===e.catalogRole||applied)
 })
 if(!matches){
  const note='R14.1 · Cấu hình thông tin chân không khớp nguồn đã duyệt; giữ nguyên thông tin và khả năng nối dây hiện có.'
  const evidence=model.pinoutEvidence
  return {...model,pinoutEvidence:{...evidence,summary:(evidence?.summary??'')+(evidence?.summary.includes(note)?'':' '+note)}}
 }
 return {...model,pins:model.pins.map(pin=>{
  const a=assignments.find(a=>a.pinId===pin.id)
  if(!a)return pin
  const role=a.newInspectionRole as keyof typeof roleNames
  const text=suffix(a.roleExplanation),group='Nhóm tra cứu: '+roleNames[role]
  if(pin.technicalRole.endsWith(text)&&pin.catalog?.role===role&&pin.functions.includes(group))return pin
  return {...pin,technicalRole:pin.technicalRole.endsWith(text)?pin.technicalRole:pin.technicalRole+text,functions:pin.functions.includes(group)?pin.functions:[...pin.functions,group],catalog:{...pin.catalog!,role}}
 })}
}
