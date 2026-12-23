import type { BoardModelManifest } from '../components/board/boardSceneTypes'
import data from '../data/arduinoAssemblyVariantR36.json'

/** Assembly status for the two locked release packages, not a physical-unit assertion. */
export function withArduinoAssemblyVariantR36(model: BoardModelManifest): BoardModelManifest {
  const target = data.targets.find(item => item.boardId === model.id && item.assetUrl === model.assetUrl && item.assetVersion === model.assetVersion)
  if (!target) return model
  const ids = new Set(target.featureIds)
  return { ...model, features: model.features.map(feature => !ids.has(feature.id) || !feature.pcbLookup
    || feature.pcbLookup.revision !== target.revision || feature.cadFootprint?.has3dBody !== false ? feature : {
      ...feature,
      name: feature.name.endsWith(' (DNP)') ? feature.name : feature.name + ' (DNP)',
      safetyNote: `DNP · gói assembly Arduino ${target.sku} ghi không lắp tại vị trí này. Giữ pad/net để tra cứu; dữ liệu đồng và kem hàn không chứng minh linh kiện đã lắp. Chưa kiểm board thật hoặc các revision khác.`,
    }), hotspots: model.hotspots.map(spot => ids.has(spot.featureId)
      ? { ...spot, label: spot.label.endsWith(' (DNP)') ? spot.label : spot.label + ' (DNP)' } : spot),
    scenes: model.scenes.map(scene => scene.id !== 'pcb' ? scene : { ...scene, hotspots: scene.hotspots.map(spot => ids.has(spot.featureId)
      ? { ...spot, label: spot.label.endsWith(' (DNP)') ? spot.label : spot.label + ' (DNP)' } : spot) }),
  }
}
