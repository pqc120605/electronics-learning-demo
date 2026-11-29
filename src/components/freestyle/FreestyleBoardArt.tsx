import type { BoardDiagramPresentation } from '../../lib/boardTopView'
/** Straight source-model top view. Connectors are projected separately with identical bounds. */
export function FreestyleBoardArt({view,x,y,width,height,seated=false,rotation=0}:{view:BoardDiagramPresentation;x:number;y:number;width:number;height:number;seated?:boolean;rotation?:number}) {
  const cx = x + width / 2, cy = y + height / 2
  const sideways = rotation % 180 !== 0
  const sourceWidth = sideways ? height : width, sourceHeight = sideways ? width : height
  const angle = (360 - rotation) % 360
  return <g data-board-art={view.id} aria-label={`${view.name} · ${view.revision}`}>
    <title>{`${view.name} · nhìn thẳng từ trên · ${view.revision}`}</title>
    {view.topView&&<image href={view.topView.image} x={cx - sourceWidth / 2} y={cy - sourceHeight / 2} width={sourceWidth} height={sourceHeight} preserveAspectRatio="none" transform={angle ? `rotate(${angle} ${cx} ${cy})` : undefined}/>}
    {!view.topView&&<text x={x} y={y+30} style={{fill:'#203b43',fontSize:13}}>Chưa có hình top-down đủ nguồn cho board này</text>}
    {!seated && <text x={x} y={y+height+22} style={{fill:'#203b43',fontSize:14,fontWeight:700}}>{view.name}</text>}
  </g>
}
