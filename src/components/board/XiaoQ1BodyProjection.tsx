import {getReferenceBodyR12} from '../../lib/boardBodyOverlayR12'
import {projectTopViewPoint,type BoardTopView} from '../../lib/boardTopView'
export function XiaoQ1BodyProjection({top,frame={x:0,y:0,width:top.width,height:top.height}}:{top:BoardTopView;frame?:{x:number;y:number;width:number;height:number}}){
 const body=getReferenceBodyR12(top.id);if(!body||body.baseSha256!==top.assetSha256)return null
 const a=projectTopViewPoint(top.boundsMm,frame,body.boundsMm.min),b=projectTopViewPoint(top.boundsMm,frame,body.boundsMm.max);if(!a||!b)return null
 // Front projection shows polymer only. Underside metal is not drawn through the body.
 return <g data-reference-body-r12={body.featureId} aria-hidden="true" pointerEvents="none"><rect x={a.x} y={a.y} width={b.x-a.x} height={b.y-a.y} style={{fill:'rgb(38,41,43)',stroke:'#20282a',strokeWidth:.3,filter:'none'}}/></g>
}
