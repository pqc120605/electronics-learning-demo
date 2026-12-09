import type { BoardFeature } from './boardSceneTypes'

export function BoardReferenceBodyProjection({ artwork, project }: {
  artwork: NonNullable<BoardFeature['topReference']>
  project: (point: number[]) => { x: number; y: number } | null | undefined
}) {
  const sorted = [...artwork.primitives].sort((a, b) => (a.center[1] + a.size[1] / 2) - (b.center[1] + b.size[1] / 2))
  return <g data-board-reference={artwork.nodeName} data-nanoevery-reference={artwork.verifiedBoardOverlay ? undefined : artwork.nodeName}
    pointerEvents="none" aria-hidden="true">
    {sorted.map(({ center, size, color, shape }, index) => {
      const min = project(center.map((axis, i) => axis - size[i] / 2))
      const max = project(center.map((axis, i) => axis + size[i] / 2))
      if (!min || !max) return null
      const width = Math.abs(max.x - min.x), height = Math.abs(max.y - min.y)
      return shape === 'ellipse'
        ? <ellipse key={index} cx={(min.x + max.x) / 2} cy={(min.y + max.y) / 2} rx={width / 2} ry={height / 2} fill={color}/>
        : <rect key={index} x={Math.min(min.x, max.x)} y={Math.min(min.y, max.y)} width={width} height={height} fill={color}/>
    })}
  </g>
}
