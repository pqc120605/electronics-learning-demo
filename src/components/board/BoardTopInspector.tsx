import { useEffect, useId, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { BoardReferenceBodyProjection } from './NanoEveryC190ProjectionR30'
import { sourceInspectionBasePath } from '../../lib/sourcePrimitiveInspection'
import { prioritizeIndividualSourceInspection } from '../../lib/sourceBoardInspection'
import { nanoEveryTopArtworkR32 } from '../../lib/nanoEverySot363ReferenceR32'
import { boardFeatureInspectionFace } from '../../lib/boardInspectionPresentation'
import { projectTopViewPoint, type BoardTopView } from '../../lib/boardTopView'
import type { BoardComponents, BoardPad } from '../../types/boardComponents'
import type { BoardFeature, BoardPin, BoardPinoutEvidence } from './boardSceneTypes'
import { boardFeatureById, boardFeatureForReference, loadBoardInspection, projectInspectionBox2D, type BoardInspectionFeature } from '../../lib/boardInspection'
import { requestGuideOpen } from '../guide/GuideContext'
import './BoardTopInspector.css'
import {getReferenceBodiesR7,boardBodyOverlayR7Manufacturer} from '../../lib/boardBodyOverlayR7'
import {ReferenceBodyProjection} from './ReferenceBodyProjection'
import {getReferenceBodiesR9,boardBodyOverlayR9} from '../../lib/boardBodyOverlayR9'
import {NanoTajBodyProjection} from './NanoTajBodyProjection'
import {getReferenceBodyR10} from '../../lib/boardBodyOverlayR10'
import {NanoSmpBodyProjection} from './NanoSmpBodyProjection'
import {XiaoQ1BodyProjection} from './XiaoQ1BodyProjection'
import {getBoardBodyOverlayR15} from '../../lib/boardBodyOverlayR15'
import {PicoPassiveBodyProjection} from './PicoPassiveBodyProjection'
import {BoardCadPadTable,BoardSourceCaveatR22} from './BoardCadPadTable'
import {isJ5R21Pin,j5R21Revision} from '../../lib/j5MeasurementContactsR21'
import {getJ5R21GeometryRequest} from '../../lib/j5GeometryR21'
import {getNanoEveryR26GeometryRequest} from '../../lib/nanoEveryGeometryR26'
import {nanoEveryR26Contacts} from '../../lib/nanoEveryUsbTestpointsR26'
import {useNanoEveryR26Geometry} from './NanoEveryContactProjectionR26'
import {j5TopArtwork} from '../../lib/j5TopViewR21'
import {useJ5GeometryR21} from '../freestyle/useJ5GeometryR21'

const datasets = import.meta.glob<{ default: BoardComponents }>('../../data/board-components/*.json')
const settingsKey = 'mach-mo:board-top-layers:v1'
const defaultLayers = { parts: true, pins: true, labels: false, back: false }
const layers = [
  ['parts', 'Linh kiện'], ['pins', 'Chân'], ['labels', 'Nhãn chân'], ['back', 'Mặt sau'],
] as const
const electricalNames: Record<BoardPad['electricalType'],string> = {
  input:'Đầu vào', output:'Đầu ra', bidirectional:'Hai chiều', tri_state:'Ba trạng thái', passive:'Thụ động',
  power_in:'Vào nguồn', power_out:'Ra nguồn', open_collector:'Collector hở', open_emitter:'Emitter hở', no_connect:'Không nối', unspecified:'Chưa xác định',
}

const padName = (pin: BoardPin) => pin.headerReference && pin.padNumber
  ? `${pin.label}, ${pin.headerReference} chân ${pin.padNumber}`
  : pin.label

function readLayers() {
  try {
    const saved = JSON.parse(localStorage.getItem(settingsKey) ?? '{}')
    return {
      parts: typeof saved.parts === 'boolean' ? saved.parts : defaultLayers.parts,
      pins: typeof saved.pins === 'boolean' ? saved.pins : defaultLayers.pins,
      labels: typeof saved.labels === 'boolean' ? saved.labels : defaultLayers.labels,
      back: typeof saved.back === 'boolean' ? saved.back : defaultLayers.back,
    }
  } catch { return defaultLayers }
}

type Props = {
  top: BoardTopView
  assetUrl?: string
  inspectionFeatures?: BoardInspectionFeature[]
  pins: BoardPin[]
  selectedPinId: string
  evidence?: BoardPinoutEvidence
  featureRef?: string
  onSelectPin: (pinId: string) => void
  onSelectComponent: (ref: string) => void
}

export default function BoardTopInspector({ top, assetUrl, inspectionFeatures, pins, selectedPinId, evidence, featureRef, onSelectPin, onSelectComponent }: Props) {
  const identity = `${top.id}:${top.revision}:${top.asset}:${top.assetSha256}`
  const maskId='catalog-j5-'+useId().replace(/[^a-zA-Z0-9_-]/g,'')
  const hasJ5=pins.some(pin=>isJ5R21Pin(top.id,pin.id))
  const j5Request=(()=>{try{return assetUrl?getJ5R21GeometryRequest(assetUrl):undefined}catch{return undefined}})()
  const j5Live=useJ5GeometryR21(hasJ5&&j5Request?.boardId===top.id&&assetUrl?{partId:'catalog-board',boardId:top.id,assetUrl,view:'breadboard',identity}:undefined)
  const j5=j5Live.state==='ready'&&j5Live.binding&&assetUrl?j5TopArtwork(top,assetUrl,{x:0,y:0,width:top.width,height:top.height}):undefined
  const nanoRequest=assetUrl&&getNanoEveryR26GeometryRequest(assetUrl)
  const nanoActive=Boolean(nanoRequest&&nanoRequest.boardId===top.id&&nanoRequest.baseAssetSha256===top.assetSha256)
  const nanoGeometry=useNanoEveryR26Geometry(nanoActive?assetUrl:undefined,identity)
  const nanoContact=(id:string)=>nanoActive?nanoEveryR26Contacts.find(contact=>contact.pinId===id):undefined
  const nanoRadii=(diameter:number)=>({
    rx:diameter/2*top.width/(top.boundsMm.maxX-top.boundsMm.minX),
    ry:diameter/2*top.height/(top.boundsMm.maxZ-top.boundsMm.minZ),
  })
  const [loaded, setLoaded] = useState<{ identity: string; data?: BoardComponents; partFeatures?: BoardFeature[]; sourceBodies?: BoardInspectionFeature[]; features?: BoardInspectionFeature[]; loading: boolean; failed?: boolean }>({ identity: '', loading: true })
  // Identity gating also hides old markers during the render before the effect runs.
  const boardData = loaded.identity === identity ? loaded.data : undefined
  const features = loaded.identity === identity ? loaded.features ?? [] : []
  const nanoEveryTopR32 = nanoEveryTopArtworkR32(top.id, features)
  const loading = loaded.identity !== identity || loaded.loading
  const [selectedFeature, setSelectedFeature] = useState('')
  const [hoveredFeature, setHoveredFeature] = useState('')
  const [hoveredPart, setHoveredPart] = useState('')
  const [visible, setVisible] = useState(readLayers)
  const selectedBottomPin = pins.find(pin => pin.id === selectedPinId && pin.surfaceSide === 'bottom')?.id
  useEffect(() => {
    if (selectedBottomPin) setVisible(value => value.back ? value : { ...value, back: true })
  }, [selectedBottomPin])
  const [zoom, setZoom] = useState(1)
  const [nearby, setNearby] = useState<BoardPin[]>([])
  const [nearbyFeatures, setNearbyFeatures] = useState<BoardInspectionFeature[]>([])
  const [focusedPin, setFocusedPin] = useState('')
  const [hoveredPin,setHoveredPin]=useState('')
  const [typeFilter, setTypeFilter] = useState<BoardPad['electricalType'] | ''>('')
  const viewport = useRef<HTMLDivElement>(null)
  const hasBack = Boolean(j5 || boardData || pins.some(pin => pin.surfaceSide === 'bottom')
    || features.some(feature => feature.boxesMm.length && boardFeatureInspectionFace(feature) === 'bottom'))
  const showBack = visible.back && hasBack

  useEffect(() => {
    const controller = new AbortController()
    setLoaded({ identity, loading: true })
    setSelectedFeature(''); setHoveredFeature(''); setHoveredPart(''); setNearby([]); setNearbyFeatures([]); setFocusedPin(''); setTypeFilter('')
    setHoveredPin('')
    void (async () => {
      const load = datasets[`../../data/board-components/${top.id}.json`]
      const data = await load?.().then(module => module.default).catch(() => undefined)
      if (controller.signal.aborted) return
      if (data?.boardId === top.id && data.modelSha256 === top.assetSha256) {
        setLoaded({ identity, data, loading: false })
        // Pico has exact footprint data as well as source-matched body identities.
        // Keep the CAD pad table. R16 C1/C2 body targets use their individually
        // verified source mesh bounds, never the combined group envelope.
        if (top.id === 'raspberry-pi-pico' || top.id === 'esp32-devkit') {
          const { loadBoardCatalogModel } = await import('../../lib/boardCatalogModels')
          const model = await loadBoardCatalogModel(top.id)
          if (!controller.signal.aborted && model?.assetVersion === top.assetSha256.slice(0,12)
            && model.assetUrl.split(/[?#]/,1)[0] === top.asset.split(/[?#]/,1)[0]) {
            const partFeatures=top.id==='esp32-devkit'?model.features:model.features.filter(feature=>feature.designator && feature.roleEvidence==='source-backed')
            setLoaded({identity,data,partFeatures,loading:false})
            if(top.id==='esp32-devkit')return
            const inspection=await loadBoardInspection(top.id,controller.signal)
            if(!controller.signal.aborted)setLoaded({identity,data,partFeatures:model.features.filter(feature=>feature.designator&&feature.roleEvidence==='source-backed'),
              sourceBodies:inspection.features.filter(f=>f.id==='pico-r3-source-c1'||f.id==='pico-r3-source-c2'),loading:false})
          }
        }
        return
      }
      if (inspectionFeatures) {
        setLoaded({ identity, features: inspectionFeatures, loading: false })
        return
      }
      const fallback = await loadBoardInspection(top.id, controller.signal)
      if (sourceInspectionBasePath(fallback.model.assetUrl) !== top.asset.split(/[?#]/, 1)[0]) throw new Error('Model không khớp hình chiếu.')
      if (!controller.signal.aborted) setLoaded({ identity, features: fallback.features, loading: false })
    })().catch(() => { if (!controller.signal.aborted) setLoaded(current=>current.identity===identity
      ? {...current,loading:false,failed:true} : {identity,loading:false,failed:true}) })
    return () => controller.abort()
  }, [identity, top.id, top.asset, top.assetSha256, inspectionFeatures])

  const setLayer = (layer: keyof typeof defaultLayers) => {
    const next = { ...visible, [layer]: !visible[layer] }
    setVisible(next)
    setHoveredFeature('')
    setNearby([])
    setNearbyFeatures([])
    try { localStorage.setItem(settingsKey, JSON.stringify(next)) } catch { /* Settings are optional. */ }
  }
  const bounds = { x: 0, y: 0, width: top.width, height: top.height }
  const project = (point: readonly number[], allowImageEdgeRounding?: true) => {
    const projected = projectTopViewPoint(top.boundsMm, bounds, point, allowImageEdgeRounding ? top : undefined)
    return projected && { x: showBack ? top.width - projected.x : projected.x, y: projected.y }
  }
  const projectPcb = (x: number, y: number) => boardData
    && project([x + boardData.modelOffsetMm.x, 0, y + boardData.modelOffsetMm.z])
  const padPoints = [...pins].sort((a, b) => a.position - b.position).flatMap(pin => {
    // A generic circular marker/proximity pick would fill the J5 drill void.
    if(isJ5R21Pin(top.id,pin.id))return []
    if(nanoContact(pin.id)&&!nanoGeometry.geometry)return []
    if(pin.surfaceSide==='bottom'&&!showBack)return []
    if(pin.id.startsWith('aux-r8-')&&pin.surfaceSide==='top'&&showBack)return []
    const point = pin.anchor && project(pin.anchor.map(value => value * 1000))
    return point ? [{ pin, ...point }] : []
  })
  // Keyboard order is independent from drawn marker centres and proximity hits.
  // Only current verified J5 geometry adds the two source contact IDs.
  const keyboardPinIds=[...padPoints.map(({pin})=>pin.id),...(j5?.contacts.map(c=>c.pinId)??[])]
  const parts = boardData?.components.filter(item => item.side === (showBack ? 'back' : 'front')) ?? []
  const referenceBodies=getReferenceBodiesR7(top.id).filter(body=>!showBack&&body.originalAssetSha256===top.assetSha256)
  const nanoBodies=getReferenceBodiesR9(top.id).filter(body=>showBack&&body.originalAssetSha256===top.assetSha256)
  const diode=showBack&&top.assetSha256===getReferenceBodyR10(top.id)?.baseSha256?getReferenceBodyR10(top.id):undefined
  const picoPassives=!showBack?getBoardBodyOverlayR15(top.id)?.parts??[]:[]
  const availableLayers = layers.filter(([id]) => id === 'pins' || id === 'labels' ? padPoints.length > 0||Boolean(j5) : id === 'back' ? hasBack : Boolean(boardData || features.length))
  const selected = pins.find(pin => pin.id === (hoveredPin||selectedPinId))
  const selectedPad = selected && boardData?.components.find(part => part.ref === selected.headerReference)
    ?.pads.find(pad => pad.pinId === selected.id)
  const padFunctions = new Map(pins.map(pin => [pin.id, pin.functions.join(' · ')]))
  const inspected = parts.find(item => item.ref === (hoveredPart || featureRef))
  const sourceGroups = loaded.identity===identity && top.id==='esp32-devkit'
    ? loaded.partFeatures?.filter(f=>['pin-headers','board-passives','boot-reset-control'].includes(f.id))??[]
    : loaded.identity===identity && top.id==='raspberry-pi-pico'
    && loaded.partFeatures?.some(f=>f.id==='pico-r3-source-c1') && loaded.partFeatures.some(f=>f.id==='pico-r3-source-c2')
    ? loaded.partFeatures.filter(f=>f.id==='component-pico-murata') : []
  const inspectedGroup = !hoveredPart ? sourceGroups.find(f=>f.id===featureRef||f.designator===featureRef) : undefined
  const inspectedSourceRole = loaded.identity===identity && inspected
    ? boardFeatureForReference(loaded.partFeatures??[],inspected.ref) : undefined
  const inspectedReference=referenceBodies.find(body=>body.reference===inspected?.ref)
  const inspectedNano=nanoBodies.find(body=>body.reference===inspected?.ref)
  const inspectedFeature = boardFeatureById(features, hoveredFeature || selectedFeature)
    ?? boardFeatureById(features, featureRef) ?? features.find(item => item.designator === featureRef)
  const showSelectedPin = selected && (Boolean(hoveredPin)||!hoveredPart && !hoveredFeature && !selectedFeature)
  const featureBoxes = prioritizeIndividualSourceInspection(features.filter(feature=>feature.boxesMm.length))
    .filter(feature => (boardFeatureInspectionFace(feature) === 'bottom') === showBack
      && feature.id !== getReferenceBodyR10(top.id)?.featureId && !getReferenceBodiesR9(top.id).some(body=>body.featureId===feature.id))
    .flatMap(feature => feature.boxesMm.map(box => ({ feature, box })))
    .sort((left, right) => (right.box.max[0] - right.box.min[0]) * (right.box.max[2] - right.box.min[2])
      - (left.box.max[0] - left.box.min[0]) * (left.box.max[2] - left.box.min[2]))
  const chooseFeature = (feature: BoardInspectionFeature) => {
    setSelectedFeature(feature.id); setHoveredPart(''); setHoveredFeature(''); setFocusedPin(''); setNearby([]); setNearbyFeatures([])
    onSelectComponent(feature.designator ?? feature.id)
  }
  const choosePart = (ref: string) => { setTypeFilter(''); setHoveredPart(''); setHoveredFeature(''); setSelectedFeature(''); onSelectComponent(ref) }
  const markPin = (id: string) => {
    setHoveredPin('')
    setSelectedFeature(''); setHoveredFeature(''); setHoveredPart('')
    setFocusedPin(id)
    setNearby([]); setNearbyFeatures([])
    onSelectPin(id)
  }
  const keyPin = (event: KeyboardEvent<SVGSVGElement>) => {
    if (event.key === 'Escape') { markPin(''); return }
    if (!visible.pins || !keyboardPinIds.length) return
    const index = keyboardPinIds.indexOf(focusedPin || selectedPinId)
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      markPin(keyboardPinIds[Math.max(0, index)])
    }
    const step = ['ArrowUp', 'ArrowLeft'].includes(event.key) ? -1 : ['ArrowDown', 'ArrowRight'].includes(event.key) ? 1 : 0
    if (step) {
      event.preventDefault()
      setFocusedPin(keyboardPinIds[index < 0 ? 0 : (index + step + keyboardPinIds.length) % keyboardPinIds.length])
    }
  }
  const tapPad = (event: PointerEvent<SVGSVGElement>) => {
    if (event.button !== 0) return
    // The source PCB inspection box spans the drilled area. A real open J5
    // bore must not fall through to that rectangular component hit target.
    const matrix=j5&&event.currentTarget.getScreenCTM()
    if(j5&&matrix){
      const point=new DOMPoint(event.clientX,event.clientY).matrixTransform(matrix.inverse())
      const x=showBack?top.width-point.x:point.x
      if(j5.contacts.some(c=>((x-c.centre.x)/c.bore.rx)**2+((point.y-c.centre.y)/c.bore.ry)**2<=1))return
    }
    const rect = event.currentTarget.getBoundingClientRect()
    const exactPad=visible.pins&&event.target instanceof Element?event.target.closest('[data-nanoevery-catalog-pad]')?.getAttribute('data-nanoevery-catalog-pad'):null
    if(exactPad){markPin(exactPad);return}
    const candidates = (visible.pins ? padPoints : []).filter(({pin})=>!nanoContact(pin.id)).map(({ pin, x, y }) => ({
      pin, distance: Math.hypot(event.clientX - rect.left - x * rect.width / top.width, event.clientY - rect.top - y * rect.height / top.height),
    })).filter(({ distance }) => distance <= 12).sort((a, b) => a.distance - b.distance)
    if (candidates.length === 1 || candidates[0]?.distance <= 4) markPin(candidates[0].pin.id)
    else {
      setNearby(candidates.map(({ pin }) => pin))
      setNearbyFeatures([])
      if (!candidates.length && event.target instanceof Element) {
        const ref = event.target.closest('[data-board-part-ref]')?.getAttribute('data-board-part-ref')
        if (ref) choosePart(ref)
        else if (visible.parts && features.length) {
          const x = (event.clientX - rect.left) * top.width / rect.width
          const y = (event.clientY - rect.top) * top.height / rect.height
          const matches = features.filter(feature => feature.boxesMm.some(box => {
            const a = project([box.min[0], 0, box.min[2]], feature.topReference?.allowImageEdgeRounding)
            const b = project([box.max[0], 0, box.max[2]], feature.topReference?.allowImageEdgeRounding)
            return a && b && x >= Math.min(a.x, b.x) && x <= Math.max(a.x, b.x)
              && y >= Math.min(a.y, b.y) && y <= Math.max(a.y, b.y)
          }))
          const parts = matches.filter(feature => !/(?:^|[-_])(pcb|board|soldermask|silkscreen|dielectric)(?:[-_]|$)/i.test(feature.id))
          const choices = parts.length ? parts : matches
          if (choices.length === 1) chooseFeature(choices[0])
          else setNearbyFeatures(choices)
        }
      }
    }
  }
  const changeZoom = (next: number) => {
    setZoom(Math.min(4, Math.max(1, next)))
    setHoveredFeature('')
    setNearby([])
    setNearbyFeatures([])
  }
  return <section className="top-board" aria-label="Mặt board 2D" data-j5-catalog-geometry={hasJ5?(j5?'ready':j5Live.state==='loading'?'loading':'unavailable'):undefined} onPointerLeave={()=>setHoveredFeature('')} onBlur={event=>{if(!event.currentTarget.contains(event.relatedTarget))setHoveredFeature('')}}>
    {hasJ5&&!j5&&<p role="status">{j5Live.state==='loading'?'Đang xác minh hình học J5 R21…':'J5 chưa sẵn sàng trên hình; thông tin chân vẫn tra cứu được trong danh sách.'}{j5Live.state==='unavailable'&&<button type="button" onClick={j5Live.retry}>Thử tải lại hình học J5</button>}</p>}
    {nanoGeometry.state==='unavailable'&&<p role="status">Chưa tải được lớp đồng mặt dưới. <button type="button" onClick={nanoGeometry.retry}>Thử tải lại pad Nano Every</button></p>}
    <div className="top-board-tools">
      {availableLayers.length > 0 && <div role="group" aria-label="Lớp hiển thị">{availableLayers.map(([id, label]) =>
        <button type="button" key={id} aria-pressed={visible[id]} onClick={() => setLayer(id)}>{label}</button>
      )}</div>}
      <div role="group" aria-label="Thu phóng mặt board">
        <button type="button" aria-label="Thu nhỏ mặt board" disabled={zoom === 1} onClick={() => changeZoom(zoom - 0.5)}>−</button>
        <button type="button" aria-label="Phóng to mặt board" disabled={zoom === 4} onClick={() => changeZoom(zoom + 0.5)}>+</button>
        <button type="button" onClick={() => { changeZoom(1); viewport.current?.scrollTo(0, 0) }}>Vừa khung</button>
      </div>
    </div>
    {showBack&&<p role="note">Mặt dưới · lớp tiếp điểm theo tọa độ CAD, không phải ảnh chụp mặt dưới. Chưa kiểm chứng board thật.</p>}
    <div className="top-board-layout">
      <div className="top-board-display">
        <div className="top-board-viewport" ref={viewport}>
          <svg width={top.width} height={top.height} viewBox={`0 0 ${top.width} ${top.height}`}
            style={{ width: `${zoom * 100}%` }} role="img" aria-label={padPoints.length ? 'Vị trí pad trên board' : 'Hình chiếu mặt board'}
            tabIndex={padPoints.length ? 0 : undefined} onKeyDown={padPoints.length ? keyPin : undefined} onPointerUp={tapPad}>
            {j5&&<defs><mask id={maskId} maskUnits="userSpaceOnUse" x="0" y="0" width={top.width} height={top.height} style={{maskType:'luminance'}}><rect width={top.width} height={top.height} fill="white"/>{j5.contacts.map(c=><path key={c.pinId} d={c.borePath} fill="black"/>)}</mask></defs>}
            <g transform={showBack?`translate(${top.width} 0) scale(-1 1)`:undefined} mask={j5?`url(#${maskId})`:undefined}>
              {!showBack?<image href={top.image} width={top.width} height={top.height}/>:j5||nanoActive?<rect width={top.width} height={top.height} fill="#eef4ed"/>:null}
              {!showBack && nanoEveryTopR32 && <image href={nanoEveryTopR32} width={top.width} height={top.height} pointerEvents="none"/>}
            </g>
            {visible.parts && [...parts].sort((a,b)=>(b.bboxMm?b.bboxMm.w*b.bboxMm.h:0)-(a.bboxMm?a.bboxMm.w*a.bboxMm.h:0)).map(part => {
              if (!part.bboxMm) return null
              const { x, y, w, h } = part.bboxMm
              const sourceBody=loaded.identity===identity?loaded.sourceBodies?.find(f=>f.designator===part.ref)?.boxesMm[0]:undefined
              if(top.id==='raspberry-pi-pico'&&['C1','C2'].includes(part.ref)&&!sourceBody)return null
              const sourceRect=sourceBody?projectInspectionBox2D(sourceBody,project):undefined
              if(sourceBody&&!sourceRect)return null
              const center = sourceRect?{x:sourceRect.x+sourceRect.width/2,y:sourceRect.y+sourceRect.height/2}:projectPcb(x, y)
              const corner = sourceRect?{x:sourceRect.x,y:sourceRect.y}:projectPcb(x - w / 2, y - h / 2)
              const firstPad = part.pin1 && projectPcb(part.pin1.xMm, part.pin1.yMm)
              if (!center || !corner) return null
              return <g key={part.ref} data-board-part-ref={part.ref} role="button" tabIndex={0} aria-label={`${part.ref} · ${part.value || part.footprint}`}
                onPointerEnter={() => { setHoveredFeature(''); setHoveredPart(part.ref) }} onPointerLeave={() => setHoveredPart('')}
                onFocus={() => { setHoveredFeature(''); setHoveredPart(part.ref) }} onBlur={() => setHoveredPart('')}
                onClick={event => { if (event.detail === 0) choosePart(part.ref) }}
                onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); event.stopPropagation(); choosePart(part.ref) } }}
                className={part.ref === featureRef || inspectedGroup?.designator?.split('/').includes(part.ref) ? 'top-board-part top-board-part-selected' : 'top-board-part'}>
                <title>{part.ref} · {part.value}</title>
                <rect x={center.x - Math.abs(center.x - corner.x)} y={corner.y} width={2 * Math.abs(center.x - corner.x)}
                  height={2 * Math.abs(center.y - corner.y)} />
                {referenceBodies.filter(body=>body.reference===part.ref).map(body=><ReferenceBodyProjection key={body.featureId} top={top} body={body}/>)}
                {nanoBodies.filter(body=>body.reference===part.ref).map(body=><NanoTajBodyProjection key={body.featureId} top={top} body={body}/>)}
                {diode?.reference===part.ref&&<NanoSmpBodyProjection top={top}/>}
                {picoPassives.filter(body=>body.reference===part.ref).map(body=><PicoPassiveBodyProjection key={body.featureId} top={top} body={body} interactiveSurface/>)}
                {firstPad && <circle cx={firstPad.x} cy={firstPad.y} r={4} />}
                <text x={center.x} y={center.y - 8}>{part.ref}</text>
              </g>
            })}
            {visible.parts && featureBoxes.map(({ feature, box }, index) => {
              const start = project([box.min[0], 0, box.min[2]], feature.topReference?.allowImageEdgeRounding)
              const end = project([box.max[0], 0, box.max[2]], feature.topReference?.allowImageEdgeRounding)
              if (!start || !end) return null
              // Keep the preview inside the inspector so users can open its pad table.
              return <g key={`${feature.id}:${box.nodeName}:${index}`} data-board-feature-id={feature.id}
                role="button" tabIndex={0} aria-label={feature.name}
                className={`top-board-part top-board-feature ${feature.id === inspectedFeature?.id ? 'top-board-part-selected' : ''}`}
                onPointerEnter={() => { setHoveredPart(''); setHoveredPin(''); setHoveredFeature(feature.id) }}
                onFocus={() => { setHoveredPart(''); setHoveredPin(''); setHoveredFeature(feature.id) }}
                onClick={event => { if (event.detail === 0) chooseFeature(feature) }}
                onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); event.stopPropagation(); chooseFeature(feature) } }}>
                <title>{feature.name}</title>
                <rect x={Math.min(start.x, end.x)} y={Math.min(start.y, end.y)} width={Math.abs(end.x - start.x)} height={Math.abs(end.y - start.y)} />
                {feature.id==='cad-q1'&&<XiaoQ1BodyProjection top={top}/>}
                {!showBack && feature.topReference && <BoardReferenceBodyProjection artwork={feature.topReference}
                  project={point => project(point, feature.topReference?.allowImageEdgeRounding)}/>}
                <text x={(start.x + end.x) / 2} y={Math.min(start.y, end.y) - 8}>{feature.designator ?? feature.name}</text>
              </g>
            })}
            {visible.pins&&j5&&<g transform={showBack?`translate(${top.width} 0) scale(-1 1)`:undefined}>{j5.contacts.map(c=><path key={c.pinId} data-j5-catalog-copper={c.pinId} data-j5-face={showBack?'bottom':'top'} d={c.path} fill={selectedPinId===c.pinId||focusedPin===c.pinId?'#f8b849':'#c28c38'} fillRule="evenodd" pointerEvents="visibleFill" role="button" tabIndex={0} aria-pressed={selectedPinId===c.pinId} aria-label={`J5.${c.pad} · ${c.net} · ${showBack?'Mặt dưới':'Mặt trên'}`} onPointerUp={event=>{event.stopPropagation();if(event.button===0)markPin(c.pinId)}} onPointerEnter={()=>setHoveredPin(c.pinId)} onPointerLeave={()=>setHoveredPin('')} onFocus={()=>{setFocusedPin(c.pinId);setHoveredPin(c.pinId)}} onBlur={()=>setHoveredPin('')} onKeyDown={event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();event.stopPropagation();markPin(c.pinId)}}}><title>{`J5.${c.pad} · ${c.net} · Tiếp điểm hàn thụ động, không phải GPIO. Chưa mô phỏng nguồn nội bộ.`}</title></path>)}</g>}
            {visible.pins && padPoints.map(({ pin, x, y }) => <g key={pin.id} data-board-pad={pin.id} className="top-board-pad" data-active={pin.id === selectedPinId || pin.id === focusedPin}
              role="button" tabIndex={0} aria-label={padName(pin)} aria-pressed={pin.id===selectedPinId}
              onPointerEnter={()=>{setHoveredFeature('');setHoveredPin(pin.id)}} onPointerLeave={()=>setHoveredPin('')}
              onFocus={()=>{setHoveredFeature('');setHoveredPin(pin.id);setFocusedPin(pin.id)}} onBlur={()=>setHoveredPin('')}
              onKeyDown={event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();event.stopPropagation();markPin(pin.id)}}}>
              <title>{padName(pin)}</title>
              {nanoContact(pin.id)?
                <ellipse cx={x} cy={y} {...nanoRadii(nanoContact(pin.id)!.copperGeometry.diameterMm)} fill={pin.id===selectedPinId?'#ffb83e':'#ae7834'} data-nanoevery-catalog-pad={pin.id}/>:
                <circle cx={x} cy={y} r={7} />}
              {(visible.labels || pin.id === selectedPinId) && <text x={x} y={y - 13}>{pin.label}</text>}
            </g>)}
          </svg>
        </div>
        <p className="top-board-hint" aria-live="polite">
          {focusedPin ? padName(pins.find(pin => pin.id === focusedPin) ?? pins[0])
            : padPoints.length ? 'Phím mũi tên chọn chân, Enter xác nhận.' : 'Mặt board 2D theo hình học nguồn.'}
        </p>
        {nearby.length > 1 && <div className="top-board-nearby" role="group" aria-label="Các chân gần điểm chạm">
          {nearby.map(pin => <button type="button" key={pin.id} onClick={() => markPin(pin.id)}>{padName(pin)}</button>)}
        </div>}
        {nearbyFeatures.length > 1 && <div className="top-board-nearby" role="group" aria-label="Nhóm linh kiện gần điểm chạm">
          <p>Nhiều giới hạn nhóm mesh chồng lên điểm chạm. Chọn tên để xem; vùng này chưa xác định một linh kiện duy nhất.</p>
          {nearbyFeatures.map(feature => <button type="button" key={feature.id} onClick={() => chooseFeature(feature)}>{feature.name}</button>)}
        </div>}
      </div>
      <div className="top-board-inspector" aria-live="polite">
        {showSelectedPin ? <>
          <h3>{selected.label}</h3>
          <dl><dt>Pad</dt><dd>{selected.headerReference ?? '—'} · {selected.padNumber ?? '—'}</dd>
            <dt>Net CAD</dt><dd>{selectedPad?.net ?? selected.netName ?? 'Chưa gán'}</dd><dt>Chức năng</dt><dd>{selected.technicalRole}</dd>
            <dt>Loại điện trong symbol CAD</dt><dd>{electricalNames[selectedPad?.electricalType ?? 'unspecified']} ({selectedPad?.electricalType ?? 'unspecified'})</dd>
            {isJ5R21Pin(top.id,selected.id)&&selected.catalog?.revision===j5R21Revision&&selected.catalog.role==='passive'&&<><dt>Vai trò tiếp điểm đã đối chiếu</dt><dd>Thụ động (R21)</dd></>}
            {selected.functions.length > 0 && <><dt>Chức năng phụ</dt><dd>{selected.functions.join(' · ')}</dd></>}</dl>
          {selected.safetyNote && <p className="board-pin-safety-note">{selected.safetyNote}</p>}
          <button type="button" onClick={() => requestGuideOpen(`Chân ${selected.label} trên ${top.revision} làm gì?`)}>Hỏi Mở về chân này</button>
        </> : inspectedGroup ? <>
          <h3 data-source-group-info={inspectedGroup.id}>{inspectedGroup.name}</h3>
          <p>{inspectedGroup.plainDescription}</p>
          <dl><dt>{inspectedGroup.roleEvidence==='source-backed'?'Vai trò có nguồn đối chiếu':'Mô tả nhóm tham chiếu'}</dt><dd>{inspectedGroup.technicalRole}</dd>
            <dt>Nguồn</dt><dd>{inspectedGroup.connection}</dd></dl>
          <p>{inspectedGroup.safetyNote}</p>
          <BoardSourceCaveatR22 feature={inspectedGroup} boardId={top.id}/>
        </> : inspectedFeature ? <>
          <p className="top-board-feature-mode">{hoveredFeature ? 'Đang xem khi rê chuột hoặc focus' : 'Nhóm linh kiện đang chọn'}</p>
          <h3>{inspectedFeature.name}</h3>
          <p>{inspectedFeature.plainDescription}</p>
          <dl><dt>{inspectedFeature.roleEvidence === 'source-backed' ? 'Vai trò có nguồn đối chiếu' : 'Vai trò chưa được xác minh'}</dt><dd>{inspectedFeature.technicalRole}</dd>
            <dt>Kết nối theo tài liệu mô hình</dt><dd>{inspectedFeature.connection}</dd>
            {inspectedFeature.cadFootprint && <><dt>Reference · Value · Footprint</dt><dd>{inspectedFeature.cadFootprint.reference} · {inspectedFeature.cadFootprint.value || 'Chưa ghi trị số'} · {inspectedFeature.cadFootprint.footprint}</dd>
              <dt>Mặt CAD</dt><dd>{inspectedFeature.cadFootprint.side === 'back' ? 'Dưới' : 'Trên'}</dd></>}
            <dt>Vị trí</dt><dd>{inspectedFeature.placementReason ?? 'Theo nhóm hình học trong model tham chiếu.'}</dd></dl>
          {inspectedFeature.boxesMm.length === 0 ? <p role="note">Chỉ tra cứu theo danh sách: mục này chưa có mesh trong hình chiếu nguồn; không đặt marker ước lượng.</p>
            : <p role="note">Vùng chọn theo giới hạn nhóm mesh trong mô hình tham chiếu. Một nhóm có thể chứa nhiều thân linh kiện; vị trí và vai trò trên board thật chưa được phép thử này xác nhận.</p>}
          {inspectedFeature.safetyNote && <p className="board-pin-safety-note">{inspectedFeature.safetyNote}</p>}
          <BoardCadPadTable feature={inspectedFeature} boardId={top.id}/>
        </> : inspected ? <>
          <h3>{inspected.ref} · {inspected.value || inspected.footprint}</h3>
          {inspectedSourceRole && <div data-source-role-info={inspectedSourceRole.id}>
            <h4>{inspectedSourceRole.name}</h4>
            <p>{inspectedSourceRole.plainDescription}</p>
            {inspectedSourceRole.cadFootprint && <p>CAD nguyên văn: {inspectedSourceRole.cadFootprint.reference} · {inspectedSourceRole.cadFootprint.value || '(trống)'} · {inspectedSourceRole.cadFootprint.footprint}.</p>}
            {top.id==='esp32-devkit' && <p>R19.1 · Nhận diện và pad/net mới chỉ đối chiếu PCB của thiết kế clone Brij Modi; chưa đối chiếu độc lập đồ thị schematic hoặc kiểm chứng board thật.</p>}
            <dl><dt>{inspectedSourceRole.roleEvidence==='source-backed'?'Vai trò có nguồn đối chiếu':'Mô tả theo model tham chiếu · chưa xác minh độc lập'}</dt><dd>{inspectedSourceRole.technicalRole}</dd>
              <dt>Nguồn nhận diện</dt><dd>{inspectedSourceRole.connection}</dd></dl>
            <p className="board-pin-safety-note">{inspectedSourceRole.safetyNote}</p>
            <BoardSourceCaveatR22 feature={inspectedSourceRole} boardId={top.id}/>
          </div>}
          {diode?.reference===inspected.ref&&<div data-reference-body-info={diode.featureId}>
            <p>R10 · Thân package SMP từ STEP Vishay; giữ nguyên hình học và màu nguồn. Căn đường bao footprint là quy ước tham chiếu, không phải phép đo lắp.</p>
            <p>SS1P3L-M3/84A · P$1 cathode = +5V; P$2 anode = VUSB. Không đổi chân, net, dây hoặc thêm mô hình điện. Chưa kiểm chứng board thật.</p>
            <a href={diode.sourcesPublic[0].url} target="_blank" rel="noreferrer">Vishay · SS1P3L và outline SMP</a>
          </div>}
          {inspectedNano&&<div data-reference-body-info={inspectedNano.featureId}>
            <p>{inspectedNano.disclaimer}</p><p>CAD literal {inspectedNano.sourcePartNumberLiteral}, giữ chữ O. Pad 1 (cực dương theo nguồn): {inspectedNano.anodePadNet}. Không thêm mô hình điện/ESR hay đổi dây.</p>
            <a href={boardBodyOverlayR9.manufacturer.datasheet.url} target="_blank" rel="noreferrer">Thông số TAJ case A · KYOCERA AVX</a>
          </div>}
          {inspectedReference&&<div data-reference-body-info={inspectedReference.featureId}>
            <p>Thân tham chiếu Bourns CG0603MLC-05E · 1,60 × 0,85 × 0,51 mm. Đường bao thân khác với vùng đất hàn CAD.</p>
            <p>{inspectedReference.disclaimer}</p>
            <a href={boardBodyOverlayR7Manufacturer.datasheet.url} target="_blank" rel="noreferrer">Thông số thân tham chiếu Bourns</a>
            <p>Net CAD: {inspectedReference.sourcePads.map(pad=>pad.id+'='+pad.net).join(' · ')}. Vai trò bảo vệ ESD; chưa mô phỏng xung ESD.</p>
          </div>}
          <dl><dt>Reference</dt><dd>{inspected.ref}</dd><dt>Value</dt><dd>{inspected.value || 'Chưa ghi'}</dd><dt>Footprint</dt><dd>{inspected.footprint}</dd><dt>Mặt</dt><dd>{inspected.side === 'front' ? 'Trên' : 'Dưới'}</dd>
            <dt>MPN</dt><dd>{inspected.mpn ?? (inspectedSourceRole ? 'Xem mã BOM trong phần đối chiếu ở trên' : 'Chưa xác minh')}</dd><dt>Mô tả</dt><dd>{inspected.description || 'Chưa ghi'}</dd>
            <dt>Datasheet</dt><dd>{inspected.datasheetUrl ? <a href={inspected.datasheetUrl} target="_blank" rel="noreferrer">Mở tài liệu hãng</a> : 'Chưa có nguồn cho footprint này'}</dd>
            <dt>Nguồn</dt><dd>{inspected.source.revision} · {inspected.source.license}</dd></dl>
          {inspected.pads.length > 0 && <><label>Loại điện trên bảng pad<select value={typeFilter} onChange={event=>setTypeFilter(event.target.value as BoardPad['electricalType'] | '')}><option value="">Tất cả</option>{[...new Set(inspected.pads.map(pad=>pad.electricalType))].map(type=><option value={type} key={type}>{electricalNames[type]} ({type})</option>)}</select></label><div className="top-board-pad-table"><table>
            <caption>Pad và net CAD</caption>
            <thead><tr><th scope="col">Pad</th><th scope="col">Tên</th><th scope="col">Loại điện</th><th scope="col">Net</th><th scope="col">Chức năng phụ</th></tr></thead>
            <tbody>{inspected.pads.filter(pad=>!typeFilter||pad.electricalType===typeFilter).map((pad, index) => <tr key={`${pad.padNumber}:${index}`}>
              <th scope="row">{pad.pinId ? <button type="button" onClick={() => markPin(pad.pinId!)}>{pad.padNumber}</button> : pad.padNumber || '—'}</th>
              <td>{pad.name}</td><td>{electricalNames[pad.electricalType]} ({pad.electricalType})</td><td>{pad.net ?? '—'}</td>
              <td>{(pad.pinId && padFunctions.get(pad.pinId)) || '—'}</td>
            </tr>)}</tbody>
          </table></div></>}
        </> : padPoints.length > 0 && <p>{boardData || features.length ? 'Chọn chân hoặc linh kiện để xem thuộc tính CAD.' : 'Chọn chân trên hình hoặc theo tên ở danh sách.'}</p>}
        {loading ? <p role="status">Đang tải dữ liệu linh kiện…</p> : !boardData && <>
          <p>{features.length ? `${features.length} nhóm thông tin từ model tham chiếu; ${features.filter(feature => feature.boxesMm.length === 0).length} mục chỉ tra cứu theo danh sách. Nhóm chưa định danh giữ nguyên trạng thái chưa xác minh.`
            : 'Chưa tải được lớp linh kiện của đúng model. Các chân đã có tọa độ vẫn tra cứu được; không dùng dữ liệu board khác để thay thế.'}</p>
          {evidence && <p>{evidence.summary} {evidence.sourceUrl && <a href={evidence.sourceUrl} target="_blank" rel="noreferrer">
            {evidence.sourceLabel ?? 'Tài liệu nguồn'}
          </a>}</p>}
        </>}
        {parts.length > 0 && <label>Linh kiện trên board
          <select value={inspected?.ref ?? inspectedGroup?.id ?? ''} onChange={event => choosePart(event.target.value)}>
            <option value="">Chọn linh kiện</option>
            {parts.map(part => <option key={part.ref} value={part.ref}>{part.ref} · {part.value || part.footprint}</option>)}
            {sourceGroups.map(group=><option key={group.id} value={group.id}>{group.name} · xem cả nhóm</option>)}
          </select>
        </label>}
        {features.length > 0 && <label>Linh kiện trên board
          <select value={selectedFeature || inspectedFeature?.id || ''} onChange={event => {
            const feature = features.find(item => item.id === event.target.value)
            setHoveredFeature('')
            if (feature) chooseFeature(feature)
            else { setSelectedFeature(''); onSelectComponent('') }
          }}>
            <option value="">Chọn nhóm linh kiện</option>
            {features.map(feature => <option key={feature.id} value={feature.id}>{feature.name}{feature.boxesMm.length ? '' : ' · chỉ danh sách'}</option>)}
          </select>
        </label>}
        {padPoints.length > 0 && <label>Chân header
          <select value={selectedPinId} onChange={event => markPin(event.target.value)}>
            <option value="">Chọn chân</option>
            {padPoints.map(({ pin }) => <option key={pin.id} value={pin.id}>{padName(pin)}</option>)}
          </select>
        </label>}
      </div>
    </div>
    {loaded.identity===identity&&loaded.failed&&boardData&&top.id==='raspberry-pi-pico'&&<p role="note">Không tải được thân nguồn C1/C2. Bảng pad CAD vẫn tra cứu được; không đặt vùng chọn thân ước lượng.</p>}
    <p className="top-board-hint">{top.revision} · <a href="/board-reference/topview/NOTICE.md">Nguồn hình chiếu</a></p>
  </section>
}
