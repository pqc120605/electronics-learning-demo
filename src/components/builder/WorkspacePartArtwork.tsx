import previousTopViews from '../../data/componentTopViews.json'
import workspaceArt from '../../data/workspacePartArtwork.json'
import type { DiagramPart } from '../../lib/breadboardDiagram'
import './WorkspacePartArtwork.css'

const prior: Record<string, { image: string }> = previousTopViews
const ids: Record<string,string> = workspaceArt.placementSource
const tiles: Record<string, number[]> = workspaceArt.tiles

/** The picture recognises the part. The separately rendered pads are the
 * diagram terminals, not a claim of pixel-perfect physical registration. */
export function WorkspacePartArtwork({part}: {part: DiagramPart}) {
  const sha = ids[part.type]
  const known = prior[sha], tile = tiles[sha]
  const w = part.width, h = part.height
  const margin = Math.min(4, w * .08, h * .08)
  // The pictures are landscape; turn them to follow a tall body.
  const tall = h > w * 1.5
  const [along, across] = tall ? [h, w] : [w, h]
  const frame = { x:-along/2+margin, y:-across/2+margin, width:along-2*margin, height:across-2*margin }
  return <g data-workspace-part-art={known || tile ? sha : 'unavailable'} className="diagram-part-reference-art" aria-hidden="true">
    <rect x={-w/2} y={-h/2} width={w} height={h} rx={Math.min(5,h/4)} className="diagram-part-reference-frame" />
    <g transform={tall ? 'rotate(90)' : undefined}>{known ? <image {...frame} href={known.image} preserveAspectRatio="xMidYMid meet" pointerEvents="none" />
      : tile ? <svg {...frame} viewBox={tile.join(' ')} preserveAspectRatio="xMidYMid meet" pointerEvents="none">
        <image href={workspaceArt.atlas} width={workspaceArt.width} height={workspaceArt.height} pointerEvents="none" />
      </svg> : <path d={['M',-along/4,0,'H',along/4].join(' ')} stroke="currentColor" pointerEvents="none" />}</g>
  </g>
}
