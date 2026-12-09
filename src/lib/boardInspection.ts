import type { BoardFeature, BoardModelManifest, BoardPin } from '../components/board/boardSceneTypes'
import type { NodeBounds, ParsedBoardGlb } from '../components/board/glbParser'
import { hasVerifiedSourceInspection, inspectionDisplayGeometry } from './sourcePrimitiveInspection'
import { sourceInspectionForVisibleGeometry } from './sourceBoardInspection'

/** User-approved R16: inspection aliases for two existing primitives; never new geometry or terminals. */
export const picoC1C2InspectionR16Approval = '10f962d01110853b1784d76de39d0c3c403f101ad6560b607927ad7b150bd301'
const picoR16BaseHash = 'aa1b6f4bb7b95187569451feb6f5d1f0ff4eb2b5ab42791d68a25c9e320f2671'
const picoR16Parts = [
  { reference: 'C1', featureId: 'pico-r3-source-c1', node: 'INSPECT_R16_C1', net: 'VSYS', z: -42.6, material: 11, positions: '2089e5935d30dd8adf39e23b91bea53f0bc18196c64ba6c48367226a5e3989e1' },
  { reference: 'C2', featureId: 'pico-r3-source-c2', node: 'INSPECT_R16_C2', net: '3V3', z: -37.6, material: 12, positions: '03ec47732ce16aecd8ae0b9fc547afd0c3a629b0ad6e2bd083b2295bbb25ebec' },
] as const
const picoR16Limit = 'R16 · Hai thân CAD nguồn được chọn riêng; giữ nguyên hình học và vật liệu nguồn. PCB R3a và STEP/BOM/schematic R3 chưa xác minh cùng revision sản xuất. Tra cứu không thêm chân nối dây, mô phỏng điện hoặc firmware; màu và hình nguồn chưa phải đo linh kiện thật.'
const picoR16Target = (model: BoardModelManifest) => model.id === 'raspberry-pi-pico'
  && model.assetUrl.split(/[?#]/, 1)[0] === '/models/raspberry-pi-pico.glb'
  && model.assetVersion === picoR16BaseHash.slice(0, 12)

export function withPicoC1C2InspectionR16(model: BoardModelManifest): BoardModelManifest {
  if (!picoR16Target(model)) return model
  const parent = model.features.find(f => f.id === 'component-pico-murata')
  if (!parent) throw Error('R16 missing original C1/C2 inspection group')
  const ids = new Set<string>(picoR16Parts.map(p => p.featureId))
  const existing = model.features.filter(f => ids.has(f.id))
  if (existing.length) {
    if (existing.length === 2 && new Set(existing.map(f => f.id)).size === 2
      && picoR16Parts.every(p => model.scenes.find(s => s.id === 'pcb')?.hotspots.find(h => h.nodeNames.includes(p.node))?.featureId === p.featureId)) return model
    throw Error('R16 incomplete or duplicate child inspection metadata')
  }
  const children: BoardFeature[] = picoR16Parts.map(p => ({
    id: p.featureId, designator: p.reference, name: `${p.reference} · GRM21BR60J476ME01L · tụ nguồn`,
    plainDescription: `Tụ Murata 47 µF, 6,3 V, sai số 20% theo BOM R3 ô C2/P2; ${p.reference} được chọn riêng từ đúng thân CAD có sẵn.`,
    technicalRole: p.reference === 'C1' ? 'Tụ lọc phía vào VSYS của bộ nguồn theo schematic R3.' : 'Tụ lọc phía ra 3V3 của bộ nguồn theo schematic R3.',
    connection: `Theo pad CAD có sẵn: 1=${p.net}, 2=GND. Chỉ mô tả nguồn; không thêm nhánh điện vào mạch đang chạy.`,
    safetyNote: picoR16Limit, relatedLessonPartIds: [], roleEvidence: 'source-backed', placementEvidence: 'cad',
    placementReason: 'Hai primitive nguồn PICO_MURATA được đối chiếu từng buffer và tâm với C1/C2 trong CAD; không dựng hoặc dời thân.',
    cadFootprint: { reference: p.reference, value: '', footprint: '', x: 13.4, y: p.z, rotation: 180, side: 'front', has3dBody: true,
      pads: [{ number: '1', net: p.net }, { number: '2', net: 'GND' }] },
  }))
  const childSpots = children.map((f, i) => ({ id: `r16-${f.id}`, featureId: f.id, label: f.name, nodeNames: [picoR16Parts[i].node] }))
  const remap = (spots: BoardModelManifest['hotspots']) => spots.map(h => h.featureId === parent.id
    ? { ...h, nodeNames: picoR16Parts.map(p => p.node) } : h)
  return { ...model,
    features: [...model.features.map(f => f.id === parent.id ? { ...f,
      plainDescription: 'Nhóm C1/C2 gốc được giữ để xem cả hai tụ nguồn. C1 và C2 cũng có thể được chọn riêng trên bề mặt nguồn hoặc trong danh sách.',
      safetyNote: f.safetyNote + ' ' + picoR16Limit } : f), ...children],
    hotspots: [...childSpots, ...remap(model.hotspots)],
    scenes: model.scenes.map(s => s.id === 'pcb' ? { ...s, hotspots: [...childSpots, ...remap(s.hotspots)] } : s),
  }
}

/** Alias only the verified parsed batches. Original GLB and every GPU buffer stay immutable. */
export async function withPicoC1C2InspectionGeometryR16(parsed: ParsedBoardGlb, boardId: string, sourceHash: string): Promise<ParsedBoardGlb> {
  if (boardId !== 'raspberry-pi-pico') return parsed
  const fail = (reason: string): never => { throw Error('R16 source inspection mismatch: ' + reason) }
  if (sourceHash !== picoR16BaseHash) fail('original asset hash')
  if (parsed.batches.some(b => picoR16Parts.some(p => p.node === b.nodeName))
    || parsed.nodeBounds.some(b => picoR16Parts.some(p => p.node === b.nodeName))) fail('existing/duplicate aliases')
  const source = parsed.batches.filter(b => b.nodeName === 'PICO_MURATA')
  if (source.length !== 2) fail('expected exactly two original primitives')
  const digest = async (array: Float32Array | Uint32Array) => {
    const bytes = new Uint8Array(array.byteLength)
    bytes.set(new Uint8Array(array.buffer, array.byteOffset, array.byteLength))
    return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))).map(v => v.toString(16).padStart(2, '0')).join('')
  }
  const bounds: NodeBounds[] = []
  for (const [i, part] of picoR16Parts.entries()) {
    const body = source[i]
    if (body.positions.length !== 72 || body.normals.length !== 72 || body.indices.length !== 36) fail('primitive shape')
    const [positions, normals, indices] = await Promise.all([digest(body.positions), digest(body.normals), digest(body.indices)])
    if (positions !== part.positions || normals !== '95f792d470537e3e63d345f48e0b8babd8b78b7bc6329b65b8463dc83c281d99'
      || indices !== 'dfe247cd05bf012c9cdeb727cc70d18f4001d30d49887ee06720b11f610cc58e') fail('primitive buffers/order')
    if (body.materialIndex !== part.material || body.metallic !== .08 || body.roughness !== .72
      || body.color.length !== 3 || body.color.some((v, a) => v !== [.46, .49, .48][a])) fail('source material')
    const min: [number, number, number] = [Infinity, Infinity, Infinity], max: [number, number, number] = [-Infinity, -Infinity, -Infinity]
    for (let v = 0; v < body.positions.length; v += 3) for (const a of [0, 1, 2] as const) {
      min[a] = Math.min(min[a], body.positions[v + a]); max[a] = Math.max(max[a], body.positions[v + a])
    }
    const center: [number, number, number] = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2]
    if (Math.hypot(center[0] * 1000 - 13.4, center[2] * 1000 - part.z) > .00001) fail('source CAD center')
    bounds.push({ nodeName: part.node, min, max, center, radius: Math.hypot(...max.map((v, a) => v - min[a])) / 2 })
  }
  return { batches: parsed.batches.map(b => {
    const index = source.indexOf(b)
    return index < 0 ? b : { ...b, nodeName: picoR16Parts[index].node }
  }), nodeBounds: [...parsed.nodeBounds.filter(b => b.nodeName !== 'PICO_MURATA'), ...bounds] }
}

export type BoardInspectionFeature = BoardFeature & { boxesMm: Array<{ nodeName: string; min: number[]; max: number[] }> }
/** Rich pin text stays behind the selected-board boundary, outside the net solver chunk. */
export async function loadBoardPinDetails(boardId: string, pinId: string, signal?: AbortSignal): Promise<BoardPin | undefined> {
  signal?.throwIfAborted()
  const [{ loadBoardCatalogModel }, { getAnchoredAuxPins }] = await Promise.all([import('./boardCatalogModels'), import('./boardAuxConnectors')])
  const model = await loadBoardCatalogModel(boardId)
  signal?.throwIfAborted()
  return model?.pins.find(pin => pin.id === pinId) ?? getAnchoredAuxPins(boardId, model?.audit?.revision ?? '').find(pin => pin.id === pinId)
}

type BoardFeatureIndex = {
  byId: Map<string, BoardFeature>
  ownerByNode: Map<string, string>
  nodesByFeature: Map<string, string[]>
}
const boardFeatureIndexes = new WeakMap<BoardModelManifest, BoardFeatureIndex>()

function boardFeatureIndex(model: BoardModelManifest): BoardFeatureIndex {
  const cached = boardFeatureIndexes.get(model)
  if (cached) return cached

  const byId = new Map<string, BoardFeature>()
  for (const feature of model.features) if (!byId.has(feature.id)) byId.set(feature.id, feature)
  const groups = (model.scenes.find(scene => scene.id === 'pcb')?.hotspots ?? [])
    .map(({ featureId, nodeNames }) => [featureId, nodeNames] as const)
  const nodesByFeature = new Map<string, string[]>()
  for (const [featureId, nodeNames] of groups) {
    const names = nodesByFeature.get(featureId)
    if (names) names.push(...nodeNames)
    else nodesByFeature.set(featureId, [...nodeNames])
  }
  const index = { byId, ownerByNode: firstBoardFeatureByNode(groups), nodesByFeature }
  boardFeatureIndexes.set(model, index)
  return index
}

export function boardFeatureAtNode(model: BoardModelManifest, nodeName: string): BoardFeature | undefined {
  const index = boardFeatureIndex(model)
  const featureId = index.ownerByNode.get(nodeName)
  return featureId === undefined ? undefined : index.byId.get(featureId)
}

export function boardFeatureNodeNames(model: BoardModelManifest, featureId: string): readonly string[] {
  return boardFeatureIndex(model).nodesByFeature.get(featureId) ?? []
}

export function boardFeatureById<T extends BoardFeature>(features: readonly T[], id: string | null | undefined): T | undefined {
  if (!id) return undefined
  return features.find(feature => feature.id === id) ?? features.find(feature => feature.inspectionAliases?.includes(id))
}

/** Exact child references take precedence over a preserved multi-part source group. */
export function boardFeatureForReference(features: readonly BoardFeature[], reference: string): BoardFeature | undefined {
  return features.find(f => f.designator === reference) ?? features.find(f => f.designator?.split('/').includes(reference))
}

/** Surface hits prefer a real individual body; explicit parent-only keyboard/list selection stays valid. */
export function prioritizePicoSourceChildrenR16<T extends BoardFeature>(features: readonly T[]): T[] {
  return features.some(f => picoR16Parts.some(p => p.featureId === f.id))
    ? features.filter(f => f.id !== 'component-pico-murata') : [...features]
}

/** Screen axes may be mirrored; source min/max never implies a screen top-left. */
export function projectInspectionBox2D(box: {min: readonly number[]; max: readonly number[]}, project: (point: readonly number[]) => {x: number; y: number} | null) {
  const a = project(box.min), b = project(box.max)
  if (!a || !b || ![a.x,a.y,b.x,b.y].every(Number.isFinite)) return undefined
  return {x:Math.min(a.x,b.x),y:Math.min(a.y,b.y),width:Math.abs(b.x-a.x),height:Math.abs(b.y-a.y)}
}

/** Match surface picking: the first declared hotspot owns a node, including child-before-parent R16 maps. */
export function firstBoardFeatureByNode(groups: Iterable<readonly [string, readonly string[]]>): Map<string, string> {
  const result = new Map<string, string>()
  for (const [featureId, nodes] of groups) for (const name of nodes) if (!result.has(name)) result.set(name, featureId)
  return result
}

/** Keep source-merged bodies inspectable without calling a CAD group one component. */
export function boardInspectionModel(model: BoardModelManifest, nodes: NodeBounds[], sourceVerified?: boolean): BoardModelManifest {
  model = sourceInspectionForVisibleGeometry(model, new Set(nodes.map(node => node.nodeName)), sourceVerified)
  const pcb = model.scenes.find(scene => scene.id === 'pcb')
  if (!pcb) return model
  const mapped = new Set(pcb.hotspots.flatMap(spot => spot.nodeNames))
  // These exact source names are coarse component groups, not PCB/copper/pad layers.
  const names = [...new Set(nodes.map(node => node.nodeName))].filter(name => (name === 'CAD_GEOMETRY_UNIDENTIFIED' || name === 'SMT') && !mapped.has(name))
  if (!names.length) return model
  const added: BoardFeature[] = names.map(name => ({
    id: `source-group:${encodeURIComponent(name)}`, name: `${name} · Nhóm CAD chưa phân tách`,
    plainDescription: `Đây là nhóm hình học mang tên ${name} trong model nguồn, có thể gồm nhiều thân linh kiện. Số mesh không phải số linh kiện.`,
    technicalRole: 'Chưa xác minh mã và chức năng từng linh kiện trong nhóm. Không suy ra vai trò điện từ hình dạng.',
    connection: 'Chưa có ánh xạ chân/net riêng cho nhóm hình học này.',
    safetyNote: 'Chỉ tra cứu hình học nguồn; chưa chọn riêng từng thân, không xác nhận BOM, chức năng điện hoặc phần cứng thật.',
    relatedLessonPartIds: [], roleEvidence: 'unverified', placementEvidence: 'cad',
  }))
  return { ...model, features: [...model.features, ...added], scenes: model.scenes.map(scene => scene.id !== 'pcb' ? scene : {
    ...scene, hotspots: [...scene.hotspots, ...added.map((feature, index) => ({ id: feature.id, featureId: feature.id, label: feature.name, nodeNames: [names[index]] }))],
  }) }
}

/** Mesh group bounds in the same frame as the exact source top view, not inferred PCB XY. */
export function boardInspectionFeatures(model: BoardModelManifest, nodes: NodeBounds[]): BoardInspectionFeature[] {
  const spots = model.scenes.find(scene => scene.id === 'pcb')?.hotspots ?? []
  return model.features.map(feature => {
    const names = new Set(spots.filter(spot => spot.featureId === feature.id).flatMap(spot => spot.nodeNames))
    const parts = nodes.filter(node => names.has(node.nodeName))
    const boxes = parts.map(node => ({ nodeName: node.nodeName, min: node.min.map(x => x * 1000), max: node.max.map(x => x * 1000) }))
    // A component with migrated fragment IDs gets one target in the top view.
    if (feature.inspectionAliases?.length && boxes.length > 1) {
      const axes = [0, 1, 2]
      return { ...feature, boxesMm: [{ nodeName: boxes[0].nodeName,
        min: axes.map(axis => Math.min(...boxes.map(box => box.min[axis]))),
        max: axes.map(axis => Math.max(...boxes.map(box => box.max[axis]))),
      }] }
    }
    return { ...feature, boxesMm: boxes }
  })
}

// Only compact bounds/text are retained, never an unbounded cache of mesh buffers.
const cache = new Map<string, Promise<{ model: BoardModelManifest; features: BoardInspectionFeature[] }>>()
export async function loadBoardInspection(boardId: string, signal?: AbortSignal) {
  signal?.throwIfAborted()
  let result = cache.get(boardId)
  if (!result) {
    result = Promise.all([import('./boardCatalogModels'), import('../components/board/loadBoardGeometry')]).then(async ([catalog, geometry]) => {
      const model = await catalog.loadBoardCatalogModel(boardId)
      if (!model) throw new Error('Chưa có mô hình đúng board để kiểm tra.')
      const original = await geometry.loadBoardGeometry(model.scenes.find(scene => scene.id === 'pcb')!.assetUrl, undefined, !model.sourceGeometryRecordsUnavailable)
      const parsed = inspectionDisplayGeometry(original)
      const inspected = boardInspectionModel(model, parsed.nodeBounds, hasVerifiedSourceInspection(original))
      return { model: inspected, features: boardInspectionFeatures(inspected, parsed.nodeBounds) }
    })
    cache.set(boardId, result)
    if (cache.size > 2) cache.delete(cache.keys().next().value!)
    result.catch(() => { if (cache.get(boardId) === result) cache.delete(boardId) })
  }
  const value = await result
  if (value.model.sourceInspectionUnavailable && cache.get(boardId) === result) cache.delete(boardId)
  signal?.throwIfAborted()
  return value
}

export function boardFeatureDescription(feature: BoardFeature): string {
  return [feature.name, feature.designator, feature.cadFootprint?.value,
    feature.plainDescription, feature.technicalRole,
    feature.roleEvidence === 'source-backed' ? 'Vai trò có nguồn đối chiếu.' : 'Vai trò chưa được xác minh độc lập.',
    feature.safetyNote].filter(Boolean).join(' · ')
}
