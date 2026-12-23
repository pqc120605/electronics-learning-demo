import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { assemblyHolePoint, getAssemblyComponentMesh, getAssemblyKitContact, groupedSurfacePad, type AssemblyPlan, type Vec3 } from '../../lib/assemblyLayout'
import { boardPartPins, boardPinConnectionIssue, createCircuitPinSearch } from '../../lib/boardCircuitPins'
import { formatHole, parseHole, snapNearest } from '../../lib/breadboardGrid'
import { circuitEndpointId, type CircuitDocV2, type CircuitEndpointV2, type CircuitPartV2 } from '../../lib/circuitDocV2'
import { guidedBoardPinScope } from '../../lib/guidedBoardPinScope'
import { guidedEsp32AssemblyPins } from '../../lib/guidedEsp32V5Pins'
import { isFeatherTftBottomConnector } from '../../lib/boardAuxConnectors'
import { getCatalogPart } from '../../data/catalogParts'
import type { AssemblyScene, ScenePick, ScreenPoint } from './AssemblyScene'
import './AssemblyWireTool.css'

type ResolvedPin = { key: string; point: Vec3; label: string; disabled?: string; connector?:{partId:string;nodes:string[];bottom:boolean} }
type Pointer = {key?: string; label?:string; x:number;y:number}
const metres = ([x,y,z]:Vec3):Vec3 => [x/1000,y/1000,z/1000]

export function assemblyWireEndpoint(key:string): CircuitEndpointV2 | null {
  const colon = key.lastIndexOf(':')
  if(key.startsWith('bb1:')) return {kind:'hole',holeId:key}
  if(colon<=0 || colon===key.length-1) return null
  return {kind:'pin',partId:key.slice(0,colon),pinId:key.slice(colon+1)}
}

export function assemblyWirePoint(key:string, plan:AssemblyPlan) {
  return plan.pinPoints[key] ?? assemblyHolePoint(key,plan.grid)
}

/** Snap only on the visible work surface. The tolerance is less than half the 2.54 mm pitch. */
export function assemblyWireHoleAt(renderer:AssemblyScene, plan:AssemblyPlan, x:number, y:number) {
  const grid=plan.grid
  if (!grid || renderer.isUnderneath()) return null
  const board=plan.placements.find(part=>part.type==='breadboard')
  if (!board?.assetUrl || !renderer.hasSourceModel(board.partId,board.assetUrl)) return null
  const surface=renderer.pickSurface(x,y)
  if (surface && (surface.kind!=='part' || surface.hit.partId!==board.partId)) return null
  const hit=renderer.planePoint(x,y,grid.topY)
  if (!hit) return null
  const local:Vec3=[hit[0]-grid.originX,grid.topY,hit[1]-grid.originZ]
  const hole=snapNearest(local,grid), id=hole && formatHole(hole,grid.spec)
  const point=id && assemblyHolePoint(id,grid)
  return point && id && Math.hypot(point[0]-hit[0],point[2]-hit[1])<=1.1 ? id : null
}

/** Component package surfaces are authoritative when present. Do not substitute a pin for an NC pad. */
export function assemblyLooseTerminal(plan:AssemblyPlan,renderer:AssemblyScene,part:CircuitPartV2,hit:ScenePick):{key?:string;ncPad?:number}|undefined {
  const placement=plan.placements.find(item=>item.partId===part.id)
  if(!placement?.assetUrl || placement.kind==='fallback-box' || !renderer.hasSourceModel(part.id,placement.assetUrl)) return undefined
  const kit=getAssemblyKitContact(placement.type,placement.assetUrl,hit.nodeName)
  if(kit) return kit.pinId ? {key:part.id+':'+kit.pinId} : {ncPad:kit.pad}
  const catalog=placement.kind==='component-parametric' ? getCatalogPart(placement.type) : undefined
  if(catalog?.id===placement.type && (catalog.revision==='R4' || catalog.revision==='R5')){
    const pad=/^Contact ([1-9]\d*)$/.exec(hit.nodeName)?.[1]
    const pin=pad && catalog.pins.find(candidate=>String(candidate.pad)===pad)
    const key=pin && part.id+':'+pin.id
    return key && plan.pinPoints[key] ? {key} : undefined
  }
  if(!hit.pointMm)return undefined
  const surface=hit.surfaceColor && groupedSurfacePad(placement,hit.pointMm,hit.surfaceColor)
  if(surface){
    const key=surface.pinId && part.id+':'+surface.pinId
    return key && plan.pinPoints[key] ? {key} : undefined
  }
  const [x,y,z]=hit.pointMm
  const pins=getAssemblyComponentMesh(placement.type)?.pinsMm
  let key:string|undefined
  for(const pin of boardPartPins(part)){
    if(!pins?.[pin.id] && !placement.legs?.some(leg=>leg.pinId===pin.id)) continue
    const candidate=part.id+':'+pin.id, point=plan.pinPoints[candidate]
    if(!point || Math.hypot(x-point[0],y-point[1],z-point[2])>.65) continue
    if(key)return undefined
    key=candidate
  }
  return key ? {key} : undefined
}

export function guidedAssemblyWirePins(doc:CircuitDocV2, plan:AssemblyPlan, boardId:string, restrictions?:ReadonlyMap<string,string>):ResolvedPin[] {
  const scope=guidedBoardPinScope(doc,boardId)
  const legacy=scope ? undefined : guidedEsp32AssemblyPins(doc)
  const signed=new Map((scope?.pins ?? legacy?.pins ?? []).map(pin=>[pin.id,pin]))
  const scopedPartId=scope?.part.id ?? legacy?.partId
  return doc.parts.flatMap(part=>{
    if(part.type==='breadboard')return []
    const placement=plan.placements.find(p=>p.partId===part.id)
    if(!placement?.assetUrl || placement.kind==='fallback-box') return []
    const pins=getAssemblyComponentMesh(part.type)?.pinsMm
    return boardPartPins(part).flatMap(pin=>{
      if(part.type==='board' ? part.id!==scopedPartId || !signed.has(pin.id) : !pins?.[pin.id] && !placement.legs?.some(leg=>leg.pinId===pin.id)) return []
      const key=part.id+':'+pin.id,point=plan.pinPoints[key]
      if(!point) return []
      const header=part.type==='board' ? signed.get(pin.id)?.header : undefined
      const nodes=header && (boardId==='raspberry-pi-pico-2-h' && header==='J0' ? ['mtconn_jtp254dl36-220sb1n15']
        : boardId==='raspberry-pi-pico-2-h' && header==='SWD' ? ['mtconn_wtb10-03-01-2'] : [header,'CAD_PART_'+header])
      const connector=header && nodes ? {partId:part.id,nodes,bottom:isFeatherTftBottomConnector(boardId,header)} : undefined
      return [{key,point,label:pin.label,connector,disabled:restrictions?.get(key) || boardPinConnectionIssue(part,pin.id)}]
    })
  })
}

/** For signed guided models, use the same projection and surface tests as the visible scene. */
export function pickGuidedAssemblyWireTarget(renderer:AssemblyScene, canvas:HTMLCanvasElement, plan:AssemblyPlan, doc:CircuitDocV2, pins:readonly ResolvedPin[], x:number,y:number):ResolvedPin|undefined {
  const screen=canvas.getBoundingClientRect()
  const surface=renderer.pickSurface(x,y)
  if(surface?.kind==='jumper'){
    // A wire already on this contact often covers the whole plated hole (Pico guided).
    // Only its own real connector can stand in for that exact signed terminal.
    const existing = doc.wires.find(wire => wire.id === surface.wireId)
    if (!existing) return undefined
    const occupied = ([existing.from, existing.to] as const).flatMap((endpoint, index) => {
      if (endpoint.kind !== 'pin') return []
      const board = doc.parts.find(part => part.id === endpoint.partId && part.type === 'board')
      const model = board && plan.placements.find(placement => placement.partId === board.id)
      if (!board || !model?.assetUrl || !renderer.hasSourceModel(board.id, model.assetUrl)) return []
      const physical = board.boardProfile?.aliases[endpoint.pinId] ?? endpoint.pinId
      const pin = pins.find(candidate => candidate.key === board.id+':'+physical)
      if (!pin?.connector || pin.connector.bottom !== renderer.isUnderneath()) return []
      if (!renderer.hitsJumperPlug(x,y,existing.id,index === 0 ? 0 : 1)) return []
      return renderer.isPointVisible(metres(pin.point),pin.connector,existing.id) ? [pin] : []
    })
    return occupied.length === 1 ? occupied[0] : undefined
  }
  const hit=surface?.hit, part=doc.parts.find(p=>p.id===hit?.partId)
  if(hit && part && part.type!=='breadboard' && part.type!=='board'){
    const key=assemblyLooseTerminal(plan,renderer,part,hit)?.key
    return pins.find(pin=>pin.key===key)
  }
  if(part?.type==='board'){
    const model=plan.placements.find(p=>p.partId===part.id)
    if(!model?.assetUrl || !renderer.hasSourceModel(part.id,model.assetUrl)) return undefined
    const candidates=pins.flatMap(pin=>{
      if(!pin.key.startsWith(part.id+':'))return []
      const world=metres(pin.point), target=renderer.project(world)
      const distance=Math.hypot(target.x+screen.left-x,target.y+screen.top-y)
      return target.visible && distance<=8 ? [{pin,world,distance}] : []
    }).sort((a,b)=>a.distance-b.distance)
    const first=candidates[0]
    if(first && (!candidates[1] || candidates[1].distance-first.distance>1)){
      const connector=first.pin.connector
      if(connector && connector.bottom!==renderer.isUnderneath()) return undefined
      if(renderer.isPointVisible(first.world,connector)) return first.pin
    }
    return undefined
  }
  const key=assemblyWireHoleAt(renderer,plan,x,y), point=key && assemblyHolePoint(key,plan.grid)
  return key && point ? {key,point,label:'Lỗ '+key.slice(4)} : undefined
}

/** Fit the real free bench pane, including live status rows and opened instrument docks. */
export function useAssemblyStageFit(stageRef:RefObject<HTMLDivElement|null>, variant:unknown = undefined) {
  const [height,setHeight]=useState<number>()
  useLayoutEffect(()=>{
    const stage=stageRef.current, pane=stage?.closest<HTMLDivElement>('.lab-desk .freestyle-stage')
    if (!stage || !pane) {setHeight(undefined);return}
    const desktop=window.matchMedia('(min-width:1050px)')
    function measure(){
      if (!stage || !pane || !stage.getClientRects().length) return
      if (!desktop.matches) {setHeight(undefined);return}
      const space=Math.min(window.innerHeight,pane.getBoundingClientRect().bottom)
        -stage.getBoundingClientRect().top-pane.scrollTop-(parseFloat(getComputedStyle(pane).paddingBottom)||0)
      const measured=Math.min(520,Math.max(164,Math.floor(space-2)))
      setHeight(current=>current===measured ? current : measured)
    }
    const observer=new ResizeObserver(measure)
    observer.observe(pane)
    if(stage.parentElement) observer.observe(stage.parentElement)
    for (const sibling of pane.children) observer.observe(sibling)
    desktop.addEventListener('change',measure)
    window.addEventListener('resize',measure)
    measure()
    return ()=>{observer.disconnect();desktop.removeEventListener('change',measure);window.removeEventListener('resize',measure)}
  },[stageRef,variant])
  return height
}

type ToolOptions = {
  enabled: boolean
  pendingKey: string | null
  renderer: RefObject<AssemblyScene | null>
  canvas: RefObject<HTMLCanvasElement | null>
  terminalPoint: (key:string)=>Vec3|undefined
  cancel: ()=>void
}

export function useAssemblyWireTool({enabled,pendingKey,renderer,canvas,terminalPoint,cancel}:ToolOptions) {
  const [mode,setMode]=useState(false)
  const [source,setSource]=useState<{key:string;screen:ScreenPoint}>()
  const [target,setTarget]=useState<Pointer>()
  const active=enabled && mode
  function clear(){setTarget(undefined)}
  function refresh(){
    const point=active && pendingKey ? terminalPoint(pendingKey) : undefined
    const screen=point && renderer.current?.project(metres(point))
    const next=screen && pendingKey && screen.visible ? {key:pendingKey,screen} : undefined
    setSource(last=>last?.key===next?.key && last?.screen.x===next?.screen.x && last?.screen.y===next?.screen.y ? last : next)
  }
  const refreshRef=useRef(refresh);refreshRef.current=refresh
  useEffect(()=>{refreshRef.current();setTarget(undefined)},[active,pendingKey])
  useEffect(()=>{if(!enabled) setMode(false)},[enabled])
  function hover(key:string|undefined,label:string|undefined,x:number,y:number){
    if(!active) return
    const rect=canvas.current?.getBoundingClientRect()
    if(!rect) return
    const point=key ? terminalPoint(key) : undefined
    const mapped=point && renderer.current?.project(metres(point))
    const next={key,label,x:mapped?.visible ? mapped.x : x-rect.left,y:mapped?.visible ? mapped.y : y-rect.top}
    setTarget(last=>last?.key===next.key && last?.label===next.label && last?.x===next.x && last?.y===next.y ? last : next)
  }
  function stop(){
    if(pendingKey)cancel()
    setMode(false)
    clear()
  }
  function toggle(){
    if(active)stop()
    else if(enabled){setMode(true);clear()}
  }
  return {active,source:source?.key===pendingKey ? source : undefined,target,refresh,hover,clear,stop,toggle}
}

export function AssemblyWireToolbar({tool,pendingLabel,disabled,notice, beforeStart}:{
  tool:ReturnType<typeof useAssemblyWireTool>;pendingLabel?:string;disabled?:boolean;notice?:string;beforeStart?:()=>void
}) {
  return <div className="assembly-wire-toolbar" role="group" aria-label="Nối dây trên mạch 3D">
    <button type="button" className="assembly-wire-toggle" disabled={disabled} aria-pressed={tool.active}
      onClick={()=>{if(!tool.active) beforeStart?.();tool.toggle()}}>Nối dây 3D</button>
    <span className="assembly-wire-status" role="status">{tool.active
      ? pendingLabel ? 'Từ '+pendingLabel+' · chọn điểm đích' : 'Chọn điểm đầu trên mô hình'
      : 'Kéo nền để xoay'}</span>
    {tool.active && <button type="button" aria-keyshortcuts="Escape" onClick={tool.stop}>Hủy nối dây 3D</button>}
    {tool.active && notice && <span className="assembly-wire-notice" role="status">{notice}</span>}
  </div>
}

export function AssemblyWirePreview({tool}:{tool:ReturnType<typeof useAssemblyWireTool>}) {
  const {source,target}=tool
  if(!tool.active || (!source && !target))return null
  return <div className="assembly-wire-preview" aria-hidden="true">
    <svg width="100%" height="100%">
      {source && target && <line data-assembly-wire-preview x1={source.screen.x} y1={source.screen.y} x2={target.x} y2={target.y}/>}
      {source && <circle data-assembly-wire-source={source.key} cx={source.screen.x} cy={source.screen.y} r={5}/>}
      {target?.key && <circle data-assembly-wire-target={target.key} cx={target.x} cy={target.y} r={5}/>}
    </svg>
    {target?.label && <span className="assembly-wire-target-label" style={{left:target.x,top:target.y}}>{target.label}</span>}
  </div>
}

/** Search by contact name or by the exact hole ID. No extra electrical path. */
export function GuidedAssemblyWireChooser({pins,grid,choose}:{pins:readonly ResolvedPin[];grid?:AssemblyPlan['grid'];choose:(pin:ResolvedPin)=>void}) {
  const [query,setQuery]=useState('')
  const find=createCircuitPinSearch(query)
  const code=query.trim().replace(/^bb1:/i,'').replace('−','-')
  const id='bb1:'+(code.includes(':') ? code.toUpperCase() : code.toLowerCase())
  const hole=grid && parseHole(id,grid.spec) && assemblyHolePoint(id,grid)
  const matches=pins.filter(pin=>!query.trim() || find(pin.label+' '+pin.key))
  return <details className="assembly-wire-chooser">
    <summary>Chọn chân / lỗ theo tên</summary>
    <label>Tìm chân hoặc mã lỗ<input type="search" placeholder="Ví dụ GPIO 23, 12c, T-:2" value={query} onChange={event=>setQuery(event.target.value)}/></label>
    <div role="group" aria-label="Các đầu nối có vị trí 3D">
      {hole && <button type="button" onClick={()=>choose({key:id,point:hole,label:'Lỗ '+id.slice(4)})}>Lỗ {id.slice(4)}</button>}
      {matches.map(pin=><button key={pin.key} type="button" disabled={Boolean(pin.disabled)} title={pin.disabled} onClick={()=>choose(pin)}>{pin.label}</button>)}
      {!hole && !matches.length && <span role="status">Không tìm thấy điểm nối phù hợp.</span>}
    </div>
  </details>
}

export function assemblySameEndpoint(a:CircuitEndpointV2,b:CircuitEndpointV2) {
  return circuitEndpointId(a)===circuitEndpointId(b)
}