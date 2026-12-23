import type { BoardModelManifest } from '../components/board/boardSceneTypes'
import type { ParsedBoardGlb } from '../components/board/glbParser'
import data from '../data/xiaoC3X4ReferenceR35.json'
import { isXiaoC3ReferenceBoard } from './xiaoC3SwitchReferenceR33'

export const xiaoC3X4R35 = data
export function withXiaoC3X4ReferenceR35(model: BoardModelManifest): BoardModelManifest {
  if (!isXiaoC3ReferenceBoard(model) || model.assetVersion !== data.baseSha256.slice(0, 12)) return model
  const spots = (items: BoardModelManifest['hotspots']) => items.map(spot => spot.featureId === data.featureId ? { ...spot, nodeNames: [data.nodeName] } : spot)
  return { ...model, features: model.features.map(feature => feature.id !== data.featureId ? feature : { ...feature,
    topReference: { nodeName: data.nodeName, source: data.source, sourceLabel: 'Footprint X4 v1.3', verifiedBoardOverlay: true,
      note: 'R35 · hộp tham khảo 2,00 × 1,60 × 0,50 mm theo tên footprint X4. Courtyard rộng 1,524 mm khác thân danh định 1,600 mm. Chưa có bản vẽ hãng hoặc kiểm lắp thật; không dựng chân, pad mới hoặc mô phỏng clock.',
      primitives: [data.topArt] },
  }), hotspots: spots(model.hotspots), scenes: model.scenes.map(scene => scene.id === 'pcb' ? { ...scene, hotspots: spots(scene.hotspots) } : scene) }
}

export function composeXiaoC3X4R35(base: ParsedBoardGlb, patch: ParsedBoardGlb): ParsedBoardGlb {
  const box = patch.nodeBounds[0]
  if (patch.nodeBounds.length !== 1 || patch.batches.length !== 1 || box.nodeName !== data.nodeName
    || patch.batches[0].nodeName !== data.nodeName || base.nodeBounds.some(node => node.nodeName === data.nodeName)
    || (['min', 'max'] as const).some(key => box[key].some((value, axis) => Math.abs(value * 1000 - data.boundsMm[key][axis]) > .001))) throw Error('R35: hình học X4 không khớp')
  return { batches: [...base.batches, ...patch.batches], nodeBounds: [...base.nodeBounds, box] }
}
