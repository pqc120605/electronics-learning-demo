import type { ParsedBoardGlb } from '../components/board/glbParser'

export const picoContrastSourceSha256 = 'aa1b6f4bb7b95187569451feb6f5d1f0ff4eb2b5ab42791d68a25c9e320f2671'
export const picoContrastArtwork = '/board-reference/workspace/pico-r3-contrast.png'

export function isReviewedPicoContrastSource(assetUrl: string): boolean {
  return assetUrl === '/models/raspberry-pi-pico.glb?v=' + picoContrastSourceSha256.slice(0,12)
}

// This palette only identifies existing bodies in the monochrome reference.
// It never changes source vertices, node names, terminal positions or GLB bytes.
export function picoReferenceContrast(geometry: ParsedBoardGlb): ParsedBoardGlb {
  if (!geometry.nodeBounds.some(node => node.nodeName === 'PICO_REF_MICROCONTROLLER') ||
      !geometry.nodeBounds.some(node => node.nodeName === 'PICO_REF_BOARD')) return geometry
  return { ...geometry, batches: geometry.batches.map(batch =>
    batch.nodeName === 'PICO_REF_BOARD' ? { ...batch, color: [0.12, 0.25, 0.24] }
      : batch.nodeName === 'PICO_REF_MICROCONTROLLER' ? { ...batch, color: [0.035, 0.045, 0.052] } : batch) }
}
