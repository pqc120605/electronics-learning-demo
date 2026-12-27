import { existsSync } from 'node:fs'

// Manufacturer downloads and scratch research are not published with the repository.
const isExternal = path => path.startsWith('.tmp/') || path.startsWith('docs/research/downloads/')
  // 10 MB of text and drawing primitives extracted from manufacturer PDFs.
  || path === 'docs/software/evidence/2026-12-02-j5-pdf-drawings-research.json'

// Application code that later approved work kept editing. The proposals pin its bytes on the
// approval date, so behaviour tests guard these files instead of a hash.
const evolvedCode = new Set([
  'src/components/board/boardSceneTypes.ts',
  'src/data/arduinoBoardModels.ts',
  'src/data/raspberryPiBoardModels.ts',
  'src/lib/boardInspection.ts',
])

/** Sources whose hash can be checked here. A missing file that belongs in the repository still fails. */
export const lockedSources = sources => sources.filter(({ path }) =>
  !evolvedCode.has(path) && !(isExternal(path) && !existsSync(path)))

/** `skip` value for tests that must read research files kept outside the repository. */
export function needsResearch(paths) {
  const missing = paths.filter(path => isExternal(path) && !existsSync(path))
  return missing.length ? 'Needs research files kept outside the repository: ' + missing.join(', ') : false
}
