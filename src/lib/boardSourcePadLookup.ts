import type { BoardFeature } from '../components/board/boardSceneTypes'
import { getFeatherPadLookupR17, getFeatherPadLookupFailureR17 } from './featherOnboardPadLookupR17'
import { getQtPyPadLookupR18, getQtPyPadLookupFailureR18 } from './qtPyOnboardPadLookupR18'
import { getEsp32PadLookupR19, getEsp32InspectionFailureR19 } from './esp32IndividualInspectionR19'

/** Small authenticated UI projection; the datasets stay behind selected-board imports. */
export function getBoardSourcePadLookup(feature: BoardFeature | undefined, boardId: string) {
  const r17 = getFeatherPadLookupR17(feature, boardId)
  if (r17) return { kind: 'R17' as const, ...r17 }
  const r18 = getQtPyPadLookupR18(feature, boardId)
  if (r18) return { kind: 'R18' as const, ...r18 }
  const r19 = getEsp32PadLookupR19(feature, boardId)
  if (r19) return { kind: 'R19.1' as const, ...r19 }
  return undefined
}
export function getBoardSourcePadLookupFailure(feature: BoardFeature | undefined, boardId: string): string | undefined {
  if (getFeatherPadLookupFailureR17(feature, boardId)) return 'R17'
  if (getQtPyPadLookupFailureR18(feature, boardId)) return 'R18'
  if (getEsp32InspectionFailureR19(feature, boardId)) return 'R19.1'
  return undefined
}
