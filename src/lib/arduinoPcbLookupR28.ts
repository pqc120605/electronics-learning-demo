import type { BoardFeature, BoardHotspot, BoardModelManifest } from '../components/board/boardSceneTypes'
import type sourceRecords from '../data/arduinoPcbLookupR28.json'

const familyLabels: Record<string, string> = {
  'component-footprint': 'Footprint linh kiện',
  'test-pad': 'Điểm đo trên PCB',
  'solder-jumper': 'Cầu hàn trên PCB',
  fiducial: 'Dấu căn chỉnh quang học',
}

export function withArduinoPcbLookupR28(model: BoardModelManifest, source: typeof sourceRecords): BoardModelManifest {
  const target = source.targets.find(target => target.boardId === model.id && target.assetUrl === model.assetUrl)
  if (!target) return model

  const featureIds = new Set(model.features.map(feature => feature.id))
  const features = target.items.filter(item => !featureIds.has(item.featureId)).map((item): BoardFeature => {
    const isDnp = item.population === 'source-explicit-dnp'
    const side = item.layer === 'B.Cu' ? 'back' : 'front'
    return {
      id: item.featureId,
      designator: item.reference,
      name: `${item.reference} · ${item.value || familyLabels[item.family]}${isDnp ? ' (DNP)' : ''}`,
      plainDescription: `${familyLabels[item.family]} · mặt ${side === 'back' ? 'dưới' : 'trên'} · ${target.revision}.`,
      technicalRole: 'Chức năng điện riêng chưa được xác minh.',
      connection: 'Tra cứu pad và net trong PCB nguồn.',
      safetyNote: isDnp ? 'DNP · hồ sơ PCB ghi không lắp tại vị trí này. Chỉ tra cứu trong danh sách.'
        : 'Hồ sơ PCB chưa xác nhận trạng thái lắp. Vị trí này chưa có thân 3D được xác minh.',
      relatedLessonPartIds: [], roleEvidence: 'unverified', placementEvidence: 'cad',
      cadFootprint: { reference: item.reference, value: item.value, footprint: item.footprint,
        x: item.sourcePlacementMm[0], y: item.sourcePlacementMm[1], rotation: item.rotationDeg,
        side, has3dBody: false, pads: item.pads },
      pcbLookup: { boardId: target.boardId, revision: target.revision, drawingOnly: item.family === 'fiducial' },
    }
  })
  const listEntries = features.map((feature): BoardHotspot => ({ id: feature.id, featureId: feature.id, label: feature.name, nodeNames: [] }))
  return { ...model, features: [...model.features, ...features], hotspots: [...model.hotspots, ...listEntries],
    scenes: model.scenes.map(scene => scene.id === 'pcb' ? { ...scene, hotspots: [...scene.hotspots, ...listEntries] } : scene) }
}
