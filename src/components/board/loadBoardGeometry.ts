import {getBoardBodyOverlayR7,composeBoardBodyOverlayR7} from '../../lib/boardBodyOverlayR7'
import {getJ5R21GeometryRequest,j5R21OriginalGeometry,composeJ5R21Geometry} from '../../lib/j5GeometryR21'
import {getNanoEveryR26GeometryRequest,nanoEveryR26OriginalGeometry,composeNanoEveryR26Geometry} from '../../lib/nanoEveryGeometryR26'
import {getBoardBodyOverlayR9,composeBoardBodyOverlayR9} from '../../lib/boardBodyOverlayR9'
import {getReferenceBodyR10,composeBoardBodyOverlayR10} from '../../lib/boardBodyOverlayR10'
import {getReferenceBodyR12,composeBoardBodyOverlayR12} from '../../lib/boardBodyOverlayR12'
import { composeXiaoC3SwitchReferenceR33, xiaoC3SwitchR33 } from '../../lib/xiaoC3SwitchReferenceR33'
import { composeXiaoC3UsbReferenceR34, xiaoC3UsbR34 } from '../../lib/xiaoC3UsbReferenceR34'
import { composeXiaoC3X4R35, xiaoC3X4R35 } from '../../lib/xiaoC3X4ReferenceR35'
import {getBoardBodyOverlayR15,composeBoardBodyOverlayR15} from '../../lib/boardBodyOverlayR15'
import {withPicoC1C2InspectionGeometryR16} from '../../lib/boardInspection'
import optimizedBoardModels from '../../data/optimizedBoardModels.json'
import { parseBoardGlb, parseOptimizedBoardGlb } from './glbParser'
import { classifyBoardPrimitiveParts, getBoardPrimitiveMapping, verifiedBoardGeometryHash } from '../../lib/boardPrimitiveParts'
import { getPartitionedArduinoAsset, hasSourcePrimitiveModel, loadSourcePrimitiveModel, registerSourceInspectionGeometry, retainVerifiedPartition } from '../../lib/sourcePrimitiveInspection'

const optimizedByPath = new Map(optimizedBoardModels.map(model => [`/models/${model.original}`, model]))

async function getModel(url: string, signal?: AbortSignal) {
  const response = await fetch(url,{signal})
  if (!response.ok) throw new Error(`Không tải được mô hình PCB (${response.status}).`)
  return response.arrayBuffer()
}

const NANO_EVERY_INSPECTION_TIMEOUT_MS = 5000

async function loadNanoEveryInspectionGeometry(baseHash: string, signal?: AbortSignal) {
  signal?.throwIfAborted()
  const optional = new AbortController()
  const abort = () => optional.abort(signal?.reason)
  signal?.addEventListener('abort', abort, { once: true })
  const timer = setTimeout(() => optional.abort(), NANO_EVERY_INSPECTION_TIMEOUT_MS)
  const unavailable = new Promise<undefined>(resolve => {
    optional.signal.addEventListener('abort', () => resolve(undefined), { once: true })
  })
  try {
    const led = import('../../lib/nanoEveryC190ReferenceR30')
      .then(({ loadNanoEveryC190ReferenceR30 }) => loadNanoEveryC190ReferenceR30(baseHash, getModel, optional.signal))
      .catch(() => undefined)
    const transistors = import('../../lib/nanoEverySot363ReferenceR32')
      .then(({ loadNanoEverySot363ReferenceR32 }) => loadNanoEverySot363ReferenceR32(baseHash, getModel, optional.signal))
      .catch(() => undefined)
    const reference = import('../../lib/nanoEveryReferenceR31')
      .then(({ loadNanoEveryReferenceR31 }) => loadNanoEveryReferenceR31(baseHash, getModel, optional.signal))
      .catch(() => undefined)
    const layers = await Promise.all([Promise.race([led, unavailable]), Promise.race([transistors, unavailable]), Promise.race([reference, unavailable])])
    signal?.throwIfAborted()
    return layers
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', abort)
  }
}

/** Use the original documented GLB when network or the optional decoder fails. */
export async function loadBoardGeometry(source: string, signal?: AbortSignal, includeSourceInspection = true) {
  const nanoEvery=getNanoEveryR26GeometryRequest(source)
  if(nanoEvery){
    const inspectionPending = includeSourceInspection ? loadSourcePrimitiveModel(source) : undefined
    const base=await getModel(source,signal),fallback=await nanoEveryR26OriginalGeometry(base,signal)
    let parsed=fallback
    try{
      const patch=await getModel(nanoEvery.patchAssetPath+'?v='+nanoEvery.patchSha256,signal)
      parsed=await composeNanoEveryR26Geometry(base,patch,signal)
    }catch{signal?.throwIfAborted()}
    const inspection=await inspectionPending
    signal?.throwIfAborted()
    if(inspection){
      const [overlay, correction, reference] = await loadNanoEveryInspectionGeometry(nanoEvery.baseAssetSha256, signal)
      registerSourceInspectionGeometry(fallback,parsed,inspection,nanoEvery.baseAssetSha256,overlay,correction,reference)
    }
    return parsed
  }
  const j5=getJ5R21GeometryRequest(source)
  if(j5){
    const base=await getModel(source,signal),fallback=await j5R21OriginalGeometry(base,j5.boardId,signal)
    try{
      const patch=await getModel(j5.patchAssetPath+'?v='+j5.patchSha256,signal)
      return await composeJ5R21Geometry(base,patch,j5.boardId,signal)
    }catch{signal?.throwIfAborted();return fallback}
  }
  const pico=getBoardBodyOverlayR15(source)
  if(pico){
    const baseBuffer=await getModel(source,signal),baseHash=await verifiedBoardGeometryHash(baseBuffer,pico.baseSha256)
    signal?.throwIfAborted()
    const overlayBuffer=await getModel(pico.overlayAssetPath+'?v='+pico.overlaySha256.slice(0,12),signal),overlayHash=await verifiedBoardGeometryHash(overlayBuffer,pico.overlaySha256)
    signal?.throwIfAborted()
    const geometry=await withPicoC1C2InspectionGeometryR16(composeBoardBodyOverlayR15(parseBoardGlb(baseBuffer),parseBoardGlb(overlayBuffer),pico.boardId,baseHash,overlayHash),pico.boardId,baseHash)
    signal?.throwIfAborted()
    return geometry
  }
  const q1 = getReferenceBodyR12(source)
  if (q1) {
    const baseBuffer = await getModel(source, signal)
    const baseHash = await verifiedBoardGeometryHash(baseBuffer, q1.baseSha256)
    signal?.throwIfAborted()
    const base = parseBoardGlb(baseBuffer)
    const controller = new AbortController()
    const abort = () => controller.abort(signal?.reason)
    signal?.addEventListener('abort', abort, { once: true })
    const timer = setTimeout(() => controller.abort(), 5000)
    const unavailable = new Promise<undefined>(resolve => {
      controller.signal.addEventListener('abort', () => resolve(undefined), { once: true })
    })
    const loadLayer = async (path: string, sha256: string) => {
      const buffer = await getModel(path + '?v=' + sha256.slice(0, 12), controller.signal)
      await verifiedBoardGeometryHash(buffer, sha256)
      controller.signal.throwIfAborted()
      return parseBoardGlb(buffer)
    }
    try {
      const [q1Layer, switches, usb, x4] = await Promise.all([
        Promise.race([loadLayer(q1.overlayAssetPath, q1.overlaySha256).catch(() => undefined), unavailable]),
        Promise.race([loadLayer(xiaoC3SwitchR33.path, xiaoC3SwitchR33.sha256).catch(() => undefined), unavailable]),
        Promise.race([loadLayer(xiaoC3UsbR34.assetPath, xiaoC3UsbR34.assetSha256).catch(() => undefined), unavailable]),
        Promise.race([loadLayer(xiaoC3X4R35.assetPath, xiaoC3X4R35.assetSha256).catch(() => undefined), unavailable]),
      ])
      signal?.throwIfAborted()
      const withQ1 = q1Layer ? composeBoardBodyOverlayR12(base, q1Layer, q1.boardId, baseHash, q1.overlaySha256) : base
      const withSwitches = switches && baseHash === xiaoC3SwitchR33.baseSha256
        ? composeXiaoC3SwitchReferenceR33(withQ1, switches) : withQ1
      const withUsb = usb && baseHash === xiaoC3UsbR34.baseSha256 ? composeXiaoC3UsbReferenceR34(withSwitches, usb) : withSwitches
      return x4 && baseHash === xiaoC3X4R35.baseSha256 ? composeXiaoC3X4R35(withUsb, x4) : withUsb
    } finally {
      clearTimeout(timer)
      signal?.removeEventListener('abort', abort)
    }
  }
  const nano=getBoardBodyOverlayR9(source)
  if(nano){
    const baseBuffer=await getModel(source,signal),baseHash=await verifiedBoardGeometryHash(baseBuffer,nano.baseSha256)
    signal?.throwIfAborted()
    const overlayBuffer=await getModel(nano.overlayAssetPath+'?v='+nano.overlaySha256.slice(0,12),signal),overlayHash=await verifiedBoardGeometryHash(overlayBuffer,nano.overlaySha256)
    signal?.throwIfAborted()
    const withR9=composeBoardBodyOverlayR9(parseBoardGlb(baseBuffer),parseBoardGlb(overlayBuffer),nano.boardId,baseHash,overlayHash),diode=getReferenceBodyR10(nano.boardId)
    if(!diode)return withR9
    const d1Buffer=await getModel(diode.overlayAssetPath+'?v='+diode.overlaySha256.slice(0,12),signal),d1Hash=await verifiedBoardGeometryHash(d1Buffer,diode.overlaySha256)
    signal?.throwIfAborted()
    return composeBoardBodyOverlayR10(withR9,parseBoardGlb(d1Buffer),nano.boardId,baseHash,d1Hash)
  }
  const overlay=getBoardBodyOverlayR7(source)
  if(overlay){
    const baseBuffer=await getModel(source,signal)
    const baseHash=await verifiedBoardGeometryHash(baseBuffer,overlay.baseSha256)
    signal?.throwIfAborted()
    const overlayBuffer=await getModel(overlay.overlayAssetPath+'?v='+overlay.overlaySha256.slice(0,12),signal)
    const overlayHash=await verifiedBoardGeometryHash(overlayBuffer,overlay.overlaySha256)
    signal?.throwIfAborted()
    return composeBoardBodyOverlayR7(parseBoardGlb(baseBuffer),parseBoardGlb(overlayBuffer),overlay.boardId,baseHash,overlayHash)
  }
  const parts = getBoardPrimitiveMapping(source)
  const arduino = getPartitionedArduinoAsset(source)
  if (arduino) {
    try {
      const verified = await getModel(source, signal)
      await verifiedBoardGeometryHash(verified, arduino.sha256)
      signal?.throwIfAborted()
      return retainVerifiedPartition(parseBoardGlb(verified))
    } catch {
      signal?.throwIfAborted()
      const original = await getModel(`${arduino.basePath}?v=${arduino.baseSha256.slice(0,12)}`, signal)
      await verifiedBoardGeometryHash(original, arduino.baseSha256)
      return parseBoardGlb(original)
    }
  }
  if (hasSourcePrimitiveModel(source)) {
    const [buffer, inspection] = await Promise.all([
      getModel(source, signal),
      includeSourceInspection ? loadSourcePrimitiveModel(source) : undefined,
    ])
    signal?.throwIfAborted()
    const original = parseBoardGlb(buffer)
    let previous = original
    try {
      if (parts) previous = classifyBoardPrimitiveParts(original, await verifiedBoardGeometryHash(buffer, parts.glbSha256))
      if (!inspection) return previous
      const hash = await verifiedBoardGeometryHash(buffer, inspection.sha256)
      signal?.throwIfAborted()
      const [overlay, correction, reference] = inspection.assetPath.endsWith('/arduino-nano-every.glb')
        ? await loadNanoEveryInspectionGeometry(hash, signal) : []
      registerSourceInspectionGeometry(original, previous, inspection, hash, overlay, correction, reference)
    } catch { signal?.throwIfAborted() }
    return previous
  }
  const optimized = optimizedByPath.get(source.split(/[?#]/,1)[0])
  // A future optimized variant needs its own verified primitive mapping.
  if (optimized && !parts) {
    try {
      const url = `/models/optimized/${optimized.optimized}?v=${optimized.optimizedSha256.slice(0,12)}`
      return await parseOptimizedBoardGlb(await getModel(url,signal))
    } catch { signal?.throwIfAborted() }
  }
  const buffer = await getModel(source, signal)
  if (!parts) return parseBoardGlb(buffer)
  const hash = await verifiedBoardGeometryHash(buffer, parts.glbSha256)
  signal?.throwIfAborted()
  return classifyBoardPrimitiveParts(parseBoardGlb(buffer), hash)
}
