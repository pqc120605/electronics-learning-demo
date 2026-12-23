import type { BoardDiagramPresentation } from '../../lib/boardTopView'
import { projectTopViewPoint } from '../../lib/boardTopView'
import { useEffect, useId, useImperativeHandle, useLayoutEffect, useRef, useState, type PointerEvent, type Ref, type SVGProps } from 'react'
import {j5TopArtwork} from '../../lib/j5TopViewR21'
import {picoContrastArtwork,picoContrastSourceSha256} from '../../lib/picoReferenceContrast'
import {getJ5R21GeometryState} from '../../lib/j5GeometryR21'
import type {J5BoardGeometryBinding} from '../board/BoardScene'
import type {J5ContactFace} from '../../lib/freestyle/j5WireContactFaces'
import { boardInspectionFeatures, boardInspectionModel, prioritizePicoSourceChildrenR16, type BoardInspectionFeature } from '../../lib/boardInspection'
import { boardFeatureDisplayDescription as boardFeatureDescription, boardFeatureInspectionFace, resolveBoardInspectionPreference } from '../../lib/boardInspectionPresentation'
import { prioritizeEsp32SourceChildrenR19 } from '../../lib/esp32IndividualInspectionR19'
import {getReferenceBodiesR7} from '../../lib/boardBodyOverlayR7'
import {ReferenceBodyProjection} from '../board/ReferenceBodyProjection'
import {getReferenceBodiesR9} from '../../lib/boardBodyOverlayR9'
import {NanoTajBodyProjection} from '../board/NanoTajBodyProjection'
import {getReferenceBodyR10} from '../../lib/boardBodyOverlayR10'
import {NanoSmpBodyProjection} from '../board/NanoSmpBodyProjection'
import {XiaoQ1BodyProjection} from '../board/XiaoQ1BodyProjection'
import {getBoardBodyOverlayR15} from '../../lib/boardBodyOverlayR15'
import {PicoPassiveBodyProjection} from '../board/PicoPassiveBodyProjection'
import type { BoardFeature, BoardModelManifest } from '../board/boardSceneTypes'
import { inspectionDisplayGeometry } from '../../lib/sourcePrimitiveInspection'
import { prioritizeIndividualSourceInspection } from '../../lib/sourceBoardInspection'
import { BoardReferenceBodyProjection } from '../board/NanoEveryC190ProjectionR30'
import { nanoEveryTopArtworkR32 } from '../../lib/nanoEverySot363ReferenceR32'
import { useInspectionPointerMotion } from '../../lib/useInspectionPointerMotion'

type InspectionPoint = { clientX: number; clientY: number; currentTarget: SVGRectElement }
type BoardArtAsset = { boardId: string; assetUrl: string }
export type BoardArtInspection = BoardArtAsset & { features: BoardFeature[]; geometryUnavailable?: boolean; catalogUnavailable?: boolean; hasBottomFeatures?: boolean }
export type BoardArtTouchInspection = (target: SVGRectElement, point: DOMPointReadOnly) => void
/** Straight source-model top view. Connectors are projected separately with identical bounds. */
export type PinInspectionHandlers = Pick<SVGProps<SVGElement>, 'aria-describedby' | 'onPointerEnter' | 'onPointerMove' | 'onPointerLeave' | 'onFocus' | 'onBlur' | 'onKeyDownCapture'>

export function FreestyleBoardArt({view,x,y,width,height,seated=false,rotation=0,onInspect,touchInspectionRef,onInspectionReady,inspectionAttempt,onSelectBoard,bottomOverlay=false,j5Geometry,j5PartId,j5PinInspection,j5IndicatedKey,onStartJ5ContactDrag,onSelectJ5Contact}:{view:BoardDiagramPresentation;x:number;y:number;width:number;height:number;seated?:boolean;rotation?:number;onInspect?:(features:BoardInspectionFeature[],pinned?:boolean,targetId?:string)=>void;touchInspectionRef?:Ref<BoardArtTouchInspection>;onInspectionReady?:(inspection:BoardArtInspection)=>void;inspectionAttempt?:number;onSelectBoard?:()=>void;bottomOverlay?:boolean;j5Geometry?:J5BoardGeometryBinding;j5PartId?:string;j5PinInspection?:(key:string)=>PinInspectionHandlers;j5IndicatedKey?:string|null;onStartJ5ContactDrag?:(event:PointerEvent<SVGPathElement>,pinId:string,face:J5ContactFace,binding:J5BoardGeometryBinding)=>void;onSelectJ5Contact?:(pinId:string,face:J5ContactFace,binding:J5BoardGeometryBinding,detail?:number)=>void}) {
  const j5MaskId='j5-bores-'+useId().replace(/[^a-zA-Z0-9_-]/g,'')
  const [inspection,setInspection] = useState<BoardArtAsset & { features: BoardInspectionFeature[] }>()
  const [hovered,setHovered] = useState('')
  const focusedFeature = useRef<{ feature: BoardInspectionFeature; target: SVGRectElement; inspection?: { features: BoardInspectionFeature[]; preferredId?: string } } | undefined>(undefined)
  const lastHover = useRef<string | undefined>(undefined)
  const hoverFrame = useRef<number | null>(null)
  const queuedHover = useRef<InspectionPoint | undefined>(undefined)
  const lastMousePoint = useInspectionPointerMotion()
  const structural=(id:string)=>/(?:^|[-_])(pcb|board|soldermask|silkscreen|dielectric)(?:[-_]|$)/i.test(id)
  useEffect(()=>{
    const abort = new AbortController()
    // Source model identity can be legacy (ESP32 clone); the catalog key owns loading.
    const baseModel = view.model
    const id = view.topView?.id
    setHovered('')
    focusedFeature.current = undefined
    lastHover.current = undefined
    if (id && baseModel) {
      const asset = { boardId: id, assetUrl: baseModel.assetUrl }
      let sourceFeatures: BoardFeature[] | undefined
      let catalogUnavailable = false
      async function loadInspection(model: BoardModelManifest) {
        try {
          const { loadBoardInspectionForAsset } = await import('../../lib/boardCatalogModels')
          return await loadBoardInspectionForAsset(asset.boardId, asset.assetUrl, abort.signal, manifest => {
            sourceFeatures = manifest.features
            catalogUnavailable = manifest.sourceInspectionUnavailable === true
            onInspectionReady?.({ ...asset, features: sourceFeatures, catalogUnavailable })
          })
        } catch (reason) {
          abort.signal.throwIfAborted()
          if (sourceFeatures) throw reason
          catalogUnavailable = true
          sourceFeatures = model.features
          onInspectionReady?.({ ...asset, features: sourceFeatures, catalogUnavailable })
          const pcb = model.scenes.find(scene => scene.id === 'pcb')
          if (!pcb) throw reason
          const { loadBoardGeometry } = await import('../board/loadBoardGeometry')
          const geometry = inspectionDisplayGeometry(await loadBoardGeometry(pcb.assetUrl, abort.signal))
          const manifest = boardInspectionModel(model, geometry.nodeBounds)
          return { model: manifest, features: boardInspectionFeatures(manifest, geometry.nodeBounds) }
        }
      }
      void loadInspection(baseModel)
        .then(({ model, features }) => {
          if (abort.signal.aborted) return
          const source = { ...asset, features }
          setInspection(source)
          onInspectionReady?.({ ...source, catalogUnavailable: catalogUnavailable || model.sourceInspectionUnavailable === true,
            hasBottomFeatures: features.some(feature => feature.boxesMm.length > 0 && boardFeatureInspectionFace(feature) === 'bottom') })
        }).catch(() => {
          if (!abort.signal.aborted && sourceFeatures) onInspectionReady?.({ ...asset, features: sourceFeatures, catalogUnavailable, geometryUnavailable: true })
        })
    }
    return () => { abort.abort(); cancelHover() }
  },[view.id,view.model?.assetUrl,view.topView?.id,view.topView?.assetSha256,onInspectionReady,inspectionAttempt])
  useLayoutEffect(() => { cancelHover(); lastHover.current = undefined }, [x, y, width, height, rotation, bottomOverlay])
  useLayoutEffect(() => { setHovered(''); focusedFeature.current = undefined }, [bottomOverlay])
  const cx = x + width / 2, cy = y + height / 2
  const sideways = rotation % 180 !== 0
  const sourceWidth = sideways ? height : width, sourceHeight = sideways ? width : height
  const angle = (360 - rotation) % 360
  const features = inspection && inspection.assetUrl === view.model?.assetUrl && inspection.boardId === view.topView?.id ? inspection.features : []
  const nanoEveryTopR32 = view.topView && nanoEveryTopArtworkR32(view.topView.id, features)
  const nanoBodies=view.topView?getReferenceBodiesR9(view.topView.id):[]
  const diode=view.topView?getReferenceBodyR10(view.topView.id):undefined
  const frame={x:cx-sourceWidth/2,y:cy-sourceHeight/2,width:sourceWidth,height:sourceHeight}
  const j5=view.topView&&view.model?j5TopArtwork(view.topView,view.model.assetUrl,frame):undefined
  const j5State=j5Geometry&&getJ5R21GeometryState(j5Geometry.geometry)
  const j5Interactive=Boolean(j5&&onSelectJ5Contact&&j5Geometry?.assetUrl===view.model?.assetUrl&&j5Geometry?.boardId===view.topView?.id&&j5State?.boardId===view.topView?.id&&j5State?.state==='ready')
  const hasNanoProjection = (feature: BoardFeature) => feature.id === diode?.featureId || nanoBodies.some(body => body.featureId === feature.id)
  const boxes=prioritizeIndividualSourceInspection(features.filter(feature=>feature.boxesMm.length)).filter(feature=>{
    const onBottom = boardFeatureInspectionFace(feature) === 'bottom' || hasNanoProjection(feature)
    return Boolean(bottomOverlay) === onBottom
  }).flatMap(feature=>feature.boxesMm.map(box=>{
    if(!view.topView)return []
    const edgeRounding = feature.topReference?.allowImageEdgeRounding ? view.topView : undefined
    const a = projectTopViewPoint(view.topView.boundsMm, frame, box.min, edgeRounding)
    const b = projectTopViewPoint(view.topView.boundsMm, frame, box.max, edgeRounding)
    return a&&b?[{feature,x:Math.min(a.x,b.x),y:Math.min(a.y,b.y),width:Math.max(2,Math.abs(b.x-a.x)),height:Math.max(2,Math.abs(b.y-a.y))}]:[]
  }).flat()).sort((a,b)=>b.width*b.height-a.width*a.height)
  const inspectPoint = (point: DOMPointReadOnly, pinned = false, targetId?: string) => {
    const matches=boxes.filter(box=>point.x>=box.x&&point.x<=box.x+box.width&&point.y>=box.y&&point.y<=box.y+box.height).map(box=>box.feature)
    const unique=matches.filter((feature,index)=>matches.findIndex(other=>other.id===feature.id)===index)
    const parts=unique.filter(feature=>!structural(feature.id))
    // A broad pad/header box can span the whole PCB. Keep the actual SVG layer
    // hit and its alternatives, but don't crowd a component hit with PCB layers.
    const hitLayer = targetId && structural(targetId) && unique.some(feature => feature.id === targetId)
    const regions = hitLayer || !parts.length ? unique : parts
    const candidates = prioritizeIndividualSourceInspection(prioritizeEsp32SourceChildrenR19(prioritizePicoSourceChildrenR16(regions)))
    const { preferredId, signature } = resolveBoardInspectionPreference(candidates, targetId)
    if (pinned && focusedFeature.current && focusedFeature.current.feature.id === targetId) {
      focusedFeature.current.inspection = { features: candidates, preferredId }
    }
    if (!pinned && lastHover.current === signature) return
    lastHover.current = signature
    onInspect?.(candidates, pinned, preferredId)
  }

  const inspectAt = (event: InspectionPoint, pinned = false) => {
    const matrix = event.currentTarget.getScreenCTM()
    if (matrix) inspectPoint(new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse()), pinned, event.currentTarget.getAttribute('data-board-feature-2d') ?? undefined)
  }

  useImperativeHandle(touchInspectionRef, () => (target, point) => {
    target.focus({ preventScroll: true })
    cancelHover()
    setHovered(target.getAttribute('data-board-feature-2d') ?? '')
    inspectPoint(point, true, target.getAttribute('data-board-feature-2d') ?? undefined)
  })

  function cancelHover() {
    if (hoverFrame.current !== null) cancelAnimationFrame(hoverFrame.current)
    hoverFrame.current = null
    queuedHover.current = undefined
  }

  function scheduleHover(event: PointerEvent<SVGRectElement>) {
    queuedHover.current = { clientX: event.clientX, clientY: event.clientY, currentTarget: event.currentTarget }
    if (hoverFrame.current !== null) return
    hoverFrame.current = requestAnimationFrame(() => {
      hoverFrame.current = null
      const point = queuedHover.current
      queuedHover.current = undefined
      if (point?.currentTarget.isConnected) inspectAt(point)
    })
  }
  return <g data-board-art={view.id} aria-label={`${view.name} · ${view.revision}`}>
    <title>{`${view.name} · ${bottomOverlay?'lớp mặt dưới trên cùng tọa độ nguồn':'nhìn thẳng từ trên'} · ${view.revision}`}</title>
    {j5&&<defs><mask id={j5MaskId} maskUnits="userSpaceOnUse" x={frame.x} y={frame.y} width={frame.width} height={frame.height} style={{maskType:'luminance'}}><rect {...frame} fill="white"/>{j5.contacts.map(c=><path key={c.pinId} d={c.borePath} fill="black"/>)}</mask></defs>}
    <g transform={angle?`rotate(${angle} ${cx} ${cy})`:undefined}>
      <g mask={j5?`url(#${j5MaskId})`:undefined} data-j5-bore-mask={j5?j5MaskId:undefined}>
        {view.topView&&!bottomOverlay&&<image className="diagram-board-body-control" role="button" tabIndex={0} aria-label={`Thông tin ${view.name}`} onClick={onSelectBoard} onKeyDown={event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();onSelectBoard?.()}}} href={view.topView.assetSha256 === picoContrastSourceSha256 ? picoContrastArtwork : view.topView.image} {...frame} preserveAspectRatio="none"/>}
        {!bottomOverlay && nanoEveryTopR32 && <image href={nanoEveryTopR32} {...frame} preserveAspectRatio="none" pointerEvents="none"/>}
        {bottomOverlay&&<rect {...frame} fill="#eef4ed" stroke="#466a60" strokeDasharray="6 4"/>}
      </g>
    </g>
    <g transform={angle ? `rotate(${angle} ${cx} ${cy})` : undefined} mask={j5?`url(#${j5MaskId})`:undefined}>
      {!bottomOverlay&&view.topView&&getReferenceBodiesR7(view.topView.id).map(body=><ReferenceBodyProjection key={body.featureId} top={view.topView!} body={body} frame={frame}/>)}
      {!bottomOverlay && view.topView && features.some(feature => feature.id === 'cad-q1' && feature.boxesMm.length > 0)
        && <XiaoQ1BodyProjection top={view.topView} frame={frame}/>}
      {!bottomOverlay&&view.topView&&getBoardBodyOverlayR15(view.topView.id)?.parts.map(body=><PicoPassiveBodyProjection key={body.featureId} top={view.topView!} body={body} frame={frame}/>)}
      {bottomOverlay&&view.topView&&nanoBodies.map(body=><NanoTajBodyProjection key={body.featureId} top={view.topView!} body={body} frame={frame} mirror={false}/>)}
      {bottomOverlay&&view.topView&&diode&&<NanoSmpBodyProjection top={view.topView} frame={frame} mirror={false}/>}
      {!bottomOverlay && view.topView && features.map(feature => feature.topReference && feature.boxesMm.length > 0 && <BoardReferenceBodyProjection
        key={feature.id} artwork={feature.topReference} project={point => projectTopViewPoint(view.topView!.boundsMm, frame, point,
          feature.topReference?.allowImageEdgeRounding ? view.topView : undefined)}/>)}
      {boxes.map((box,index)=>{
      const feature=box.feature
      const active = hovered === feature.id || focusedFeature.current?.feature.id === feature.id
      const showOutline = bottomOverlay && !hasNanoProjection(feature)
      return <rect key={feature.id+':'+index} data-board-feature-2d={feature.id} x={box.x} y={box.y} width={box.width} height={box.height}
        fill={active?'#087f9b22':showOutline?'#466a6022':'transparent'} stroke={active?'#087f9b':showOutline?'#466a60':'none'} role="button" tabIndex={0} aria-label={`Xem ${feature.name}`}
        onPointerMove={event => {
          if (event.pointerType === 'touch' || event.buttons || !lastMousePoint.current?.moved) return
          if (structural(feature.id) && focusedFeature.current && !structural(focusedFeature.current.feature.id)) return
          // Layout/scroll can enter or leave a region under a stationary cursor.
          // Only actual motion expresses a new hover-inspection intent.
          setHovered(feature.id)
          scheduleHover(event)
        }} onPointerLeave={event => {
          cancelHover()
          lastHover.current = undefined
          setHovered('')
          const focused = focusedFeature.current
          if (event.relatedTarget instanceof Element && event.relatedTarget.closest('[data-board-feature-info]')) return
          if (event.pointerType !== 'touch' && lastMousePoint.current?.x === event.clientX && lastMousePoint.current.y === event.clientY) return
          const active = focused && focused.target.ownerDocument.activeElement === focused.target
          onInspect?.(active ? focused.inspection?.features ?? [focused.feature] : [], undefined, active ? focused.inspection?.preferredId : undefined)
        }} onFocus={event => {
          cancelHover()
          lastHover.current = undefined
          focusedFeature.current = { feature, target: event.currentTarget }
          setHovered(feature.id)
          onInspect?.([feature])
        }} onBlur={event => {
          if (focusedFeature.current?.target === event.currentTarget) focusedFeature.current = undefined
          setHovered('')
          if (!(event.relatedTarget instanceof Element && event.relatedTarget.closest('[data-board-feature-info]'))) onInspect?.([])
        }} onClick={event=>{event.stopPropagation();cancelHover();setHovered(feature.id);inspectAt(event,true)}} onKeyDown={event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();event.stopPropagation();cancelHover();onInspect?.([feature],true)}}}><title>{boardFeatureDescription(feature)}</title></rect>
    })}</g>
    <g transform={angle?`rotate(${angle} ${cx} ${cy})`:undefined}>
      {j5?.contacts.map(c => {
        const key = j5Interactive && j5PartId ? j5PartId + ':' + c.pinId : undefined
        return <path key={c.pinId} data-j5-copper={c.pinId} data-j5-face={bottomOverlay?'bottom':'top'}
          data-circuit-endpoint={key} {...(key ? j5PinInspection?.(key) : undefined)}
          style={j5Interactive?{touchAction:'none',cursor:'crosshair'}:undefined} d={c.path} fill={key && key === j5IndicatedKey ? '#ffb83e' : '#c28c38'} fillRule="evenodd" stroke="none" pointerEvents={j5Interactive?'visiblePainted':'none'} role={j5Interactive?'button':undefined} tabIndex={j5Interactive?0:undefined}
          aria-label={`J5.${c.pad} · ${c.net} · ${bottomOverlay?'Mặt dưới':'Mặt trên'}`}
          onPointerDown={event=>{if(j5Interactive&&onStartJ5ContactDrag){event.stopPropagation();onStartJ5ContactDrag(event,c.pinId,bottomOverlay?'bottom':'top',j5Geometry!)}}}
          onClick={event=>{if(j5Interactive){event.stopPropagation();onSelectJ5Contact?.(c.pinId,bottomOverlay?'bottom':'top',j5Geometry!,event.detail)}}}
          onKeyDown={event=>{if(j5Interactive&&(event.key==='Enter'||event.key===' ')){event.preventDefault();onSelectJ5Contact?.(c.pinId,bottomOverlay?'bottom':'top',j5Geometry!)}}}>
          <title>{`J5.${c.pad} · ${c.net} · Tiếp điểm hàn thụ động; chưa mô phỏng nguồn nội bộ.`}</title>
        </path>
      })}
    </g>
    {!view.topView&&<text className="diagram-board-body-control" role="button" tabIndex={0} aria-label={`Thông tin ${view.name}`} onClick={onSelectBoard} onKeyDown={event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();onSelectBoard?.()}}} x={x} y={y+30} style={{fill:'#203b43',fontSize:13}}>Chưa có hình top-down đủ nguồn cho board này</text>}
    {!seated && <text x={x} y={y+height+22} onClick={onSelectBoard} style={{fill:'#203b43',fontSize:14,fontWeight:700,cursor:'pointer',textDecoration:'underline'}}>{view.name}</text>}
  </g>
}
