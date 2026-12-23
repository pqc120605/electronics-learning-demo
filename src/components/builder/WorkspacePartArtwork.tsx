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
  const frame = { x:-w/2+margin, y:-h/2+margin, width:w-2*margin, height:h-2*margin }
  return <g data-workspace-part-art={known || tile ? sha : 'unavailable'} className="diagram-part-reference-art" aria-hidden="true">
    <rect x={-w/2} y={-h/2} width={w} height={h} rx={Math.min(5,h/4)} className="diagram-part-reference-frame" />
    {known ? <image {...frame} href={known.image} preserveAspectRatio="xMidYMid meet" pointerEvents="none" />
      : tile ? <svg {...frame} viewBox={tile.join(' ')} preserveAspectRatio="xMidYMid meet" pointerEvents="none">
        <image href={workspaceArt.atlas} width={workspaceArt.width} height={workspaceArt.height} pointerEvents="none" />
      </svg> : <path d={['M',-w/4,0,'H',w/4].join(' ')} stroke="currentColor" pointerEvents="none" />}
  </g>
}
