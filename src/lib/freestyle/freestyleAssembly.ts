import { assemblyHolePoint, getAssemblyComponentMesh, getAssemblyPlanV2, localToWorld, footprintBox, type AssemblyPlan, type Vec3 } from '../assemblyLayout'
import { getSimulationTarget } from '../../data/simulationTargets'
import { getR2cBreadboard } from '../../data/catalogR2cBoards'
import { parseHole } from '../breadboardGrid'
import type { CircuitDocV2, CircuitEndpointV2 } from '../circuitDocV2'
import type { PinMap } from './freestyleCircuit'
import { getKitPartProfile } from '../../data/kitPartProfiles'
import { boardC49SeatOf, c49Contacts, c49Pose, c49Position, c49SnapError, getC49R2Profile } from '../c49BoardMount'
import { freestyleModelBounds, freestylePinAnchor, freestylePresentation } from './freestylePresentation'
import {getJ5R21Target} from '../j5MeasurementContactsR21'
import {nanoEveryR26Contact} from '../nanoEveryUsbTestpointsR26'
import { arduinoTestPads, arduinoTestPadTarget } from '../arduinoTestPadSurfacesR38'
import {j5WireSurfacePoint} from './j5WireContactFaces'

/** Reuse canonical part/hole geometry, replace lesson aliases with the user's actual mapped board pads. */
export function freestyleAssembly(doc: CircuitDocV2, boardId: string, pinMap: PinMap,options?:{wireContactFaces?:unknown}): AssemblyPlan {
  const view=boardId?freestylePresentation(boardId,pinMap,doc):undefined
  // A legacy document without R1 profile metadata keeps its historical geometry
  // contract. The bench upgrades explicitly before rendering; fixed approved
  // firmware fixtures and C49 contacts retain their own coordinate evidence.
  const legacyReference = view?.family === 'stm32' && view.model.audit?.status === 'educational-reconstruction'
    && !view.fixture && !doc.parts.some(part => part.type === 'board' && part.boardProfile)
  const projection=doc.breadboards.length && !doc.parts.some(p=>p.type==='breadboard') ? {...doc,parts:[...doc.parts,{id:doc.breadboards[0].id,type:'breadboard',mount:{kind:'bench' as const,lane:'bottom' as const,order:0}}]} : doc
  const plan=getAssemblyPlanV2(projection,{boardId:view?.canonicalId??'',target:getSimulationTarget(boardId),lessonId:'blink'})
  const board=plan.placements.find(p=>p.type==='board')
  const pinPoints={...plan.pinPoints}
  const narrowHoles = new Set<string>()
  const boardHeaderBoxes: NonNullable<AssemblyPlan['boardHeaderBoxes']> = []
  if(board&&view){
    const bounds=view.bounds ?? freestyleModelBounds[view.canonicalId], width=bounds.max[0]-bounds.min[0]
    board.kind='board-cad';board.assetUrl=view.model.assetUrl;board.boundsMm=bounds
    board.originMm=[(bounds.min[0]+bounds.max[0])/2,bounds.min[1],(bounds.min[2]+bounds.max[2])/2]
    const bb=plan.placements.find(p=>p.type==='breadboard')
    board.positionMm=[bb?footprintBox(bb).minX-12-width/2:0,0,0]
    const seat = boardC49SeatOf(doc.parts.find(part => part.id === board.partId), plan.grid?.spec)
    const mounted = seat && c49Position(seat)
    if (mounted && plan.grid) {
      Object.assign(board, c49Pose(mounted))
      board.positionMm[0] += plan.grid.originX
      board.positionMm[1] += plan.grid.topY - 8
      board.positionMm[2] += plan.grid.originZ
      board.mount = 'breadboard'
      board.snapErrorMm = c49SnapError(mounted.boardId)
    }
    for(const key of Object.keys(pinPoints))if(key.startsWith(board.partId+':'))delete pinPoints[key]
    for(const role of Object.keys(view.pinLabels)){
      const anchor=legacyReference?undefined:freestylePinAnchor(view,pinMap,role)
      if(anchor)pinPoints[`${board.partId}:${role}`]=localToWorld(board,anchor)
    }
    if (mounted && plan.grid) for (const { id, anchorMm, exposedHoleId } of c49Contacts(mounted)) {
      const [x,y,z] = localToWorld(board, anchorMm)
      pinPoints[`${board.partId}:${id}`] = [x,y,z]
      if (exposedHoleId) narrowHoles.add(exposedHoleId)
      const header = getC49R2Profile(mounted.boardId)?.header
      if (!header || header.mode === 'source') continue
      const addBox = (kind: 'pin' | 'housing', halfWidth: number, bottom: number, top: number) => {
        boardHeaderBoxes.push({ kind, bounds: { min: [x-halfWidth,bottom,z-halfWidth], max: [x+halfWidth,top,z+halfWidth] } })
      }
      const tip = header.tipWorldYmm + plan.grid.topY - 8
      const top = header.mode === 'extend-tail' ? board.positionMm[1] + bounds.min[1] + 0.08 : y
      addBox('pin', .32, tip, top)
      if (header.mode === 'add-male') addBox('housing', 1.2, plan.grid.topY + .08, header.nonHeaderMinimumWorldYmm + plan.grid.topY - 8)
    }
  }
  const resolve=(endpoint:CircuitEndpointV2,wireId:string,end:'from'|'to'):Vec3|undefined=>{
    if(endpoint.kind==='pin'){
      const placement=plan.placements.find(p=>p.partId===endpoint.partId)
      if(!placement || placement.kind==='fallback-box')return undefined
      if(placement.type==='board'&&getJ5R21Target(boardId)?.contacts.some(c=>c.id===endpoint.pinId)){
        const profile=doc.parts.find(p=>p.id===endpoint.partId)?.boardProfile,target=view&&getJ5R21Target(view.canonicalId)
        if(!target||profile?.boardId!==target.boardId||placement.assetUrl?.split('?')[0]!==target.baseAssetPath)return undefined
        const surface=options&&j5WireSurfacePoint(doc,options.wireContactFaces,wireId,end)
        return surface?localToWorld(placement,surface.pointMm):undefined
      }
      if(placement.type!=='board' && !placement.legs?.some(leg=>leg.pinId===endpoint.pinId) && !getAssemblyComponentMesh(placement.type)?.pinsMm?.[endpoint.pinId])return undefined
      return pinPoints[`${endpoint.partId}:${endpoint.pinId}`]
    }
    return assemblyHolePoint(endpoint.holeId,plan.grid)
  }
  const wireEnds:AssemblyPlan['wireEnds']={},wireEvidence:NonNullable<AssemblyPlan['wireEvidence']>={},diagnostics:NonNullable<AssemblyPlan['diagnostics']>=[]
  const evidence=(endpoint:CircuitEndpointV2):NonNullable<AssemblyPlan['wireEvidence']>[string]['from']=>{
    if(endpoint.kind==='hole')return {kind:'hole',evidence:!getR2cBreadboard(plan.grid?.spec)&&parseHole(endpoint.holeId)?.kind==='rail'?'unknown':'parametric',sourceKey:endpoint.holeId}
    const placement=plan.placements.find(p=>p.partId===endpoint.partId)
    return {kind:'pin',evidence:placement?.type==='board'&&view?.model.audit?.status==='educational-reconstruction'?'parametric':placement?.kind==='board-cad'||placement?.kind==='component-cad'?'cad':'parametric',sourceKey:`${endpoint.partId}:${endpoint.pinId}`}
  }
  const solderContactEnds:NonNullable<AssemblyPlan['solderContactEnds']>={}
  const testPadTarget = view && arduinoTestPadTarget(view.canonicalId)
  const testPads = testPadTarget && board?.assetUrl?.split('?')[0] === testPadTarget.assetPath
    ? arduinoTestPads(view?.canonicalId, view?.boardProfile) : []
  const contactFace=(endpoint:CircuitEndpointV2,wireId:string,end:'from'|'to')=>{
    if(endpoint.kind==='pin'&&board?.partId===endpoint.partId&&view&&nanoEveryR26Contact(view.canonicalId,endpoint.pinId,view.boardProfile))return 'bottom' as const
    if (endpoint.kind === 'pin' && board?.partId === endpoint.partId) {
      const testPad = testPads.find(pad => pad.id === endpoint.pinId)
      if (testPad) return testPad.side === 'back' ? 'bottom' as const : 'top' as const
    }
    return options&&j5WireSurfacePoint(doc,options.wireContactFaces,wireId,end)?.face||null
  }
  for(const wire of doc.wires){
    const a=resolve(wire.from,wire.id,'from'),b=resolve(wire.to,wire.id,'to')
    if(a&&b){
      wireEnds[wire.id]=[a,b]
      wireEvidence[wire.id]={from:evidence(wire.from),to:evidence(wire.to)}
      const faces=[contactFace(wire.from,wire.id,'from'),contactFace(wire.to,wire.id,'to')] as NonNullable<AssemblyPlan['solderContactEnds']>[string]
      if(faces.some(Boolean))solderContactEnds[wire.id]=faces
    }else diagnostics.push({code:'UNRESOLVED_ENDPOINT',wireId:wire.id,message:`${wire.id}: chưa có tọa độ chân đúng board/pinMap; không vẽ đầu dây đoán.`})
  }
  const placements = plan.placements.filter(part => !getKitPartProfile(part.type) || Boolean(getAssemblyComponentMesh(part.type)))
  const narrowJumperEnds: NonNullable<AssemblyPlan['narrowJumperEnds']> = {}
  for (const wire of doc.wires) narrowJumperEnds[wire.id] = [wire.from,wire.to].map(endpoint => endpoint.kind === 'hole' && narrowHoles.has(endpoint.holeId)) as [boolean,boolean]
  return {...plan,placements,pinPoints,wireEnds,wireEvidence,diagnostics,boardHeaderBoxes,narrowJumperEnds,
    ...(testPads.length && board && testPadTarget ? { arduinoTestPadsR38: { boardId: testPadTarget.boardId, partId: board.partId } } : {}),...(Object.keys(solderContactEnds).length?{solderContactEnds}:{})}
}
