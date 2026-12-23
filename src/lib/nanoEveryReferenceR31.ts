import type { BoardModelManifest } from '../components/board/boardSceneTypes'
import { parseBoardGlb } from '../components/board/glbParser'
import data from '../data/nanoEveryReferenceR31.json'
import { verifiedBoardGeometryHash } from './boardPrimitiveParts'

export async function loadNanoEveryReferenceR31(baseHash: string,
  getModel: (url: string, signal?: AbortSignal) => Promise<ArrayBuffer>, signal?: AbortSignal) {
  if (baseHash !== data.baseSha256) throw Error('R31: model Nano Every không khớp')
  const bytes = await getModel(data.overlayAssetPath + '?v=' + data.overlaySha256.slice(0, 12), signal)
  await verifiedBoardGeometryHash(bytes, data.overlaySha256)
  signal?.throwIfAborted()
  const geometry = parseBoardGlb(bytes)
  if (geometry.nodeBounds.length !== data.parts.length || geometry.batches.length !== data.parts.reduce((n, part) => n + part.primitives.length, 0)) throw Error('R31: số thân không khớp')
  for (const part of data.parts) {
    const box = geometry.nodeBounds.find(box => box.nodeName === part.meshName)
    if (!box || geometry.batches.filter(batch => batch.nodeName === part.meshName).length !== part.primitives.length
      || (['min', 'max'] as const).some(key => box[key].some((value, axis) => Math.abs(value * 1000 - part.boundsMm[key][axis]) > .001))) throw Error('R31: hình học không khớp ' + part.reference)
  }
  return geometry
}

export function withNanoEveryReferenceR31(model: BoardModelManifest): BoardModelManifest {
  if (model.id !== data.boardId || model.assetUrl.split(/[?#]/, 1)[0] !== data.baseAssetPath || model.assetVersion !== data.baseSha256.slice(0, 12)) return model
  const parts = new Map(data.parts.map(part => [part.featureId, part]))
  const valid = new Set(model.features.filter(feature => parts.has(feature.id) && feature.cadFootprint && feature.sourceInspection).map(feature => feature.id))
  const spots = (items: BoardModelManifest['hotspots']) => items.map(spot => valid.has(spot.featureId)
    ? { ...spot, label: parts.get(spot.featureId)!.reference + ' · ' + parts.get(spot.featureId)!.mpn, nodeNames: [parts.get(spot.featureId)!.meshName] }
    : spot.featureId === model.features.find(feature => feature.id === feature.sourceInspection?.groupId)?.id
      ? { ...spot, nodeNames: [...new Set([...spot.nodeNames, ...data.parts.filter(part => valid.has(part.featureId)).map(part => part.meshName)])] } : spot)
  return { ...model, features: model.features.map(feature => {
    const part = parts.get(feature.id)
    return !part || !valid.has(feature.id) ? feature : { ...feature,
      name: `${part.reference} · ${part.mpn}`, plainDescription: `Nano Every V4.0 · ${part.package} theo BOM nguồn.`,
      technicalRole: part.role, roleEvidence: 'source-backed',
      sourceInspection: { ...feature.sourceInspection!, nodeName: part.meshName },
      topReference: { nodeName: part.meshName, source: data.source, verifiedBoardOverlay: true,
        note: 'R31 · thân hình tham khảo tự dựng; hình, màu và chân giản lược là quy ước. Chưa có STEP hãng, bản vẽ kích thước khóa local hoặc kiểm board thật. Không thực thi USB/reset/nguồn.',
        primitives: part.primitives.map(primitive => ({ ...primitive, shape: primitive.shape === 'ellipse' ? 'ellipse' : undefined })),
      },
    }
  }), hotspots: spots(model.hotspots), scenes: model.scenes.map(scene => scene.id === 'pcb' ? { ...scene, hotspots: spots(scene.hotspots) } : scene) }
}
