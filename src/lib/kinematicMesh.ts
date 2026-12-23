import { cross, dot, normalize, subtract, type Vec3 } from '../components/board/sceneMath'
import type { ModelId } from '../data/motionSignalModels'
import type { Settings } from '../simulation/motionSignalLab'

// All mechanical model coordinates are in mm: x right, y down, z towards the front viewer.
// Positive rotation looks clockwise in the XY plane, as in the 2D learning diagrams.
export type SolidFace = { points: [Vec3, Vec3, Vec3]; normal: Vec3; part: number; color: number }
export type Mechanism = {
  frame: [centerX: number, centerY: number, width: number, height: number, depth: number]
  parts: { name: string; detail: string }[]
  faces: SolidFace[]
  metrics: Settings
  note: string
}

const TAU = 2 * Math.PI
const rad = (degrees: number) => degrees * TAU / 360
const num = (value: number) => value.toLocaleString('vi-VN', { maximumFractionDigits: 3 })
const steel = 0xb8c3ca, yellow = 0xffd752, dark = 0x43484e, white = 0xe8e7df, orange = 0xff8058
const active = (value: number) => value ? orange : dark

/** Procedural solids only. Evaluated kinematic data are read directly, never inferred from the rendered mesh. */
export function mechanism(id: ModelId, v: Settings, d: Settings): Mechanism | undefined {
  const faces: SolidFace[] = []
  const parts: Mechanism['parts'] = []
  let part = -1
  function body(name: string, detail: string) { part = parts.push({ name, detail }) - 1 }
  function tri(a: Vec3, b: Vec3, c: Vec3, color: number) {
    const normal = normalize(cross(subtract(b, a), subtract(c, a)))
    faces.push({ points: [a, b, c], normal, part, color })
  }
  function quad(a: Vec3, b: Vec3, c: Vec3, e: Vec3, color: number) {
    tri(a, b, c, color); tri(a, c, e, color)
  }
  function beam(ax: number, ay: number, bx: number, by: number, width: number, z: number, thickness: number, color: number) {
    const scale = width / (2 * Math.hypot(bx - ax, by - ay))
    const dx = (ay - by) * scale, dy = (bx - ax) * scale
    const rect = (h: number): Vec3[] => [[ax + dx, ay + dy, h], [ax - dx, ay - dy, h], [bx - dx, by - dy, h], [bx + dx, by + dy, h]]
    const lo = rect(z), hi = rect(z + thickness)
    quad(lo[0], lo[1], lo[2], lo[3], color); quad(hi[0], hi[1], hi[2], hi[3], color)
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4
      quad(lo[i], lo[j], hi[j], hi[i], color)
    }
  }
  function ring(x: number, y: number, r: number, z: number, h: number, color: number, start = 0, end = TAU, hole = 0, teeth = 0) {
    const n = teeth ? teeth * 4 : Math.max(2, Math.ceil(56 * (end - start) / TAU))
    function vertex(i: number, high: boolean, inner: boolean): Vec3 {
      const t = start + (i - (teeth ? 0.5 : 0)) * (end - start) / n
      const distance = inner ? hole : teeth ? r + (i % 4 < 2 ? 1 : -1) * r / teeth : r
      return [x + Math.cos(t) * distance, y + Math.sin(t) * distance, high ? z + h : z]
    }
    for (let i = 0; i < n; i++) {
      const a = vertex(i, false, false), b = vertex(i + 1, false, false)
      const c = vertex(i + 1, true, false), e = vertex(i, true, false)
      quad(a, b, c, e, color)
      const p = vertex(i, false, true), q = vertex(i + 1, false, true)
      const s = vertex(i + 1, true, true), t = vertex(i, true, true)
      if (hole) {
        quad(p, q, s, t, color)
        quad(a, b, q, p, color); quad(e, c, s, t, color)
      } else {
        tri(a, b, p, color); tri(e, c, t, color)
      }
      if (end - start < TAU - 1e-7) {
        if (i === 0) quad(a, p, t, e, color)
        if (i === n - 1) quad(b, q, s, c, color)
      }
    }
  }
  function disk(x: number, r: number, angle: number, color: number, teeth = 0) {
    const t = rad(angle), phase = x && teeth && teeth % 2 === 0 ? Math.PI / teeth : 0
    ring(x, 0, r, -3, 6, color, t + phase, t + phase + TAU, 0, teeth)
    beam(x, 0, x + Math.cos(t) * r * 0.86, Math.sin(t) * r * 0.86, 0.08 * r, 3, 0.4, dark)
    ring(x, 0, 0.21 * r, -4, 9, steel)
    ring(x, 0, 0.11 * r, -4.5, 10, dark)
  }
  function finish(frame: Mechanism['frame'], metrics: Settings, note: string): Mechanism {
    return { frame, metrics, parts, faces, note }
  }

  if (id === 'gear' || id === 'belt') {
    const gear = id === 'gear'
    const a = d.d1 / 2, b = d.d2 / 2, large = Math.max(a, b)
    // Belt center spacing is illustrative, matching the SVG's 260 px at 168 px per larger diameter.
    const center = gear ? a + b : 260 * large / 84
    body(gear ? 'Bánh dẫn' : 'Puli dẫn', 'Ø làm việc ' + num(d.d1) + ' mm · góc vào ' + num(v.angle) + '°')
    disk(0, a, v.angle, yellow, gear ? v.z1 : 0)
    body(gear ? 'Bánh bị dẫn' : 'Puli bị dẫn', 'Ø làm việc ' + num(d.d2) + ' mm · góc ra ' + num(d.angle) + '°')
    disk(center, b, d.angle, white, gear ? v.z2 : 0)
    if (!gear) {
      const t = Math.acos((a - b) / center), cx = Math.cos(t), sy = Math.sin(t)
      body('Dây đai', 'Quãng dịch không trượt ' + num(d.length) + ' mm')
      ring(0, 0, a + 1.6, -2.8, 5.6, dark, t, TAU - t, a)
      ring(center, 0, b + 1.6, -2.8, 5.6, dark, -t, t, b)
      for (const sign of [-1, 1]) beam((a + .8) * cx, sign * (a + .8) * sy, center + (b + .8) * cx, sign * (b + .8) * sy, 1.6, -2.8, 5.6, dark)
    }
    return finish([(center + b - a) / 2, 0, center + a + b + 5, large * 2 + 5, 12], { d1: d.d1, d2: d.d2, center, output: d.angle },
      gear ? 'Tâm cách ' + num(center) + ' mm. Răng ký hiệu, không phải thân khai; không xét độ rơ.' : 'Đường kính làm việc theo thông số. Khoảng tâm và bề dày đai minh họa.')
  }
  if (id === 'servo-pulse' || id === 'crank') {
    if (![d.angle, d.x].every(Number.isFinite)) return
    const r = v.radius, l = v.rod, pinX = r * Math.cos(rad(d.angle)), pinY = r * Math.sin(rad(d.angle))
    body('Tay quay', 'Bán kính ' + num(r) + ' mm · góc ' + num(d.angle) + '°')
    disk(0, r, d.angle, yellow)
    body('Thanh truyền', 'Khoảng cách hai tâm chốt ' + num(l) + ' mm')
    beam(pinX, pinY, d.x, 0, 6, 6, 3, steel)
    for (const [x, y] of [[pinX, pinY], [d.x, 0]]) {
      ring(x, y, 4.2, 6, 3.5, steel)
      ring(x, y, 2.5, -2, 12, dark)
      ring(x, y, 1.2, 10, .5, white)
    }
    body('Con trượt', 'x = ' + num(d.x) + ' mm · hành trình ' + num(2 * r) + ' mm')
    beam(d.x - 7, 0, d.x + 7, 0, 12, -3, 6, yellow)
    body('Ray', 'Trục +x từ tâm tay quay sang phải · y = 0 mm')
    for (const side of [-7, 7]) beam(l - r - 10, side, l + r + 10, side, 2, -2, 5, dark)
    return finish([(l + 10) / 2, 0, l + 2 * r + 12, 2 * r + 12, 24], { pinX, pinY, x: d.x },
      id === 'crank' ? 'Cùng tọa độ chốt và hành trình với sơ đồ 2D.' : 'Góc lệnh từ sketch, không phải góc đo. Chỉ dựng khâu chấp hành, không dựng vỏ servo.')
  }
  if (id === 'rack') {
    const pitch = Math.PI * v.module, r = v.module * v.z1 / 2
    const phase = ((d.x / pitch + v.z1 / 4) % 1) * pitch
    body('Bánh dẫn', 'Ø chia ' + num(r * 2) + ' mm · ' + v.z1 + ' răng')
    disk(0, r, v.angle, yellow, v.z1)
    body('Thanh răng', 'Bước ' + num(pitch) + ' mm · dịch phải ' + num(d.x) + ' mm')
    beam(-3 * r, -1.2 * r, 3 * r, -1.2 * r, .32 * r, -3, 6, steel)
    for (let i = -Math.ceil(3 * r / pitch); i <= Math.ceil(3 * r / pitch); i++) {
      const x = phase + (i + .5) * pitch
      if (Math.abs(x) < 3 * r - pitch * .22) beam(x - pitch * .22, -r, x + pitch * .22, -r, .095 * r, -3, 6, steel)
    }
    const mark = (v.angle / 720 - .5) * 5.4 * r
    beam(mark, -1.35 * r, mark, -1.05 * r, .085 * r, 3, .4, dark)
    return finish([0, -.2 * r, 6 * r, 2.55 * r, 13], { x: d.x, pitch }, 'Cửa sổ ray, dấu đen là tiến độ 0–720°. Răng ký hiệu, không xét độ rơ hay giới hạn ray.')
  }
  if (id === 'screw') {
    body('Vít me', 'Bước tiến ' + num(v.lead) + ' mm/vòng · góc vào ' + num(v.angle) + '°')
    // Display a single-start helix, translating one lead per positive turn. The nut is constrained to +x.
    const point = (x: number, t: number, r: number): Vec3 => [x, r * Math.cos(t), r * Math.sin(t)]
    for (let i = 0; i < 32; i++) {
      const t = TAU * i / 32, u = TAU * (i + 1) / 32
      quad(point(-6, t, 2.5), point(-6, u, 2.5), point(30, u, 2.5), point(30, t, 2.5), steel)
      for (const x of [-6, 30]) tri(point(x, t, 2.5), point(x, u, 2.5), [x, 0, 0], dark)
    }
    const steps = Math.ceil(36 / v.lead * 24)
    const strip = (i: number, dx: number) => {
      const x = i * 36 / steps - 6
      return point(x + dx, x * TAU / v.lead - rad(v.angle), 2.65)
    }
    for (let i = 0; i < steps; i++) quad(strip(i, 0), strip(i + 1, 0), strip(i + 1, .4), strip(i, .4), dark)
    body('Đai ốc', 'Tọa độ dọc trục ' + num(d.x) + ' mm · khóa xoay')
    beam(d.x - 2.5, 0, d.x + 2.5, 0, 9, -4.5, 9, yellow)
    beam(d.x, -4.5, d.x, 4.5, .4, 4.5, .1, dark)
    return finish([12, 0, 38, 11, 11], { x: d.x, lead: v.lead }, 'Đường xoắn minh họa một đầu mối, không phải biên dạng ren. Tọa độ 0 ở tâm đai ốc lúc bắt đầu.')
  }
  if (id === 'lever') {
    body('Cánh tay vào', num(v.arm1) + ' mm · lực ' + num(v.force) + ' N')
    beam(-v.arm1, 0, 0, 0, 7, -4, 8, yellow)
    body('Cánh tay ra', num(v.arm2) + ' mm · tải ' + num(d.load) + ' N')
    beam(0, 0, v.arm2, 0, 7, -4, 8, steel)
    body('Điểm tựa', 'Mômen mỗi bên ' + num(v.arm1 * v.force / 1000) + ' N·m')
    ring(0, 0, 3.5, -6, 12, dark)
    beam(0, 0, 0, 19, 8, -8, 3, dark)
    beam(-13, 20, 13, 20, 3, -10, 14, dark)
    for (const [x, force] of [[-v.arm1, v.force], [v.arm2, d.load]]) {
      body(x < 0 ? 'Lực vào' : 'Lực tải', num(force) + ' N · hướng xuống')
      const len = 12 + 28 * force / Math.max(v.force, d.load)
      beam(x, -len, x, -5, 2, -1, 2, orange)
      for (const dx of [-4, 4]) beam(x, -5, x + dx, -10, 2, -1, 2, orange)
    }
    return finish([(v.arm2 - v.arm1) / 2, -9, v.arm1 + v.arm2 + 12, 65, 20], { load: d.load }, 'Cân bằng tĩnh. Chiều dài tay đòn đúng theo tham số; mũi tên chỉ hướng, không phải thang đo lực.')
  }
  if (id === 'encoder') {
    const pitch = TAU / v.ppr, offset = 90 / v.ppr
    body('Đĩa mã', num(v.ppr) + ' chu kỳ/vòng · ' + num(d.count) + ' cạnh từ mốc 0')
    ring(0, 0, 25, -2, 4, yellow)
    ring(0, 0, 34, -2, 4, yellow, 0, TAU, 31)
    for (let i = 0; i < v.ppr; i++) {
      const t = rad(v.angle) + i * pitch
      ring(0, 0, 31, -2, 4, yellow, t - pitch * .25, t + pitch * .25, 25)
    }
    ring(0, 0, 5, -4, 8, dark)
    beam(0, 0, 22 * Math.cos(rad(v.angle)), 22 * Math.sin(rad(v.angle)), 2, 2, .5, dark)
    const sensorR = Math.min(1.6, 10 * pitch / 4)
    for (const [name, phase, value] of [['A', 0, d.A], ['B', pitch / 4, d.B]] as const) {
      body('Đầu đọc ' + name, name + ' = ' + value + ' · vị trí ' + num(phase * 360 / TAU) + '°')
      const px = Math.cos(phase), py = Math.sin(phase)
      beam(28 * px, 28 * py, 45 * px, 45 * py, sensorR * 1.4, 3, 1, steel)
      ring(28 * px, 28 * py, sensorR, 2.5, 2, active(value))
      ring(45 * px, 45 * py, sensorR, 2.5, 2, active(value))
    }
    return finish([6, 0, 84, 70, 12], { count: d.count, A: d.A, B: d.B, offset }, 'Hai đầu đọc cách nhau ' + num(offset) + '° cơ (¼ chu kỳ). Cam = 1. Đĩa quang minh họa, không phải module cụ thể.')
  }
}

export type InspectionCamera = { yaw: number; pitch: number; zoom: number }

/** Compact orthographic z-buffer for these small moving solids. The visible part ID is also the picking map. */
export function renderMechanism(scene: Mechanism, camera: InspectionCamera, width: number, height: number, selected = -1) {
  const sx = Math.sin(rad(camera.yaw)), cx = Math.cos(rad(camera.yaw))
  const sy = Math.sin(rad(camera.pitch)), cy = Math.cos(rad(camera.pitch))
  const right: Vec3 = [cx, 0, sx], down: Vec3 = [-sx * sy, cy, cx * sy], front: Vec3 = [-sx * cy, -sy, cx * cy]
  const [centerX, centerY, w, h, depth] = scene.frame
  const range = (basis: Vec3) => Math.abs(basis[0]) * w + Math.abs(basis[1]) * h + Math.abs(basis[2]) * depth
  const scale = .91 * camera.zoom * Math.min(width / range(right), height / range(down))
  const project = ([x, y, z]: Vec3): Vec3 => {
    const p: Vec3 = [x - centerX, y - centerY, z]
    return [width / 2 + scale * dot(p, right), height / 2 + scale * dot(p, down), dot(p, front)]
  }
  const n = width * height, pixels = new Uint8ClampedArray(n * 4), ids = new Int16Array(n).fill(-1)
  const z = new Float32Array(n).fill(-Infinity)
  const sun: Vec3 = [-.39, -.57, .72]
  for (const { points, normal, color, part } of scene.faces) {
    const [ax, ay, az] = project(points[0]), [bx, by, bz] = project(points[1]), [cx, cy, cz] = project(points[2])
    const area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay)
    if (Math.abs(area) < 1e-7) continue
    const left = Math.max(0, Math.ceil(Math.min(ax, bx, cx))), rightEdge = Math.min(width - 1, Math.floor(Math.max(ax, bx, cx)))
    const top = Math.max(0, Math.ceil(Math.min(ay, by, cy))), bottom = Math.min(height - 1, Math.floor(Math.max(ay, by, cy)))
    const sign = Math.sign(dot(front, normal))
    const nl = sign * (sun[0] * dot(normal, right) + sun[1] * dot(normal, down) + sun[2] * dot(normal, front))
    const light = .63 + .48 * Math.max(0, nl)
    const rgb = selected === part ? 0xff8853 : color
    const red = (rgb >>> 16) * light, green = (rgb >>> 8 & 255) * light, blue = (rgb & 255) * light
    for (let y = top; y <= bottom; y++) for (let x = left; x <= rightEdge; x++) {
      const u = ((x - ax) * (cy - ay) - (y - ay) * (cx - ax)) / area
      const v = ((y - ay) * (bx - ax) - (x - ax) * (by - ay)) / area
      if (u < -1e-8 || v < -1e-8 || u + v > 1 + 1e-8) continue
      const distance = az + u * (bz - az) + v * (cz - az)
      const i = x + y * width
      if (distance < z[i]) continue
      z[i] = distance
      ids[i] = part
      pixels[4 * i] = red; pixels[4 * i + 1] = green; pixels[4 * i + 2] = blue; pixels[4 * i + 3] = 255
    }
  }
  for (let i = width + 1; i < n - width - 1; i++) {
    if (ids[i] < 0 || (ids[i] === ids[i - 1] && ids[i] === ids[i + 1] && ids[i] === ids[i - width] && ids[i] === ids[i + width])) continue
    pixels[4 * i] = 28; pixels[4 * i + 1] = 28; pixels[4 * i + 2] = 27
  }
  return { pixels, ids }
}
