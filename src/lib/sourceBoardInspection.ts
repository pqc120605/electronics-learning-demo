import type { BoardFeature, BoardHotspot, BoardModelManifest } from '../components/board/boardSceneTypes'
import { withNanoEverySot363InspectionR32 } from './nanoEverySot363ReferenceR32'
import { withXiaoS3SwitchRolesR37 } from './xiaoS3SwitchRolesR37'
import { getArduinoInspectionAsset, hasSourcePrimitiveModel, loadAdafruitSourceInspection, loadArduinoSourceInspection, loadNanoEverySourceInspection, loadXiaoS3SourceInspection, sourceInspectionPath } from './sourcePrimitiveInspection'

type InspectionItem = { featureId: string; nodeName: string | null }
const groupLabel = 'Nhóm linh kiện CAD nguồn'
const roleUnknown = 'Chưa xác minh chức năng điện riêng của linh kiện này.'
const bodyUnavailable = 'Hình học thân riêng chưa khả dụng trong phiên này.'

function withInspectionItems(model: BoardModelManifest, features: BoardFeature[], items: readonly InspectionItem[], groupId: string, originNode: string, revision: string) {
  const baseById = new Map(model.features.map(feature => [feature.id, feature]))
  const byId = new Map(features.map(feature => [feature.id, feature]))
  for (const { featureId, nodeName } of items) {
    const feature = byId.get(featureId) ?? baseById.get(featureId)
    if (feature) byId.set(featureId, { ...feature, sourceInspection: { groupId, nodeName: nodeName ?? undefined } })
  }
  const members = [...new Set(items.flatMap(item => item.nodeName ? [item.nodeName] : []))]
  const existingGroup = baseById.get(groupId)
  const group: BoardFeature = { ...existingGroup, id: groupId, name: groupLabel,
    plainDescription: `Nhóm hình học của ${revision}. Chọn từng mục để xem chi tiết nguồn.`,
    technicalRole: 'Nhóm tham chiếu gồm nhiều cụm hoặc thân linh kiện.', connection: 'Tra pad/net ở từng mục khi nguồn có dữ liệu.',
    safetyNote: 'Vị trí và trạng thái lắp trên phần cứng thật chưa được xác nhận.',
    relatedLessonPartIds: [], roleEvidence: 'unverified', placementEvidence: 'cad', sourceInspection: { groupId } }
  const indexed = items.flatMap(({ featureId, nodeName }): BoardHotspot[] => {
    const feature = byId.get(featureId)
    return feature ? [{ id: featureId, featureId, label: feature.name, nodeNames: nodeName ? [nodeName] : [] }] : []
  })
  const updates = new Map(indexed.map(spot => [spot.featureId, spot]))
  const update = (hotspots: BoardHotspot[]) => {
    const old = new Set(hotspots.map(spot => spot.featureId))
    return [...hotspots.filter(spot => spot.featureId !== groupId).map(spot => {
      const replacement = updates.get(spot.featureId)
      return replacement ? { ...spot, nodeNames: [...new Set([...spot.nodeNames, ...replacement.nodeNames])] } : spot
    }), ...indexed.filter(spot => !old.has(spot.featureId)), { id: groupId, featureId: groupId, label: groupLabel, nodeNames: [...members, originNode] }]
  }
  return { ...model, features: [...model.features.filter(feature => feature.id !== groupId).map(feature => byId.get(feature.id) ?? feature),
    ...features.filter(feature => !baseById.has(feature.id)).map(feature => byId.get(feature.id)!), group], hotspots: update(model.hotspots),
    scenes: model.scenes.map(scene => scene.id === 'pcb' ? { ...scene, hotspots: update(scene.hotspots) } : scene) }
}

async function arduinoInspection(model: BoardModelManifest, alias: NonNullable<ReturnType<typeof getArduinoInspectionAsset>>) {
  const assetVersion = alias.sha256.slice(0, 12)
  const partition = { ...model, assetUrl: alias.assetUrl, assetVersion,
    scenes: model.scenes.map(scene => scene.id === 'pcb' ? { ...scene, assetUrl: alias.assetUrl, assetVersion } : scene),
  }
  const records = await loadArduinoSourceInspection().catch(() => [])
  const data = records.find(item => item.boardId === model.id && item.assetUrl === alias.assetUrl && item.sha256 === alias.sha256)
  if (!data) return { ...partition, sourceInspectionUnavailable: true as const, sourceGeometryRecordsUnavailable: true as const }
  const features = data.items.map((item): BoardFeature => ({
    id: item.featureId, designator: item.reference, name: [item.reference, item.value || 'Chưa có giá trị trong PCB'].join(' · '),
    plainDescription: `STEP Arduino ${data.revision}. Mã và footprint được đối chiếu với PCB nguồn.`, technicalRole: roleUnknown,
    connection: 'Pad và net là dữ liệu tra cứu của PCB nguồn.', safetyNote: 'Chưa xác nhận linh kiện thực tế được lắp.',
    placementReason: `Tên mesh STEP nguồn: ${item.sourceMeshNames.filter(Boolean).join(', ') || 'không có'}.`,
    placementEvidence: 'cad', roleEvidence: 'unverified', relatedLessonPartIds: [],
    pcbLookup: { boardId: data.boardId, revision: data.revision, drawingOnly: false }, cadFootprint: {
      reference: item.reference, value: item.value ?? '', footprint: item.footprint, x: item.pcbOriginMm[0], y: item.pcbOriginMm[1],
      rotation: item.pcbRotationDeg, side: item.layer === 'B.Cu' ? 'back' : 'front', has3dBody: true, pads: item.pads,
    },
  }))
  return withInspectionItems(partition, features, data.items, data.groupId, data.groupNode, data.revision)
}

/** Render-asset alias for callers whose pin profile or 2D pixels belong to the immutable source GLB. */
export function sourceInspectionAssetUrl(boardId: string, url: string) {
  return getArduinoInspectionAsset(boardId, url)?.assetUrl ?? url
}

export function getAdditionalSourcePadLookup(feature: BoardFeature | undefined, boardId: string) {
  const lookup = feature?.pcbLookup
  if (!feature?.cadFootprint || lookup?.boardId !== boardId) return undefined
  const footprint = feature.cadFootprint
  return { reference: footprint.reference, revision: lookup.revision, pads: footprint.pads ?? [],
    packageLabel: footprint.footprint, rotation: footprint.rotation, source: lookup.source ?? 'PCB', drawingOnly: lookup.drawingOnly }
}

export function withAdafruitSourceInspection(
  model: BoardModelManifest,
  records: Awaited<ReturnType<typeof loadAdafruitSourceInspection>>,
): BoardModelManifest {
  if (records?.boardId === model.id && records.assetPath === sourceInspectionPath(model.assetUrl)) {
    return withInspectionItems(model, [], records.items, records.groupId, records.sourceNode, records.revision)
  }
  return { ...model, sourceInspectionUnavailable: true, sourceGeometryRecordsUnavailable: true }
}

export async function withSourceBoardInspection(model: BoardModelManifest): Promise<BoardModelManifest> {
  const path = sourceInspectionPath(model.assetUrl)
  const alias = getArduinoInspectionAsset(model.id, model.assetUrl)
  if (alias) return arduinoInspection(model, alias)
  const nanoEvery = model.id === 'arduino-nano-every' ? await loadNanoEverySourceInspection(path).catch(() => undefined) : undefined
  if (nanoEvery?.boardId === model.id && nanoEvery.assetPath === path) {
    const before = new Map(model.features.map(feature => [feature.id, feature]))
    const features = nanoEvery.items.map((item): BoardFeature => {
      const previous = before.get(item.featureId)
      const dnp = item.population === 'explicit-source-DNP'
      const body = Boolean(item.nodeName)
      return {
        id: item.featureId, designator: item.reference, name: `${item.reference} · ${item.value || 'Tra cứu nguồn'}${dnp ? ' (DNP)' : ''}`,
        plainDescription: body ? 'Thân tham chiếu hiện có. Kích thước và hướng hiển thị có thể khác package nguồn.' : 'Mục tra cứu trong dữ liệu vị trí linh kiện của hãng.',
        technicalRole: 'Tra cứu ký hiệu và giá trị nguyên văn từ hồ sơ Nano Every V4.0.',
        connection: 'Các dòng pad/net của hồ sơ nguồn. Net để trống là chưa có tên trong nguồn.',
        relatedLessonPartIds: [], placementEvidence: 'cad', roleEvidence: 'unverified', ...previous,
        safetyNote: dnp ? 'DNP · hãng đánh dấu vị trí này không lắp. Thân có trong model tham chiếu không chứng minh linh kiện đã lắp.'
          : !body ? 'Model hiện tại chưa có thân để chọn trên bề mặt. Xem mục này trong danh sách.' : previous?.safetyNote ?? roleUnknown,
        pcbLookup: { boardId: nanoEvery.boardId, revision: nanoEvery.revision, source: 'MNT và sơ đồ', drawingOnly: /^FD\d+$/.test(item.reference) },
        cadFootprint: { reference: item.reference, value: item.value ?? '', footprint: item.value ?? 'Chưa ghi package trong nguồn',
          x: item.sourcePlacementMm[0], y: item.sourcePlacementMm[1], rotation: item.sourceRotationDeg,
          side: 'front', has3dBody: body, pads: item.pads },
      }
    })
    return withInspectionItems(model, features, nanoEvery.items, nanoEvery.groupId, nanoEvery.sourceNode, nanoEvery.revision)
  }
  if (model.id.startsWith('adafruit-') && hasSourcePrimitiveModel(path)) {
    return withAdafruitSourceInspection(model, await loadAdafruitSourceInspection(path).catch(() => undefined))
  }
  const xiaoS3 = model.id === 'seeed-xiao-esp32-s3' ? await loadXiaoS3SourceInspection(path).catch(() => undefined) : undefined
  if (xiaoS3?.boardId === model.id && xiaoS3.assetPath === path) {
    const features = xiaoS3.items.map((item): BoardFeature => ({ id: item.featureId, name: item.label,
      plainDescription: `${xiaoS3.revision}. ${item.sourceInstance ? item.sourceInstance + ' · ' : ''}Mục STEP ${item.occurrences.join(', ')}.`,
      technicalRole: item.role, connection: 'Tra cứu cụm cơ khí STEP.',
      safetyNote: 'Chưa xác minh đúng biến thể bán lẻ, sơ đồ chân hoặc chức năng trên phần cứng thật.',
      relatedLessonPartIds: [], placementEvidence: 'cad', roleEvidence: 'unverified',
    }))
    return withXiaoS3SwitchRolesR37(withInspectionItems(model, features, xiaoS3.items, xiaoS3.groupId, xiaoS3.sourceNode, xiaoS3.revision))
  }
  return hasSourcePrimitiveModel(path) ? { ...model, sourceInspectionUnavailable: true, sourceGeometryRecordsUnavailable: true } : model
}

export function prioritizeIndividualSourceInspection<T extends BoardFeature>(features: T[]): T[] {
  const groups = new Set(features.flatMap(feature => feature.sourceInspection?.nodeName ? [feature.sourceInspection.groupId] : []))
  if (!groups.size) return features
  return features.filter(feature => !groups.has(feature.id))
}

export function sourceInspectionForVisibleGeometry(model: BoardModelManifest, nodeNames: Set<string>, sourceVerified?: boolean): BoardModelManifest {
  if (model.id === 'seeed-xiao-esp32c3' && !nodeNames.has('REFERENCE_R12_Q1')) {
    model = {
      ...model, sourceInspectionUnavailable: true,
      features: model.features.map(feature => feature.id === 'cad-q1' && feature.cadFootprint
        ? { ...feature, cadFootprint: { ...feature.cadFootprint, has3dBody: false } } : feature),
    }
  }
  if (sourceVerified !== false) model = withNanoEverySot363InspectionR32(model, nodeNames)
  const missingReferences = new Set<string>()
  if (model.features.some(feature => feature.topReference)) {
    const features = model.features.map(feature => {
      const reference = feature.topReference
      if (!reference || !feature.cadFootprint) return feature
      if ((sourceVerified === false && !reference.verifiedBoardOverlay) || !nodeNames.has(reference.nodeName)) {
        missingReferences.add(feature.id)
        return { ...feature, topReference: undefined }
      }
      return { ...feature, safetyNote: reference.note, cadFootprint: { ...feature.cadFootprint, has3dBody: true } }
    })
    model = { ...model, features, sourceInspectionUnavailable: missingReferences.size ? true : model.sourceInspectionUnavailable }
  }
  const group = model.features.find(feature => feature.sourceInspection?.groupId === feature.id)
  if (!group) return model
  const missing = new Set(model.features.flatMap(feature => {
    const owner = feature.sourceInspection
    return owner?.groupId === group.id && owner.nodeName && !nodeNames.has(owner.nodeName) ? [feature.id] : []
  }))
  const incomplete = missing.size > 0 || sourceVerified === false

  // Keep source labels in the list, and keep only the genuine source bounds in the scene.
  const filter = (hotspots: BoardHotspot[]) => hotspots.map(spot => spot.featureId !== group.id && !missing.has(spot.featureId) && !missingReferences.has(spot.featureId) ? spot : {
    ...spot, nodeNames: spot.nodeNames.filter(name => nodeNames.has(name)),
  })
  return { ...model, hotspots: filter(model.hotspots), scenes: model.scenes.map(scene => scene.id === 'pcb' ? { ...scene, hotspots: filter(scene.hotspots) } : scene),
    features: !incomplete ? model.features : model.features.map(feature => {
      if (feature.id === group.id) return { ...feature, name: 'Nhóm linh kiện CAD nguồn · chưa xác minh thân riêng',
        safetyNote: 'Chưa xác minh được đầy đủ hình học đúng phiên bản cho các thân riêng. Mô hình nguồn vẫn xem được.' }
      if (!missing.has(feature.id)) return feature
      return { ...feature, safetyNote: feature.safetyNote.endsWith(bodyUnavailable) ? feature.safetyNote : `${feature.safetyNote} ${bodyUnavailable}`,
        cadFootprint: feature.cadFootprint && { ...feature.cadFootprint, has3dBody: false } }
    }) }
}
