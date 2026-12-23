import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { breadboardRowsInView, parseHole } from '../../lib/breadboardGrid'
import type { BreadboardDiagram, DiagramPart, DiagramPoint, DiagramWire } from '../../lib/breadboardDiagram'
import type { CircuitDocV2, CircuitEndpointV2 } from '../../lib/circuitDocV2'
import { translateBreadboardParts, type MoveResult } from '../../lib/breadboardMove'

export type DropParts = (doc: CircuitDocV2, ids: string[]) => void | boolean
type Offset = { x: number; y: number }
type Preview = MoveResult & { target: string; offsets: Map<string,Offset> }
type Drag = {
  doc: CircuitDocV2; id: number; ids: string[]; anchor: string; point: DOMPoint
  startX: number; startY: number; preview?: Preview
}

// Transform client coordinates through the actual SVG matrix. No fixed pixel
// pitch: fit, wheel zoom, scrolling, the reversed R2C rows and the aisle all matter.
export function useBreadboardMove(doc: CircuitDocV2, diagram: BreadboardDiagram, drop?: DropParts, selection?: ReadonlySet<string>) {
  const current = useRef<Drag | null>(null)
  const suppressed = useRef(false)
  const [ghost, setGhost] = useState<Preview>()
  const [error,setError] = useState('')
  const grid = useMemo(() => new Map(diagram.holes.filter(h => h.kind === 'grid').map(h => [h.id,h])), [diagram.holes])
  const pitch = Math.abs((grid.get('bb1:2a')?.x ?? 0) - (grid.get('bb1:1a')?.x ?? 0))
  const idsFor = (id: string) => selection?.has(id) ? [...selection] : [id]
  const clear = () => {
    if (current.current?.preview) suppressed.current = true
    current.current = null
    setGhost(undefined)
  }
  useEffect(() => {
    // Never apply a stale preview over an imported, reset or externally updated circuit.
    clear()
    setError('')
    window.addEventListener('blur',clear)
    return () => window.removeEventListener('blur',clear)
  },[doc,Boolean(drop)])
  useEffect(() => {
    if (!error) return
    const timer = window.setTimeout(() => setError(''),3600)
    return () => window.clearTimeout(timer)
  },[error])

  const start = (event: PointerEvent<SVGGElement>, part: DiagramPart) => {
    if (!drop || event.button !== 0 || !event.isPrimary || event.shiftKey || current.current) return
    const svg = event.currentTarget.ownerSVGElement
    const matrix = svg?.getScreenCTM()
    const anchor = part.pins[0]?.holeId
    if (!anchor || !grid.has(anchor) || !matrix || !pitch) return
    const point = new DOMPoint(event.clientX,event.clientY).matrixTransform(matrix.inverse())
    try { event.currentTarget.setPointerCapture(event.pointerId) } catch { return }
    current.current = {doc,id:event.pointerId,ids:idsFor(part.id),anchor,point,startX:event.clientX,startY:event.clientY}
    setError('')
  }

  const move = (event: PointerEvent<SVGSVGElement>) => {
    const drag = current.current
    if (!drag || drag.id !== event.pointerId) return false
    if (!drop || drag.doc !== doc) { clear(); return true }
    if (!drag.preview && Math.hypot(event.clientX-drag.startX,event.clientY-drag.startY) < 4) return true
    event.preventDefault()
    const matrix = event.currentTarget.getScreenCTM()
    const origin = grid.get(drag.anchor), anchor = parseHole(drag.anchor,doc.breadboards[0]?.spec)
    if (!matrix || !origin || anchor?.kind !== 'grid') { clear(); return true }
    const p = new DOMPoint(event.clientX,event.clientY).matrixTransform(matrix.inverse())
    const dx = p.x - drag.point.x, dy = p.y - drag.point.y
    let target = '', closest = pitch * 0.74
    for (const h of grid.values()) {
      const distance = Math.hypot(h.x - origin.x - dx, h.y - origin.y - dy)
      if (distance < closest) { closest = distance; target = h.id }
    }
    if (drag.preview?.target === target) return true
    const hole = parseHole(target,doc.breadboards[0]?.spec)
    const column = hole?.kind === 'grid' ? hole.column-anchor.column : 0
    const row = hole?.kind === 'grid' ? hole.row.charCodeAt(0)-anchor.row.charCodeAt(0) : 0
    const result = target ? translateBreadboardParts(doc,drag.ids,column,row)
      : {doc,error:'Thả vào vùng lỗ a–j, ngoài rãnh giữa và thanh nguồn.'}
    const offsets = new Map<string, Offset>()
    for (const part of doc.parts) {
      if (!drag.ids.includes(part.id) || part.mount.kind !== 'breadboard') continue
      const {col,row:line}=part.mount
      const a = grid.get('bb1:' + col + 'abcdefghij'[line])
      const b = target && grid.get('bb1:' + (col+column) + 'abcdefghij'[line+row])
      offsets.set(part.id, a && b ? {x:b.x-a.x,y:b.y-a.y} : {x:dx,y:dy})
    }
    drag.preview = {...result,target,offsets}
    setGhost(drag.preview)
    return true
  }

  const commit = (result: MoveResult, ids: string[]) => {
    if (result.error) setError(result.error)
    else if (result.doc !== doc) { setError(''); drop?.(result.doc,ids) }
  }
  const finish = (event: PointerEvent<SVGSVGElement>) => {
    if (!move(event)) return false
    const drag = current.current
    clear()
    if (drag?.preview && drag.doc === doc) commit(drag.preview,drag.ids)
    return true
  }
  const keyboard = (event: KeyboardEvent<SVGGElement>, part: DiagramPart) => {
    if (!drop || event.shiftKey || event.altKey || event.metaKey || event.ctrlKey || current.current) return
    const down = breadboardRowsInView(doc.breadboards[0]?.spec).startsWith('a') ? 1 : -1
    const delta = {ArrowRight:[1,0],ArrowLeft:[-1,0],ArrowUp:[0,-down],ArrowDown:[0,down]}[event.key]
    if (!delta) return
    event.preventDefault()
    event.stopPropagation()
    const ids = idsFor(part.id)
    commit(translateBreadboardParts(doc,ids,delta[0],delta[1]),ids)
  }
  const body = (part: DiagramPart) => !drop || part.mount !== 'breadboard' ? {} : {
    style: { cursor: ghost?.offsets.has(part.id) ? 'grabbing' : 'grab', touchAction:'none', userSelect:'none' } as const,
    'aria-description':'Kéo thân linh kiện hoặc dùng phím mũi tên để di chuyển. Esc để hủy.',
    'data-move-part':part.id,
    onPointerDown:(event:PointerEvent<SVGGElement>) => start(event,part),
    onLostPointerCapture:(event:PointerEvent<SVGGElement>) => { if (current.current?.id === event.pointerId) clear() },
    onKeyDownCapture:(event: KeyboardEvent<SVGGElement>) => keyboard(event,part),
  }
  const shift = (id:string) => {
    const offset = ghost?.offsets.get(id)
    return offset ? 'translate(' + offset.x + ' ' + offset.y + ')' : undefined
  }
  // Thin live guides only during the drag. The canonical obstacle router
  // runs on commit, not on every pointer event. No preview enters history.
  const paths = useMemo(() => {
    const paths = new Map<string,string>()
    if (!ghost || ghost.error || ghost.doc === doc) return paths
    const byId = new Map(ghost.doc.wires.map(w => [w.id,w]))
    function point(end:CircuitEndpointV2,original:DiagramPoint) {
      if (end.kind === 'hole') return grid.get(end.holeId) ?? original
      const delta = ghost?.offsets.get(end.partId)
      return delta ? {x:original.x+delta.x,y:original.y+delta.y} : original
    }
    for (const wire of diagram.wires) {
      const moved = byId.get(wire.id)
      if (!moved) continue
      const a = point(moved.from,wire.from), b = point(moved.to,wire.to)
      if (a.x === wire.from.x && a.y === wire.from.y && b.x === wire.to.x && b.y === wire.to.y) continue
      paths.set(wire.id,'M '+a.x+' '+a.y+' L '+b.x+' '+b.y)
    }
    return paths
  },[diagram.wires,ghost,doc,grid])
  const tint = ghost?.error || error ? '#9f3127' : '#06675f'
  const message = ghost?.error || (ghost ? ghost.target.slice(4) + ' · Thả để đặt' : error)
  return {
    body, move, finish, clear, shift, active:Boolean(ghost),
    wirePath:(wire:DiagramWire) => paths.get(wire.id),
    resetClick:() => { suppressed.current = false },
    skipClick:() => { const skip = suppressed.current; suppressed.current = false; return skip },
    escape:() => { if (!current.current) return false; clear(); return true },
    marks:ghost && <g data-move-preview={ghost.error?'invalid':'valid'} pointerEvents="none" aria-hidden="true">
      {diagram.parts.filter(p => ghost.offsets.has(p.id)).map(p =>
        <g key={p.id} transform={shift(p.id)}>{p.pins.map(pin =>
          <circle key={pin.key} cx={pin.x} cy={pin.y} r="9" fill="none" stroke={tint} strokeWidth="2" vectorEffect="non-scaling-stroke" />)}
        </g>)}
    </g>,
    message:message && <div role="status" data-move-feedback="" style={{position:'absolute',top:8,left:'50%',transform:'translateX(-50%)',maxWidth:'92%',width:'max-content',background:tint,color:'white',borderRadius:6,padding:'5px 10px',fontSize:13,lineHeight:1.4,zIndex:6,pointerEvents:'none'}}>{message}</div>,
  }
}
