import type { BoardModelManifest } from '../components/board/boardSceneTypes'
import type { ParsedBoardGlb } from '../components/board/glbParser'
import data from '../data/xiaoC3UsbReferenceR34.json'
import { isXiaoC3ReferenceBoard } from './xiaoC3SwitchReferenceR33'

export const xiaoC3UsbR34 = data
const note = 'R34 hiển thị vỏ, mép vát và lưỡi cách điện theo kích thước STEP Seeed đời trước. Chân neo và dung sai lắp của board v1.3 còn chờ xác minh. Tra pad và net từ PCB v1.3.'

export function withXiaoC3UsbInspectionR34(model: BoardModelManifest): BoardModelManifest {
  if (!isXiaoC3ReferenceBoard(model) || model.assetVersion !== data.baseSha256.slice(0, 12)) return model
  const hotspots = (spots: BoardModelManifest['hotspots']) => spots.map(spot => spot.featureId === data.featureId
    ? { ...spot, nodeNames: [data.nodeName] } : spot)
  return {
    ...model,
    features: model.features.map(feature => feature.id !== data.featureId ? feature : {
      ...feature, topReference: { nodeName: data.nodeName, source: data.source, sourceLabel: 'STEP tham chiếu Seeed',
        note, verifiedBoardOverlay: true, allowImageEdgeRounding: true, primitives: [data.topArt] },
    }),
    hotspots: hotspots(model.hotspots),
    scenes: model.scenes.map(scene => scene.id !== 'pcb' ? scene : { ...scene, hotspots: hotspots(scene.hotspots) }),
  }
}

export function composeXiaoC3UsbReferenceR34(base: ParsedBoardGlb, patch: ParsedBoardGlb): ParsedBoardGlb {
  const [bounds] = patch.nodeBounds
  const matches = (value: number, target: number) => Math.abs(value * 1000 - target) < 0.001
  if (patch.nodeBounds.length !== 1 || bounds.nodeName !== data.nodeName
    || patch.batches.length !== 3 || patch.batches.some(batch => batch.nodeName !== data.nodeName)
    || base.nodeBounds.some(item => item.nodeName === data.nodeName)
    || !bounds.min.every((value, axis) => matches(value, data.boundsMm.min[axis]))
    || !bounds.max.every((value, axis) => matches(value, data.boundsMm.max[axis]))) {
    throw new Error('R34 geometry identity or envelope mismatch')
  }
  return { batches: [...base.batches, ...patch.batches], nodeBounds: [...base.nodeBounds, bounds] }
}
