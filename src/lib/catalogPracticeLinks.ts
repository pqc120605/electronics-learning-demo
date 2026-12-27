import { componentRegistry } from '../data/componentRegistry'
import { getBenchBoardProfile } from './boardCircuitPins'
import { freestyleBoards } from './freestyle/freestyleBoards'

const boardAliases: Readonly<Record<string, string>> = {
  'arduino-nano-classic': 'arduino-nano',
  'arduino-mega-2560-r3': 'arduino-mega-2560',
  'stm32-nucleo': 'stm32-nucleo-f401re',
}

/** Catalog identity is distinct from builder identity (notably ceramic vs polarized capacitor). */
export function getFreestylePartId(catalogId: string): string | undefined {
  return componentRegistry.find((part) => part.id !== 'board' && part.id !== 'breadboard' && part.catalogId === catalogId)?.id
}

/** Accept only a known builder board after resolving the documented catalog aliases. */
export function getFreestyleBoardId(catalogId: string): string | undefined {
  const id = boardAliases[catalogId] ?? catalogId
  return freestyleBoards.find((board) => board.id === id)?.id
}

/** The reverse: a lab link such as `arduino-nano` opens the library page of the same physical board. */
export function getCatalogBoardId(id: string, knownIds: ReadonlySet<string>): string {
  if (knownIds.has(id)) return id
  return Object.entries(boardAliases).find(([catalogId, benchId]) => (benchId === id || catalogId === id) && (knownIds.has(catalogId) || knownIds.has(benchId)))?.find(value => knownIds.has(value)) ?? id
}

/** Every board the free bench can place, including those it can only wire and inspect. */
export function getBenchBoardId(catalogId: string): string | undefined {
  return getFreestyleBoardId(catalogId) ?? (getBenchBoardProfile(catalogId) ? catalogId : undefined)
}
