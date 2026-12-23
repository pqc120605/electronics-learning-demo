import { useCallback, useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react'
import { assemblyHolePoint, moveAssemblyBenchParts, type AssemblyPlan, type PlacedGrid } from '../../lib/assemblyLayout'
import { formatHole, parseHole } from '../../lib/breadboardGrid'
import { translateBreadboardParts } from '../../lib/breadboardMove'
import type { CircuitDocV2 } from '../../lib/circuitDocV2'
import type { AssemblyScene } from './AssemblyScene'

export type CommitAssemblyMove = (next: CircuitDocV2, ids: string[]) => boolean | void
type Place = { col: number; row: number; key: string }
type Anchor = { kind:'grid'; place:Place } | { kind:'bench'; x:number; z:number }
type Candidate = { next?: CircuitDocV2; error?: string; place?: Place; bench?: boolean; cacheKey?:string }
type Grab = {
  source: CircuitDocV2; pointerId: number; target: HTMLElement; anchor: Anchor; ids: string[]
  x: number; y: number; offsetX: number; offsetZ: number; moved: boolean
  evaluated?: Candidate
}

const ROWS = 'abcdefghij'
const outside = 'Chọn lỗ trên mặt trên của breadboard.'
export const assemblyMoveStatusStyle: CSSProperties = {
  position: 'absolute', top: 8, left: '50%', transform: 'translateX(-50%)', pointerEvents: 'none',
  width: 'max-content', maxWidth: '90%', zIndex: 4, padding: '5px 10px', borderRadius: 6,
  color: 'white', background: '#06675f', fontSize: 13, lineHeight: 1.4,
}

/** Pick an a–j mounting hole, not a power rail. Z follows the actual template row order. */
export function assemblyGridPlace(grid: PlacedGrid, x: number, z: number): Place | undefined {
  const col = Math.round((x - grid.originX - grid.firstColumnX) / grid.pitch) + 1
  if (col < 1 || col > grid.columns) return
  const localZ = z - grid.originZ
  let row = -1, gap = Infinity
  grid.rows.forEach((value, index) => {
    const distance = Math.abs(localZ - value)
    if (distance < gap) { gap = distance; row = index }
  })
  if (row < 0 || gap > grid.pitch * .68) return
  const key = formatHole({ kind: 'grid', board: 'bb1', column: col, row: ROWS[row] }, grid.spec)
  return key ? { col, row, key } : undefined
}

type Options = {
  doc?: CircuitDocV2
  grid?: PlacedGrid
  plan?: AssemblyPlan
  renderer: { current: AssemblyScene | null }
  commit?: CommitAssemblyMove
  selection?: ReadonlySet<string>
  blocked?: boolean
}

export function useAssemblyPartDrag({ doc, grid, plan, renderer, commit, selection, blocked }: Options) {
  const current = useRef<Grab | undefined>(undefined)
  const [preview, setPreview] = useState<Candidate>()
  const [notice, setNotice] = useState('')
  const cancel = useCallback(() => {
    const grab = current.current
    if (!grab) return false
    current.current = undefined
    if (grab.target.hasPointerCapture(grab.pointerId)) grab.target.releasePointerCapture(grab.pointerId)
    setPreview(undefined)
    return true
  }, [])
  useEffect(() => {
    cancel()
    setNotice('')
    const blur = () => { cancel() }
    window.addEventListener('blur', blur)
    return () => window.removeEventListener('blur', blur)
  }, [doc, grid, plan, blocked, Boolean(commit), cancel])
  useEffect(() => () => { cancel() }, [cancel])

  function proposed(source: CircuitDocV2, ids: string[], anchor: Place, place?: Place): Candidate {
    if (!place) return { error: outside }
    const { doc: next, error } = translateBreadboardParts(source, ids, place.col - anchor.col, place.row - anchor.row)
    return { place, cacheKey:place.key, error, next: !error && next !== source ? next : undefined }
  }
  function proposedOnBench(source: CircuitDocV2, ids: string[], dx: number, dz: number): Candidate {
    if (!plan) return { bench:true,error:'Mặt bàn 3D chưa sẵn sàng.' }
    const { doc:next,error }=moveAssemblyBenchParts(source,plan,ids,dx,dz)
    return { bench:true,cacheKey:`${dx}:${dz}`,error,next:!error && next!==source ? next : undefined }
  }
  function anchorOf(partId: string): Anchor | undefined {
    const part = doc?.parts.find(part => part.id === partId), mount=part?.mount
    if (!part || part.type==='board' || part.type==='breadboard' || !mount) return
    if (mount.kind==='bench') {
      const pose=plan?.placements.find(p=>p.partId===part.id)
      if (!pose || pose.mount!=='bench' || !pose.assetUrl || pose.kind==='fallback-box') return
      return { kind:'bench',x:pose.positionMm[0],z:pose.positionMm[2] }
    }
    if (!grid) return
    const key = formatHole({ kind: 'grid', board: 'bb1', column: mount.col, row: ROWS[mount.row] }, grid.spec)
    return key ? { kind:'grid',place:{ col: mount.col, row: mount.row, key } } : undefined
  }
  function idsOf(id: string) { return selection?.has(id) ? [id, ...[...selection].filter(other => other !== id)] : [id] }
  function canStart(partId: string) { return Boolean(doc && commit && !blocked && anchorOf(partId)) }
  function start(event: PointerEvent<HTMLElement>, partId: string) {
    if (!canStart(partId) || !event.isPrimary || event.button !== 0 || current.current || !doc) return false
    const scene = renderer.current, anchor = anchorOf(partId)
    if (!scene || scene.isUnderneath() || !anchor) return false
    const grab = scene.planePoint(event.clientX,event.clientY,anchor.kind==='bench' ? 0 : grid?.topY ?? 0)
    const base = anchor.kind==='bench' ? [anchor.x,0,anchor.z] : assemblyHolePoint(anchor.place.key,grid)
    if (!grab || !base) return false
    const target = event.currentTarget
    target.focus({ preventScroll: true })
    try { target.setPointerCapture(event.pointerId) } catch { return false }
    current.current = {
      source: doc, pointerId: event.pointerId, target, anchor, ids: idsOf(partId),
      x: event.clientX, y: event.clientY, offsetX: base[0] - grab[0], offsetZ: base[2] - grab[1], moved: false,
    }
    setNotice('')
    return true
  }
  function evaluate(grab: Grab, x: number, y: number) {
    const bounds = grab.target.closest('canvas')?.getBoundingClientRect()
      ?? grab.target.closest('.assembly-stage-view')?.querySelector('canvas')?.getBoundingClientRect()
    const inView = bounds && x >= bounds.left && x <= bounds.right && y >= bounds.top && y <= bounds.bottom
    const intersection = inView && renderer.current?.planePoint(x,y,grab.anchor.kind==='bench' ? 0 : grid?.topY ?? 0)
    if (grab.anchor.kind==='bench') {
      if (!intersection) return { bench:true,error:'Chọn vị trí bên trong mặt bàn 3D.' }
      const dx=Math.round(intersection[0]+grab.offsetX-grab.anchor.x)
      const dz=Math.round(intersection[1]+grab.offsetZ-grab.anchor.z)
      if (grab.evaluated?.cacheKey===`${dx}:${dz}`) return grab.evaluated
      return grab.evaluated=proposedOnBench(grab.source,grab.ids,dx,dz)
    }
    const place = intersection && grid ? assemblyGridPlace(grid, intersection[0] + grab.offsetX, intersection[1] + grab.offsetZ) : undefined
    if (grab.evaluated && grab.evaluated.cacheKey === place?.key) return grab.evaluated
    return grab.evaluated=proposed(grab.source,grab.ids,grab.anchor.place,place)
  }
  function move(event: PointerEvent<HTMLElement>) {
    const grab = current.current
    if (grab?.pointerId !== event.pointerId) return false
    if (grab.source !== doc || !commit || blocked) { cancel(); return true }
    if (!grab.moved && Math.hypot(event.clientX - grab.x, event.clientY - grab.y) < 4) return true
    grab.moved = true
    setPreview(evaluate(grab, event.clientX, event.clientY))
    return true
  }
  function apply(candidate: Candidate, ids: string[]) {
    if (candidate.error) { setNotice(candidate.error); return false }
    if (!candidate.next) return true
    if (commit?.(candidate.next, ids) === false) { setNotice('Chưa lưu được vị trí mới. Mạch vẫn giữ nguyên.'); return false }
    setNotice(candidate.bench ? 'Đã di chuyển trên bàn 3D.' : 'Đã di chuyển · ' + candidate.place?.key.slice(4))
    return true
  }
  function finish(event: PointerEvent<HTMLElement>) {
    const grab = current.current
    if (grab?.pointerId !== event.pointerId) return undefined
    const candidate = grab.moved && grab.source === doc && !blocked && commit
      ? evaluate(grab, event.clientX, event.clientY) : undefined
    cancel()
    if (candidate) apply(candidate, grab.ids)
    return grab.moved ? 'drag' : 'click'
  }
  function abort(event: PointerEvent<HTMLElement>) {
    return current.current?.pointerId === event.pointerId ? cancel() : false
  }
  function place(partId: string, key: string) {
    const anchor = anchorOf(partId), hole = grid && parseHole(key, grid.spec)
    if (!canStart(partId) || !doc || anchor?.kind!=='grid' || hole?.kind !== 'grid') return false
    const ids = idsOf(partId)
    return apply(proposed(doc, ids, anchor.place, { col: hole.column, row: ROWS.indexOf(hole.row), key }), ids)
  }
  function placeOnBench(partId: string, x:number, z:number) {
    const anchor=anchorOf(partId)
    if (anchor?.kind!=='bench' || !doc || !canStart(partId)) return false
    const ids=idsOf(partId)
    return apply(proposedOnBench(doc,ids,Math.round(x-anchor.x),Math.round(z-anchor.z)),ids)
  }
  function nudge(partId: string, dc: number, dr: number) {
    const anchor = anchorOf(partId)
    if (!canStart(partId) || !anchor || !doc) return false
    if (anchor.kind==='bench') { const ids=idsOf(partId);return apply(proposedOnBench(doc,ids,dc*5,dr*5),ids) }
    if (!grid) return false
    const col = anchor.place.col + dc, row = anchor.place.row + dr
    const key = formatHole({ kind: 'grid', board: 'bb1', column: col, row: ROWS[row] }, grid.spec)
    return key ? place(partId, key) : (setNotice(outside), false)
  }
  return {
    start, move, finish, abort, cancel, place, placeOnBench, nudge, canStart,
    loose:(id:string) => anchorOf(id)?.kind==='bench',
    previewDoc: preview?.next,
    previewKind: preview ? preview.error ? 'invalid' : 'valid' : undefined,
    invalid: Boolean(preview?.error),
    message: preview ? preview.error ?? (preview.bench ? 'Thả để đặt trên bàn 3D' : preview.place?.key.slice(4) + ' · Thả để đặt') : notice,
  }
}
