import type { BoardFeature, BoardModelManifest, BoardHotspot } from '../components/board/boardSceneTypes'

export const esp32InspectionR19Approval = 'cdc3f3227c716c40b7187f4c7d27ac5b1bcfd3d1acda57e00b52cb2f7252b7d5'
export const esp32InspectionR19DataSha256 = '4f5b135a8d1c42dcdd2ae9ba93395f07d9117d89bfe7d81b9944ca5076600ba3'
const legacyId = 'esp32-devkit-v1-30pin', catalogId = 'esp32-devkit'
type SourceFile = { path: string; sha256: string }
type SourceRecord = {
  reference: string; featureId: string; recordMode: string; originalFeatureId?: string; sourceNodeName?: string
  valueLiteral: string; footprint: string
  sourcePcbPlacement: { xMm: number; yMm: number; rotationDeg: number; side: 'front' | 'back' }
  sourcePads: { sourceRow: number; number: string; net: string | null }[]
}
type Dataset = { schemaVersion: number; approvalSha256: string; board: {
  catalogId: string; legacyModelId: string; revision: string; assetPath: string; assetSha256: string
  originalFeatureIds: string[]; sourceFiles: SourceFile[]; records: SourceRecord[]
}; scenes: { sceneId: string; path: string; sha256: string }[] }
export type Esp32PadLookupR19 = Readonly<SourceRecord & { boardId: string; revision: string; sourceFiles: SourceFile[]; approvalSha256: string; dataSha256: string }>
type Extension = BoardFeature & { sourcePadLookupR19?: Esp32PadLookupR19; sourcePadLookupFailureR19?: string }
const validated = new WeakSet<Esp32PadLookupR19>()
function freeze<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) { Object.values(value).forEach(freeze); Object.freeze(value) }
  return value
}
export async function validateEsp32InspectionR19(raw: unknown): Promise<Dataset> {
  const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(raw, null, 2) + '\n')))].map(b => b.toString(16).padStart(2, '0')).join('')
  if (hash !== esp32InspectionR19DataSha256) throw Error('R19 source dataset SHA-256 mismatch')
  const data = raw as Dataset
  if (data.schemaVersion !== 1 || data.approvalSha256 !== esp32InspectionR19Approval || data.board.legacyModelId !== legacyId || data.board.catalogId !== catalogId) throw Error('R19 configuration mismatch')
  return freeze(data)
}
let pending: Promise<Dataset> | undefined
function loadData(): Promise<Dataset> {
  return pending ??= import('../data/esp32IndividualInspectionR19.json').then(m => validateEsp32InspectionR19(m.default)).catch(error => { pending = undefined; throw error })
}
export function getEsp32PadLookupR19(feature: BoardFeature | undefined, boardId: string): Esp32PadLookupR19 | undefined {
  const value = (feature as Extension | undefined)?.sourcePadLookupR19
  return value && validated.has(value) && (boardId === catalogId || boardId === legacyId) && value.boardId === catalogId && value.featureId === feature?.id
    && value.reference === feature.designator && value.footprint === feature.cadFootprint?.footprint && value.valueLiteral === feature.cadFootprint.value
    && value.dataSha256 === esp32InspectionR19DataSha256 && value.approvalSha256 === esp32InspectionR19Approval ? value : undefined
}
function sourceFeature(record: SourceRecord, original?: BoardFeature): BoardFeature {
  const point = record.sourcePcbPlacement, hasBody = Boolean(record.sourceNodeName)
  const name = record.reference.startsWith('C') ? 'tụ điện' : record.reference.startsWith('R') && record.reference !== 'REF**' ? 'điện trở' : record.reference.startsWith('Q') ? 'transistor' : record.reference.startsWith('J') ? 'header' : 'hình vẽ nguồn'
  return { ...(original ?? {
    id: record.featureId, name: `${record.reference} · ${record.valueLiteral || record.footprint} · ${name}`,
    plainDescription: `${record.reference} theo PCB của ESP32 Dev Kit Clone Brij Modi; giá trị nguyên văn ${record.valueLiteral || '(trống)'}. ${hasBody ? 'Chọn riêng đúng thân nguồn đang có trong model.' : 'Chỉ tra cứu qua danh sách; chưa gán hình học.'}`,
    technicalRole: `Footprint nguồn ${record.footprint}; ${record.sourcePads.length} dòng pad trên PCB. Chưa đối chiếu độc lập đồ thị schematic hoặc xác minh lắp thực tế.`,
    connection: 'Tra cứu net PCB, không thêm chân nối dây, GPIO hay mô phỏng linh kiện nội bộ.',
    safetyNote: 'Chỉ đúng thiết kế clone tham chiếu này; không áp dụng tự động cho mọi DevKit V1. Hình học tham chiếu không chứng nhận điện hay board thật.',
    relatedLessonPartIds: [], roleEvidence: 'unverified' as const, placementEvidence: 'cad' as const,
  }), designator: record.reference, cadFootprint: {
    reference: record.reference, value: record.valueLiteral, footprint: record.footprint,
    x: point.xMm, y: point.yMm, rotation: point.rotationDeg, side: point.side, has3dBody: hasBody,
  } }
}
export async function withEsp32IndividualInspectionR19(model: BoardModelManifest, loader: () => Promise<unknown> = loadData): Promise<BoardModelManifest> {
  // Catalog alias and model identity are deliberately different; never infer other clones.
  if (model.id !== legacyId) return model
  const raw = await loader(), data = loader === loadData ? raw as Dataset : await validateEsp32InspectionR19(raw), source = data.board
  if (model.assetUrl.split(/[?#]/, 1)[0] !== source.assetPath || model.assetVersion !== source.assetSha256.slice(0, 12)) throw Error('R19 source asset mismatch')
  const ids = model.features.map(f => f.id), allowed = new Set([...source.originalFeatureIds, ...source.records.map(r => r.featureId)])
  if (new Set(ids).size !== ids.length || ids.some(id => !allowed.has(id)) || source.originalFeatureIds.some(id => !ids.includes(id))) throw Error('R19 missing or duplicate original identity')
  for (const scene of data.scenes) {
    const current = model.scenes.find(s => s.id === scene.sceneId)
    if (!current || current.assetUrl.split(/[?#]/, 1)[0] !== scene.path.replace(/^public/, '') || current.assetVersion !== scene.sha256.slice(0, 12)) throw Error('R19 scene asset mismatch')
    for (const record of source.records.filter(r => r.sourceNodeName)) {
      if (!current.hotspots.some(h => h.featureId === record.originalFeatureId && h.nodeNames.includes(record.sourceNodeName!))) throw Error('R19 source node or parent missing')
    }
  }
  const existing = model.features.filter(f => (f as Extension).sourcePadLookupR19)
  if (existing.length || ids.some(id => !source.originalFeatureIds.includes(id))) {
    if (model.features.length !== 33 || existing.length !== 26 || source.records.some(r => !getEsp32PadLookupR19(model.features.find(f => f.id === r.featureId), catalogId))) throw Error('R19 partial or forged source metadata')
    for (const scene of model.scenes) for (const r of source.records.filter(r => r.sourceNodeName)) {
      if (scene.hotspots.find(h => h.nodeNames.includes(r.sourceNodeName!))?.featureId !== r.featureId) throw Error('R19 partial child node metadata')
    }
    return model
  }
  const features = model.features.map(feature => {
    const record = source.records.find(r => r.featureId === feature.id)
    return record ? sourceFeature(record, feature) : feature
  })
  features.push(...source.records.filter(r => !source.originalFeatureIds.includes(r.featureId)).map(r => sourceFeature(r)))
  const enriched = features.map(feature => {
    const record = source.records.find(r => r.featureId === feature.id)
    if (!record) return feature
    const { sourcePadLookupFailureR19: _failure, ...clean } = feature as Extension
    const lookup = freeze({ ...record, boardId: catalogId, revision: source.revision, sourceFiles: source.sourceFiles,
      approvalSha256: esp32InspectionR19Approval, dataSha256: esp32InspectionR19DataSha256 })
    validated.add(lookup)
    return { ...clean, sourcePadLookupR19: lookup }
  })
  const children: BoardHotspot[] = source.records.filter(r => r.recordMode === 'new-child-of-existing-group').map(r => ({
    id: `hotspot-${r.featureId}`, featureId: r.featureId, label: enriched.find(f => f.id === r.featureId)!.name, nodeNames: [r.sourceNodeName!],
  }))
  return { ...model, features: enriched, hotspots: [...children, ...model.hotspots],
    scenes: model.scenes.map(scene => ({ ...scene, hotspots: [...children, ...scene.hotspots] })) }
}

/** Only hide a group when one of its actual source children is in this hit set. */
export function prioritizeEsp32SourceChildrenR19<T extends { id: string }>(features: readonly T[]): T[] {
  const parents = new Set<string>()
  for (const feature of features) {
    if (/^esp32-r19-source-[rc][1-6]$/.test(feature.id)) parents.add('board-passives')
    if (/^esp32-r19-source-q[12]$/.test(feature.id)) parents.add('boot-reset-control')
    if (/^esp32-r19-source-j[23]$/.test(feature.id)) parents.add('pin-headers')
  }
  return features.filter(feature => !parents.has(feature.id))
}
export function withEsp32InspectionFailureR19(model: BoardModelManifest): BoardModelManifest {
  if (model.id !== legacyId) return model
  return { ...model, features: model.features.map(feature => {
    const { sourcePadLookupR19: _lookup, ...clean } = feature as Extension
    return { ...clean, sourcePadLookupFailureR19: `${catalogId}:${feature.id}` }
  }) }
}
export function getEsp32InspectionFailureR19(feature: BoardFeature | undefined, boardId: string): boolean {
  return Boolean(feature && (boardId === catalogId || boardId === legacyId) && (feature as Extension).sourcePadLookupFailureR19 === `${catalogId}:${feature.id}`)
}
