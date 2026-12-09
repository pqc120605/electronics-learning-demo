import {projectNanoTajBody,type NanoTajBody} from '../../lib/boardBodyOverlayR9'
import type {BoardTopView} from '../../lib/boardTopView'
export function NanoTajBodyProjection({top,body,frame,mirror=true}:{top:BoardTopView;body:NanoTajBody;frame?:{x:number;y:number;width:number;height:number};mirror?:boolean}){
 const rect=projectNanoTajBody(top,body,true,frame,mirror),band=body.solids.find(s=>s.kind==='anode-band')!
 const stripe=projectNanoTajBody(top,{...body,boundsMm:{min:band.min,max:band.max}},true,frame,mirror)
 if(!rect||!stripe)return null
 const color=(c:readonly number[])=>'rgb('+c.map(v=>Math.round(v*255)).join(',')+')'
 return <g data-reference-body-r9={body.featureId} aria-hidden="true" pointerEvents="none">
  <rect {...rect} style={{fill:color(body.solids[0].color),stroke:'#63481f',strokeWidth:.5,filter:'none'}}/>
  <rect {...stripe} style={{fill:color(band.color),stroke:'none',filter:'none'}}/>
 </g>
}
