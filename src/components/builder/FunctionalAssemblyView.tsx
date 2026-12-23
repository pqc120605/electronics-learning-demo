import { useEffect, useMemo, useRef, useState } from 'react'
import { functionalAssembly } from '../../lib/functionalAssembly'
import type { CircuitDocV2 } from '../../lib/circuitDocV2'
import type { Vec3 } from '../../lib/assemblyLayout'
import { AssemblyScene, type SceneWireStyle, type ScreenPoint } from './AssemblyScene'
import { useAssemblyStageFit } from './AssemblyWireTool'

export function FunctionalAssemblyView({doc}:{doc:CircuitDocV2}) {
  const {plan,ports,blocks,unresolved,netIndex}=useMemo(()=>functionalAssembly(doc),[doc])
  const stage=useRef<HTMLDivElement>(null),canvas=useRef<HTMLCanvasElement>(null)
  const scene=useRef<AssemblyScene|null>(null)
  const pointer=useRef<{id:number;x:number;y:number;moved:boolean}|null>(null)
  const height=useAssemblyStageFit(stage)
  const [error,setError]=useState('')
  const [selected,setSelected]=useState('')
  const [points,setPoints]=useState<Map<string,ScreenPoint>>(()=>new Map())
  const [pinPoint,setPinPoint]=useState<ScreenPoint>()
  const inspected=ports.find(port=>port.key===selected)
  const refresh=useRef<()=>void>(()=>{})
  refresh.current=()=>{
    const renderer=scene.current
    if (!renderer) return
    const next=blocks.flatMap(({id})=>{
      const point=renderer.partTop(id)
      if (!point) return []
      const screen=renderer.project(point)
      return screen.visible ? [[id,screen] as const] : []
    })
    setPoints(new Map(next))
    const p=inspected && renderer.project(inspected.point.map(value=>value/1000) as Vec3)
    setPinPoint(p?.visible ? p : undefined)
  }
  useEffect(()=>{
    const target=canvas.current
    if (!target) return
    let renderer:AssemblyScene
    try { renderer=AssemblyScene.create(target) }
    catch {setError('Không mở được đồ họa 3D trên thiết bị này. Vẫn có thể xem các đầu nối và sơ đồ nguyên lý.');return}
    scene.current=renderer
    renderer.onViewChange=()=>refresh.current()
    const observer=new ResizeObserver(()=>renderer.resize())
    observer.observe(target)
    const lost=(event:Event)=>{event.preventDefault();setError('Cảnh 3D bị gián đoạn. Mở lại chế độ này để thử lại.')}
    target.addEventListener('webglcontextlost',lost)
    return ()=>{
      target.removeEventListener('webglcontextlost',lost)
      observer.disconnect();renderer.dispose();scene.current=null
    }
  },[])
  useEffect(()=>{scene.current?.update(plan);refresh.current()},[plan])
  useEffect(()=>{
    const active=inspected ? netIndex.netOf(inspected.key)?.wireIds : undefined
    const colors:Record<string,Vec3>={ground:[.27,.35,.47],power:[.77,.24,.15],signal:[.04,.48,.58]}
    const styles=new Map<string,SceneWireStyle>(doc.wires.map(wire=>[wire.id,{
      color:colors[wire.role??'signal'],stripes:false,direction:0,netHighlighted:active?.has(wire.id),
    }]))
    scene.current?.setWireStyles(styles,false)
    scene.current?.setSelection(inspected?.blockId??'')
    refresh.current()
  },[doc,netIndex,inspected])
  return <section className="freestyle-assembly functional-assembly" aria-label="Sơ đồ chức năng 3D">
    <div className="functional-assembly-caption">
      <strong>Sơ đồ chức năng 3D</strong>
      <span role="status" data-functional-wire-summary>{Object.keys(plan.wireEnds).length}/{doc.wires.length} dây logic</span>
      <p>Không phải model vật lý. Chỉ xem kết nối logic, không dùng vị trí này để cắm chân hay lắp thật.</p>
    </div>
    <div className="freestyle-assembly-stage" ref={stage} data-fit-assembly={height ? true : undefined} style={height ? {height} : undefined}>
      {error ? <p role="status" className="functional-scene-error">{error}</p> : <>
        <canvas ref={canvas} role="img" aria-label="Sơ đồ chức năng 3D, không phải vị trí chân thật"
          onPointerDown={event=>{
            if (!event.isPrimary || event.button!==0) return
            pointer.current={id:event.pointerId,x:event.clientX,y:event.clientY,moved:false}
            event.currentTarget.setPointerCapture(event.pointerId)
          }}
          onPointerMove={event=>{
            const last=pointer.current
            if(last?.id!==event.pointerId) return
            const dx=event.clientX-last.x,dy=event.clientY-last.y
            if(!last.moved && Math.hypot(dx,dy)<4) return
            scene.current?.rotate(-dx*.007,-dy*.007,'next-frame')
            Object.assign(last,{x:event.clientX,y:event.clientY,moved:true})
          }}
          onPointerUp={()=>{pointer.current=null;scene.current?.finishRotation()}}
          onLostPointerCapture={()=>{pointer.current=null;scene.current?.finishRotation()}}/>
        <div className="functional-scene-labels" aria-hidden="true">
          {blocks.map(block=>{
            const p=points.get(block.id)
            return p && <span key={block.id} style={{left:p.x,top:p.y}}>{block.label}</span>
          })}
          {inspected&&pinPoint&&<span data-functional-net-marker style={{left:pinPoint.x,top:pinPoint.y}}>{inspected.label}</span>}
        </div>
        <div className="freestyle-view-controls assembly-wire-camera" aria-label="Điều khiển sơ đồ chức năng 3D">
          <button type="button" aria-label="Xoay trái 3D" onClick={()=>scene.current?.rotate(-Math.PI/9,0)}>↶</button>
          <button type="button" aria-label="Xoay phải 3D" onClick={()=>scene.current?.rotate(Math.PI/9,0)}>↷</button>
          <button type="button" aria-label="Thu nhỏ 3D" onClick={()=>scene.current?.zoom(-1)}>−</button>
          <button type="button" aria-label="Phóng to 3D" onClick={()=>scene.current?.zoom(1)}>+</button>
          <button type="button" onClick={()=>scene.current?.setPreset('top')}>Nhìn từ trên</button>
          <button type="button" onClick={()=>scene.current?.resetView()}>Vừa sơ đồ</button>
        </div>
      </>}
    </div>
    {unresolved.length>0&&<details className="functional-assembly-warning">
      <summary>Không vẽ {unresolved.length} dây do đầu nối không còn trong mạch</summary>
      <ul>{unresolved.map(wire=><li key={wire.wireId}>{wire.wireId}: {wire.missing.join(', ')}</li>)}</ul>
    </details>}
    {ports.length>0&&<details className="freestyle-pin-list functional-terminal-list">
      <summary>Tra đầu nối logic ({ports.length})</summary>
      <div role="group" aria-label="Các đầu nối logic trong mạch">{ports.map(port=><button type="button" key={port.key} aria-pressed={port.key===selected}
        onClick={()=>setSelected(current=>current===port.key ? '' : port.key)}>{port.key} · {port.label}</button>)}</div>
      {inspected&&<p role="status">Net {inspected.netKey ?? 'không xác định'} · {netIndex.netOf(inspected.key)?.wireIds.size ?? 0} dây</p>}
    </details>}
  </section>
}
