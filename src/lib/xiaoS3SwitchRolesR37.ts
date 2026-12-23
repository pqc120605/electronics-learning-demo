import type { BoardModelManifest } from '../components/board/boardSceneTypes'
import data from '../data/xiaoS3SwitchRolesR37.json'

/** Same R27 bodies and identities; electrical roles remain scoped to Eagle v1.1. */
export function withXiaoS3SwitchRolesR37(model: BoardModelManifest): BoardModelManifest {
  if (model.id !== data.boardId || model.assetUrl.split(/[?#]/, 1)[0] !== data.assetPath
    || model.assetVersion !== data.assetSha256.slice(0, 12)) return model
  const valid = new Map(data.entries.filter(part => model.features.some(feature => feature.id === part.featureId
    && feature.sourceInspection?.nodeName === part.nodeName)).map(part => [part.featureId, part]))
  const spots = (items: BoardModelManifest['hotspots']) => items.map(spot => valid.has(spot.featureId)
    ? { ...spot, label: valid.get(spot.featureId)!.label } : spot)
  return { ...model, features: model.features.map(feature => {
    const part = valid.get(feature.id)
    return !part ? feature : { ...feature, name: part.label, technicalRole: part.role, roleEvidence: 'source-backed',
      connection: `Vị trí ${part.markOnSourceArt} theo ảnh cùng gói STEP. Chức năng ${part.eagleReference} theo Eagle v1.1.`,
      safetyNote: 'Thân STEP v2 giữ nguyên. Chức năng điện theo Eagle v1.1; chưa xác minh retail revision hoặc mapping pad lên STEP. Nút chỉ để tra cứu, chưa thực thi reset/nạp firmware.',
    }
  }), hotspots: spots(model.hotspots), scenes: model.scenes.map(scene => scene.id === 'pcb' ? { ...scene, hotspots: spots(scene.hotspots) } : scene) }
}
