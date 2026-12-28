import { getComponentDefinition } from '../../data/componentRegistry'
import { sampleTopology } from './freestyleCircuit'
import { freestyleSamples, type FreestyleSampleId } from './freestyleSampleLibrary'

export const OWNED_PARTS_KEY = 'machmo-owned-parts-v1'
/** Things a learner owns: component registry ids. Parts with no known use here are kept, not dropped. */
export type OwnedParts = ReadonlySet<string>
type Store = Pick<Storage, 'getItem' | 'setItem'>

/** Read from the circuit each sample draws, so the list cannot leave a part out. */
export const sampleParts = (id: FreestyleSampleId): string[] => [...new Set(sampleTopology(id, false).parts.map(part => part.type))].filter(type => type !== 'board')
export const ownablePartTypes: readonly string[] = [...new Set(freestyleSamples.flatMap(sample => sampleParts(sample.id)))]
export const partName = (type: string) => getComponentDefinition(type)?.label ?? type

export function readOwnedParts(storage: Store): OwnedParts {
  try {
    const value = JSON.parse(storage.getItem(OWNED_PARTS_KEY) ?? 'null') as { version?: unknown; parts?: unknown } | null
    return new Set(value?.version === 1 && Array.isArray(value.parts) ? value.parts.filter((part): part is string => typeof part === 'string' && part.length < 80).slice(0, 200) : [])
  } catch { return new Set() }
}
export function saveOwnedParts(storage: Store, parts: OwnedParts): boolean {
  try { const raw = JSON.stringify({ version: 1, parts: [...parts].sort() }); storage.setItem(OWNED_PARTS_KEY, raw); return storage.getItem(OWNED_PARTS_KEY) === raw } catch { return false }
}
export function missingParts(sampleId: FreestyleSampleId, owned: OwnedParts): string[] {
  return sampleParts(sampleId).filter(part => !owned.has(part))
}
