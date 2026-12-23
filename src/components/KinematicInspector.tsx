import { useEffect, useMemo, useRef, useState, type Dispatch, type ReactNode, type SetStateAction } from 'react'
import { mechanism, renderMechanism, type InspectionCamera } from '../lib/kinematicMesh'
import type { MotionModel } from '../data/motionSignalModels'
import type { Settings } from '../simulation/motionSignalLab'

import { initialInspection, type Inspection } from '../lib/motionLabSession'
const clip = (value: number, max: number) => Math.max(-max, Math.min(max, value))
const orbit = (camera: InspectionCamera, dx: number, dy: number) => ({
  yaw: ((camera.yaw + dx) % 360 + 360) % 360, pitch: clip(camera.pitch + dy, 90), zoom: camera.zoom,
})
const shortcuts: Record<string, [number, number]> = {
  ArrowLeft: [-12, 0], ArrowRight: [12, 0], ArrowUp: [0, 12], ArrowDown: [0, -12],
}

type Props = { model: MotionModel; values: Settings; data: Settings; fallback: ReactNode; inspection: Inspection; onInspection: Dispatch<SetStateAction<Inspection>> }
export default function KinematicInspector({ model, values, data, fallback, inspection, onInspection }: Props) {
  const ref = useRef<HTMLCanvasElement>(null)
  const { camera, selected } = inspection
  const setCamera = (next: SetStateAction<InspectionCamera>) => onInspection(prev => ({
    ...prev, camera: typeof next === 'function' ? next(prev.camera) : next,
  }))
  const setSelected = (next: number) => onInspection(prev => ({ ...prev, selected: next }))
  const [unavailable, setUnavailable] = useState(false)
  const drag = useRef<{ id: number; x: number; y: number; moved: boolean; camera: InspectionCamera } | null>(null)
  const map = useRef<Int16Array | null>(null)
  const scene = useMemo(() => mechanism(model.id, values, data), [model.id, values, data])

  useEffect(() => {
    const canvas = ref.current
    if (!canvas || !scene || unavailable) return
    const ctx = canvas.getContext('2d')
    if (!ctx) { setUnavailable(true); return }
    let frame = 0
    function draw() {
      if (!canvas || !ctx || !scene) return
      const width = Math.max(320, Math.min(1080, Math.round(canvas.clientWidth * 1.65)))
      const height = Math.max(200, Math.min(680, Math.round(canvas.clientHeight * 1.65)))
      if (canvas.width !== width) canvas.width = width
      if (canvas.height !== height) canvas.height = height
      const { pixels, ids } = renderMechanism(scene, camera, width, height, selected)
      ctx.putImageData(new ImageData(pixels, width, height), 0, 0)
      map.current = ids
    }
    const schedule = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(draw) }
    const resize = new ResizeObserver(schedule)
    resize.observe(canvas)
    schedule()
    return () => { resize.disconnect(); cancelAnimationFrame(frame); map.current = null }
  }, [camera, scene, selected, unavailable])

  if (!scene || unavailable) return <>
    {fallback}
    <p role="status">{!scene ? 'Không có vị trí đầu ra để dựng 3D.' : 'Không mở được khung 3D. Bạn vẫn dùng được hình 2D và các thông số.'}</p>
  </>
  const current = scene.parts[selected]
  const zoom = (delta: number) => setCamera(c => ({ ...c, zoom: Math.max(.6, Math.min(2, c.zoom + delta)) }))
  const reset = () => onInspection(initialInspection)
  return <div className="ms-kin">
    <div className="ms-kin-camera">
      <button type="button" onClick={reset}>Góc ban đầu</button>
      <button type="button" onClick={() => setCamera({ yaw: 0, pitch: 0, zoom: 1 })}>Mặt trước</button>
      <button type="button" onClick={() => setCamera({ yaw: 0, pitch: 90, zoom: 1 })}>Cạnh</button>
      <button type="button" aria-label="Thu nhỏ" onClick={() => zoom(-.2)}>−</button>
      <button type="button" aria-label="Phóng to" onClick={() => zoom(.2)}>+</button>
    </div>
    <canvas ref={ref} tabIndex={0} role="img" aria-label={'3D · ' + model.title + '. Kéo hoặc dùng phím mũi tên để xoay. Home để đặt lại.'}
      onKeyDown={e => {
        const shift = shortcuts[e.key]
        if (shift) { e.preventDefault(); setCamera(c => orbit(c, shift[0], shift[1])) }
        if (e.key === 'Home') { e.preventDefault(); reset() }
      }}
      onPointerDown={e => {
        if (!e.isPrimary || e.button !== 0) return
        e.currentTarget.setPointerCapture(e.pointerId)
        drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false, camera }
      }}
      onPointerMove={e => {
        const start = drag.current
        if (!start || start.id !== e.pointerId) return
        const dx = e.clientX - start.x, dy = e.clientY - start.y
        if (!start.moved && Math.hypot(dx, dy) < 4) return
        start.moved = true
        setCamera(orbit(start.camera, dx * .55, -dy * .55))
      }}
      onPointerUp={e => {
        const start = drag.current
        if (!start || start.id !== e.pointerId) return
        drag.current = null
        if (start.moved || !map.current) return
        const c = e.currentTarget, r = c.getBoundingClientRect()
        const x = Math.floor((e.clientX - r.left) * c.width / r.width), y = Math.floor((e.clientY - r.top) * c.height / r.height)
        if (x >= 0 && x < c.width && y >= 0 && y < c.height) setSelected(map.current[y * c.width + x])
      }}
      onLostPointerCapture={() => { drag.current = null }}/>
    <small className="ms-angle">Ngang {Math.round(camera.yaw)}° · Dọc {Math.round(camera.pitch)}° · {Math.round(camera.zoom * 100)}%</small>
    <small>Kéo hoặc dùng phím mũi tên để xoay. Chọn một khâu để xem thông số.</small>
    <div role="group" aria-label="Khâu trong mô hình" className="ms-kin-parts">{scene.parts.map((part, i) =>
      <button type="button" key={part.name} aria-pressed={i === selected} onClick={() => setSelected(i === selected ? -1 : i)}>{part.name}</button>)}</div>
    <div className="ms-dimensions">
      {current && <p><b>{current.name} · </b>{current.detail}</p>}
      <p>{scene.note}</p>
      <small>Hình 3D giáo dục, không phải CAD chế tạo. Kích thước không ghi số chỉ để minh họa. Góc dương quay thuận chiều kim đồng hồ ở mặt trước.</small>
    </div>
  </div>
}
