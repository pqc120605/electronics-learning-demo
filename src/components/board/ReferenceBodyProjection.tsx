import {projectReferenceBodyOutline,type BoardTopView} from '../../lib/boardTopView'
import type {getReferenceBodiesR7} from '../../lib/boardBodyOverlayR7'

type Body=ReturnType<typeof getReferenceBodiesR7>[number]
/** Same nominal core/end-cap geometry as R7; parent owns focus, selection and rotation. */
export function ReferenceBodyProjection({top,body,frame}:{top:BoardTopView;body:Body;frame?:{x:number;y:number;width:number;height:number}}){
 const rect=projectReferenceBodyOutline(top,body,frame)
 if(!rect)return null
 const end=rect.width*body.endTerminationLengthMm/body.nominalSizeXyzMm[0]
 const color=(values:readonly number[])=>'rgb('+values.map(v=>Math.round(v*255)).join(',')+')'
 return <g data-reference-body-r7={body.featureId} aria-hidden="true" pointerEvents="none">
  <rect {...rect} style={{fill:color(body.colors.termination),stroke:'#33413e',strokeWidth:.5,filter:'none'}}/>
  <rect x={rect.x+end} y={rect.y} width={rect.width-2*end} height={rect.height} style={{fill:color(body.colors.core),stroke:'none',filter:'none'}}/>
 </g>
}
