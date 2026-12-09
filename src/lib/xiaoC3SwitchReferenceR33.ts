import type { BoardFeature, BoardModelManifest } from '../components/board/boardSceneTypes'
import type { ParsedBoardGlb } from '../components/board/glbParser'
import data from '../data/xiaoC3SwitchReferenceBodiesR33.json'

export const xiaoC3SwitchR33 = data
const note = 'Thân tham chiếu R33 cao 1,70 mm theo STEP Seeed đời trước. Chiều cao lắp trên board v1.3 chưa được đo. Chỉ tra cứu hình dạng và chức năng nút.'

export function isXiaoC3ReferenceBoard(model: Pick<BoardModelManifest, 'id' | 'assetUrl' | 'assetVersion'>) {
  return model.id === data.boardId && model.assetUrl.split(/[?#]/, 1)[0] === data.basePath
    && model.assetVersion === data.baseSha256.slice(0, 12)
}

export function withXiaoC3SwitchInspectionR33(model: BoardModelManifest): BoardModelManifest {
  if (!isXiaoC3ReferenceBoard(model)) return model
  const features = model.features.map((feature): BoardFeature => {
    const part = data.parts.find(item => item.featureId === feature.id)
    if (!part) return feature
    return {
      ...feature,
      topReference: {
        nodeName: part.nodeName, source: data.source, sourceLabel: 'Bản vẽ họ nút TD-1183',
        note, verifiedBoardOverlay: true,
        primitives: part.primitives.map(primitive => ({ ...primitive, shape: primitive.shape === 'ellipse' ? 'ellipse' : undefined })),
      },
    }
  })
  const addNodes = (hotspots: BoardModelManifest['hotspots']) => hotspots.map(spot => {
    const part = data.parts.find(item => item.featureId === spot.featureId)
    return part ? { ...spot, nodeNames: [part.nodeName] } : spot
  })
  return {
    ...model, features, hotspots: addNodes(model.hotspots),
    scenes: model.scenes.map(scene => scene.id === 'pcb' ? { ...scene, hotspots: addNodes(scene.hotspots) } : scene),
  }
}

export function composeXiaoC3SwitchReferenceR33(base: ParsedBoardGlb, patch: ParsedBoardGlb): ParsedBoardGlb {
  const near = (actual: number, expected: number) => Math.abs(actual * 1000 - expected) < 0.001
  if (patch.nodeBounds.length !== data.parts.length || patch.batches.length !== data.parts.length * 2) {
    throw new Error('R33 geometry count mismatch')
  }
  for (const part of data.parts) {
    const node = patch.nodeBounds.find(item => item.nodeName === part.nodeName)
    const shapes = patch.batches.filter(batch => batch.nodeName === part.nodeName)
    if (!node || shapes.length !== 2 || base.nodeBounds.some(item => item.nodeName === part.nodeName)
      || !node.min.every((value, axis) => near(value, part.boundsMm.min[axis]))
      || !node.max.every((value, axis) => near(value, part.boundsMm.max[axis]))) {
      throw new Error('R33 geometry identity or envelope mismatch: ' + part.reference)
    }
  }
  return { batches: [...base.batches, ...patch.batches], nodeBounds: [...base.nodeBounds, ...patch.nodeBounds] }
}
