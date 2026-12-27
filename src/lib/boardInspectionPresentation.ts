import type { BoardFeature } from '../components/board/boardSceneTypes'
import { normalizeCatalogText } from './catalogSearch'

/** Prefer only the source region actually hit; preserve the existing candidate set. */
export function resolveBoardInspectionPreference(features: readonly Pick<BoardFeature, 'id'>[], targetId?: string) {
  const preferredId = features.some(feature => feature.id === targetId) ? targetId : undefined
  return { preferredId, signature: JSON.stringify([features.map(feature => feature.id), preferredId ?? null]) }
}

export function findBoardInspectionFeatures<T extends BoardFeature>(features: readonly T[], query: string): readonly T[] {
  const normalized = normalizeCatalogText(query)
  if (!normalized) return features

  const terms = normalized.split(' ')
  return features.filter(feature => {
    const footprint = feature.cadFootprint
    const searchable = normalizeCatalogText([feature.name, feature.designator, footprint?.reference, footprint?.value, footprint?.footprint].join(' '))
    const words = searchable.split(' ')
    // Preserve numbered references: R1 must not select R10 or R11.
    return terms.every(term => /\d$/.test(term) ? words.includes(term) : searchable.includes(term))
  })
}

/** Only use the CAD mounting side for a catalog item with a mapped body. */
export function boardFeatureInspectionFace(feature?: BoardFeature): 'top' | 'bottom' | undefined {
  const footprint = feature?.cadFootprint
  return footprint?.has3dBody ? (footprint.side === 'back' ? 'bottom' : 'top') : undefined
}

const sourceNote = /CAD|mesh|\bBOM\b|STEP|GLB|KiCad|netlist|schematic|sơ đồ nguyên lý|footprint|package|viewer|model|mô hình|mô phỏng|tham chiếu|đối chiếu|xác minh|kiểm chứng|xác nhận|suy (?:ra|đoán)|không suy|revision|clone|designator|danh định|tái dựng|hình học|marker|DNP|populated|nhà sản xuất|giá trị BOM|nguyên trạng|nguyên văn|hồ sơ|danh sách|thân 3D|phân loại nguồn|mục nguồn|bản vẽ|\bR\d+\.\d+\b|firmware|power-path|D\/G\/S|giữ nguyên ID|tọa độ|quy ước|chưa (?:được )?đo|lần đo|PCB v\d|đầu tiếp xúc cáp|\bnet\b|courtyard|Eagle/i
const voltageAdvice = /(?:mức|logic|chịu|không đưa|không cấp).*\d\s?V(?![\p{L}\d])/iu
const wiringAdvice = /không phải (?:GPIO|đầu)|không nối dây/iu
const hardSourceNote = /CAD|mesh|viewer|GLB|KiCad|STEP|BOM|SKU/i

/** Source and modelling remarks stay in the data; people wiring a circuit see only what helps them. */
export function boardFeatureUsefulText(text?: string): string {
  return (text ?? '').split(/(?<=[.!?])\s+/).flatMap(raw => {
    const sentence = raw.trim()
    if (!sentence) return []
    if (!sourceNote.test(sentence)) return [sentence.replace(/ theo (?:pinout|board design)[^.;]*/i, '')]
    // A real voltage limit or wiring warning often shares a sentence with a source remark.
    const advice = sentence.replace(/\.$/, '').split(/;\s*/).filter(clause => (voltageAdvice.test(clause) || wiringAdvice.test(clause)) && !hardSourceNote.test(clause))
    const kept = advice.join('; ').replace(/ tham chiếu(?= \d)/, '')
    return kept ? [kept[0].toUpperCase() + kept.slice(1) + '.'] : []
  }).join(' ')
}

export function boardFeatureDisplayName(feature: Pick<BoardFeature, 'name'>): string {
  const parts = feature.name.trim().replace(/\(DNP\)/i, '(không lắp)').replace(/^Hình học CAD chưa định danh/, 'Linh kiện chưa có tên').replace(/^Nhóm linh kiện CAD nguồn/, 'Nhóm linh kiện chưa có tên').replace(/^(Linh kiện|Nhóm linh kiện) CAD\b/, '$1').split(' · ')
  return parts.filter((part, index) => index === 0 || !/tham chiếu|danh định|footprint|^mesh\b|package|chưa định danh|\bCAD\b|\bR\d+\.\d+\b/i.test(part)).join(' · ')
}

/** Name, part value, purpose and real electrical advice. No provenance text. */
export function boardFeatureDisplayDescription(feature: BoardFeature): string {
  const name = boardFeatureDisplayName(feature)
  const value = feature.cadFootprint?.value?.trim().replace(/\(DNP\)/i, '(không lắp)')
  const designator = feature.designator?.trim()
  const head = [name, designator, value].filter((text, index) => text && (index === 0 || !name.includes(text))).join(' · ')
  const plain = boardFeatureUsefulText(feature.plainDescription)
  const role = boardFeatureUsefulText(feature.technicalRole)
  const safety = boardFeatureUsefulText(feature.safetyNote)
  const details = [plain, role, safety].filter((text, index, all) => text && !head.includes(text)
    && !text.startsWith(name + ' trên ') && all.findIndex(other => other.includes(text)) === index)
  return [head, ...details].join(' · ')
}
