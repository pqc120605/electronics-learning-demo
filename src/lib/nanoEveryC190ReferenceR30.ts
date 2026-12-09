import type { BoardFeature, BoardHotspot, BoardModelManifest } from '../components/board/boardSceneTypes'
import { parseBoardGlb, type ParsedBoardGlb } from '../components/board/glbParser'
import source from '../data/nanoEveryC190ReferenceR30.json'
import { verifiedBoardGeometryHash } from './boardPrimitiveParts'

const { baseAssetPath, baseSha256, overlayAssetPath, overlaySha256, parts } = source
const fallback = 'Model chưa có thân đã tải và xác minh cho mục này. Có thể mở thông tin từ danh sách.'

export async function loadNanoEveryC190ReferenceR30(baseHash: string, getModel: (url: string, signal?: AbortSignal) => Promise<ArrayBuffer>, signal?: AbortSignal): Promise<ParsedBoardGlb> {
  if (baseHash !== baseSha256) throw Error('Nano Every R30: model nguồn không khớp')
  const patch = await getModel(`${overlayAssetPath}?v=${overlaySha256.slice(0, 12)}`, signal)
  await verifiedBoardGeometryHash(patch, overlaySha256)
  signal?.throwIfAborted()
  const parsed = parseBoardGlb(patch)
  if (parsed.nodeBounds.length !== parts.length || parsed.batches.length !== parts.reduce((sum, item) => sum + item.primitives.length, 0)) {
    throw Error('Nano Every R30: số thân hoặc hình học không khớp')
  }
  for (const item of parts) {
    const boxes = parsed.nodeBounds.filter(node => node.nodeName === item.meshName)
    if (boxes.length !== 1 || parsed.batches.filter(batch => batch.nodeName === item.meshName).length !== item.primitives.length) {
      throw Error('Nano Every R30: không tìm thấy thân ' + item.reference)
    }
    for (const key of ['min', 'max'] as const) {
      if (boxes[0][key].some((value, axis) => Math.abs(value * 1000 - item.boundsMm[key][axis]) > 0.001)) {
        throw Error('Nano Every R30: kích thước thân không khớp')
      }
    }
  }
  return parsed
}

export function withNanoEveryC190InspectionR30(model: BoardModelManifest): BoardModelManifest {
  if (model.id !== source.boardId || model.assetUrl.split(/[?#]/, 1)[0] !== baseAssetPath || model.assetVersion !== baseSha256.slice(0, 12)) return model
  const existing = new Map(model.features.map(feature => [feature.id, feature]))
  const added = new Map<string, BoardFeature>()
  const spots: BoardHotspot[] = []
  for (const item of parts) {
    const feature = existing.get(item.featureId)
    if (!feature?.cadFootprint || feature.designator !== item.reference) continue
    added.set(item.featureId, { ...feature,
      name: `${item.reference} · ${item.mpn}`,
      plainDescription: `Arduino Nano Every V4.0 · ${item.mpn} trong BOM nguồn.`,
      technicalRole: 'LED chỉ thị. Vạch trên thân tham chiếu đánh dấu phía cathode.',
      safetyNote: fallback,
      topReference: { nodeName: item.meshName, source: source.packageSource,
        note: 'Thân tham chiếu 1,60 × 0,80 × 0,80 mm. Hình và màu hiển thị là quy ước, chưa kiểm trên board thật.',
        primitives: item.primitives.map(part => ({ center: part.center, size: part.size, color: part.srgb })) },
    })
    spots.push({ id: feature.id, featureId: feature.id, label: `${item.reference} · ${item.mpn}`, nodeNames: [item.meshName] })
  }
  const update = (old: BoardHotspot[]) => [...old.filter(spot => !added.has(spot.featureId)), ...spots]
  return { ...model, features: model.features.map(feature => added.get(feature.id) ?? feature), hotspots: update(model.hotspots),
    scenes: model.scenes.map(scene => scene.id === 'pcb' ? { ...scene, hotspots: update(scene.hotspots) } : scene) }
}
