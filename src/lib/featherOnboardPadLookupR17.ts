import type { BoardFeature, BoardModelManifest } from '../components/board/boardSceneTypes'
import { loadFeatherPadLookupRecords } from './sourcePrimitiveInspection'

export const featherPadLookupR17Approval = '1f461cc9636634ebb755f1ac8a5676f2ec8144621ada490367a599a407f2a7b0'
export const featherPadLookupR17DataSha256 = '8a65c6edf92d0838fba33e6c216a05aed6985d093ddef4d2d686e571e6aef40d'
const targets = new Set(['adafruit-feather-esp32-s3-5323', 'adafruit-feather-esp32-s3-tft-5483'])
type SourceFile = { path: string; sha256: string }
export type FeatherPadRowR17 = { number: string; padKind: 'pad' | 'smd'; net: string | null; schematicPins: { gate: string; pin: string; net: string | null }[]; crosscheck: 'exact-cad-schematic-net-name-match' | 'no-net-in-either-source' }
type SourceRecord = { reference: string; featureId: string; package: string; valueLiteral: string; pads: FeatherPadRowR17[] }
type SourceModel = { boardId: string; revision: string; assetPath: string; assetSha256: string; sourceFiles: SourceFile[]; records: SourceRecord[] }
type Dataset = { schemaVersion: number; id: string; approvalSha256: string; models: SourceModel[] }
export type FeatherPadLookupR17 = Readonly<SourceRecord & { boardId: string; revision: string; sourceFiles: SourceFile[]; approvalSha256: string; dataSha256: string }>
type Extension = BoardFeature & { sourcePadLookupR17?: FeatherPadLookupR17; sourcePadLookupFailureR17?: { boardId: string; featureId: string; reference: string; package: string } }
const validatedLookups = new WeakSet<FeatherPadLookupR17>()

function freeze<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    for (const child of Object.values(value)) freeze(child)
    Object.freeze(value)
  }
  return value
}

/** The byte-locked JSON is descriptive source evidence, never additional wire endpoints. */
export async function validateFeatherPadLookupR17(raw: unknown): Promise<Dataset> {
  const text = JSON.stringify(raw, null, 2) + '\n'
  const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))].map(b => b.toString(16).padStart(2, '0')).join('')
  if (hash !== featherPadLookupR17DataSha256) throw Error('R17 source dataset SHA-256 mismatch')
  const data = raw as Dataset
  if (data.schemaVersion !== 1 || data.approvalSha256 !== featherPadLookupR17Approval || data.models.length !== 2
    || data.models.some(m => !targets.has(m.boardId))) throw Error('R17 configuration mismatch')
  return freeze(data)
}

let pending: Promise<Dataset> | undefined
function loadData(): Promise<Dataset> {
  // Keep the large JSON out of the common getter/table chunk and unrelated board loads.
  return pending ??= loadFeatherPadLookupRecords().then(validateFeatherPadLookupR17).catch(error => { pending = undefined; throw error })
}

export function getFeatherPadLookupR17(feature: BoardFeature | undefined, boardId: string): FeatherPadLookupR17 | undefined {
  const value = (feature as Extension | undefined)?.sourcePadLookupR17
  return value && validatedLookups.has(value) && targets.has(boardId) && value.boardId === boardId && value.featureId === feature?.id
    && value.reference === feature.designator && value.package === feature.cadFootprint?.footprint
    && value.approvalSha256 === featherPadLookupR17Approval && value.dataSha256 === featherPadLookupR17DataSha256 ? value : undefined
}

export async function withFeatherOnboardPadLookupR17(model: BoardModelManifest, loader: () => Promise<unknown> = loadData): Promise<BoardModelManifest> {
  if (!targets.has(model.id)) return model
  const raw = await loader()
  const data = loader === loadData ? raw as Dataset : await validateFeatherPadLookupR17(raw)
  const source = data.models.find(m => m.boardId === model.id)
  if (!source || model.assetUrl.split(/[?#]/, 1)[0] !== source.assetPath || model.assetVersion !== source.assetSha256.slice(0, 12)) throw Error('R17 source asset mismatch')
  if (new Set(model.features.map(f => f.id)).size !== model.features.length) throw Error('R17 duplicate feature identity')
  const records = new Map(source.records.map(record => [record.featureId, record]))
  for (const record of records.values()) {
    const feature = model.features.find(f => f.id === record.featureId)
    if (!feature || feature.designator !== record.reference || feature.cadFootprint?.reference !== record.reference
      || feature.cadFootprint.footprint !== record.package || feature.cadFootprint.value !== record.valueLiteral) throw Error('R17 missing or mismatched source feature/package')
  }
  const existing = model.features.filter(f => (f as Extension).sourcePadLookupR17)
  if (existing.length) {
    if (existing.length !== records.size || existing.some(f => !getFeatherPadLookupR17(f, model.id) || !records.has(f.id))) throw Error('R17 partial source lookup metadata')
    return model
  }
  return { ...model, features: model.features.map(feature => {
    const record = records.get(feature.id)
    if (!record) return feature
    const { sourcePadLookupFailureR17: _failure, ...clean } = feature as Extension
    const lookup = freeze({ ...record, boardId: model.id, revision: source.revision,
      sourceFiles: source.sourceFiles, approvalSha256: featherPadLookupR17Approval, dataSha256: featherPadLookupR17DataSha256 })
    validatedLookups.add(lookup)
    return { ...clean, sourcePadLookupR17: lookup }
  }) }
}

export function withFeatherPadLookupFailureR17(model: BoardModelManifest): BoardModelManifest {
  if (!targets.has(model.id)) return model
  return { ...model, features: model.features.map(feature => {
    if (!feature.designator || !feature.cadFootprint) return feature
    const { sourcePadLookupR17: _lookup, ...clean } = feature as Extension
    return { ...clean, sourcePadLookupFailureR17: { boardId: model.id, featureId: feature.id, reference: feature.designator, package: feature.cadFootprint.footprint } }
  }) }
}

export function getFeatherPadLookupFailureR17(feature: BoardFeature | undefined, boardId: string): boolean {
  const value = (feature as Extension | undefined)?.sourcePadLookupFailureR17
  return Boolean(value && targets.has(boardId) && value.boardId === boardId && value.featureId === feature?.id
    && value.reference === feature.designator && value.package === feature.cadFootprint?.footprint)
}
