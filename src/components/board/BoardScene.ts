import type { GpuBatch, NodeBounds, ParsedBoardGlb } from './glbParser'
import { inspectionDisplayGeometry } from '../../lib/sourcePrimitiveInspection'
import { isReviewedPicoContrastSource, picoReferenceContrast } from '../../lib/picoReferenceContrast'
import {getJ5R21GeometryRequest,getJ5R21GeometryState} from '../../lib/j5GeometryR21'
import {getNanoEveryR26GeometryRequest,getNanoEveryR26GeometryState,pickNanoEveryR26Contact} from '../../lib/nanoEveryGeometryR26'
import {nanoEveryR26Contacts} from '../../lib/nanoEveryUsbTestpointsR26'
import {getJ5R21Target} from '../../lib/j5MeasurementContactsR21'
import {pickJ5ContactR21,type J5R21SurfaceHit} from '../../lib/j5ContactHitR21'
import type {J5ContactFace} from '../../lib/freestyle/j5WireContactFaces'
import { loadBoardGeometry } from './loadBoardGeometry'
import type { BoardModelManifest, BoardSceneDefinition } from './boardSceneTypes'
import { getFeatureFocusBounds } from '../../lib/boardFeatureFocus'
import {firstBoardFeatureByNode} from '../../lib/boardInspection'
import {r11Contact,matchesR11SourceHit,unoR11} from '../../lib/unoAnnularContactsR11'
import { compileShader as shader, dot, makeCamera, multiply, normalize, perspective, rayTriangle, subtract, viewMatrix, type Vec3 } from './sceneMath'
import { LIGHT_DIR, loadEnvTexture, pbrFragmentShader, pbrVertexShader, sceneQuality } from './pbrShading'

type PreparedBatch = GpuBatch & { buffers: WebGLBuffer[] }
export type J5BoardGeometryBinding={assetUrl:string;boardId:string;geometry:ParsedBoardGlb}

// Shared metal/roughness shading with the CC0 environment map (see pbrShading.ts); no shadow pass here.
const vertexShader = pbrVertexShader
const fragmentShader = pbrFragmentShader

const identity: number[] = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]

export class BoardScene {
  private visibilityFrame = ''
  private visibilityByPin = new Map<string,boolean>()
  private featureVisibilityFrame = ''
  private featureVisibilityByNode = new Map<string,boolean>()
  private gl: WebGL2RenderingContext
  private program: WebGLProgram
  private batches: PreparedBatch[] = []
  private bounds: NodeBounds[] = []
  private featureNodes = new Map<string, string[]>()
  private pins: BoardModelManifest['pins'] = []
  private manifestPinPicking = true
  private modelId = ''
  private sceneId: BoardSceneDefinition['id'] = 'pcb'
  private selectedFeatureId = ''
  private hoveredFeatureId = ''
  private highlightedFeatureIds: string[] = []
  private azimuth = 0.48
  private elevation = 1.02
  private distance = 0.09
  private target: Vec3 = [0, 0, 0]
  private homeTarget: Vec3 = [0, 0, 0]
  private fitDistance = 0.09
  private minDistance = 0.012
  private modelRadius = 0.03
  private width = 1
  private height = 1
  private disposed = false
  private envTexture: WebGLTexture | undefined
  private canvas: HTMLCanvasElement
  private j5SourceGeometry:ParsedBoardGlb|undefined
  private j5AssetUrl=''
  private loadEpoch=0

  private constructor(canvas: HTMLCanvasElement, gl: WebGL2RenderingContext) {
    this.canvas = canvas
    this.gl = gl
    const program = gl.createProgram()
    if (!program) throw new Error('Không tạo được chương trình WebGL.')
    const vertex = shader(gl, gl.VERTEX_SHADER, vertexShader)
    const fragment = shader(gl, gl.FRAGMENT_SHADER, fragmentShader)
    gl.attachShader(program, vertex)
    gl.attachShader(program, fragment)
    gl.linkProgram(program)
    gl.deleteShader(vertex)
    gl.deleteShader(fragment)
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? 'Không liên kết được shader.')
    this.program = program
    gl.enable(gl.DEPTH_TEST)
    if (sceneQuality() === 'high') loadEnvTexture(gl, (texture) => { if (this.disposed) { gl.deleteTexture(texture); return } this.envTexture = texture; this.render() })
  }

  static create(canvas: HTMLCanvasElement): BoardScene {
    const gl = canvas.getContext('webgl2', { alpha: true, antialias: true, powerPreference: 'low-power' })
    if (!gl) throw new Error('Trình duyệt này chưa hỗ trợ WebGL 2 để hiển thị mô hình PCB.')
    return new BoardScene(canvas, gl)
  }

  async load(manifest: BoardModelManifest, scene: BoardSceneDefinition, signal?: AbortSignal): Promise<void> {
    const epoch=++this.loadEpoch
    this.j5SourceGeometry=undefined;this.j5AssetUrl=''
    signal?.throwIfAborted()
    if(this.disposed)throw new DOMException('Disposed scene','AbortError')
    const sourceGeometry = await loadBoardGeometry(scene.assetUrl,signal)
    const display = inspectionDisplayGeometry(sourceGeometry)
    const parsed = isReviewedPicoContrastSource(scene.assetUrl) ? picoReferenceContrast(display) : display
    signal?.throwIfAborted()
    if(this.disposed||epoch!==this.loadEpoch)throw new DOMException('Superseded scene load','AbortError')
    const gl = this.gl
    this.clearBuffers()
    this.visibilityFrame='';this.visibilityByPin.clear()
    this.featureVisibilityFrame='';this.featureVisibilityByNode.clear()
    this.featureNodes.clear()
    const previousUpright = this.usesEsp32UprightHome()
    this.modelId = manifest.id
    this.sceneId = scene.id
    if (previousUpright !== this.usesEsp32UprightHome()) { this.azimuth = this.initialAzimuth(); this.elevation = 1.02 }
    this.manifestPinPicking = manifest.pinPicking !== false
    this.pins = scene.id === 'assembly' ? manifest.pins.map((pin) => pin.anchor ? ({ ...pin, anchor: [0.0510577 - pin.anchor[2], pin.anchor[1], pin.anchor[0] - 0.1501492] as Vec3 }) : pin) : manifest.pins
    for (const hotspot of scene.hotspots) this.featureNodes.set(hotspot.featureId, [...(this.featureNodes.get(hotspot.featureId) ?? []), ...hotspot.nodeNames])
    this.batches = parsed.batches.map((batch) => {
      const buffers: WebGLBuffer[] = []
      for (const [target, data] of [[gl.ARRAY_BUFFER, batch.positions], [gl.ARRAY_BUFFER, batch.normals], [gl.ELEMENT_ARRAY_BUFFER, batch.indices]] as const) {
        const buffer = gl.createBuffer()
        if (!buffer) throw new Error('Không cấp phát được bộ nhớ cho mô hình PCB.')
        buffers.push(buffer)
        gl.bindBuffer(target, buffer)
        gl.bufferData(target, data, gl.STATIC_DRAW)
      }
      return { ...batch, buffers }
    })
    this.bounds = parsed.nodeBounds
    this.j5SourceGeometry=sourceGeometry;this.j5AssetUrl=scene.assetUrl
    if (parsed.nodeBounds.length) {
      const min: Vec3 = [Infinity, Infinity, Infinity]; const max: Vec3 = [-Infinity, -Infinity, -Infinity]
      for (const bound of parsed.nodeBounds) for (let axis = 0; axis < 3; axis += 1) { min[axis] = Math.min(min[axis], bound.min[axis]); max[axis] = Math.max(max[axis], bound.max[axis]) }
      this.target = [(min[0]+max[0])/2,(min[1]+max[1])/2,(min[2]+max[2])/2]
      this.homeTarget = [...this.target]
      this.modelRadius = Math.hypot(max[0]-this.target[0],max[1]-this.target[1],max[2]-this.target[2])
      this.updateFitDistance()
      this.distance = this.fitDistance
      this.minDistance = this.fitDistance * 0.45
    }
    this.resize()
  }

  resize(): void {
    if (this.disposed) return
    const rect = this.canvas.getBoundingClientRect()
    const ratio = Math.min(window.devicePixelRatio || 1, 2)
    this.width = Math.max(1, rect.width)
    this.height = Math.max(1, rect.height)
    const previousFitDistance = this.fitDistance
    this.updateFitDistance()
    if (Math.abs(this.distance - previousFitDistance) < 0.00001) this.distance = this.fitDistance
    const width = Math.round(this.width * ratio)
    const height = Math.round(this.height * ratio)
    if (this.canvas.width !== width || this.canvas.height !== height) { this.canvas.width = width; this.canvas.height = height }
    this.gl.viewport(0, 0, width, height)
    this.render()
  }

  setSelection(featureId: string): void { this.selectedFeatureId = featureId; this.render() }
  setHover(featureId: string): void { if (this.hoveredFeatureId === featureId) return; this.hoveredFeatureId = featureId; this.render() }
  setHighlights(featureIds: string[]): void { this.highlightedFeatureIds = featureIds; this.render() }
  private usesEsp32UprightHome(): boolean { return this.modelId === 'esp32-devkit-v1-30pin' && this.sceneId === 'pcb' }
  private initialAzimuth(): number { return 0.48 + (this.usesEsp32UprightHome() ? Math.PI : 0) }
  resetView(): void { this.azimuth = this.initialAzimuth(); this.elevation = 1.02; this.target = [...this.homeTarget]; this.distance = this.fitDistance; this.minDistance = this.fitDistance * 0.45; this.render() }
  focusFeature(featureId: string): boolean {
    const focus = getFeatureFocusBounds(this.bounds, this.featureNodes.get(featureId) ?? [])
    if (!focus) return false
    if(this.featureNodes.get(featureId)?.some(name=>/^REFERENCE_R(?:9|10)_/.test(name)))this.elevation=-1.2
    this.target = focus.center
    const verticalFov = Math.PI / 3.5
    const aspect = this.width / Math.max(1, this.height)
    const horizontalFov = 2 * Math.atan(Math.tan(verticalFov / 2) * aspect)
    const limitingHalfFov = Math.min(verticalFov, horizontalFov) / 2
    this.distance = Math.max(0.003, focus.radius / Math.sin(limitingHalfFov) * 1.45)
    this.minDistance = Math.min(this.fitDistance * 0.45, this.distance * 0.42)
    this.render()
    return true
  }
  rotate(horizontal: number, vertical: number): void {
    this.azimuth = ((this.azimuth + horizontal) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2)
    this.elevation = Math.max(-1.52, Math.min(1.52, this.elevation + vertical))
    this.render()
  }
  flipView(): void { this.azimuth = (this.azimuth + Math.PI) % (Math.PI * 2); this.elevation = -this.elevation; this.render() }
  zoom(direction: -1 | 1): void { this.distance = Math.max(this.minDistance, Math.min(Math.max(this.fitDistance * 3, this.distance), this.distance * (direction === 1 ? 0.85 : 1.18))); this.render() }

  pick(clientX: number, clientY: number): string | null {
    const rect = this.canvas.getBoundingClientRect()
    const nx = ((clientX - rect.left) / rect.width) * 2 - 1
    const ny = 1 - ((clientY - rect.top) / rect.height) * 2
    const camera = makeCamera(this.azimuth, this.elevation, this.distance, this.target)
    const tan = Math.tan(Math.PI / 7)
    const ray = normalize([
      camera.forward[0] + camera.right[0] * nx * tan * (rect.width / rect.height) + camera.up[0] * ny * tan,
      camera.forward[1] + camera.right[1] * nx * tan * (rect.width / rect.height) + camera.up[1] * ny * tan,
      camera.forward[2] + camera.right[2] * nx * tan * (rect.width / rect.height) + camera.up[2] * ny * tan,
    ])
    const candidateNodes = new Set<string>()
    const boundedNodes = new Set(this.bounds.map(bound => bound.nodeName))
    for (const bound of this.bounds) {
      // Every rendered solid can occlude a component, including unnamed PCB
      // geometry. Feature metadata only determines what the front hit can select.
      const offset = subtract(camera.eye, bound.center)
      const b = dot(offset, ray)
      const c = dot(offset, offset) - bound.radius * bound.radius
      const discriminant = b * b - c
      if (discriminant < 0) continue
      if (-b + Math.sqrt(discriminant) >= 0) candidateNodes.add(bound.nodeName)
    }
    let bestDistance = Infinity
    let pickedNode: string | null = null
    for (const batch of this.batches) {
      if (boundedNodes.has(batch.nodeName) && !candidateNodes.has(batch.nodeName)) continue
      for (let index = 0; index + 2 < batch.indices.length; index += 3) {
        const ia = batch.indices[index] * 3, ib = batch.indices[index + 1] * 3, ic = batch.indices[index + 2] * 3
        const distance = rayTriangle(camera.eye,ray,
          [batch.positions[ia],batch.positions[ia+1],batch.positions[ia+2]],
          [batch.positions[ib],batch.positions[ib+1],batch.positions[ib+2]],
          [batch.positions[ic],batch.positions[ic+1],batch.positions[ic+2]])
        if (distance !== null && distance < bestDistance) { bestDistance = distance; pickedNode = batch.nodeName }
      }
    }
    if (pickedNode) {
      if (!/(?:board|pcb|soldermask|silkscreen|dielectric|_pad)$/i.test(pickedNode)) {
        for (const [featureId, nodes] of this.featureNodes) if (nodes.includes(pickedNode)) return featureId
      }
      // Do not reinterpret an opaque unknown/structural surface as the hidden
      // component behind it, including through the enlarged screen target.
      return null
    }

    // STEP-derived CAD often contains very small, thin, or disconnected bodies.
    // Keep the exact triangle hit as the primary path, then use the projected
    // mesh bounds as a forgiving screen-space target when a ray misses a seam.
    const viewProjection = multiply(perspective(Math.PI / 3.5, rect.width / Math.max(1, rect.height), 0.001, 2), viewMatrix(camera))
    const pointerX = clientX - rect.left
    const pointerY = clientY - rect.top
    let nearestFeature: { id: string; score: number; depth: number } | null = null
    const featureByNode = firstBoardFeatureByNode(this.featureNodes)
    for (const bound of this.bounds) {
      const featureId = featureByNode.get(bound.nodeName)
      if(/^REFERENCE_R(?:9|10|12)_/.test(bound.nodeName)||bound.nodeName.startsWith('INSPECT_R16_'))continue
      if (!featureId || /(?:board|pcb|soldermask|silkscreen|dielectric|_pad)$/i.test(bound.nodeName)) continue
      const [x, y, z] = bound.center
      const clipX = viewProjection[0] * x + viewProjection[4] * y + viewProjection[8] * z + viewProjection[12]
      const clipY = viewProjection[1] * x + viewProjection[5] * y + viewProjection[9] * z + viewProjection[13]
      const clipW = viewProjection[3] * x + viewProjection[7] * y + viewProjection[11] * z + viewProjection[15]
      if (clipW <= 0) continue
      const screenX = (clipX / clipW + 1) * rect.width / 2
      const screenY = (1 - clipY / clipW) * rect.height / 2
      const screenRadius = Math.min(30, Math.max(9, bound.radius * (rect.height / (2 * Math.tan(Math.PI / 7))) / clipW + 7))
      const distance = Math.hypot(pointerX - screenX, pointerY - screenY)
      if (distance > screenRadius) continue
      const score = distance / screenRadius
      if (!this.featureSurfaceVisible(bound, camera.eye)) continue
      if (!nearestFeature || score < nearestFeature.score || (score === nearestFeature.score && clipW < nearestFeature.depth)) nearestFeature = { id: featureId, score, depth: clipW }
    }
    return nearestFeature?.id ?? null
  }

  /** Enlarged edge targets are only for a source body with a visible surface. */
  private featureSurfaceVisible(bound: NodeBounds, eye: Vec3): boolean {
    const frame = [this.modelId,this.sceneId,this.azimuth,this.elevation,this.distance,...this.target].join('|')
    const cache = this.featureVisibilityByNode ??= new Map<string,boolean>()
    if (this.featureVisibilityFrame !== frame) { cache.clear(); this.featureVisibilityFrame = frame }
    const key = bound.nodeName + '|' + bound.center.join(',')
    const prior = cache.get(key)
    if (prior !== undefined) return prior
    const direction = normalize(subtract(bound.center, eye))
    const visible = this.sourceSurfaceRay(eye, direction)?.nodeName === bound.nodeName
    cache.set(key, visible)
    return visible
  }

  showPinSide(pinId:string):void {
    const pin=this.pins.find(pin=>pin.id===pinId)
    if(pin?.surfaceSide==='bottom'&&this.elevation>0){this.elevation=-1.5;this.render()}
    if(pin?.id.startsWith('aux-r8-')&&pin.surfaceSide==='top'&&this.elevation<0){this.elevation=1.5;this.render()}
  }
  /** Reject a hidden bottom surface even when its projected X/Z overlaps a top feature. */
  private bottomSurfaceVisible(pin:BoardModelManifest['pins'][number]):boolean {
    // Static geometry + unchanged camera has an unchanged occlusion result.
    // Invalidate on load, camera pose or pin position/side; retain at most one view.
    const frame=[this.modelId,this.sceneId,this.azimuth,this.elevation,this.distance,...(this.target??[])].join('|')
    const cache=this.visibilityByPin??=new Map<string,boolean>()
    if(this.visibilityFrame!==frame){cache.clear();this.visibilityFrame=frame}
    const key=pin.id+'|'+pin.surfaceSide+'|'+pin.anchor?.join(',')
    const prior=cache.get(key)
    if(prior!==undefined)return prior
    const visible=this.computeBottomSurfaceVisible(pin)
    cache.set(key,visible)
    return visible
  }
  private computeBottomSurfaceVisible(pin:BoardModelManifest['pins'][number]):boolean {
    if(pin.surfaceSide==='top'&&this.elevation<0)return false
    if(pin.surfaceSide!=='bottom')return true
    if(!pin.anchor||this.elevation>=0)return false
    if(this.isNanoContact(pin.id)){
      const geometry=this.j5SourceGeometry
      if(!geometry||this.gl.isContextLost())return false
      const camera=makeCamera(this.azimuth,this.elevation,this.distance,this.target)
      return pickNanoEveryR26Contact(geometry,camera.eye,subtract(pin.anchor,camera.eye))?.pinId===pin.id
    }
    const annular=r11Contact(this.modelId,pin.id)
    if(annular){
      const camera=makeCamera(this.azimuth,this.elevation,this.distance,this.target),radius=(annular.interactionRegion.innerRadiusMm+annular.interactionRegion.outerRadiusMm)/2000
      for(let i=0;i<8;i++){
        const at:Vec3=[pin.anchor[0]+radius*Math.cos(i*Math.PI/4),pin.anchor[1],pin.anchor[2]+radius*Math.sin(i*Math.PI/4)]
        const hit=this.sourceSurfaceRay(camera.eye,normalize(subtract(at,camera.eye)))
        if(hit&&matchesR11SourceHit(this.modelId,pin.id,hit.pointMm,pin.anchor.map(v=>v*1000),hit.nodeName))return true
      }
      return false
    }
    const camera=makeCamera(this.azimuth,this.elevation,this.distance,this.target)
    const direction=normalize(subtract(pin.anchor,camera.eye)),distance=Math.hypot(...subtract(pin.anchor,camera.eye))
    for(const batch of this.batches)for(let index=0;index+2<batch.indices.length;index+=3){
      const [a,b,c]=[batch.indices[index],batch.indices[index+1],batch.indices[index+2]].map(i=>[batch.positions[i*3],batch.positions[i*3+1],batch.positions[i*3+2]] as Vec3)
      const hit=rayTriangle(camera.eye,direction,a,b,c)
      if(hit!==null&&hit<distance-.00012)return false
    }
    return true
  }
  pickPin(clientX: number, clientY: number): string | null {
    return this.pickPinWithContact(clientX,clientY).pinId
  }
  pickPinWithContact(clientX:number,clientY:number):{pinId:string|null;contact?:J5R21SurfaceHit;binding?:J5BoardGeometryBinding}{
    if (this.manifestPinPicking === false) return {pinId:null}
    const j5=this.pickJ5Contact(clientX,clientY)
    if(j5){const binding=this.getJ5GeometryBinding();return binding?{pinId:j5.pinId,contact:j5,binding}:{pinId:null}}
    const nano=this.pickNanoContact(clientX,clientY)
    if(nano)return {pinId:nano.pinId}
    if(this.modelId===unoR11.boardId&&this.elevation<0){
      const rect=this.canvas.getBoundingClientRect(),camera=makeCamera(this.azimuth,this.elevation,this.distance,this.target),nx=(clientX-rect.left)/rect.width*2-1,ny=1-(clientY-rect.top)/rect.height*2,tan=Math.tan(Math.PI/7)
      const ray=normalize([0,1,2].map(a=>camera.forward[a]+camera.right[a]*nx*tan*rect.width/rect.height+camera.up[a]*ny*tan) as Vec3),hit=this.sourceSurfaceRay(camera.eye,ray)
      if(hit)for(const pin of this.pins)if(pin.anchor&&matchesR11SourceHit(this.modelId,pin.id,hit.pointMm,pin.anchor.map(v=>v*1000),hit.nodeName))return {pinId:pin.id}
    }
    const j5Contacts = getJ5R21Target(this.modelId)?.contacts
    let projection: ReturnType<BoardScene['pinProjectionContext']> | undefined
    let nearest: { id: string; distance: number } | null = null
    for (const pin of this.pins) {
      if(!pin.anchor||this.isNanoContact(pin.id))continue
      if(j5Contacts?.some(c=>c.id===pin.id))continue
      if(r11Contact(this.modelId,pin.id))continue // Never fall back to proximity at the empty hole centre.
      if(this.modelId==='seeed-xiao-esp32c3'&&this.elevation<0&&pin.surfaceSide!=='bottom')continue
      projection ??= this.pinProjectionContext()
      const projected = this.projectPinAnchor(pin.anchor, projection.rect, projection.matrix)
      if (!projected.visible) continue
      const distance = Math.hypot(clientX - projected.x, clientY - projected.y)
      if (distance < 16 && (!nearest || distance < nearest.distance) && this.bottomSurfaceVisible(pin)) nearest = { id: pin.id, distance }
    }
    return {pinId:nearest?.id??null}
  }

  private isNanoContact(pinId:string):boolean {
    return this.modelId==='arduino-nano-every'&&nanoEveryR26Contacts.some(contact=>contact.pinId===pinId)&&Boolean(getNanoEveryR26GeometryRequest(this.j5AssetUrl))
  }

  getNanoGeometryStatus(){
    return this.j5SourceGeometry&&getNanoEveryR26GeometryState(this.j5SourceGeometry)
  }

  private pickNanoContact(clientX:number,clientY:number){
    const geometry=this.j5SourceGeometry
    if(!geometry||!getNanoEveryR26GeometryRequest(this.j5AssetUrl)||this.gl.isContextLost())return undefined
    const rect=this.canvas.getBoundingClientRect()
    if(rect.width<=0||rect.height<=0||clientX<rect.left||clientX>rect.right||clientY<rect.top||clientY>rect.bottom)return undefined
    const camera=makeCamera(this.azimuth,this.elevation,this.distance,this.target)
    const nx=(clientX-rect.left)/rect.width*2-1,ny=1-(clientY-rect.top)/rect.height*2,tan=Math.tan(Math.PI/7)
    const ray=[0,1,2].map(axis=>camera.forward[axis]+camera.right[axis]*nx*tan*rect.width/rect.height+camera.up[axis]*ny*tan) as Vec3
    return pickNanoEveryR26Contact(geometry,camera.eye,ray)
  }

  revokeJ5Geometry():void{
    this.loadEpoch++
    this.j5SourceGeometry=undefined;this.j5AssetUrl=''
  }

  getJ5GeometryBinding():J5BoardGeometryBinding|undefined{
    if(this.gl?.isContextLost?.()){this.revokeJ5Geometry();return undefined}
    if(this.disposed||!this.j5SourceGeometry||this.sceneId!=='pcb')return undefined
    const state=getJ5R21GeometryState(this.j5SourceGeometry),request=getJ5R21GeometryRequest(this.j5AssetUrl)
    return state&&request?.boardId===this.modelId&&state.boardId===this.modelId?{assetUrl:this.j5AssetUrl,boardId:this.modelId,geometry:this.j5SourceGeometry}:undefined
  }

  pickJ5Contact(clientX:number,clientY:number):J5R21SurfaceHit|null{
    if(this.manifestPinPicking===false||!Number.isFinite(clientX)||!Number.isFinite(clientY))return null
    const binding=this.getJ5GeometryBinding()
    if(!binding)return null
    const rect=this.canvas.getBoundingClientRect()
    if(rect.width<=0||rect.height<=0||clientX<rect.left||clientX>rect.right||clientY<rect.top||clientY>rect.bottom)return null
    const camera=makeCamera(this.azimuth,this.elevation,this.distance,this.target),nx=(clientX-rect.left)/rect.width*2-1,ny=1-(clientY-rect.top)/rect.height*2,tan=Math.tan(Math.PI/7)
    const ray=normalize([0,1,2].map(a=>camera.forward[a]+camera.right[a]*nx*tan*rect.width/rect.height+camera.up[a]*ny*tan) as Vec3),hit=pickJ5ContactR21(binding.geometry,camera.eye,ray)
    return hit&&this.pins.some(p=>p.id===hit.pinId&&!p.inspectionOnly)?hit:null
  }

  /** A selected J5 marker uses a real copper surface point, never its empty logical centre. */
  projectJ5Pin(pinId:string,face:J5ContactFace):{x:number;y:number;visible:boolean}|null{
    if(face!=='top'&&face!=='bottom')return null
    const binding=this.getJ5GeometryBinding(),contact=binding&&getJ5R21Target(binding.boardId)?.contacts.find(c=>c.id===pinId)
    if(!contact||this.manifestPinPicking===false)return null
    const rect=this.canvas.getBoundingClientRect(),camera=makeCamera(this.azimuth,this.elevation,this.distance,this.target)
    if(rect.width<=0||rect.height<=0)return null
    const vp=multiply(perspective(Math.PI/3.5,rect.width/rect.height,.001,2),viewMatrix(camera)),p=contact.viewSurfaceContactPointsMm[face].map(v=>v/1000)
    const clip=(row:number)=>vp[row]*p[0]+vp[4+row]*p[1]+vp[8+row]*p[2]+vp[12+row],w=clip(3)
    if(w<=0)return {x:0,y:0,visible:false}
    const x=rect.left+(clip(0)/w+1)*rect.width/2,y=rect.top+(1-clip(1)/w)*rect.height/2,hit=this.pickJ5Contact(x,y)
    return {x,y,visible:hit?.pinId===pinId&&hit.face===face}
  }

  private sourceSurfaceRay(origin:Vec3,direction:Vec3){
    let distance=Infinity,nodeName=''
    for(const batch of this.batches)for(let i=0;i+2<batch.indices.length;i+=3){
      const p=batch.positions,[a,b,c]=[batch.indices[i]*3,batch.indices[i+1]*3,batch.indices[i+2]*3]
      const hit=rayTriangle(origin,direction,[p[a],p[a+1],p[a+2]],[p[b],p[b+1],p[b+2]],[p[c],p[c+1],p[c+2]])
      if(hit!==null&&hit<distance){distance=hit;nodeName=batch.nodeName}
    }
    return nodeName?{nodeName,pointMm:origin.map((v,a)=>(v+direction[a]*distance)*1000)}:null
  }

  projectPin(pinId: string): { x: number; y: number; visible: boolean } | null {
    if(getJ5R21Target(this.modelId)?.contacts.some(c=>c.id===pinId))return null
    const pin = this.pins.find((candidate) => candidate.id === pinId)
    if (!pin?.anchor) return null
    const { rect, matrix } = this.pinProjectionContext()
    const point = this.projectPinAnchor(pin.anchor, rect, matrix)
    return { ...point, visible: point.visible && this.bottomSurfaceVisible(pin) }
  }

  private pinProjectionContext() {
    const rect = this.canvas.getBoundingClientRect()
    const camera = makeCamera(this.azimuth, this.elevation, this.distance, this.target)
    const matrix = multiply(perspective(Math.PI / 3.5, rect.width / Math.max(1, rect.height), 0.001, 2), viewMatrix(camera))
    return { rect, matrix }
  }

  private projectPinAnchor([x, y, z]: Vec3, rect: DOMRectReadOnly, vp: number[]): { x: number; y: number; visible: boolean } {
    const clipX = vp[0] * x + vp[4] * y + vp[8] * z + vp[12]
    const clipY = vp[1] * x + vp[5] * y + vp[9] * z + vp[13]
    const clipW = vp[3] * x + vp[7] * y + vp[11] * z + vp[15]
    if (clipW <= 0) return { x: 0, y: 0, visible: false }
    const screenX = rect.left + (clipX / clipW + 1) * rect.width / 2
    const screenY = rect.top + (1 - clipY / clipW) * rect.height / 2
    return {
      x: screenX,
      y: screenY,
      visible: screenX >= rect.left && screenX <= rect.right && screenY >= rect.top && screenY <= rect.bottom,
    }
  }

  render(): void {
    if (this.disposed) return
    const gl = this.gl
    // Let the stage's paper/grid treatment show through, as in the lesson reference UI.
    gl.clearColor(0, 0, 0, 0)
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
    if (!this.batches.length) return
    const camera = makeCamera(this.azimuth, this.elevation, this.distance, this.target)
    const viewProjection = multiply(perspective(Math.PI / 3.5, this.width / Math.max(1, this.height), 0.001, 2), viewMatrix(camera))
    gl.useProgram(this.program)
    gl.uniformMatrix4fv(gl.getUniformLocation(this.program, 'uViewProjection'), false, new Float32Array(viewProjection))
    gl.uniformMatrix4fv(gl.getUniformLocation(this.program, 'uModel'), false, new Float32Array(identity))
    const at = (name: string) => gl.getUniformLocation(this.program, name)
    gl.uniformMatrix4fv(at('uLightVP'), false, new Float32Array(identity))
    gl.uniform3fv(at('uCameraPos'), camera.eye)
    const lightLength = Math.hypot(...LIGHT_DIR)
    gl.uniform3fv(at('uLightDir'), LIGHT_DIR.map((value) => value / lightLength))
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.envTexture ?? null); gl.uniform1i(at('uEnv'), 0)
    gl.uniform1f(at('uEnvReady'), this.envTexture ? 1 : 0)
    gl.uniform1i(at('uShadowMap'), 1)
    gl.uniform1f(at('uShadowOn'), 0)
    gl.uniform1f(at('uStripes'), 0)
    gl.uniform1f(at('uGlow'), 0)
    const positionLocation = gl.getAttribLocation(this.program, 'aPosition')
    const normalLocation = gl.getAttribLocation(this.program, 'aNormal')
    for (const batch of this.batches) {
      gl.bindBuffer(gl.ARRAY_BUFFER, batch.buffers[0])
      gl.enableVertexAttribArray(positionLocation)
      gl.vertexAttribPointer(positionLocation, 3, gl.FLOAT, false, 0, 0)
      gl.bindBuffer(gl.ARRAY_BUFFER, batch.buffers[1])
      gl.enableVertexAttribArray(normalLocation)
      gl.vertexAttribPointer(normalLocation, 3, gl.FLOAT, false, 0, 0)
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, batch.buffers[2])
      const isSelected = (this.featureNodes.get(this.selectedFeatureId) ?? []).includes(batch.nodeName)
      const isHovered = (this.featureNodes.get(this.hoveredFeatureId) ?? []).includes(batch.nodeName)
      const isHighlighted = this.highlightedFeatureIds.some((id) => (this.featureNodes.get(id) ?? []).includes(batch.nodeName))
      gl.uniform3fv(gl.getUniformLocation(this.program, 'uColor'), this.displayColor(batch.nodeName, batch.color))
      gl.uniform1f(at('uMetallic'), batch.metallic ?? 0)
      gl.uniform1f(at('uRoughness'), batch.roughness ?? 0.6)
      gl.uniform1f(gl.getUniformLocation(this.program, 'uEmphasis'), isSelected ? 1 : isHovered ? 0.82 : isHighlighted ? 0.52 : 0)
      gl.drawElements(gl.TRIANGLES, batch.indices.length, gl.UNSIGNED_INT, 0)
    }
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.loadEpoch++;this.j5SourceGeometry=undefined;this.j5AssetUrl=''
    const gl = this.gl
    this.clearBuffers()
    gl.deleteProgram(this.program)
    if (this.envTexture) gl.deleteTexture(this.envTexture)
  }

  private clearBuffers(): void {
    for (const batch of this.batches) for (const buffer of batch.buffers) this.gl.deleteBuffer(buffer)
    this.batches = []
  }

  private updateFitDistance(): void {
    const verticalFov = Math.PI / 3.5
    const aspect = this.width / Math.max(1, this.height)
    const horizontalFov = 2 * Math.atan(Math.tan(verticalFov / 2) * aspect)
    const limitingHalfFov = Math.min(verticalFov, horizontalFov) / 2
    this.fitDistance = Math.max(0.012, this.modelRadius / Math.sin(limitingHalfFov) * 1.12)
  }

  private displayColor(nodeName: string, sourceColor: [number, number, number]): [number, number, number] {
    const node = nodeName.toLowerCase()
    if (this.modelId === 'esp32-devkit-v1-30pin' && this.sceneId === 'assembly') {
      if (node === 'wire_gpio23') return [0.91, 0.25, 0.16]
      if (node === 'wire_gnd') return [0.11, 0.16, 0.23]
      if (node === 'breadboard_rail_red') return [0.88, 0.27, 0.2]
      if (node === 'breadboard_rail_blue') return [0.12, 0.42, 0.68]
    }
    if (this.modelId === 'raspberry-pi-pico') {
      if (node === 'pico_ref_board') return [0.035, 0.22, 0.145]
      if (node === 'pico_ref_led') return [0.9, 0.16, 0.12]
      if (node === 'pico_ref_switch') return [0.12, 0.13, 0.13]
      if (node.includes('microcontroller') || node.includes('winbond') || node.includes('richtek')) return [0.13, 0.16, 0.17]
      if (node.includes('bourns') || node.includes('murata')) return [0.55, 0.43, 0.25]
      if (node.includes('onsemi') || node.includes('diodes') || node.includes('ael')) return [0.68, 0.69, 0.63]
    }
    if (this.modelId === 'raspberry-pi-pico-2' || this.modelId === 'raspberry-pi-pico-2-h') {
      if (node === 'rpi_pico2_soldermask' || node === 'rpi_pico2h_soldermask') return [0.035, 0.22, 0.145]
      if (node === 'rpi_pico2_silkscreen' || node === 'rpi_pico2h_silkscreen') return [0.82, 0.84, 0.79]
      if (node === 'rpi_pico2_pad' || node === 'rpi_pico2h_pad') return [0.64, 0.43, 0.15]
    }
    return sourceColor
  }
}
