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

/** Presentation only: retain source fields while avoiding repeated generated labels. */
export function boardFeatureDisplayDescription(feature: BoardFeature): string {
  const name = feature.name.trim()
  const description = feature.plainDescription.trim()
  const designator = feature.designator?.trim()
  const role = feature.technicalRole.trim()
  const head = description === name || description.startsWith(name + ' trên ') ? description : name
  const fields = [
    head,
    designator && head !== designator && !head.startsWith(designator + ' · ') ? designator : '',
    feature.cadFootprint?.value,
    description,
    role !== name && role !== description ? role : '',
    feature.roleEvidence === 'source-backed' ? 'Vai trò có nguồn đối chiếu.' : 'Vai trò chưa được xác minh độc lập.',
    feature.safetyNote,
  ]
  return [...new Set(fields.filter((field): field is string => typeof field === 'string').map(field => field.trim()).filter(Boolean))].join(' · ')
}
