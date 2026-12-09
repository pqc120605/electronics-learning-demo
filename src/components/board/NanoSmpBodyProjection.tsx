import {boardBodyOverlayR10 as body} from '../../lib/boardBodyOverlayR10'
import {projectTopViewPoint,type BoardTopView} from '../../lib/boardTopView'
export function NanoSmpBodyProjection({top,frame={x:0,y:0,width:top.width,height:top.height},mirror=true}:{top:BoardTopView;frame?:{x:number;y:number;width:number;height:number};mirror?:boolean}){
 if(top.id!==body.boardId||top.assetSha256!==body.baseSha256)return null
 return <g data-reference-body-r10={body.featureId} aria-hidden="true" pointerEvents="none">{body.projectionTriangles.map((triangle,i)=>{
  const points=triangle.points.map(p=>projectTopViewPoint(top.boundsMm,frame,p));if(points.some(p=>!p))return null
  return <polygon key={i} points={points.map(p=>`${mirror?frame.x+frame.width-(p!.x-frame.x):p!.x},${p!.y}`).join(' ')} style={{fill:'rgb('+triangle.color.map(v=>Math.round(v*255)).join(',')+')',stroke:'none',filter:'none'}}/>
 })}</g>
}
