import { useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { layoutSchematicV2, type SchematicPartV2 } from '../../lib/schematicLayoutV2'
import type { CircuitDocV2 } from '../../lib/circuitDocV2'
import { getCatalogPart } from '../../data/catalogParts'
import './CircuitSchematicV2.css'

type Props = { doc: CircuitDocV2; boardLabel?: string; boardPinLabels?: Record<string,string>; selectedKey?: string | null; selectedWireId?: string | null; selectedEndpointKey?: string | null; highlightedNetKey?: string | null; activeKeys?: ReadonlySet<string>; onSelectPart?: (partId: string) => void; onSelectEndpoint?: (endpointKey: string) => void; onSelectWire?: (wireId: string) => void; onSelectNet?: (netKey: string) => void; onExportTarget?: (element: HTMLDivElement | null) => void }


type Frame = {x:number; y:number; width:number; height:number}
type Viewport = {width:number; height:number}
type SchematicCamera = { kind: 'auto' | 'all' | 'part' } | {kind:'manual'; frame:Frame}
const schematicCameras = new WeakMap<CircuitDocV2, SchematicCamera>()
const defaultCamera: SchematicCamera = {kind:'auto'}
function padFrame(frame: Frame, margin: number): Frame {
  return {x:frame.x-margin, y:frame.y-margin, width:Math.max(1,frame.width)+margin*2, height:Math.max(1,frame.height)+margin*2}
}
function fitViewport(frame: Frame, viewport: Viewport): Frame {
  const aspect = viewport.width / viewport.height
  const width = Math.max(frame.width, frame.height * aspect)
  const height = Math.max(frame.height, frame.width / aspect)
  return {x:frame.x + (frame.width-width)/2, y:frame.y+(frame.height-height)/2, width, height}
}
function svgBounds(element: SVGGraphicsElement | null | undefined): Frame | null {
  if (!element) return null
  try {
    const {x,y,width,height}=element.getBBox()
    return [x,y,width,height].every(Number.isFinite) && width+height>0 ? {x,y,width,height} : null
  } catch { return null }
}
function viewBoxText(f: Frame) { return [f.x,f.y,f.width,f.height].map(n => n.toFixed(3)).join(' ') }
function boxScale(v: Viewport,f:Frame) { return Math.min(v.width/f.width,v.height/f.height) }
function zoomFrame(frame:Frame, factor:number) {
  const width=frame.width/factor, height=frame.height/factor
  return {x:frame.x+(frame.width-width)/2,y:frame.y+(frame.height-height)/2,width,height}
}

function keyboardSelect(event: KeyboardEvent<SVGElement>, select: () => void) {
  // A lesson wrapper may already have activated the target in its capture handler.
  if (!event.defaultPrevented && (event.key === 'Enter' || event.key === ' ')) {
    event.preventDefault()
    if (!event.repeat) select()
  }
}

// These glyphs explain the registered interface, not the contents of an IC.
// Only declared terminals below carry connection keys and pointer targets.
function InterfaceMark({ part }: { part: SchematicPartV2 }) {
  switch (part.type) {
    case 'ultrasonic':
      return <><text y="-21">HC-SR04</text><circle cx="-19" cy="6" r="13"/><circle cx="19" cy="6" r="13"/>
        <path fill="none" d="M-25 3q6-6 12 0m-14 6q8-7 16 0M13 3q6-6 12 0m-14 6q8-7 16 0"/>
        <text y="39">Siêu âm</text></>
    case 'relay':
      return <><rect x="-50" y="-16" width="24" height="32"/><path d="M-50 16l24-32"/>
        <path d="M-25 0H7" strokeDasharray="4 4"/><path d="M73-36H7L40 36H73M73 0H40" fill="none"/>
        <circle cx="7" cy="-36" r="3"/><circle cx="40" cy="0" r="3"/><circle cx="40" cy="36" r="3"/>
        <text x="-27" y="39">Rơle</text></>
    case 'oled':
      return <><rect x="-43" y="-29" width="86" height="47" rx="4"/><text y="-1">OLED</text><text y="38">I²C</text></>
    case 'servo':
      return <><circle cx="0" cy="-5" r="21"/><path d="M-35-10a35 35 0 0 1 65-12m-9-1 9 1 2-10" fill="none"/>
        <text> M </text><text y="37">Điều khiển vị trí</text></>
    case 'buck-converter':
    case 'boost-converter':
      return <><path d="M-36 28 36-28"/><text x="-19" y="-10">DC</text><text x="21" y="17">DC</text>
        <text y="43">{part.type === 'buck-converter' ? 'Hạ áp' : 'Tăng áp'}</text></>
    case 'tb6612': case 'h-bridge':
      return <><text y="-15">Cầu H</text><path d="M-32 0V30m64 0V0M-32 15h64"/><circle cx="0" cy="15" r="13"/><text y="20">M</text></>
    case 'rgb-led':
      return <><text y="-13">LED RGB</text>{['R','G','B'].map((letter,i) =>
        <g key={letter} transform={`translate(${(i-1)*36} 16)`}><circle cx="0" cy="0" r="14"/><text y="5">{letter}</text></g>)}</>
    case 'mosfet':
      return <><text y="-28">MOSFET</text><path d="M-73 0h62m0-16v32M-3-19V19M-3-18H73M-3 18H73" fill="none"/></>
    case 'ldr':
      return <><circle cx="0" cy="0" r="31"/><path d="M-73 0h51l5-8 8 16 8-16 8 16 9-16 6 8h51M-39-40l13 13h-7m7 0v-7M-26-43l13 13h-7m7 0v-7" fill="none"/></>
    case 'ir-sensor':
      return <><text y="-9">Hồng ngoại</text><path fill="none" d="M-30 9h60l-8-7m8 7-8 7M30 24h-60l8-7m-8 7 8 7"/></>
    case 'dht11': case 'dht22-bare':
      return <><text y="-15">{part.type === 'dht11' ? 'DHT11' : 'DHT22'}</text><text y="7">°C · %RH</text><text y="29">3 · NC</text></>
    case 'seven-segment': case 'seven-segment-anode':
      return <><path d="M-14-36h28m-31 3v28m34-28v28M-14-2h28m-31 4v28M17 2v28m-31 3h28" strokeWidth="5" fill="none"/>
        <circle cx="28" cy="33" r="2"/><text y="60">{part.type === 'seven-segment' ? 'Cathode chung' : 'Anode chung'}</text></>
    case 'keypad-4x4':
      return <>{['1  2  3  A','4  5  6  B','7  8  9  C','*  0  #  D'].map((row,i) => <text key={row} style={{whiteSpace:'pre'}} y={i*24-30}>{row}</text>)}</>
    case 'r4-controller': case 'r5-controller':
      return <><text y="-6">Điều khiển ảo</text><text y="15">{part.type === 'r4-controller' ? 'R4' : 'R5'}</text></>
    case 'r5-load':
      return <text y="5">Tải R / RL</text>
    default: {
      const variant = getCatalogPart(part.type)
      if (!variant) return null
      // The package and pad numbers come from the same variant, not a
      // guessed package implied by the generic name in the catalog.
      const packageCode = variant.packageName.split(/[ ·,(]/)[0]
      return <><text y="-10">{packageCode}</text><text y="12">{part.terminals.length} đầu nối</text>
        <text y="33">{variant.revision}</text></>
    }
  }
}

function DiscreteMark({ part }: { part: SchematicPartV2 }) {
  switch (part.symbolKind) {
    case 'capacitor':
      return <path d="M-56 0h49m0-22v44M11-22q-10 22 0 44M6 0H56M-26-17h12m-6-6v12"/>
    case 'spdt':
      return <g data-symbol-state={part.type === 'limit-switch' ? 'rest' : 'illustration'}>
        <path d="M-56 0h36L17 24H56M17-24H56" fill="none"/><circle cx="-20" cy="0" r="3"/><circle cx="17" cy="-24" r="3"/><circle cx="17" cy="24" r="3"/>
      </g>
    case 'buzzer':
      return <><path d="M-56 0h29M17 0H56"/><rect x="-27" y="-14" width="18" height="28"/><path d="M-9-14l26-13v54l-26-13zM25-14q14 14 0 28M34-20q20 20 0 40" fill="none"/></>
    case 'motor':
      return <><path d="M-56 0H56"/><circle cx="0" cy="0" r="22"/><text y="5">M</text></>
    case 'ntc':
      return <><path d="M-56 0H56"/><rect x="-24" y="-10" width="48" height="20"/><path d="M-33 22h12l42-44" fill="none"/><text x="-22" y="-19">−t°</text></>
    case 'inductor':
      return <path fill="none" d="M-56 0h24a8 8 0 0 1 16 0a8 8 0 0 1 16 0a8 8 0 0 1 16 0a8 8 0 0 1 16 0h24"/>
    case 'dc-source': case 'current-source': case 'sine-source':
      return <><path d="M-56 0H56"/><circle cx="0" cy="0" r="22"/>
        <path fill="none" d={part.symbolKind === 'dc-source' ? 'M-16 0h12m-6-6V6M4 0h12' : part.symbolKind === 'current-source' ? 'M-14 0h28l-9-7m9 7-9 7' : 'M-16 0q8-22 16 0t16 0'}/></>
    default: return null
  }
}

function Symbol({ part }: { part: SchematicPartV2 }) {
  const { symbolKind: kind, partId, label, value, height } = part
  return <g className={`circuit-symbol circuit-symbol-${kind}`} data-part-id={partId} data-symbol-type={part.type}>
    {kind === 'resistor' ? <><path d="M-56 0h22l7-12 14 24 14-24 14 24 7-12h34"/><text x="0" y="-30">{partId}</text>{value && <text x="0" y="42">{value}</text>}</>
      : kind === 'potentiometer' ? <><rect x="-10" y="-24" width="20" height="48"/><path fill="none" d="M0-50v26m0 48v26M56 0H12m8-6-8 6 8 6"/><text x="0" y="-76">{label} · {partId}</text>{value && <text x="0" y="75">{value}</text>}</>
      : kind === 'led' || kind === 'diode' ? <><path d="M-56 0h35m0-19 33 19-33 19zM12-19v38M12 0h44"/>{kind === 'led' && <path className="schematic-led-emission" d="M0-28l14-14m-7 0h7v7M18-22l14-14m-7 0h7v7"/>}<text x="0" y="-54">{partId}</text><text x="0" y="42">{label}</text></>
      : kind === 'npn' ? <><path fill="none" d="M-56 0h45m0-17v34m0-10 38 20h29M-11-7l38-20h29M13 13l8 11-13-2"/><text x="0" y="-46">{partId}</text><text x="0" y="52">{label}</text></>
      : kind === 'button' ? <g data-symbol-state="open"><path d="M-56 0h37m0 0 27-23M12 0h44M-8-30v-10m-12 0H4"/><circle cx="-19" cy="0" r="3"/><circle cx="12" cy="0" r="3"/><text x="0" y="-56">{partId}</text><text x="0" y="42">{label} · thường mở</text></g>
      : kind === 'board' ? <><rect x="-75" y={-height / 2} width="140" height={height} rx="4"/><text x="-5" y={-height / 2 + 24}>{partId}</text><text x="-5" y={height / 2 - 28}>Chân đang nối</text><text x="-5" y={height / 2 - 12}>Alias theo bài học</text></>
      : kind === 'kit-module' ? <><rect x={-part.width / 2 + 16} y={-height / 2} width={part.width - 32} height={height}/><InterfaceMark part={part}/><text x="0" y={-height / 2 - 10}>{partId}</text><text x="0" y={height / 2 + 18}>{label}</text></>
      : kind !== 'unsupported' ? <><DiscreteMark part={part}/><text x="0" y="-46">{partId}</text><text x="0" y="49">{value || label}</text></>
      : <><rect x="-48" y="-28" width="96" height="56" rx="4"/><text x="0" y="-8">{partId}</text><text x="0" y="12">{label}</text><text x="0" y="48">chưa có symbol</text></>}
  </g>
}

export function CircuitSchematicV2({ doc, boardLabel, boardPinLabels, selectedKey = null, selectedWireId = null, selectedEndpointKey = null, highlightedNetKey = null, activeKeys = new Set(), onSelectPart = () => {}, onSelectEndpoint = () => {}, onSelectWire = () => {}, onSelectNet = () => {}, onExportTarget }: Props) {
  const layout = useMemo(() => layoutSchematicV2(doc), [doc])

  const [camera, setCamera] = useState<SchematicCamera>(() => schematicCameras.get(doc) ?? defaultCamera)
  const [viewport, setViewport] = useState<Viewport>({width:760,height:340})
  const [bounds, setBounds] = useState<{all:Frame; byPart:Map<string,Frame>}>()
  const box = useRef<HTMLDivElement>(null)
  const objects = useRef<SVGGElement>(null)
  const pan = useRef<{ startX:number; startY:number; id:number; frame:Frame; scale:number }>(null)
  const fallback = {x:0,y:0,width:layout.width,height:layout.height}
  const allFrame = fitViewport(padFrame(bounds?.all ?? fallback,26), viewport)
  const focusId = selectedKey && bounds?.byPart.has(selectedKey) ? selectedKey : layout.parts.length === 1 ? layout.parts[0].partId : null
  const focusBound = focusId ? bounds?.byPart.get(focusId) : undefined
  const focusFrame = focusBound ? fitViewport(padFrame(focusBound,60),viewport) : null
  const useFocus = focusFrame && (camera.kind==='part' || camera.kind==='auto' && boxScale(viewport,allFrame) < .56)
  const frame = camera.kind==='manual' ? fitViewport(camera.frame,viewport) : useFocus && focusFrame ? focusFrame : allFrame
  useLayoutEffect(() => {
    const svgGroup = objects.current
    if (!svgGroup) return
    const all = svgBounds(svgGroup)
    const byPart = new Map<string,Frame>()
    svgGroup.querySelectorAll<SVGGElement>('.schematic-part-v2').forEach((g,i) => {
      const part = layout.parts[i], b = svgBounds(g)
      if (part && b) byPart.set(part.partId, {...b, x:b.x+part.x, y:b.y+part.y})
    })
    setBounds(all ? {all,byPart} : undefined)
  },[layout,boardLabel,boardPinLabels])
  useLayoutEffect(() => {
    const element=box.current
    if (!element) return
    const ownStage=element.closest<HTMLElement>('.freestyle-stage')
    const measure=() => {
      const rect=element.getBoundingClientRect()
      const pageHeight=Math.max(200, Math.round(window.innerHeight*.52))
      const remaining=ownStage ? Math.round(ownStage.getBoundingClientRect().bottom-rect.top-34) : pageHeight
      const width=Math.max(160,Math.round(rect.width))
      const height=Math.min(620,Math.max(144,remaining))
      setViewport(current=>current.width===width&&current.height===height ? current : {width,height})
    }
    measure()
    const resize=new ResizeObserver(measure)
    resize.observe(element)
    if (ownStage) {
      resize.observe(ownStage)
      for (const child of ownStage.children) if (!child.contains(element)) resize.observe(child)
    }
    window.addEventListener('resize',measure)
    return () => { resize.disconnect(); window.removeEventListener('resize',measure) }
  },[])
  useLayoutEffect(()=>{ schematicCameras.set(doc,camera) },[doc,camera])
  const updateCamera = (next: SchematicCamera) => setCamera(next)
  const zoom = (factor:number) => {
    const next=zoomFrame(frame,factor), newScale=boxScale(viewport,next)
    if (newScale >= .05 && newScale <= 3) updateCamera({kind:'manual',frame:next})
  }
  const move = (dx:number,dy:number) => updateCamera({kind:'manual',frame:{...frame,x:frame.x+dx,y:frame.y+dy}})
  const pointerDown = (event:PointerEvent<HTMLDivElement>) => {
    if (!event.isPrimary || event.button!==0 || !(event.target instanceof Element) || event.target.closest('[role=button],button')) return
    pan.current={startX:event.clientX,startY:event.clientY,id:event.pointerId,frame,scale:boxScale(viewport,frame)}
    event.currentTarget.setPointerCapture(event.pointerId)
  }
  const pointerMove = (event:PointerEvent<HTMLDivElement>) => {
    const drag=pan.current
    if (!drag || drag.id!==event.pointerId || Math.hypot(event.clientX-drag.startX,event.clientY-drag.startY)<3) return
    updateCamera({kind:'manual',frame:{...drag.frame,x:drag.frame.x-(event.clientX-drag.startX)/drag.scale,y:drag.frame.y-(event.clientY-drag.startY)/drag.scale}})
  }
  const pointerEnd = (event:PointerEvent<HTMLDivElement>) => { if (pan.current?.id===event.pointerId) pan.current=null }
  const navigateWithKeys = (event:KeyboardEvent<HTMLDivElement>) => {
    if (event.target!==event.currentTarget || event.ctrlKey || event.metaKey || event.altKey) return
    const scale=boxScale(viewport,frame), n=(event.shiftKey?72:24)/scale
    if (event.key==='ArrowLeft') move(-n,0)
    else if (event.key==='ArrowRight') move(n,0)
    else if (event.key==='ArrowUp') move(0,-n)
    else if (event.key==='ArrowDown') move(0,n)
    else if (event.key==='+'||event.key==='=') zoom(1.25)
    else if (event.key==='-') zoom(.8)
    else if (event.key==='Home') updateCamera({kind:'all'})
    else return
    event.preventDefault()
  }
  const clippedDiagnostics=layout.diagnostics.filter(item=>item.code==='UNSUPPORTED_SYMBOL')

  const selectNet = (key: string, wireIds: string[]) => {
    if (wireIds[0]) onSelectWire(wireIds[0])
    onSelectNet(key)
  }
  const netClass = (wireIds: string[], endpoints: string[], bridges = false) => {
    const prefix = bridges ? 'bridge' : 'net'
    return `${bridges ? 'circuit-net-bridges' : 'circuit-net-line'} ${wireIds.includes(selectedWireId ?? '') ? `${prefix}-selected` : ''} ${endpoints.some(key => activeKeys.has(key)) ? `${prefix}-active` : ''}`
  }
  return <div className="mm-keep-light" ref={element => onExportTarget?.(element)}><section className="circuit-schematic-v2" aria-label="Sơ đồ nguyên lý theo kết nối CircuitDocV2">
    <header className="schematic-toolbar">
      <div><strong>Sơ đồ nguyên lý</strong><small>Net khai báo · chưa phải ERC hay mô phỏng điện</small></div>
      <div className="schematic-toolbar-actions" role="group" aria-label="Khung nhìn sơ đồ nguyên lý">
        <button type="button" onClick={()=>zoom(.8)} aria-label="Thu nhỏ sơ đồ">−</button>
        <output aria-label="Tỷ lệ sơ đồ">{Math.round(boxScale(viewport,frame)*100)}%</output>
        <button type="button" onClick={()=>zoom(1.25)} aria-label="Phóng to sơ đồ">+</button>
        <button type="button" onClick={()=>updateCamera({kind:'all'})}>Vừa mạch</button>
        <button type="button" disabled={!focusFrame} onClick={()=>updateCamera({kind:'part'})}>Về linh kiện</button>
      </div>
    </header>
    <div className="circuit-schematic-scroll" ref={box} tabIndex={0} role="region" aria-label="Vùng sơ đồ nguyên lý, kéo để di chuyển"
      data-camera={useFocus?'part':camera.kind==='manual'?'manual':'all'} data-focus-part={useFocus?focusId:undefined}
      onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={pointerEnd} onPointerCancel={pointerEnd} onLostPointerCapture={pointerEnd}
      onKeyDown={navigateWithKeys} style={{height:viewport.height}}>
      <svg viewBox={viewBoxText(frame)} data-sheet-view-box={'0 0 '+layout.width+' '+layout.height} role="group" aria-label="Sơ đồ nguyên lý của mạch" className="circuit-schematic-svg">
      <defs><pattern id="schematic-minor-grid" width="20" height="20" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r=".75" fill="#d8d2c6"/></pattern><pattern id="schematic-major-grid" width="100" height="100" patternUnits="userSpaceOnUse"><path d="M100 0H0V100" fill="none" stroke="#d8d2c6" strokeWidth="1"/></pattern></defs>
      <rect className="schematic-sheet" x="2" y="2" width={layout.width - 4} height={layout.height - 4} rx="3"/><rect className="schematic-sheet-dots" x="10" y="10" width={layout.width - 20} height={layout.height - 20}/><rect className="schematic-sheet-grid" x="10" y="10" width={layout.width - 20} height={layout.height - 20}/><rect className="schematic-sheet-frame" x="18" y="18" width={layout.width - 36} height={layout.height - 36}/>
      <g ref={objects} className="schematic-fit-content">
      {layout.nets.map((net, netIndex) => <g key={net.key} className={`${netClass(net.wireIds, net.endpoints)} ${net.key === highlightedNetKey ? 'net-cross-probed' : ''}`} data-net-key={net.key}>
        {net.segments.map((segment, i) => <path key={`${net.key}-s${i}`} d={`M${segment.from[0]} ${segment.from[1]}L${segment.to[0]} ${segment.to[1]}`} onClick={() => selectNet(net.key, net.wireIds)} onKeyDown={event => keyboardSelect(event, () => selectNet(net.key, net.wireIds))} role="button" tabIndex={i === 0 ? 0 : -1} aria-label={`Chọn net ${net.key}`} />)}
        {net.junctions.map(([x, y], i) => <circle key={i} className="schematic-junction" cx={x} cy={y} r="4" />)}
        {net.segments[0] && <text className="schematic-net-reference" x={net.segments[0].to[0] + 5} y={net.segments[0].to[1] + 18}>N{netIndex + 1}</text>}
        {net.marker && <g className="schematic-role-marker" data-role={net.role} transform={`translate(${net.marker[0]} ${net.marker[1]})`}>
          {net.role === 'ground' ? <><path d="M0 0v18m-12 0h24m-9 6H9m-5 6H4"/><text x="-18" y="28" textAnchor="end">GND</text></> : <><path d="M0 0v-18m-9 9 9-9 9 9"/><text x="14" y="-14">Nguồn</text></>}
        </g>}
      </g>)}
      {layout.nets.map(net => <g key={`bridges-${net.key}`} data-net-key={net.key} className={`${netClass(net.wireIds, net.endpoints, true)} ${net.key === highlightedNetKey ? 'net-cross-probed' : ''}`} aria-hidden="true">
        {net.crossings.map(([x, y], i) => <g className="schematic-crossing" key={i}><path className="schematic-crossing-gap" d={`M${x - 7} ${y}h14`}/><path className="schematic-crossing-bridge" d={`M${x - 7} ${y}q7 -13 14 0`}/></g>)}
      </g>)}
      {layout.parts.map(part => <g key={part.partId} transform={`translate(${part.x} ${part.y})`} onClick={() => onSelectPart(part.partId)} onKeyDown={event => keyboardSelect(event, () => onSelectPart(part.partId))} className={`schematic-part-v2 ${selectedKey === part.partId ? 'part-selected' : ''}`} role="button" tabIndex={0} aria-pressed={selectedKey === part.partId} aria-label={`Chọn ${part.label} ${part.partId}`}>
        <title>{`${part.partId} · ${part.label}${part.value ? ` · ${part.value}` : ''}`}</title>
        <Symbol part={boardLabel && part.symbolKind==='board'?{...part,partId:boardLabel}:part}/>
        {part.terminals.map(terminal => <g key={terminal.key} className={`schematic-terminal ${selectedEndpointKey === terminal.key ? 'is-selected' : ''}`} data-pin-key={terminal.key} role="button" tabIndex={0} aria-pressed={selectedEndpointKey === terminal.key} aria-label={`Chọn chân ${terminal.key} · ${part.symbolKind==='board'?boardPinLabels?.[terminal.key.split(':').at(-1)??'']??terminal.label:terminal.label}`} onClick={event => { event.stopPropagation(); onSelectEndpoint(terminal.key) }} onKeyDown={event => { event.stopPropagation(); keyboardSelect(event, () => onSelectEndpoint(terminal.key)) }}>
          {part.symbolKind === 'board' && <path d={`M65 ${terminal.y - part.y}h10`}/>}
          {part.symbolKind === 'kit-module' && <path d={`M${terminal.x - part.x} ${terminal.y - part.y}h${terminal.x < part.x ? 16 : -16}`}/>}
          <circle cx={terminal.x - part.x} cy={terminal.y - part.y} r="3"/>
          <text x={part.symbolKind === 'board' ? 56 : terminal.x - part.x} y={terminal.y - part.y - 10} textAnchor={part.symbolKind === 'board' ? 'end' : terminal.x < part.x ? 'end' : 'start'}>{part.symbolKind==='board'?boardPinLabels?.[terminal.key.split(':').at(-1)??'']??terminal.label:terminal.label}</text>
        </g>)}
      </g>)}
      </g>
      <g className="schematic-title-block" data-schematic-sheet-title="" display="none" aria-label="Thông tin bản vẽ">
        <title>{doc.lessonId.toLocaleUpperCase('vi-VN') + ' · CIRCUITDOC V2 · TỜ 1/1 · ERC: CHƯA CHẠY'}</title>
        <rect x={layout.width - 326} y={layout.height - 121} width="298" height="94"/>
        <path d={'M'+(layout.width-326)+' '+(layout.height-92)+'h298m-298 30h298'}/>
        <text x={layout.width - 315} y={layout.height - 101}>MẠCH MỞ · SƠ ĐỒ NGUYÊN LÝ</text>
        <text x={layout.width - 315} y={layout.height - 72}>{doc.lessonId.length > 26 ? doc.lessonId.slice(0,25).toLocaleUpperCase('vi-VN')+'…' : doc.lessonId.toLocaleUpperCase('vi-VN')} · V2</text>
        <text x={layout.width - 315} y={layout.height - 43}>TỜ 1/1</text>
        <text x={layout.width - 40} y={layout.height - 43} textAnchor="end">ERC: CHƯA CHẠY</text>
      </g>
    </svg></div>
    <div className="schematic-mini-guide">
      {useFocus && <span role="status">Đang xem linh kiện {focusId}. Dùng “Vừa mạch” để xem toàn bộ.</span>}
      <details><summary>Cách đọc sơ đồ</summary><p>● Nhánh nối. Cầu vượt không nối. Nguồn và GND theo vai trò dây. Khung tên nằm trong bản xuất, tờ 1/1; đây là kết nối đã khai báo, không phải kết quả ERC hay mô phỏng điện. Kéo vùng trống hoặc dùng phím mũi tên để di chuyển, +/− thu phóng, Home vừa mạch.</p></details>
    </div>
    <details className="circuit-schematic-net-list"><summary>{layout.nets.length} net · danh sách đầu nối và điểm breadboard</summary><p>Nhãn lỗ dưới đây thuộc cùng net; vị trí trên sơ đồ không phải tọa độ cắm.</p><ol>{layout.nets.map((net, i) => <li key={net.key} data-net-key={net.key}><button type="button" onClick={() => selectNet(net.key, net.wireIds)}><strong>Net {i + 1} · {net.key}</strong><span>{net.endpoints.join(' · ') || 'Không có chân linh kiện'}</span><small>{net.wireIds.length} dây{net.role ? ` · ${net.role}` : ''}</small></button><div className="schematic-net-holes">{net.holes.map(hole => <span key={hole} data-hole-id={hole}>{hole}</span>)}</div></li>)}</ol></details>
    {layout.diagnostics.filter(item=>item.code!=='UNSUPPORTED_SYMBOL').map((item, i) => <p className="schematic-diagnostic" key={`${item.code}-${i}`} role="note">{item.message}</p>)}
    {clippedDiagnostics.length>0 && <details className="schematic-mini-guide schematic-placeholder-notes"><summary>{clippedDiagnostics.length} khối thay ký hiệu điện</summary>{clippedDiagnostics.map((item,i)=><p className="schematic-diagnostic" key={item.partId??i}>{item.message}</p>)}</details>}
  </section></div>
}
