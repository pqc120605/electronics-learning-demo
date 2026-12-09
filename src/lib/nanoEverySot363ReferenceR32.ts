import { parseBoardGlb } from '../components/board/glbParser'
import type { BoardFeature, BoardHotspot, BoardModelManifest } from '../components/board/boardSceneTypes'
import source from '../data/nanoEverySot363ReferenceR32.json'
import { verifiedBoardGeometryHash } from './boardPrimitiveParts'

export async function loadNanoEverySot363ReferenceR32(baseHash: string,
  getModel: (url: string, signal?: AbortSignal) => Promise<ArrayBuffer>, signal?: AbortSignal) {
  if (baseHash !== source.baseSha256) throw Error('Nano Every R32: model nguồn không khớp')
  const patch = await getModel(`${source.overlayAssetPath}?v=${source.overlaySha256.slice(0, 12)}`, signal)
  await verifiedBoardGeometryHash(patch, source.overlaySha256)
  signal?.throwIfAborted()
  const geometry = parseBoardGlb(patch)
  if (geometry.nodeBounds.length !== source.parts.length ||
      geometry.batches.length !== source.parts.reduce((sum, part) => sum + part.count, 0)) {
    throw Error('Nano Every R32: số thân hoặc hình học không khớp')
  }
  for (const part of source.parts) {
    const box = geometry.nodeBounds.find(node => node.nodeName === part.meshName)
    if (!box || geometry.batches.filter(batch => batch.nodeName === part.meshName).length !== part.count ||
        (['min', 'max'] as const).some(key => box[key].some((value, axis) => Math.abs(value * 1000 - part.boundsMm[key][axis]) > 0.001))) {
      throw Error(`Nano Every R32: hình học ${part.reference} không khớp`)
    }
  }
  const remove = new Map(source.removals.flatMap(item => item.materialIndices.map(index => [index, item.nodeName] as const)))
  return { geometry, remove }
}

export function withNanoEverySot363InspectionR32(model: BoardModelManifest, nodes: Set<string>): BoardModelManifest {
  if (model.id !== source.boardId || model.assetUrl.split(/[?#]/, 1)[0] !== source.baseAssetPath) return model
  // The source board still works, but caching this partial result would make
  // the verified R32 geometry unavailable after the request recovers.
  if (!source.parts.every(part => nodes.has(part.meshName))) return { ...model, sourceInspectionUnavailable: true }
  const features = new Map(model.features.map(feature => [feature.id, feature]))
  const changed = new Map<string, BoardFeature>()
  for (const part of source.parts) {
    const feature = features.get(part.featureId)
    if (!feature?.cadFootprint || !feature.sourceInspection || feature.designator !== part.reference) return model
    changed.set(part.featureId, { ...feature, name: `${part.reference} · ${part.mpn}`,
      plainDescription: `Arduino Nano Every V4.0 · ${part.packageName} theo BOM nguồn.`,
      technicalRole: part.role, roleEvidence: 'source-backed',
      safetyNote: 'Thân tham chiếu theo kích thước công bố. Hình và màu là quy ước hiển thị, chưa kiểm trên board thật.',
      sourceInspection: { ...feature.sourceInspection, nodeName: part.meshName },
      cadFootprint: { ...feature.cadFootprint, footprint: part.packageName, has3dBody: true } })
  }
  const dnp = features.get('model-r20')
  if (!dnp?.cadFootprint || !dnp.sourceInspection || dnp.designator !== 'R20') return model
  changed.set(dnp.id, { ...dnp, safetyNote: 'DNP · BOM hãng ghi không lắp. Có thể tra cứu footprint và các net.',
    sourceInspection: { groupId: dnp.sourceInspection.groupId }, cadFootprint: { ...dnp.cadFootprint, has3dBody: false } })
  const removedNodes = new Set(source.removals.map(item => item.nodeName))
  const groupId = dnp.sourceInspection.groupId
  const update = (hotspots: BoardHotspot[]) => hotspots.map(spot => {
    const feature = changed.get(spot.featureId)
    if (feature) {
      const name = feature.sourceInspection?.nodeName
      return { ...spot, label: feature.name, nodeNames: name ? [name] : [] }
    }
    if (spot.featureId !== groupId) return spot
    return { ...spot, nodeNames: [...spot.nodeNames.filter(node => !removedNodes.has(node)), ...source.parts.map(part => part.meshName)] }
  })
  return { ...model, features: model.features.map(feature => changed.get(feature.id) ?? feature), hotspots: update(model.hotspots),
    scenes: model.scenes.map(scene => scene.id === 'pcb' ? { ...scene, hotspots: update(scene.hotspots) } : scene) }
}

export function nanoEveryTopArtworkR32(boardId: string, features: readonly BoardFeature[]) {
  if (boardId !== source.boardId) return undefined
  const q1 = source.parts[0]
  return features.some(feature => feature.id === q1.featureId && feature.sourceInspection?.nodeName === q1.meshName)
    ? source.topImagePath : undefined
}
