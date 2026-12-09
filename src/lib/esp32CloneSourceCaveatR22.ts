import config from '../data/esp32CloneSourceCaveatR22.json'
import {getEsp32PadLookupR19,esp32InspectionR19DataSha256} from './esp32IndividualInspectionR19'
import type {BoardFeature,BoardModelManifest} from '../components/board/boardSceneTypes'

export const esp32CloneCaveatR22Approval='df5e06417117b1966895d917dfb6d07f411ea1bee1f5d0d5190f194f50031873'
type Caveat=Readonly<{featureId:string;sourceUrl:string;summary:string;approvalSha256:string}>
type WithCaveat=BoardFeature&{sourceCaveatR22?:Caveat}
const authenticated=new WeakSet<Caveat>()
const append=(text:string,note:string)=>text.includes(note)?text:text+' '+note

/** Validated descriptive metadata survives legitimate view projections, never JSON/imported claims. */
export function getEsp32CloneCaveatR22(feature:BoardFeature|undefined,boardId:string):Caveat|undefined{
 const token=(feature as WithCaveat|undefined)?.sourceCaveatR22
 return token&&authenticated.has(token)&&[config.target.catalogId,config.target.modelId].includes(boardId)
  &&token.featureId===feature?.id&&feature.safetyNote.includes(token.summary)&&token.approvalSha256===esp32CloneCaveatR22Approval?token:undefined
}

/** Keep the published source electrically unchanged; correct claims only for its exact validated revision. */
export function withEsp32CloneSourceCaveatR22(model:BoardModelManifest):BoardModelManifest{
 if(model.id!==config.target.modelId)return model
 const delta=config.featureUpdates
 const usb=model.features.find(f=>f.id==='usb-uart'),lookup=getEsp32PadLookupR19(usb,config.target.catalogId)
 const valid=model.assetUrl.split(/[?#]/,1)[0]===config.target.assetPath&&model.assetVersion===config.target.assetSha256.slice(0,12)
  &&lookup?.reference==='U3'&&lookup.dataSha256===esp32InspectionR19DataSha256
  &&lookup.sourceFiles.some(f=>config.evidence.some(e=>e.path===f.path&&e.sha256===f.sha256))
  &&delta.every(d=>model.features.filter(f=>f.id===d.id).length===1)
 if(!valid){
  const note='R22 · Nguồn model chưa đối chiếu được với đúng PCB clone đã duyệt; chưa áp dụng kết luận về cấp nguồn CP2102 cho revision này.'
  return {...model,pinoutEvidence:{...model.pinoutEvidence,summary:append(model.pinoutEvidence?.summary??'',note)}}
 }
 return {...model,pinoutEvidence:{...model.pinoutEvidence,summary:append(model.pinoutEvidence?.summary??'',config.boardEvidence.appendSummary)},features:model.features.map(feature=>{
  const d=delta.find(d=>d.id===feature.id)
  if(!d)return feature
  if(getEsp32CloneCaveatR22(feature,config.target.catalogId))return feature
  const token=Object.freeze({featureId:feature.id,sourceUrl:config.boardEvidence.addSourceLink,summary:d.appendSafetyNote,approvalSha256:esp32CloneCaveatR22Approval})
  authenticated.add(token)
  const update=d as {plainDescription?:string;appendConnection?:string;appendSafetyNote:string}
  return {...feature,plainDescription:update.plainDescription??feature.plainDescription,
   connection:update.appendConnection?append(feature.connection,update.appendConnection):feature.connection,
   safetyNote:append(feature.safetyNote,update.appendSafetyNote),sourceCaveatR22:token}
 })}
}
