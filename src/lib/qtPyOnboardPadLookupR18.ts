import type { BoardFeature, BoardModelManifest } from '../components/board/boardSceneTypes'
import type { FeatherPadRowR17 } from './featherOnboardPadLookupR17'
import { loadQtPyPadLookupRecords } from './sourcePrimitiveInspection'

export const qtPyPadLookupR18Approval = 'a9f36d0c673b984f673677aed35e7160f84a517dd0c023fc2315ed3e6b75fe9d'
export const qtPyPadLookupR18DataSha256 = '1eb9238bf73bdd933f3b9467623ca3cffa3f54e9c5ef9b0ba9a67d1935986b25'
const target = 'adafruit-qtpy-esp32-c3-5405'
type SourceFile = { path: string; sha256: string }
type RecordR18 = {
  reference: string; featureId: string; existingFeature: boolean; recordClass: string
  package: string; valueLiteral: string; pads: FeatherPadRowR17[]
  sourceLayers?: string[]
  sourcePlacement?: { xMm: number; yMm: number; rotationDeg: number; rotationLiteral: string; side: 'front' | 'back' }
}
type Dataset = { schemaVersion: number; approvalSha256: string; board: {
  boardId: string; revision: string; assetPath: string; assetSha256: string
  originalFeatureIds: string[]; sourceFiles: SourceFile[]; records: RecordR18[]
} }
export type QtPyPadLookupR18 = Readonly<RecordR18 & { boardId: string; revision: string; sourceFiles: SourceFile[]; approvalSha256: string; dataSha256: string }>
type Extension = BoardFeature & { sourcePadLookupR18?: QtPyPadLookupR18; sourcePadLookupFailureR18?: string }
const validated = new WeakSet<QtPyPadLookupR18>()
function freeze<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) { Object.values(value).forEach(freeze); Object.freeze(value) }
  return value
}
export async function validateQtPyPadLookupR18(raw: unknown): Promise<Dataset> {
  const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(raw, null, 2) + '\n')))].map(b => b.toString(16).padStart(2, '0')).join('')
  if (hash !== qtPyPadLookupR18DataSha256) throw Error('R18 source dataset SHA-256 mismatch')
  const data = raw as Dataset
  if (data.schemaVersion !== 1 || data.approvalSha256 !== qtPyPadLookupR18Approval || data.board.boardId !== target) throw Error('R18 configuration mismatch')
  return freeze(data)
}
let pending: Promise<Dataset> | undefined
function loadData(): Promise<Dataset> {
  return pending ??= loadQtPyPadLookupRecords().then(validateQtPyPadLookupR18).catch(error => { pending = undefined; throw error })
}
export function getQtPyPadLookupR18(feature: BoardFeature | undefined, boardId: string): QtPyPadLookupR18 | undefined {
  const value = (feature as Extension | undefined)?.sourcePadLookupR18
  return value && validated.has(value) && boardId === target && value.boardId === boardId && value.featureId === feature?.id
    && value.reference === feature.designator && value.package === feature.cadFootprint?.footprint && value.valueLiteral === feature.cadFootprint.value
    && value.dataSha256 === qtPyPadLookupR18DataSha256 && value.approvalSha256 === qtPyPadLookupR18Approval ? value : undefined
}
const labels: Record<string, string> = {
  'non-electrical-fiducial': 'Dấu căn chỉnh fiducial không có chức năng điện',
  'silkscreen-revision-mark': 'Dấu revision trên CAD',
  'existing-header-pad-group': 'Nhóm pad header nguồn',
  'source-testpoint': 'Testpoint nguồn',
  'source-documentation-drawing-layer200': 'Hình tài liệu CAD · lớp 200',
  'source-documentation-drawing-layer201': 'Hình tài liệu CAD · lớp 201',
}
function listFeature(record: RecordR18): BoardFeature {
  const placement = record.sourcePlacement!
  return {
    id: record.featureId, designator: record.reference, name: `${record.reference} · ${labels[record.recordClass] ?? record.recordClass}`,
    plainDescription: `Mục nguồn ${record.package}; giá trị ghi nguyên văn: ${record.valueLiteral || '(trống)'}. Chỉ tra cứu qua danh sách, chưa gán thân 3D hoặc vùng chọn trên hình.`,
    technicalRole: `Phân loại nguồn: ${labels[record.recordClass] ?? record.recordClass}. Lớp package: ${record.sourceLayers?.join(', ')}; đặt trên mặt ${placement.side === 'back' ? 'dưới' : 'trên'} theo ${placement.rotationLiteral}. Lớp package khác với mặt đặt trên PCB.`,
    connection: 'Bảng pad/net đối chiếu PCB và schematic; không tạo thêm chân nối dây hay gán GPIO.',
    safetyNote: 'Có mặt trong CAD không xác nhận được lắp trên board thật. Fiducial và hình tài liệu không phải linh kiện điện; không suy chức năng từ hình hoặc màu.',
    relatedLessonPartIds: [], roleEvidence: 'unverified', placementEvidence: 'cad',
    cadFootprint: { reference: record.reference, value: record.valueLiteral, footprint: record.package,
      x: placement.xMm, y: placement.yMm, rotation: placement.rotationDeg, side: placement.side, has3dBody: false },
  }
}
export async function withQtPyOnboardPadLookupR18(model: BoardModelManifest, loader: () => Promise<unknown> = loadData): Promise<BoardModelManifest> {
  if (model.id !== target) return model
  const raw = await loader(), data = loader === loadData ? raw as Dataset : await validateQtPyPadLookupR18(raw), source = data.board
  if (model.assetUrl.split(/[?#]/, 1)[0] !== source.assetPath || model.assetVersion !== source.assetSha256.slice(0, 12)) throw Error('R18 source asset mismatch')
  const ids = model.features.map(f => f.id), allowed = new Set([...source.originalFeatureIds, ...source.records.map(r => r.featureId)])
  if (new Set(ids).size !== ids.length || ids.some(id => !allowed.has(id)) || source.originalFeatureIds.some(id => !ids.includes(id))) throw Error('R18 missing or duplicate source identity')
  for (const record of source.records.filter(r => r.existingFeature)) {
    const feature = model.features.find(f => f.id === record.featureId)
    if (!feature || feature.designator !== record.reference || feature.cadFootprint?.reference !== record.reference
      || feature.cadFootprint.footprint !== record.package || feature.cadFootprint.value !== record.valueLiteral) throw Error('R18 missing or mismatched source feature/package')
  }
  const existing = model.features.filter(f => (f as Extension).sourcePadLookupR18)
  if (existing.length || ids.some(id => !source.originalFeatureIds.includes(id))) {
    if (model.features.length !== 48 || existing.length !== 46 || source.records.some(r => !getQtPyPadLookupR18(model.features.find(f => f.id === r.featureId), target))) throw Error('R18 partial or forged source metadata')
    return model
  }
  const all = [...model.features, ...source.records.filter(r => !r.existingFeature).map(listFeature)]
  return { ...model, features: all.map(feature => {
    const record = source.records.find(r => r.featureId === feature.id)
    if (!record) return feature
    const { sourcePadLookupFailureR18: _failure, ...clean } = feature as Extension
    const lookup = freeze({ ...record, boardId: target, revision: source.revision, sourceFiles: source.sourceFiles,
      approvalSha256: qtPyPadLookupR18Approval, dataSha256: qtPyPadLookupR18DataSha256 })
    validated.add(lookup)
    return { ...clean, sourcePadLookupR18: lookup }
  }) }
}
export function withQtPyPadLookupFailureR18(model: BoardModelManifest): BoardModelManifest {
  if (model.id !== target) return model
  return { ...model, features: model.features.map(feature => {
    if (!feature.designator || !feature.cadFootprint) return feature
    const { sourcePadLookupR18: _lookup, ...clean } = feature as Extension
    return { ...clean, sourcePadLookupFailureR18: `${target}:${feature.id}:${feature.designator}:${feature.cadFootprint.footprint}` }
  }) }
}
export function getQtPyPadLookupFailureR18(feature: BoardFeature | undefined, boardId: string): boolean {
  return Boolean(feature && boardId === target && (feature as Extension).sourcePadLookupFailureR18 === `${target}:${feature.id}:${feature.designator}:${feature.cadFootprint?.footprint}`)
}
