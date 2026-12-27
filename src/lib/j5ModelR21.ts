import type {BoardModelManifest,BoardPin} from '../components/board/boardSceneTypes'
import {getJ5R21Target,hasJ5R21,j5ScopeIssue,j5R21Revision} from './j5MeasurementContactsR21'
import {j5R21AssetUrl} from './j5GeometryR21'

/** Explicit model layer only; no default scope, draft migration, alias, GPIO or firmware change. */
export function withJ5R21Model(model:BoardModelManifest,scope:unknown):BoardModelManifest{
 const issue=j5ScopeIssue(model.id,scope)
 if(issue)throw Error(issue)
 if(!hasJ5R21(model.id,scope))return model
 if(Object.hasOwn(scope,'boardId')&&(scope as {boardId?:unknown}).boardId!==model.id)throw Error('J5: model và cấu hình board khác nhau.')
 const target=getJ5R21Target(model.id)!,assetUrl=j5R21AssetUrl(model.assetUrl,model.id,scope),ids=new Set(target.contacts.map(c=>c.id))
 const pins:BoardPin[]=target.contacts.map(c=>({id:c.id,label:`J5.${c.pad} · ${c.sourceNet}`,headerReference:c.connector,padNumber:c.pad,netName:c.sourceNet,side:'reference',position:0,anchor:[c.logicalAnchorMm[0]/1000,c.logicalAnchorMm[1]/1000,c.logicalAnchorMm[2]/1000],inspectionOnly:false,catalog:{key:c.id,revision:j5R21Revision,status:'named',role:'passive'},plainDescription:'Tiếp điểm hàn J5, có mặt đồng trên và dưới quanh lỗ khoan.',technicalRole:`Đường nguồn ${c.sourceNet}, không phải GPIO.`,connection:`Định danh ${c.id}; đầu dây dùng mặt đồng đã chọn, không dùng tâm lỗ.`,safetyNote:'Khi lắp thật, không tự nối hai tiếp điểm J5 với nhau, không cấp nguồn vào đây. Chưa mô phỏng đường nguồn nội bộ, đo dòng hoặc jumper J5.',functions:['Tiếp điểm hàn thụ động','Mặt đồng trên và dưới']}))
 return {...model,assetUrl,pins:[...model.pins.filter(p=>!ids.has(p.id)),...pins],scenes:model.scenes.map(scene=>scene.id==='pcb'?{...scene,assetUrl}:scene)}
}
