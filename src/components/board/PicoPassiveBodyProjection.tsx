import{projectPicoPassiveBodyR15,type PicoPassiveBodyR15}from'../../lib/boardBodyOverlayR15'
import type{BoardTopView}from'../../lib/boardTopView'
/** Exact approved top face; the parent owns inspection and board rotation. */
export function PicoPassiveBodyProjection({top,body,frame,interactiveSurface=false}:{top:BoardTopView;body:PicoPassiveBodyR15;frame?:{x:number;y:number;width:number;height:number};interactiveSurface?:boolean}){
 const points=projectPicoPassiveBodyR15(top,body,frame)
 if(!points)return null
 const color='rgb('+body.referenceBody.colorRgba.slice(0,3).map(v=>Math.round(v*255)).join(',')+')'
 return <g data-reference-body-r15={body.featureId} aria-hidden="true" pointerEvents={interactiveSurface?'visiblePainted':'none'}>
  <polygon points={points.map(p=>p.x+','+p.y).join(' ')} style={{fill:color,stroke:'#364844',strokeWidth:.4,filter:'none'}} vectorEffect="non-scaling-stroke"/>
 </g>
}
