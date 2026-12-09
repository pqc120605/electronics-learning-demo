import type {BoardModelManifest,BoardPin} from '../components/board/boardSceneTypes'
import data from '../data/nanoEveryUsbTestpointsR26.json'
import {hasNanoEveryR26,nanoEveryR26Revision,nanoEveryR26ScopeIssue} from './nanoEveryUsbTestpointsR26'
import {nanoEveryR26AssetUrl} from './nanoEveryGeometryR26'

/** Explicit layer only. The legacy model/lesson/draft is never mutated or
 * upgraded by lookup. Copper readiness belongs to the verified loader. */
export function withNanoEveryR26Model(model:BoardModelManifest,scope:unknown):BoardModelManifest{
 const issue=nanoEveryR26ScopeIssue(model.id,scope)
 if(issue)throw Error(issue)
 if(!hasNanoEveryR26(model.id,scope))return model
 if(Object.hasOwn(scope,'boardId')&&(scope as {boardId?:unknown}).boardId!==model.id)throw Error('Nano Every R26: model và profile khác board.')
 const assetUrl=nanoEveryR26AssetUrl(model.assetUrl,model.id,scope),ids=new Set(data.contacts.map(c=>c.pinId))
 const pins:BoardPin[]=data.contacts.map(contact=>{
  const old=model.pins.find(p=>p.id===contact.pinId),source=data.existingPins.find(p=>p.id===contact.pinId)
  const pin:BoardPin={...old,id:contact.pinId,label:old?.label??source?.label??`${contact.reference} · ${contact.net}`,
   headerReference:source?.header??'USB-TP',padNumber:contact.pad,netName:contact.net,side:'reference',position:old?.position??0,
   surfaceSide:'bottom',normal:[0,-1,0],anchor:contact.anchorMm.map(v=>v/1000) as [number,number,number],inspectionOnly:false,
   catalog:{key:contact.pinId,revision:nanoEveryR26Revision,status:'named',role:source?source.role as NonNullable<BoardPin['catalog']>['role']:'passive'},
   plainDescription:`Tiếp điểm hàn mặt dưới ${contact.reference}${contact.reference==='J2'?'.'+contact.pad:''}, net ${contact.net}.`,
   technicalRole:contact.existingPin?'Giữ nguyên gán tín hiệu J2 đã duyệt; R26 chỉ bổ sung hình đồng có căn cứ Gerber–IPC.':'Testpoint PCB thụ động của đường dữ liệu USB SAMD11; không phải GPIO ATmega4809, nguồn áp hoặc tiếp điểm cáp USB.',
   connection:`Giữ định danh ${contact.pinId}; mặt đồng tròn đường kính ${contact.copperGeometry.diameterMm} mm theo Gerber nguồn.`,
   safetyNote:'Chưa mô phỏng USB/SAMD11, SWD hoặc UPDI. Độ dày đồng 0,035 mm và màu là quy ước tham chiếu, chưa phải đo board thật.',
   functions:contact.existingPin?['Tiếp điểm hàn mặt dưới','Tín hiệu nguồn J2 đã đối chiếu']:['Testpoint USB thụ động','Không chạy firmware khi mắc dây USB']}
  // Do not propagate a guessed GPIO through an old display entry.
  if(!contact.existingPin)delete pin.gpio
  return pin
 })
 return {...model,assetUrl,pins:[...model.pins.filter(p=>!ids.has(p.id)),...pins],scenes:model.scenes.map(scene=>scene.id==='pcb'?{...scene,assetUrl}:scene)}
}
