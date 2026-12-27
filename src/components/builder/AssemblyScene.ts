import type { GpuBatch, NodeBounds, ParsedBoardGlb } from '../board/glbParser'
import { inspectionDisplayGeometry } from '../../lib/sourcePrimitiveInspection'
import { isReviewedPicoContrastSource, picoReferenceContrast } from '../../lib/picoReferenceContrast'
import {getJ5R21GeometryRequest,getJ5R21GeometryState} from '../../lib/j5GeometryR21'
import {getNanoEveryR26GeometryRequest,getNanoEveryR26GeometryState,pickNanoEveryR26Contact} from '../../lib/nanoEveryGeometryR26'
import { arduinoTestPadTarget, testPadGeometryContains, type AdafruitTestPadGeometry } from '../../lib/arduinoTestPadSurfacesR38'
import {nanoEveryR26Contacts} from '../../lib/nanoEveryUsbTestpointsR26'
import {pickJ5ContactR21,type J5R21SurfaceHit} from '../../lib/j5ContactHitR21'
import { loadBoardGeometry } from '../board/loadBoardGeometry'
import { compileShader, cross, dot, makeCamera, multiply, normalize, perspective, rayTriangle, subtract, viewMatrix, type Vec3 } from '../board/sceneMath'
import { createShadowTarget, depthFragmentShader, depthVertexShader, LIGHT_DIR, lightViewProjection, loadEnvTexture, pbrFragmentShader, pbrVertexShader, sceneQuality, toLinear, type ShadowTarget } from '../board/pbrShading'
import { BENCH_MM, footprintBox, localToWorld, placementMatrix, rotateXZ, type AssemblyPlacement, type AssemblyPlan, type Bounds } from '../../lib/assemblyLayout'

export type AssetStatus = { loading: number; failedUrls: string[]; j5UnavailableUrls?:string[];nanoUnavailable?:boolean;j5WireIssues?:Record<string,string> }
export type J5AssemblyGeometryBinding={partId:string;assetUrl:string;boardId:string;geometry:ParsedBoardGlb}
export type J5AssemblyContactHit=J5R21SurfaceHit&{partId:string;pointMm:Vec3;binding:J5AssemblyGeometryBinding}
export type SceneWireStyle = { color: Vec3; stripes: boolean; direction: -1 | 0 | 1; selected?: boolean; netHighlighted?: boolean }
export type ScenePick = { partId: string; nodeName: string; pointMm?:Vec3; surfaceColor?:Vec3 }
type SceneSurfacePick = { kind: 'part'; hit: ScenePick } | { kind: 'jumper'; wireId: string }
export type ScreenPoint = { x: number; y: number; visible: boolean }
type CameraProjection = {
  azimuth: number
  elevation: number
  distance: number
  target: Vec3
  width: number
  height: number
  matrix: number[]
}

type Asset = { batches: Array<GpuBatch & { buffers: WebGLBuffer[] }>; min: Vec3; max: Vec3; nodes: NodeBounds[];sourceGeometry?:ParsedBoardGlb; wireId?: string; wireEnd?: 0 | 1 }
type Instance = { placement: AssemblyPlacement; asset: Asset; model: number[] }
type WireMesh = { id: string; buffers: WebGLBuffer[]; indexCount: number; middle: Vec3; lengthMm: number;positions:Float32Array;indices:Uint16Array; bounds: Bounds }
type TriangleRange = Bounds & { start: number; end: number }

const FOV = Math.PI / 3.8
const FAR_PLANE = 3
const DEFAULT_VIEW = { azimuth: 0.55, elevation: 0.82 }
// Slightly fuller than a physical wire so the jumper route remains legible at lesson scale.
const WIRE_RADIUS = 0.0009
const LOAD_TIMEOUT_MS = 30000
const FALLBACK_COLOR: [number, number, number] = [0.44, 0.47, 0.5]
const PICK_RANGE_INDICES = 96 * 3
const PICK_RANGE_MINIMUM_INDICES = 1024 * 3
const pickRanges = new WeakMap<GpuBatch, readonly TriangleRange[]>()
const assetNodeNames = new WeakMap<Asset, ReadonlySet<string>>()
const emptyNodeNames: ReadonlySet<string> = new Set()
function j5WireEnd(plan:AssemblyPlan,id:string,index:number):boolean{
  const key=plan.wireEvidence?.[id]?.[index===0?'from':'to']?.sourceKey
  if(typeof key!=='string'||!/^aux-j5-/.test(key.slice(key.lastIndexOf(':')+1)))return false
  const partId=key.slice(0,key.lastIndexOf(':')),placement=plan.placements.find(p=>p.partId===partId&&p.type==='board')
  // The documented Blue Pill source uses the same reference for SWD lookup.
  // Explicit solder metadata still goes through j5Wire() and fails closed.
  const source=placement?.assetUrl
  let legacyBluePill=false
  try{
    legacyBluePill=Boolean(source&&source.split(/[?#]/)[0]==='/models/stm32-blue-pill-f103.glb'&&![...new URL(source,'https://mach-mo.invalid').searchParams.keys()].some(key=>key.startsWith('mmJ5')))
  }catch{/* Malformed or attempted scoped assets never acquire the legacy exemption. */}
  return !legacyBluePill
}
function nanoWireEnd(plan:AssemblyPlan,id:string,index:number){
  const key=plan.wireEvidence?.[id]?.[index===0?'from':'to']?.sourceKey
  if(!key)return undefined
  const split=key.lastIndexOf(':')
  const placement=plan.placements.find(p=>p.partId===key.slice(0,split)&&p.type==='board')
  if(!placement?.assetUrl||!getNanoEveryR26GeometryRequest(placement.assetUrl))return undefined
  const contact=nanoEveryR26Contacts.find(contact=>contact.pinId===key.slice(split+1))
  return contact?{contact,placement}:undefined
}
function testPadWireEnd(plan: AssemblyPlan, id: string, index: number) {
  const profile = plan.arduinoTestPadsR38
  const key = plan.wireEvidence?.[id]?.[index === 0 ? 'from' : 'to']?.sourceKey
  if (!profile || !key?.startsWith(profile.partId + ':')) return undefined
  const target = arduinoTestPadTarget(profile.boardId)
  const placement = plan.placements.find(part => part.partId === profile.partId)
  if (!target || placement?.assetUrl?.split('?')[0] !== target.assetPath) return undefined
  const pad = target.pins.find(pin => pin.id === key.slice(profile.partId.length + 1) && !pin.inspectionOnly)
  return pad ? { pad, placement } : undefined
}
const j5Wire=(plan:AssemblyPlan,id:string)=>Boolean(plan.solderContactEnds?.[id]!==undefined||j5WireEnd(plan,id,0)||j5WireEnd(plan,id,1)||nanoWireEnd(plan,id,0)||nanoWireEnd(plan,id,1))

/** Relative area tolerance keeps sub-mm copper and small opaque occluders in the same ray test. */
function surfaceDistance(origin:Vec3,direction:Vec3,positions:Float32Array,indices:Uint16Array|Uint32Array,maximum=Infinity,minimum=0):number{
  let closest=maximum
  for(let i=0;i+2<indices.length;i+=3){
    const p=(v:number):Vec3=>[positions[v*3],positions[v*3+1],positions[v*3+2]],a=p(indices[i]),b=p(indices[i+1]),c=p(indices[i+2]),e1=subtract(b,a),e2=subtract(c,a),area=Math.hypot(...cross(e1,e2)),h=cross(direction,e2),det=dot(e1,h)
    if(!Number.isFinite(area)||area===0||Math.abs(det)<=area*1e-12)continue
    const d=subtract(origin,a),u=dot(d,h)/det,q=cross(d,e1),v=dot(direction,q)/det,epsilon=1e-9/Math.max(Math.hypot(...e1),Math.hypot(...e2))
    if(u< -epsilon||v< -epsilon||u+v>1+epsilon)continue
    const distance=dot(e2,q)/det
    if(Number.isFinite(distance)&&distance>1e-9&&distance>=minimum&&distance<closest)closest=distance
  }
  return closest
}

function rayIntersectsBounds(origin: Vec3, direction: Vec3, { min, max }: Bounds, maximum: number): boolean {
  let near = 0, far = maximum
  for (let axis = 0; axis < 3; axis++) {
    const d = direction[axis], o = origin[axis]
    if (Math.abs(d) < 1e-12) {
      if (o < min[axis] || o > max[axis]) return false
      continue
    }
    const a = (min[axis] - o) / d, b = (max[axis] - o) / d
    near = Math.max(near, Math.min(a, b))
    far = Math.min(far, Math.max(a, b))
    if (near > far) return false
  }
  return true
}

function modelTriangleRanges(batch: GpuBatch): readonly TriangleRange[] | undefined {
  const { positions, indices } = batch
  if (indices.length < PICK_RANGE_MINIMUM_INDICES) return undefined
  const cached = pickRanges.get(batch)
  if (cached) return cached
  const ranges: TriangleRange[] = []
  for (let start = 0; start < indices.length; start += PICK_RANGE_INDICES) {
    const end = Math.min(start + PICK_RANGE_INDICES, indices.length)
    const min: Vec3 = [Infinity, Infinity, Infinity], max: Vec3 = [-Infinity, -Infinity, -Infinity]
    for (let index = start; index < end; index++) {
      const vertex = indices[index] * 3
      for (let axis = 0; axis < 3; axis++) {
        min[axis] = Math.min(min[axis], positions[vertex + axis])
        max[axis] = Math.max(max[axis], positions[vertex + axis])
      }
    }
    // Keep grazing rays even when the slab test treats a nearly parallel axis as parallel.
    for (let axis = 0; axis < 3; axis++) { min[axis] -= 1e-9; max[axis] += 1e-9 }
    ranges.push({ start, end, min, max })
  }
  pickRanges.set(batch, ranges)
  return ranges
}

function nearestModelTriangle(batch: GpuBatch, origin: Vec3, direction: Vec3, near: number, limit: number, start: number, end: number): number {
  const { positions: p, indices } = batch
  let closest = limit
  for (let index = start; index + 2 < end; index += 3) {
    const a = indices[index] * 3, b = indices[index + 1] * 3, c = indices[index + 2] * 3
    const hit = rayTriangle(origin, direction, [p[a], p[a + 1], p[a + 2]], [p[b], p[b + 1], p[b + 2]], [p[c], p[c + 1], p[c + 2]])
    if (hit !== null && hit >= near && hit < closest) closest = hit
  }
  return closest
}

function meshBounds(positions: Float32Array): Bounds {
  const min: Vec3 = [Infinity, Infinity, Infinity], max: Vec3 = [-Infinity, -Infinity, -Infinity]
  for (let i = 0; i < positions.length; i += 3) {
    for (let axis = 0; axis < 3; axis++) {
      min[axis] = Math.min(min[axis], positions[i + axis])
      max[axis] = Math.max(max[axis], positions[i + axis])
    }
  }
  return { min, max }
}

const vertexShader = pbrVertexShader
const fragmentShader = pbrFragmentShader

function identityMatrix() { return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] }

function transformPoint(m: number[], p: Vec3): Vec3 {
  return [m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]]
}

/** Camera bounds from existing source meshes after the actual placement transform. */
export function placedFeatureFocus(nodes:NodeBounds[],names:readonly string[],model:number[]):{center:Vec3;radius:number}|null {
  if(model.length!==16||model.some(v=>!Number.isFinite(v)))return null
  const wanted=new Set(names),selected=nodes.filter(n=>wanted.has(n.nodeName))
  if(!selected.length||selected.some(n=>[...n.min,...n.max].some(v=>!Number.isFinite(v))||n.max.some((v,a)=>v<n.min[a])))return null
  const points:Vec3[]=[]
  for(const n of selected)for(const x of [n.min[0],n.max[0]])for(const y of [n.min[1],n.max[1]])for(const z of [n.min[2],n.max[2]])points.push(transformPoint(model,[x,y,z]))
  const min=[0,1,2].map(a=>Math.min(...points.map(p=>p[a]))),max=[0,1,2].map(a=>Math.max(...points.map(p=>p[a])))
  const center=min.map((v,a)=>(v+max[a])/2) as Vec3,radius=Math.max(...points.map(p=>Math.hypot(...subtract(p,center))))
  return Number.isFinite(radius)&&radius>0?{center,radius}:null
}

function boxData({ min, max }: Bounds) {
  const [x0, y0, z0] = min.map((value) => value / 1000), [x1, y1, z1] = max.map((value) => value / 1000)
  const faces: Array<[Vec3, Vec3, Vec3, Vec3, Vec3]> = [
    [[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1], [1, 0, 0]], [[x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [x0, y0, z0], [-1, 0, 0]],
    [[x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [0, 1, 0]], [[x0, y0, z1], [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [0, -1, 0]],
    [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1]], [[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1]],
  ]
  const positions: number[] = [], normals: number[] = [], indices: number[] = []
  faces.forEach(([a, b, c, d, n], face) => { positions.push(...a, ...b, ...c, ...d); normals.push(...n, ...n, ...n, ...n); const base = face * 4; indices.push(base, base + 1, base + 2, base, base + 2, base + 3) })
  return { positions: new Float32Array(positions), normals: new Float32Array(normals), indices: new Uint32Array(indices) }
}

/** A quadratic arc lifted off the bench, as a thin tube with a distance value for the stripes. */
function buildTube(a: Vec3, b: Vec3,route?:Vec3[]) {
  const rings = route?22*(route.length-1):22, sides = 6, gap = Math.hypot(b[0] - a[0], b[2] - a[2])
  const rise = Math.min(0.045, 0.002 + gap * 0.22)
  const control: Vec3 = [(a[0] + b[0]) / 2, Math.max(a[1], b[1]) + rise * 2, (a[2] + b[2]) / 2]
  const at = (t: number): Vec3 => {
    if(route){const scaled=t*(route.length-1),i=Math.min(route.length-2,Math.floor(scaled)),u=scaled-i;return route[i].map((v,axis)=>v+(route[i+1][axis]-v)*u) as Vec3}
    return [0, 1, 2].map((axis) => (1 - t) ** 2 * a[axis] + 2 * (1 - t) * t * control[axis] + t ** 2 * b[axis]) as Vec3
  }
  const positions: number[] = [], normals: number[] = [], progress: number[] = [], indices: number[] = []
  let length = 0, previous = at(0)
  for (let ring = 0; ring <= rings; ring += 1) {
    const t = ring / rings, center = at(t)
    length += Math.hypot(...subtract(center, previous))
    previous = center
    const tangent = normalize(subtract(at(Math.min(1, t + 0.01)), at(Math.max(0, t - 0.01))))
    const side = normalize(cross(tangent, Math.abs(tangent[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0])), lift = cross(side, tangent)
    for (let step = 0; step < sides; step += 1) {
      const angle = step / sides * Math.PI * 2, cos = Math.cos(angle), sin = Math.sin(angle)
      const normal: Vec3 = [side[0] * cos + lift[0] * sin, side[1] * cos + lift[1] * sin, side[2] * cos + lift[2] * sin]
      positions.push(center[0] + normal[0] * WIRE_RADIUS, center[1] + normal[1] * WIRE_RADIUS, center[2] + normal[2] * WIRE_RADIUS)
      normals.push(...normal)
      progress.push(t)
    }
  }
  for (let ring = 0; ring < rings; ring += 1) for (let step = 0; step < sides; step += 1) {
    const a0 = ring * sides + step, a1 = ring * sides + (step + 1) % sides, b0 = a0 + sides, b1 = a1 + sides
    indices.push(a0, b0, b1, a0, b1, a1)
  }
  return { positions: new Float32Array(positions), normals: new Float32Array(normals), progress: new Float32Array(progress), indices: new Uint16Array(indices), middle: at(0.5), lengthMm: length * 1000 }
}

/** Multi-model bench scene: one GLB per placed part, tube wires, picking and screen projection. */
export class AssemblyScene {
  private gl: WebGL2RenderingContext
  private program: WebGLProgram
  private canvas: HTMLCanvasElement
  private assets = new Map<string, Asset>()
  private loading = new Map<string, AbortController>()
  private pendingInspectionRefresh = new Set<string>()
  private failedUrls = new Set<string>()
  private j5RevokedAssets = new WeakSet<Asset>()
  private j5WireIssues:Record<string,string>={}
  private revokingJ5=false
  private plan: AssemblyPlan | null = null
  private boxes = new Map<string, Asset>()
  private testPadAssets = new Map<string, Asset>()
  private ownedBuffers = new Set<WebGLBuffer>()
  private depthProgram: WebGLProgram | undefined
  private plugs: Asset[] = []
  private jumperPlugCount = 0
  private shadow: ShadowTarget | undefined
  private envTexture: WebGLTexture | undefined
  readonly quality = sceneQuality()
  private bench: Asset
  private instances: Instance[] = []
  private wireMeshes: WireMesh[] = []
  private wireStyles = new Map<string, SceneWireStyle>()
  private selectedPart = ''
  private selectedNodes = new Set<string>()
  private activeParts = new Set<string>()
  private litParts = new Set<string>()
  private azimuth = DEFAULT_VIEW.azimuth
  private elevation = DEFAULT_VIEW.elevation
  private distance = 0.3
  private fitDistance = 0.3
  private minDistance = 0.09
  private width = 1
  private height = 1
  private cameraProjection?: CameraProjection
  private projectedPointGroups?: WeakMap<readonly Vec3[], { matrix: number[]; points: readonly ScreenPoint[] }>
  private phase = 0
  private frame = 0
  private lastTime = 0
  private disposed = false
  private target: Vec3 = [0, 0.006, 0]
  private homeTarget: Vec3 = [0, 0.006, 0]
  private radius = 0.17
  private frameKey = ''
  onViewChange: () => void = () => {}
  onAssets: (status: AssetStatus) => void = () => {}

  static create(canvas: HTMLCanvasElement): AssemblyScene {
    const gl = canvas.getContext('webgl2', { alpha: true, antialias: true, powerPreference: 'low-power' })
    if (!gl) throw new Error('Không khởi tạo được WebGL 2. Bạn vẫn có thể tra cứu hoặc lắp mạch ở chế độ 2D.')
    return new AssemblyScene(canvas, gl)
  }

  private constructor(canvas: HTMLCanvasElement, gl: WebGL2RenderingContext) {
    this.canvas = canvas
    this.gl = gl
    const program = gl.createProgram()
    if (!program) throw new Error('Không tạo được chương trình WebGL.')
    const vertex = compileShader(gl, gl.VERTEX_SHADER, vertexShader), fragment = compileShader(gl, gl.FRAGMENT_SHADER, fragmentShader)
    gl.attachShader(program, vertex)
    gl.attachShader(program, fragment)
    gl.linkProgram(program)
    gl.deleteShader(vertex)
    gl.deleteShader(fragment)
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? 'Không liên kết được shader.')
    this.program = program
    gl.enable(gl.DEPTH_TEST)
    this.bench = this.boxAsset({ min: [-BENCH_MM.width / 2, -2, -BENCH_MM.depth / 2], max: [BENCH_MM.width / 2, 0, BENCH_MM.depth / 2] }, toLinear([0.72, 0.66, 0.53]))
    if (this.quality === 'high') {
      // Soft shadows and image-based lighting; skipped on low-end devices (sceneQuality) without changing the layout.
      const depth = gl.createProgram()
      if (depth) {
        const dv = compileShader(gl, gl.VERTEX_SHADER, depthVertexShader), df = compileShader(gl, gl.FRAGMENT_SHADER, depthFragmentShader)
        gl.attachShader(depth, dv); gl.attachShader(depth, df); gl.linkProgram(depth); gl.deleteShader(dv); gl.deleteShader(df)
        if (gl.getProgramParameter(depth, gl.LINK_STATUS)) { this.depthProgram = depth; this.shadow = createShadowTarget(gl) } else gl.deleteProgram(depth)
      }
      loadEnvTexture(gl, (texture) => { if (this.disposed) { gl.deleteTexture(texture); return } this.envTexture = texture; this.render() })
    }
  }

  private buffer(target: number, data: ArrayBufferView) {
    const gl = this.gl, buffer = gl.createBuffer()
    if (!buffer) throw new Error('Không cấp phát được bộ nhớ WebGL.')
    gl.bindBuffer(target, buffer)
    gl.bufferData(target, data, gl.STATIC_DRAW)
    this.ownedBuffers.add(buffer)
    return buffer
  }

  private fallbackBox(bounds: Bounds): Asset {
    const key = [...bounds.min, ...bounds.max].join('x')
    const cached = this.boxes.get(key)
    if (cached) return cached
    const box = this.boxAsset(bounds, toLinear(FALLBACK_COLOR))
    this.boxes.set(key, box)
    return box
  }

  private boxAsset(bounds: Bounds, color: [number, number, number]): Asset {
    const { positions, normals, indices } = boxData(bounds), gl = this.gl
    const batch = { nodeName: 'fallback', materialIndex: -1, color, positions, normals, indices, buffers: [this.buffer(gl.ARRAY_BUFFER, positions), this.buffer(gl.ARRAY_BUFFER, normals), this.buffer(gl.ELEMENT_ARRAY_BUFFER, indices)] } as Asset['batches'][number]
    return { batches: [batch], min: bounds.min.map((value) => value / 1000) as Vec3, max: bounds.max.map((value) => value / 1000) as Vec3, nodes: [] }
  }

  private currentTestPadBoard() {
    const scope = this.plan?.arduinoTestPadsR38
    if (!scope) return undefined
    const target = arduinoTestPadTarget(scope.boardId)
    const instance = this.instances.find(item => item.placement.partId === scope.partId)
    const path = instance?.placement.assetUrl?.split('?')[0]
    if (!target || !instance || path !== target.assetPath || !instance.asset.sourceGeometry) return undefined
    const geometry = this.plan?.adafruitTestPadGeometry
    if (target.revision === 'R39' && (geometry?.boardId !== target.boardId || geometry.modelSha256 !== target.baselineAssetSha256)) return undefined
    return { target, instance, geometry }
  }

  private testPadAsset(target: NonNullable<ReturnType<typeof arduinoTestPadTarget>>, side: 'front' | 'back', source?: AdafruitTestPadGeometry): Asset {
    const key = target.boardId + ':' + side
    const previous = this.testPadAssets.get(key)
    if (previous) return previous
    const points: number[] = [], triangles: number[] = []
    const direction = side === 'front' ? 1 : -1
    for (const pad of target.pins.filter(pin => pin.side === side)) {
      const [x, y, z] = pad.anchorMm
      const start = points.length / 3
      const height = (y + direction * 0.01) / 1000
      if (pad.assetGeometry) {
        const geometry = source?.pads[pad.id]
        if (!geometry) continue
        for (const [px, pz] of geometry.pointsMm) points.push(px / 1000, height, pz / 1000)
        for (const [a, b, c] of geometry.faces) {
          const [ax, az] = geometry.pointsMm[a]
          const [bx, bz] = geometry.pointsMm[b]
          const [cx, cz] = geometry.pointsMm[c]
          const clockwise = (bx - ax) * (cz - az) - (bz - az) * (cx - ax) < 0
          if (clockwise === (direction === 1)) triangles.push(start + a, start + b, start + c)
          else triangles.push(start + a, start + c, start + b)
        }
        continue
      }
      const [a, b] = pad.sizeMm.map(size => size / 2)
      const count = pad.shape === 'disk' ? 40 : 4
      const perimeter = pad.shape === 'disk'
        ? Array.from({ length: count }, (_, index) => [a * Math.cos(index * Math.PI * 2 / count), b * Math.sin(index * Math.PI * 2 / count)])
        : [[-a, -b], [a, -b], [a, b], [-a, b]]
      points.push(x / 1000, height, z / 1000)
      perimeter.forEach(([u, v], index) => {
        const [dx, dz] = rotateXZ(u, v, pad.rotationDeg)
        points.push((x + dx) / 1000, height, (z + dz) / 1000)
        const next = start + 1 + (index + 1) % count, here = start + 1 + index
        if (side === 'front') triangles.push(start, next, here)
        else triangles.push(start, here, next)
      })
    }
    const positions = new Float32Array(points)
    const normals = new Float32Array(points.length)
    for (let index = 1; index < normals.length; index += 3) normals[index] = direction
    const indices = new Uint32Array(triangles)
    const { min, max } = points.length ? meshBounds(positions) : { min: [0, 0, 0] as Vec3, max: [0, 0, 0] as Vec3 }
    const gl = this.gl
    const batch = {
      nodeName: 'Test pad ' + target.revision, materialIndex: -1, metallic: 0.35, roughness: 0.6, positions, normals, indices, color: toLinear([181 / 255, 138 / 255, 73 / 255]),
      buffers: [this.buffer(gl.ARRAY_BUFFER, positions), this.buffer(gl.ARRAY_BUFFER, normals), this.buffer(gl.ELEMENT_ARRAY_BUFFER, indices)],
    }
    const asset = { batches: [batch], min, max, nodes: [] }
    this.testPadAssets.set(key, asset)
    return asset
  }

  pickArduinoTestPad(hit: ScenePick | undefined): string | undefined {
    const board = this.currentTestPadBoard()
    if (!board || hit?.partId !== board.instance.placement.partId || hit.nodeName !== 'PCB' || !hit.pointMm) return undefined
    const { originMm, positionMm, rotationDeg, mount } = board.instance.placement
    const underside = this.isUnderneath()
    if (underside && mount === 'breadboard') return undefined
    const [dx, dz] = rotateXZ(hit.pointMm[0] - positionMm[0], hit.pointMm[2] - positionMm[2], -rotationDeg)
    const local = [originMm[0] + dx, originMm[1] + hit.pointMm[1] - positionMm[1], originMm[2] + dz]
    return board.target.pins.find(pad => {
      if (underside !== (pad.side === 'back') || Math.abs(pad.anchorMm[1] - local[1]) > 0.02) return false
      if (pad.assetGeometry) {
        const geometry = board.geometry?.pads[pad.id]
        return Boolean(geometry && testPadGeometryContains(geometry, local[0], local[2]))
      }
      const [x, z] = rotateXZ(local[0] - pad.anchorMm[0], local[2] - pad.anchorMm[2], -pad.rotationDeg)
      const [a, b] = pad.sizeMm.map(size => size / 2)
      return pad.shape === 'disk' ? (x / a) ** 2 + (z / b) ** 2 <= 1 : Math.abs(x) <= a && Math.abs(z) <= b
    })?.id
  }
  private reportAssets() {
    const active=new Set(this.plan?.placements.map(p=>p.assetUrl).filter(Boolean))
    const j5UnavailableUrls=[...this.assets].filter(([url,asset])=>active.has(url)&&getJ5R21GeometryState(asset.sourceGeometry!)?.state==='unavailable').map(([url])=>url)
    const nanoUnavailable=[...this.assets].some(([url,asset])=>active.has(url)&&asset.sourceGeometry&&getNanoEveryR26GeometryState(asset.sourceGeometry)?.state==='unavailable')
    this.onAssets({ loading: this.loading.size, failedUrls: [...this.failedUrls],j5UnavailableUrls,nanoUnavailable,j5WireIssues:{...this.j5WireIssues} })
  }

  /** One slow or broken model never holds back the others: each settles on its own, within a time limit. */
  private async loadAsset(url: string) {
    if(this.disposed||this.loading.has(url))return
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), LOAD_TIMEOUT_MS)
    this.loading.set(url, controller)
    this.reportAssets()
    try {
      const sourceGeometry = await loadBoardGeometry(url,controller.signal)
      const display = inspectionDisplayGeometry(sourceGeometry)
      const parsed = isReviewedPicoContrastSource(url) ? picoReferenceContrast(display) : display
      controller.signal.throwIfAborted()
      if (this.disposed) return
      const gl = this.gl
      const batches = parsed.batches.map((batch) => ({ ...batch, buffers: [this.buffer(gl.ARRAY_BUFFER, batch.positions), this.buffer(gl.ARRAY_BUFFER, batch.normals), this.buffer(gl.ELEMENT_ARRAY_BUFFER, batch.indices)] }))
      const min: Vec3 = [Infinity, Infinity, Infinity], max: Vec3 = [-Infinity, -Infinity, -Infinity]
      for (const node of parsed.nodeBounds) for (let axis = 0; axis < 3; axis += 1) { min[axis] = Math.min(min[axis], node.min[axis]); max[axis] = Math.max(max[axis], node.max[axis]) }
      const old=this.assets.get(url)
      this.assets.set(url, { batches, min, max, nodes: parsed.nodeBounds,sourceGeometry })
      this.failedUrls.delete(url)
      if(old)for(const batch of old.batches)for(const buffer of batch.buffers){gl.deleteBuffer(buffer);this.ownedBuffers.delete(buffer)}
    } catch {
      if (!this.disposed) this.failedUrls.add(url)
    } finally {
      clearTimeout(timer)
      this.loading.delete(url)
    }
    if (this.disposed) return
    this.rebuild()
    this.reportAssets()
    if (this.pendingInspectionRefresh.delete(url)) this.refreshBoardInspection(url)
  }

  retryFailed() {
    const active=new Set(this.plan?.placements.map(p=>p.assetUrl).filter(Boolean))
    const unavailable=[...this.assets].filter(([url,asset])=>{
      const geometry=asset.sourceGeometry
      return active.has(url)&&geometry&&(getJ5R21GeometryState(geometry)?.state==='unavailable'||getNanoEveryR26GeometryState(geometry)?.state==='unavailable')
    }).map(([url])=>url)
    const urls = [...new Set([...this.failedUrls,...unavailable])]
    this.failedUrls.clear()
    this.reportAssets()
    for (const url of urls) void this.loadAsset(url)
  }

  refreshBoardInspection(assetUrl: string) {
    if (!this.plan?.placements.some(placement => placement.assetUrl === assetUrl)) return
    if (this.loading.has(assetUrl)) {
      this.pendingInspectionRefresh.add(assetUrl)
      return
    }
    void this.loadAsset(assetUrl)
  }

  update(plan: AssemblyPlan) {
    if (this.disposed) return
    this.plan = plan
    for (const { assetUrl } of plan.placements) if (assetUrl && !this.assets.has(assetUrl) && !this.loading.has(assetUrl) && !this.failedUrls.has(assetUrl)) void this.loadAsset(assetUrl)
    this.rebuild()
    this.reportAssets()
  }

  private rebuild() {
    const plan = this.plan
    if (!plan || this.disposed || this.gl.isContextLost()) return
    this.instances = plan.placements.flatMap((placement) => {
      const asset = placement.assetUrl ? this.assets.get(placement.assetUrl) : this.fallbackBox(placement.boundsMm)
      return asset ? [{ placement, asset, model: placementMatrix(placement) }] : []
    })
    this.rebuildWires(plan)
    // Seating or lifting the board moves it across the bench, so the framing follows it.
    const key = plan.placements.map(item => item.partId + ':' + (item.assetUrl ?? '') + (item.type === 'board' ? item.mount : '')).join('|') + (plan.grid?.spec ?? '')
    if (key !== this.frameKey) { this.frameKey = key; this.frameParts(plan) }
    this.resize()
  }

  /** Frames the parts, not the whole bench. Moving a part keeps the current view. */
  private frameParts(plan: AssemblyPlan) {
    if (!plan.placements.length) return
    const boxes = plan.placements.map(footprintBox)
    const minX = Math.min(...boxes.map((box) => box.minX)), maxX = Math.max(...boxes.map((box) => box.maxX)), minZ = Math.min(...boxes.map((box) => box.minZ)), maxZ = Math.max(...boxes.map((box) => box.maxZ))
    this.target = [(minX + maxX) / 2000, 0.008, (minZ + maxZ) / 2000]
    this.homeTarget = [...this.target]
    this.radius = Math.max(0.05, Math.hypot(maxX - minX, maxZ - minZ) / 2000)
    this.distance = this.fitDistance
  }

  private rebuildWires(plan: AssemblyPlan) {
    const gl = this.gl
    for (const mesh of this.wireMeshes) for (const buffer of mesh.buffers) { gl.deleteBuffer(buffer); this.ownedBuffers.delete(buffer) }
    this.j5WireIssues={}
    const available=Object.entries(plan.wireEnds).flatMap(([id,ends])=>{
      const faces=plan.solderContactEnds?.[id]
      if(!j5Wire(plan,id))return [{id,ends,route:undefined as Vec3[]|undefined}]
      const route=faces&&this.solderWireRoute(plan,id,ends,faces)
      if(!route){this.j5WireIssues[id]=testPadWireEnd(plan,id,0)||testPadWireEnd(plan,id,1)?'Chưa xác minh được vị trí pad để hiển thị dây.':nanoWireEnd(plan,id,0)||nanoWireEnd(plan,id,1)?'Nano Every R26: chưa xác minh được điểm hàn mặt dưới để hiển thị dây.':'J5: chưa xác minh được đầu dây theo đúng nguồn/mặt tiếp xúc; giữ dữ liệu, không vẽ đầu dây đoán.';return []}
      return [{id,ends,route}]
    })
    // Existing jumper housings remain unchanged. A solder contact never gets an invented mating connector.
    for (const plug of this.plugs) for (const batch of plug.batches) for (const buffer of batch.buffers) { gl.deleteBuffer(buffer); this.ownedBuffers.delete(buffer) }
    this.plugs = available.flatMap(({id,ends}) => ends.flatMap(([x,y,z], index) => {
      if(plan.solderContactEnds?.[id]?.[index])return []
      const narrow = plan.narrowJumperEnds?.[id]?.[index]
      const width = narrow ? .32 : 1.25, height = narrow ? 2.5 : 9
      return [{ ...this.boxAsset({ min: [x-width,y,z-width], max: [x+width,y+height,z+width] }, toLinear([.09,.09,.1])), wireId: id, wireEnd: index === 0 ? 0 as const : 1 as const }]
    }))
    this.jumperPlugCount = this.plugs.length
    if (this.instances.some(({placement}) => placement.type === 'board')) {
      for (const { kind, bounds } of plan.boardHeaderBoxes ?? []) {
        this.plugs.push(this.boxAsset(bounds, toLinear(kind === 'pin' ? [.76,.66,.35] : [.12,.12,.13])))
      }
    }
    this.wireMeshes = available.map(({id,ends:[from,to],route}) => {
      const tube = buildTube(from.map((value) => value / 1000) as Vec3, to.map((value) => value / 1000) as Vec3,route)
      return { id, indexCount: tube.indices.length, middle: tube.middle, lengthMm: tube.lengthMm,positions:tube.positions,indices:tube.indices,
        bounds: meshBounds(tube.positions), buffers: [this.buffer(gl.ARRAY_BUFFER, tube.positions), this.buffer(gl.ARRAY_BUFFER, tube.normals), this.buffer(gl.ARRAY_BUFFER, tube.progress), this.buffer(gl.ELEMENT_ARRAY_BUFFER, tube.indices)] }
    })
  }

  /** Illustrative centreline, using the existing display-wire radius as clearance.
   * This is not a cable SKU, solder joint, bend-radius specification or physical-fit result. */
  private solderWireRoute(plan:AssemblyPlan,id:string,ends:[Vec3,Vec3],faces:NonNullable<AssemblyPlan['solderContactEnds']>[string]):Vec3[]|undefined{
    if(!Array.isArray(faces)||faces.length!==2||!faces.some(Boolean)||faces.some(face=>face!==null&&face!=='top'&&face!=='bottom')||ends.flat().some(v=>!Number.isFinite(v)))return undefined
    if([0,1].some(index=>Boolean(j5WireEnd(plan,id,index)||nanoWireEnd(plan,id,index)||testPadWireEnd(plan,id,index))!==Boolean(faces[index])))return undefined
    const boxes:ReturnType<typeof footprintBox>[]=[]
    const surfaceEnds:[Vec3,Vec3]=[ends[0],ends[1]]
    for(const [index,end] of ['from','to'].entries()){
      const face=faces[index]
      if(!face)continue
      const testPad = testPadWireEnd(plan, id, index)
      if (testPad) {
        const { pad, placement } = testPad
        if (face !== (pad.side === 'front' ? 'top' : 'bottom') || !this.hasSourceModel(placement.partId, placement.assetUrl!)) return undefined
        const expected = localToWorld(placement, pad.anchorMm)
        if (expected.some((value, axis) => Math.abs(value - ends[index][axis]) > 1e-5)) return undefined
        boxes.push(footprintBox(placement))
        continue
      }
      const nano=nanoWireEnd(plan,id,index)
      if(nano){
        const {contact,placement}=nano
        if(face!=='bottom'||!this.nanoGeometryBinding(placement.partId))return undefined
        const expected=localToWorld(placement,contact.anchorMm)
        if(expected.some((value,axis)=>Math.abs(value-ends[index][axis])>1e-5))return undefined
        surfaceEnds[index]=localToWorld(placement,[contact.anchorMm[0],-contact.copperGeometry.heightMm,contact.anchorMm[2]])
        boxes.push(footprintBox(placement))
        continue
      }
      const evidence=plan.wireEvidence?.[id]?.[end as 'from'|'to'],key=evidence?.sourceKey,split=key?.lastIndexOf(':')??-1,partId=key?.slice(0,split),pinId=key?.slice(split+1),binding=partId&&this.getJ5GeometryBinding(partId)
      if(!binding||getJ5R21GeometryState(binding.geometry)?.state!=='ready'||evidence?.kind!=='pin'||split<1)return undefined
      const target=getJ5R21GeometryRequest(binding.assetUrl),contact=target?.contacts.find(c=>c.id===pinId),placement=plan.placements.find(p=>p.partId===partId)
      if(!contact||!placement)return undefined
      const expected=localToWorld(placement,contact.viewSurfaceContactPointsMm[face])
      if(expected.some((v,a)=>Math.abs(v-ends[index][a])>1e-5))return undefined
      boxes.push(footprintBox(placement))
    }
    const [a,b]=surfaceEnds.map(p=>p.map(v=>v/1000) as Vec3),clearance=WIRE_RADIUS*3
    if(Math.hypot(...subtract(a,b))<1e-9||!boxes.length)return undefined
    const low=Math.min(a[1],b[1],...boxes.map(box=>box.minY/1000))-clearance,high=Math.max(a[1],b[1],...boxes.map(box=>box.maxY/1000))+clearance,lead=(p:Vec3,face:typeof faces[number]):Vec3=>[p[0],face==='bottom'?low:high,p[2]],left=Math.min(...boxes.map(box=>box.minX/1000))-clearance,right=Math.max(...boxes.map(box=>box.maxX/1000))+clearance
    const first=lead(a,faces[0]),last=lead(b,faces[1]),points:Vec3[]=[a,first]
    if((faces[0]==='bottom')!==(faces[1]==='bottom')){
      const edge=[left,right].sort((x,y)=>Math.abs(x-a[0])+Math.abs(x-b[0])-Math.abs(y-a[0])-Math.abs(y-b[0]))[0],z=faces[0]==='bottom'?a[2]:b[2]
      points.push([edge,first[1],z],[edge,last[1],z])
    }
    points.push(last,b)
    return points.filter((p,i)=>i===0||Math.hypot(...subtract(p,points[i-1]))>1e-12)
  }

  setSelection(partId: string, nodeNames: string[] = []) { this.selectedPart = partId; this.selectedNodes = new Set(nodeNames); this.render() }
  setHighlights(activeParts: string[], litParts: string[]) { this.activeParts = new Set(activeParts); this.litParts = new Set(litParts); this.render() }
  setWireStyles(styles: Map<string, SceneWireStyle>, animate: boolean) {
    const animationChanged = animate !== Boolean(this.frame)
    const stylesChanged = styles.size !== this.wireStyles.size || [...styles].some(([id, style]) => {
      const previous = this.wireStyles.get(id)
      return !previous || previous.stripes !== style.stripes || previous.direction !== style.direction ||
        Boolean(previous.selected) !== Boolean(style.selected) || Boolean(previous.netHighlighted) !== Boolean(style.netHighlighted) ||
        style.color.some((channel, index) => channel !== previous.color[index])
    })
    if (!stylesChanged && !animationChanged) return
    this.wireStyles = styles
    if (animate && !this.frame) { this.lastTime = 0; this.frame = requestAnimationFrame(this.tick) }
    if (!animate && this.frame) { cancelAnimationFrame(this.frame); this.frame = 0 }
    this.render()
  }

  private tick = (time: number) => {
    if (this.disposed) return
    if (this.lastTime) this.phase = (this.phase + (time - this.lastTime) / 700) % 1000
    this.lastTime = time
    this.render()
    this.frame = requestAnimationFrame(this.tick)
  }

  private rotationFrame = 0

  rotate(horizontal: number, vertical: number, redraw: 'now' | 'next-frame' = 'now') {
    this.azimuth += horizontal
    this.elevation = Math.max(-1.52, Math.min(1.52, this.elevation + vertical))
    if (redraw === 'next-frame') {
      if (!this.rotationFrame) this.rotationFrame = requestAnimationFrame(() => this.finishRotation())
      return
    }
    if (this.rotationFrame) {
      this.finishRotation()
      return
    }
    this.render()
    this.onViewChange()
  }

  finishRotation() {
    if (!this.rotationFrame) return
    cancelAnimationFrame(this.rotationFrame)
    this.rotationFrame = 0
    this.render()
    this.onViewChange()
  }
  zoom(direction: -1 | 1) {
    this.distance = Math.max(this.minDistance, Math.min(this.fitDistance * 1.6, this.distance * (direction === 1 ? 0.85 : 1.18)))
    this.render()
    this.onViewChange()
  }
  /** Named camera angles for the view menu; distances are relative to the fitted framing. */
  setPreset(preset: 'overview' | 'top' | 'bottom' | 'front' | 'close') {
    const views = { overview: [DEFAULT_VIEW.azimuth, DEFAULT_VIEW.elevation, 1], top: [0, 1.5, 1.05], bottom: [0, -1.5, 1.05], front: [0, 0.38, 0.95], close: [DEFAULT_VIEW.azimuth, 0.7, 0.55] } as const
    const [azimuth, elevation, scale] = views[preset]
    this.target = [...this.homeTarget]; this.minDistance=this.fitDistance*.3
    this.azimuth = azimuth; this.elevation = elevation; this.distance = this.fitDistance * scale
    this.render(); this.onViewChange()
  }
  resetView() { this.target=[...this.homeTarget];this.minDistance=this.fitDistance*.3;this.azimuth = DEFAULT_VIEW.azimuth; this.elevation = DEFAULT_VIEW.elevation; this.distance = this.fitDistance; this.render(); this.onViewChange() }
  focusFeature(partId:string,nodeNames:readonly string[]):boolean {
    const instance=this.instances.find(i=>i.placement.partId===partId)
    const focus=instance&&placedFeatureFocus(instance.asset.nodes,nodeNames,instance.model)
    if(!focus||this.disposed)return false
    const horizontal=2*Math.atan(Math.tan(FOV/2)*this.width/Math.max(1,this.height)),halfFov=Math.min(FOV,horizontal)/2
    const outward=normalize(subtract(makeCamera(this.azimuth,this.elevation,1,focus.center).eye,focus.center))
    const clearance=this.focusSurfaceClearance(focus.center,outward)
    this.target=focus.center;this.distance=Math.max(.003,focus.radius/Math.sin(halfFov)*1.45,clearance);this.minDistance=Math.max(.0005,focus.radius+.0002,this.distance*.3,clearance)
    // Preserve the chosen side: focus never exposes a hidden underside by itself.
    this.render();this.onViewChange();return true
  }
  /** Stay in front of loaded opaque surfaces, including the near clipping plane.
   * Keeping only the orbit angle can otherwise put a close camera inside the PCB.
   */
  private focusSurfaceClearance(center:Vec3,outward:Vec3):number {
    let farthest=0
    const surfaces=[...this.instances,...(this.plugs??[]).map(asset=>({asset,model:identityMatrix()}))]
    for(const {asset,model:m} of surfaces){
      const relative=subtract(center,[m[12],m[13],m[14]])
      const toLocal=(v:Vec3):Vec3=>[dot(v,[m[0],m[1],m[2]]),dot(v,[m[4],m[5],m[6]]),dot(v,[m[8],m[9],m[10]])]
      const origin=toLocal(relative),direction=toLocal(outward)
      const candidates=new Set(asset.nodes.filter(node=>{
        let near=0,far=Infinity
        for(let axis=0;axis<3;axis++){
          const d=direction[axis],o=origin[axis]
          if(Math.abs(d)<1e-12){if(o<node.min[axis]||o>node.max[axis])return false;continue}
          const a=(node.min[axis]-o)/d,b=(node.max[axis]-o)/d
          near=Math.max(near,Math.min(a,b));far=Math.min(far,Math.max(a,b))
          if(near>far)return false
        }
        return true
      }).map(node=>node.nodeName))
      for(const batch of asset.batches??[]){
        if(!candidates.has(batch.nodeName))continue
        const p=batch.positions,indices=batch.indices
        for(let index=0;index+2<indices.length;index+=3){
          const a=indices[index]*3,b=indices[index+1]*3,c=indices[index+2]*3
          const hit=rayTriangle(origin,direction,[p[a],p[a+1],p[a+2]],[p[b],p[b+1],p[b+2]],[p[c],p[c+1],p[c+2]])
          if(hit!==null)farthest=Math.max(farthest,hit)
        }
      }
    }
    if(!farthest)return 0
    const margin=.0002,proportional=(farthest+margin)/.95
    return proportional*.05<.0001?farthest+margin+.0001:proportional*.05>.005?farthest+margin+.005:proportional
  }
  isUnderneath() { return this.elevation < 0 }

  resize() {
    if (this.disposed || this.gl.isContextLost()) return
    const rect = this.canvas.getBoundingClientRect(), ratio = Math.min(window.devicePixelRatio || 1, 2)
    this.width = Math.max(1, rect.width)
    this.height = Math.max(1, rect.height)
    const atFit = Math.abs(this.distance - this.fitDistance) < 1e-5
    const horizontal = 2 * Math.atan(Math.tan(FOV / 2) * this.width / this.height)
    this.fitDistance = this.radius / Math.sin(Math.min(FOV, horizontal) / 2) * (this.width / this.height < 1.3 ? 1.1 : 0.84)
    if(atFit)this.minDistance=this.fitDistance*.3
    if (atFit) this.distance = this.fitDistance
    const width = Math.round(this.width * ratio), height = Math.round(this.height * ratio)
    if (this.canvas.width !== width || this.canvas.height !== height) { this.canvas.width = width; this.canvas.height = height }
    this.gl.viewport(0, 0, width, height)
    this.render()
    this.onViewChange()
  }

  private camera() { return makeCamera(this.azimuth, this.elevation, this.distance, this.target) }
  private nearPlane() { return Math.min(.005, Math.max(.0001, this.distance * .05)) }
  private viewProjection() {
    const current = this.cameraProjection
    const { azimuth, elevation, distance, target, width, height } = this
    if (current && current.azimuth === azimuth && current.elevation === elevation && current.distance === distance &&
      current.width === width && current.height === height &&
      current.target[0] === target[0] && current.target[1] === target[1] && current.target[2] === target[2]) return current.matrix
    const matrix = multiply(perspective(FOV, width / height, this.nearPlane(), FAR_PLANE), viewMatrix(this.camera()))
    this.cameraProjection = { azimuth, elevation, distance, target: [...target], width, height, matrix }
    return matrix
  }

  project(point: Vec3): ScreenPoint {
    return this.projectWithMatrix(point, this.viewProjection())
  }

  /** Project a stable point group again only when its identity or the camera changes. */
  projectPoints(points: readonly Vec3[]): readonly ScreenPoint[] {
    const matrix = this.viewProjection()
    const groups = this.projectedPointGroups ??= new WeakMap()
    const cached = groups.get(points)
    if (cached?.matrix === matrix) return cached.points
    const projected = points.map(point => this.projectWithMatrix(point, matrix))
    groups.set(points, { matrix, points: projected })
    return projected
  }

  private projectWithMatrix(point: Vec3, m: number[]): ScreenPoint {
    const x = m[0] * point[0] + m[4] * point[1] + m[8] * point[2] + m[12], y = m[1] * point[0] + m[5] * point[1] + m[9] * point[2] + m[13], w = m[3] * point[0] + m[7] * point[1] + m[11] * point[2] + m[15]
    if (w <= 0) return { x: 0, y: 0, visible: false }
    const sx = (x / w + 1) * this.width / 2, sy = (1 - y / w) * this.height / 2
    return { x: sx, y: sy, visible: sx >= 0 && sy >= 0 && sx <= this.width && sy <= this.height }
  }

  partTop(partId: string): Vec3 | undefined {
    const placement = this.instances.find((item) => item.placement.partId === partId)?.placement
    if (!placement) return undefined
    const { min, max } = placement.boundsMm
    const top = localToWorld(placement, [(min[0] + max[0]) / 2, max[1], (min[2] + max[2]) / 2])
    return [top[0] / 1000, top[1] / 1000, top[2] / 1000]
  }
  nodeTop(partId: string, nodeName: string): Vec3 | undefined {
    const instance = this.instances.find((item) => item.placement.partId === partId), node = instance?.asset.nodes.find((item) => item.nodeName === nodeName)
    return instance && node ? transformPoint(instance.model, [node.center[0], node.max[1], node.center[2]]) : undefined
  }
  nodeNames(partId: string): Set<string> {
    return new Set(this.loadedNodeNames(partId))
  }

  loadedNodeNames(partId: string): ReadonlySet<string> {
    const asset = this.instances.find(item => item.placement.partId === partId)?.asset
    if (!asset) return emptyNodeNames

    const cached = assetNodeNames.get(asset)
    if (cached) return cached

    const names = new Set(asset.nodes.map(node => node.nodeName))
    assetNodeNames.set(asset, names)
    return names
  }
  hasSourceModel(partId: string, assetUrl: string) {
    return !this.disposed && !this.gl.isContextLost() &&
      this.instances.some(instance => instance.placement.partId === partId && instance.placement.assetUrl === assetUrl)
  }
  /** Test the exact projected anchor against the same clipping and opaque surfaces as the canvas. */
  isPointVisible(point:Vec3, facingConnector?: { partId: string; nodes: readonly string[] }, ownWireId?: string):boolean {
    const screen=this.project(point)
    if(!screen.visible)return false
    const { eye, forward } = this.camera()
    const offset = subtract(point, eye)
    const depth = dot(offset, forward)
    const nearPlane = this.nearPlane()
    if (depth < nearPlane || depth > FAR_PLANE) return false
    const distance = Math.hypot(...offset)
    const direction = normalize(offset)
    const near = nearPlane * distance / depth
    // Existing sub-millimetre tolerance for contact surfaces at their registered anchors.
    const limit = distance - .00012
    const cover = this.pickModel(eye, direction, near, limit)
    if (cover && (cover.hit.partId !== facingConnector?.partId || !facingConnector.nodes.includes(cover.hit.nodeName))) return false
    return this.pickJumper(eye, direction, near, Math.min(limit, cover?.distance ?? limit), true, ownWireId) === undefined
  }
  wireMiddle(id: string) { return this.wireMeshes.find((mesh) => mesh.id === id)?.middle }

  private ray(clientX: number, clientY: number, rect = this.canvas.getBoundingClientRect()) {
    const camera = this.camera(), tan = Math.tan(FOV / 2)
    const nx = ((clientX - rect.left) / rect.width) * 2 - 1, ny = 1 - ((clientY - rect.top) / rect.height) * 2, aspect = rect.width / rect.height
    return { origin: camera.eye, forward: camera.forward, direction: normalize([0, 1, 2].map((axis) => camera.forward[axis] + camera.right[axis] * nx * tan * aspect + camera.up[axis] * ny * tan) as Vec3) }
  }

  revokeJ5Geometry(){
    if(this.revokingJ5)return
    this.revokingJ5=true
    try{
    this.j5RevokedAssets??=new WeakSet<Asset>()
    for(const asset of this.assets.values())this.j5RevokedAssets.add(asset)
    if(this.plan&&!this.disposed){
      if(this.gl.isContextLost()){
        // Lost buffers cannot be drawn or deleted; drop cached solder references
        // without invoking observers that might query this lost context again.
        this.j5WireIssues??={}
        this.wireMeshes=this.wireMeshes.filter(mesh=>{if(!j5Wire(this.plan!,mesh.id))return true;this.j5WireIssues[mesh.id]='J5: kết nối đồ họa đã mất; chưa vẽ lại dây trước khi xác minh nguồn.';return false})
        this.plugs=[]
        this.jumperPlugCount=0
      }else{this.rebuildWires(this.plan);this.reportAssets();this.render()}
    }
    }finally{this.revokingJ5=false}
  }

  getJ5GeometryBinding(partId:string):J5AssemblyGeometryBinding|undefined{
    if(this.gl.isContextLost()){this.revokeJ5Geometry();return undefined}
    if(this.disposed)return undefined
    const placement=this.plan?.placements.find(p=>p.partId===partId&&p.type==='board'),url=placement?.assetUrl
    if(!url||this.loading.has(url))return undefined
    const asset=this.assets.get(url),instance=this.instances.find(i=>i.placement.partId===partId),request=getJ5R21GeometryRequest(url),g=asset?.sourceGeometry,state=g&&getJ5R21GeometryState(g)
    if(!g||!state||!request||state.boardId!==request.boardId||instance?.asset!==asset||instance.placement.assetUrl!==url||this.j5RevokedAssets?.has(asset))return undefined
    return {partId,assetUrl:url,boardId:request.boardId,geometry:g}
  }

  /** Actual source copper with rigid instance pose and every rendered opaque scene occluder. */
  pickJ5Contact(clientX:number,clientY:number):J5AssemblyContactHit|null{
    return this.pickSolderContact(clientX,clientY,'j5')
  }

  private nanoGeometryBinding(partId:string):J5AssemblyGeometryBinding|undefined {
    if(this.disposed||this.gl.isContextLost())return undefined
    const placement=this.plan?.placements.find(p=>p.partId===partId&&p.type==='board')
    const url=placement?.assetUrl
    if(!url||this.loading.has(url))return undefined
    const asset=this.assets.get(url),instance=this.instances.find(i=>i.placement.partId===partId)
    const request=getNanoEveryR26GeometryRequest(url),geometry=asset?.sourceGeometry
    if(!request||!geometry||instance?.asset!==asset||instance.placement.assetUrl!==url)return undefined
    if(getNanoEveryR26GeometryState(geometry)?.state!=='ready')return undefined
    return {partId,assetUrl:url,boardId:request.boardId,geometry}
  }

  pickNanoContact(clientX:number,clientY:number){
    return this.pickSolderContact(clientX,clientY,'nanoEvery')
  }

  canReachNanoContact(partId:string,pinId:string):boolean {
    const instance=this.instances.find(i=>i.placement.partId===partId)
    const contact=nanoEveryR26Contacts.find(p=>p.pinId===pinId)
    if(!instance||instance.placement.mount==='breadboard'||!contact||!this.isUnderneath()||!this.nanoGeometryBinding(partId))return false
    const rect=this.canvas.getBoundingClientRect()
    const [x,,z]=contact.anchorMm
    const radius=contact.copperGeometry.diameterMm*.38
    const points=[[x,z],[x+radius,z],[x-radius,z],[x,z+radius],[x,z-radius]]
    return points.some(([px,pz])=>{
      const point=localToWorld(instance.placement,[px,-contact.copperGeometry.heightMm,pz])
      const screen=this.project(point.map(value=>value/1000) as Vec3)
      if(!screen.visible)return false
      const hit=this.pickNanoContact(rect.left+screen.x,rect.top+screen.y)
      return hit?.partId===partId&&hit.pinId===pinId
    })
  }

  private pickSolderContact(clientX:number,clientY:number,kind:'j5'|'nanoEvery'):J5AssemblyContactHit|null {
    if (!Number.isFinite(clientX) || !Number.isFinite(clientY)) return null
    let ray: ReturnType<AssemblyScene['ray']> | undefined
    let best:J5AssemblyContactHit|null=null
    for(const instance of this.instances){
      if (instance.placement.type !== 'board' || (kind === 'nanoEvery' && instance.placement.mount === 'breadboard')) continue
      const binding=kind==='j5'?this.getJ5GeometryBinding(instance.placement.partId):this.nanoGeometryBinding(instance.placement.partId)
      if(!binding)continue
      if (!ray) {
        const rect = this.canvas.getBoundingClientRect()
        if (rect.width <= 0 || rect.height <= 0 || clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom) return null
        ray = this.ray(clientX, clientY, rect)
        if (![...ray.origin, ...ray.direction].every(Number.isFinite)) return null
      }
      const { origin, direction } = ray
      const m=instance.model,toLocal=(v:Vec3):Vec3=>[dot(v,[m[0],m[1],m[2]]),dot(v,[m[4],m[5],m[6]]),dot(v,[m[8],m[9],m[10]])],localOrigin=toLocal(subtract(origin,[m[12],m[13],m[14]])),localDirection=toLocal(direction)
      const hit=kind==='j5'?pickJ5ContactR21(binding.geometry,localOrigin,localDirection):pickNanoEveryR26Contact(binding.geometry,localOrigin,localDirection)
      if(!hit||best&&best.distance<=hit.distance)continue
      let blocked=false
      for(const other of this.instances){
        if(other===instance)continue // Source helper already tests every surface of this exact board.
        const n=other.model,inverse=(v:Vec3):Vec3=>[dot(v,[n[0],n[1],n[2]]),dot(v,[n[4],n[5],n[6]]),dot(v,[n[8],n[9],n[10]])],o=inverse(subtract(origin,[n[12],n[13],n[14]])),d=inverse(direction)
        if(other.asset.batches.some(batch=>surfaceDistance(o,d,batch.positions,batch.indices)<=hit.distance+1e-9)){blocked=true;break}
      }
      if(!blocked)blocked=this.plugs.some(asset=>asset.batches.some(batch=>surfaceDistance(origin,direction,batch.positions,batch.indices)<=hit.distance+1e-9))
      if(!blocked)blocked=this.wireMeshes.some(wire=>wire.positions&&wire.indices&&surfaceDistance(origin,direction,wire.positions,wire.indices)<=hit.distance+1e-9)
      if(!blocked)best={...hit,partId:binding.partId,pointMm:origin.map((v,a)=>(v+direction[a]*hit.distance)*1000) as Vec3,binding}
    }
    return best
  }

  pick(clientX: number, clientY: number): ScenePick | null {
    const { origin, direction } = this.ray(clientX, clientY)
    return this.pickModel(origin, direction)?.hit ?? null
  }

  /** Interactive canvas queries distinguish a foreground jumper from empty space. */
  pickSurface(clientX: number, clientY: number): SceneSurfacePick | null {
    const { origin, direction, forward } = this.ray(clientX, clientY)
    const depthPerMetre = dot(direction, forward)
    if (!(depthPerMetre > 0)) return null
    const near = this.nearPlane() / depthPerMetre, far = FAR_PLANE / depthPerMetre
    const model = this.pickModel(origin, direction, near, far)
    const limit = model?.distance ?? far
    const wireId = this.pickJumper(origin, direction, near, limit)
    if (wireId !== undefined) return { kind: 'jumper', wireId }
    return model ? { kind: 'part', hit: model.hit } : null
  }

  /** An occupied contact is still selectable by its own visible plug, not by a wire
   * passing nearby. The rendering geometry, document and generic pick stay unchanged. */
  hitsJumperPlug(clientX: number, clientY: number, wireId: string, end: 0 | 1): boolean {
    const { origin, direction, forward } = this.ray(clientX, clientY)
    const depth = dot(direction, forward)
    if (depth <= 0) return false
    const near = this.nearPlane() / depth, far = FAR_PLANE / depth
    const model = this.pickModel(origin, direction, near, far)
    const limit = model?.distance ?? far
    const target = this.plugs.find(plug => plug.wireId === wireId && plug.wireEnd === end)
    if (!target || !rayIntersectsBounds(origin, direction, target, limit)) return false
    const contact = target.batches.reduce((depth, batch) =>
      Math.min(depth,surfaceDistance(origin,direction,batch.positions,batch.indices,depth,near)),limit)
    if (contact >= limit || this.pickJumper(origin,direction,near,contact,true,wireId) !== undefined) return false
    return !this.plugs.some(plug => plug.wireId === wireId && plug.wireEnd !== end
      && rayIntersectsBounds(origin, direction, plug, contact)
      && plug.batches.some(batch => surfaceDistance(origin,direction,batch.positions,batch.indices,contact,near) < contact))
  }

  private pickJumper(origin: Vec3, direction: Vec3, near: number, limit: number, anyHit = false, ignoreWireId?: string): string | undefined {
    let closest = limit
    let wireId: string | undefined
    for (let i = 0; i < this.jumperPlugCount; i++) {
      const plug = this.plugs[i]
      if (plug.wireId === undefined || plug.wireId === ignoreWireId || !rayIntersectsBounds(origin, direction, plug, closest)) continue
      for (const batch of plug.batches) {
        const hit = surfaceDistance(origin, direction, batch.positions, batch.indices, closest, near)
        if (hit >= closest) continue
        if (anyHit) return plug.wireId
        closest = hit
        wireId = plug.wireId
      }
    }
    for (const wire of this.wireMeshes) {
      if (wire.id === ignoreWireId || !rayIntersectsBounds(origin, direction, wire.bounds, closest)) continue
      const hit = surfaceDistance(origin, direction, wire.positions, wire.indices, closest, near)
      if (hit >= closest) continue
      if (anyHit) return wire.id
      closest = hit
      wireId = wire.id
    }
    return wireId
  }

  private pickModel(origin: Vec3, direction: Vec3, near = 0, far = Infinity): { hit: ScenePick; distance: number } | null {
    let best: ScenePick | null = null, bestDistance = far
    for (const instance of this.instances) {
      const m = instance.model
      const relative = subtract(origin, [m[12], m[13], m[14]])
      const toLocal = (v: Vec3): Vec3 => [dot(v, [m[0], m[1], m[2]]), dot(v, [m[4], m[5], m[6]]), dot(v, [m[8], m[9], m[10]])]
      const localOrigin = toLocal(relative), localDirection = toLocal(direction)
      if (!rayIntersectsBounds(localOrigin, localDirection, instance.asset, bestDistance)) continue
      const nodeHits = new Map(instance.asset.nodes.map(node =>
        [node.nodeName, rayIntersectsBounds(localOrigin, localDirection, node, bestDistance)]))
      for (const batch of instance.asset.batches) {
        if (nodeHits.get(batch.nodeName) === false) continue
        const ranges = modelTriangleRanges(batch)
        let closest = bestDistance
        if (ranges) {
          for (const range of ranges) {
            if (!rayIntersectsBounds(localOrigin, localDirection, range, closest)) continue
            closest = nearestModelTriangle(batch, localOrigin, localDirection, near, closest, range.start, range.end)
          }
        } else {
          closest = nearestModelTriangle(batch, localOrigin, localDirection, near, closest, 0, batch.indices.length)
        }
        if (closest < bestDistance) {
          bestDistance = closest
          best = { partId: instance.placement.partId, nodeName: batch.nodeName }
          if (batch.color) best.surfaceColor = batch.color
        }
      }
    }
    if (!best) return null
    best.pointMm = origin.map((value, axis) => (value + direction[axis] * bestDistance) * 1000) as Vec3
    return { hit: best, distance: bestDistance }
  }

  /** Point under the pointer on the horizontal plane at `heightMm`, in millimetres. */
  planePoint(clientX: number, clientY: number, heightMm: number): [number, number] | null {
    const { origin, direction } = this.ray(clientX, clientY)
    if (direction[1] >= -1e-4) return null
    const t = (heightMm / 1000 - origin[1]) / direction[1]
    return t > 0 ? [(origin[0] + direction[0] * t) * 1000, (origin[2] + direction[2] * t) * 1000] : null
  }

  private bindMesh(position: WebGLBuffer, normal: WebGLBuffer) {
    const gl = this.gl
    const positionLocation = gl.getAttribLocation(this.program, 'aPosition'), normalLocation = gl.getAttribLocation(this.program, 'aNormal')
    gl.bindBuffer(gl.ARRAY_BUFFER, position)
    gl.enableVertexAttribArray(positionLocation)
    gl.vertexAttribPointer(positionLocation, 3, gl.FLOAT, false, 0, 0)
    gl.bindBuffer(gl.ARRAY_BUFFER, normal)
    gl.enableVertexAttribArray(normalLocation)
    gl.vertexAttribPointer(normalLocation, 3, gl.FLOAT, false, 0, 0)
  }

  render() {
    if (this.disposed || this.gl.isContextLost()) return
    const gl = this.gl, program = this.program, uniform = (name: string) => gl.getUniformLocation(program, name)
    const lightVP = lightViewProjection(this.target, Math.max(0.06, this.radius * 1.25))
    if (this.shadow && this.depthProgram) {
      const depth = this.depthProgram, position = gl.getAttribLocation(depth, 'aPosition')
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadow.framebuffer)
      gl.viewport(0, 0, this.shadow.size, this.shadow.size)
      gl.clear(gl.DEPTH_BUFFER_BIT)
      gl.useProgram(depth)
      // Attributes left enabled by the main pass (normals, wire progress) point at shorter buffers and would void the draw.
      for (let index = 0; index < 4; index += 1) gl.disableVertexAttribArray(index)
      gl.uniformMatrix4fv(gl.getUniformLocation(depth, 'uLightVP'), false, new Float32Array(lightVP))
      for (const instance of this.instances) {
        gl.uniformMatrix4fv(gl.getUniformLocation(depth, 'uModel'), false, new Float32Array(instance.model))
        for (const batch of instance.asset.batches) {
          gl.bindBuffer(gl.ARRAY_BUFFER, batch.buffers[0]); gl.enableVertexAttribArray(position); gl.vertexAttribPointer(position, 3, gl.FLOAT, false, 0, 0)
          gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, batch.buffers[2])
          gl.drawElements(gl.TRIANGLES, batch.indices.length, gl.UNSIGNED_INT, 0)
        }
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null)
      gl.viewport(0, 0, this.canvas.width, this.canvas.height)
    }
    gl.clearColor(0, 0, 0, 0)
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
    gl.useProgram(program)
    gl.uniformMatrix4fv(uniform('uViewProjection'), false, new Float32Array(this.viewProjection()))
    gl.uniformMatrix4fv(uniform('uLightVP'), false, new Float32Array(lightVP))
    gl.uniform3fv(uniform('uCameraPos'), this.camera().eye)
    const lightLength = Math.hypot(...LIGHT_DIR)
    gl.uniform3fv(uniform('uLightDir'), LIGHT_DIR.map((value) => value / lightLength))
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.envTexture ?? null); gl.uniform1i(uniform('uEnv'), 0)
    gl.uniform1f(uniform('uEnvReady'), this.envTexture ? 1 : 0)
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.shadow?.texture ?? null); gl.uniform1i(uniform('uShadowMap'), 1)
    gl.uniform1f(uniform('uShadowOn'), this.shadow ? 1 : 0)
    gl.activeTexture(gl.TEXTURE0)
    const progressLocation = gl.getAttribLocation(program, 'aProgress')
    if (progressLocation >= 0) { gl.disableVertexAttribArray(progressLocation); gl.vertexAttrib1f(progressLocation, 0) }
    gl.uniform1f(uniform('uStripes'), 0)
    gl.uniform1f(uniform('uPhase'), 0)
    const drawAsset = (asset: Asset, model: number[], emphasisFor: (node: string) => number, glow: number) => {
      gl.uniformMatrix4fv(uniform('uModel'), false, new Float32Array(model))
      gl.uniform1f(uniform('uGlow'), glow)
      for (const batch of asset.batches) {
        this.bindMesh(batch.buffers[0], batch.buffers[1])
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, batch.buffers[2])
        gl.uniform3fv(uniform('uColor'), batch.color)
        gl.uniform1f(uniform('uMetallic'), batch.metallic ?? 0)
        gl.uniform1f(uniform('uRoughness'), batch.roughness ?? 0.7)
        gl.uniform1f(uniform('uEmphasis'), emphasisFor(batch.nodeName))
        gl.drawElements(gl.TRIANGLES, batch.indices.length, gl.UNSIGNED_INT, 0)
      }
    }
    // Camera-only source inspection: retain every part/seat/wire placement.
    // The decorative support surface must not conceal the model's underside.
    if (!this.isUnderneath()) drawAsset(this.bench, identityMatrix(), () => 0, 0)
    for (const instance of this.instances) {
      const id = instance.placement.partId, selected = id === this.selectedPart
      const nodeSelection = selected && this.selectedNodes.size > 0
      const partEmphasis = selected ? 0.5 : this.activeParts.has(id) ? 0.22 : 0
      drawAsset(instance.asset, instance.model, (node) => nodeSelection ? (this.selectedNodes.has(node) ? 1 : 0) : partEmphasis, this.litParts.has(id) ? 0.9 : 0)
    }
    const testPadBoard = this.currentTestPadBoard()
    const underside = this.isUnderneath()
    if (testPadBoard && (!underside || testPadBoard.instance.placement.mount !== 'breadboard')) {
      drawAsset(this.testPadAsset(testPadBoard.target, underside ? 'back' : 'front', testPadBoard.geometry), testPadBoard.instance.model, () => 0, 0)
    }
    for (const plug of this.plugs) drawAsset(plug, identityMatrix(), () => 0, 0)
    gl.uniformMatrix4fv(uniform('uModel'), false, new Float32Array(identityMatrix()))
    gl.uniform1f(uniform('uGlow'), 0)
    gl.uniform1f(uniform('uEmphasis'), 0)
    if (progressLocation >= 0) gl.enableVertexAttribArray(progressLocation)
    for (const mesh of this.wireMeshes) {
      const style = this.wireStyles.get(mesh.id)
      this.bindMesh(mesh.buffers[0], mesh.buffers[1])
      gl.bindBuffer(gl.ARRAY_BUFFER, mesh.buffers[2])
      if (progressLocation >= 0) gl.vertexAttribPointer(progressLocation, 1, gl.FLOAT, false, 0, 0)
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.buffers[3])
      gl.uniform3fv(uniform('uColor'), toLinear(style?.color ?? [0.4, 0.45, 0.5]))
      gl.uniform1f(uniform('uEmphasis'), style?.selected ? 1 : style?.netHighlighted ? 0.65 : 0)
      gl.uniform1f(uniform('uMetallic'), 0)
      gl.uniform1f(uniform('uRoughness'), 0.42)
      gl.uniform1f(uniform('uStripes'), style?.stripes ? Math.max(3, Math.round(mesh.lengthMm / 9)) : 0)
      gl.uniform1f(uniform('uPhase'), (style?.direction ?? 0) * this.phase)
      gl.drawElements(gl.TRIANGLES, mesh.indexCount, gl.UNSIGNED_SHORT, 0)
    }
  }

  dispose() {
    if (this.disposed) return
    this.disposed = true
    if (this.frame) cancelAnimationFrame(this.frame)
    if (this.rotationFrame) cancelAnimationFrame(this.rotationFrame)
    for (const controller of this.loading.values()) controller.abort()
    this.pendingInspectionRefresh.clear()
    for (const buffer of this.ownedBuffers) this.gl.deleteBuffer(buffer)
    this.gl.deleteProgram(this.program)
    if (this.depthProgram) this.gl.deleteProgram(this.depthProgram)
    if (this.shadow) { this.gl.deleteTexture(this.shadow.texture); this.gl.deleteFramebuffer(this.shadow.framebuffer) }
    if (this.envTexture) this.gl.deleteTexture(this.envTexture)
  }
}
