import {getBoardTopView,projectTopViewPoint,type BoardTopView} from './boardTopView'
import {getJ5R21GeometryRequest} from './j5GeometryR21'

type Point={x:number;y:number}
type Frame=Point&{width:number;height:number}
export type J5TopContact={pinId:string;pad:string;net:string;landShape:string;centre:Point;land:{rx:number;ry:number};bore:{rx:number;ry:number};borePath:string;path:string;surfacePoints:{top:Point;bottom:Point}}
const ellipse=(p:Point,rx:number,ry:number)=>`M ${p.x-rx} ${p.y} A ${rx} ${ry} 0 1 0 ${p.x+rx} ${p.y} A ${rx} ${ry} 0 1 0 ${p.x-rx} ${p.y} Z`

/** Artwork only; never a substitute for the retained geometry proof required to create a wire. */
export function j5TopArtwork(top:BoardTopView,assetUrl:string,frame:Frame):{contacts:J5TopContact[]}|undefined{
 let target:ReturnType<typeof getJ5R21GeometryRequest>
 try{target=getJ5R21GeometryRequest(assetUrl)}catch{return undefined}
 if(!target||![frame.x,frame.y,frame.width,frame.height].every(Number.isFinite)||frame.width<=0||frame.height<=0)return undefined
 const canonical=getBoardTopView(target.boardId)
 if(!canonical||top.id!==target.boardId||top.assetSha256!==target.baseSha256||top.image!==canonical.image||top.imageSha256!==canonical.imageSha256||top.asset.split('?')[0]!==target.baseAssetPath||top.projection!=='orthographic-xz'||Object.keys(canonical.boundsMm).some(key=>top.boundsMm[key as keyof typeof top.boundsMm]!==canonical.boundsMm[key as keyof typeof canonical.boundsMm]))return undefined
 const sx=frame.width/(top.boundsMm.maxX-top.boundsMm.minX),sy=frame.height/(top.boundsMm.maxZ-top.boundsMm.minZ),contacts:J5TopContact[]=[]
 for(const c of target.contacts){
  const centre=projectTopViewPoint(top.boundsMm,frame,c.logicalAnchorMm),a=projectTopViewPoint(top.boundsMm,frame,c.viewSurfaceContactPointsMm.top),b=projectTopViewPoint(top.boundsMm,frame,c.viewSurfaceContactPointsMm.bottom)
  if(!centre||!a||!b)return undefined
  const land={rx:c.landSizeXzMm[0]*sx/2,ry:c.landSizeXzMm[1]*sy/2},bore={rx:c.drillSizeXzMm[0]*sx/2,ry:c.drillSizeXzMm[1]*sy/2},borePath=ellipse(centre,bore.rx,bore.ry),outer=c.landShape==='rectangle'?`M ${centre.x-land.rx} ${centre.y-land.ry} H ${centre.x+land.rx} V ${centre.y+land.ry} H ${centre.x-land.rx} Z`:ellipse(centre,land.rx,land.ry)
  contacts.push({pinId:c.id,pad:c.pad,net:c.sourceNet,landShape:c.landShape,centre,land,bore,borePath,path:outer+' '+borePath,surfacePoints:{top:a,bottom:b}})
 }
 return {contacts}
}
/** Preview artwork only. Use the same centred source frame and rotation as FreestyleBoardArt.
 * The caller must retain the current source-geometry proof; this point never authorizes a wire. */
export function j5TopContactPoint(top:BoardTopView,assetUrl:string,box:Frame,rotation:number,pinId:string,face:unknown):Point|undefined{
 if((face!=='top'&&face!=='bottom')||!Number.isFinite(rotation))return undefined
 const cx=box.x+box.width/2,cy=box.y+box.height/2,sideways=rotation%180!==0
 const width=sideways?box.height:box.width,height=sideways?box.width:box.height
 const frame={x:cx-width/2,y:cy-height/2,width,height}
 const point=j5TopArtwork(top,assetUrl,frame)?.contacts.find(c=>c.pinId===pinId)?.surfacePoints[face]
 if(!point)return undefined
 const radians=(360-rotation)%360*Math.PI/180,cos=Math.cos(radians),sin=Math.sin(radians),dx=point.x-cx,dy=point.y-cy
 return {x:cx+dx*cos-dy*sin,y:cy+dx*sin+dy*cos}
}
/** Geometric artwork hit, for diagnostics/tests. It confers no wiring readiness. */
export function j5ArtworkContains(c:J5TopContact,p:Point):boolean{
 if(!Number.isFinite(p.x)||!Number.isFinite(p.y))return false
 const dx=p.x-c.centre.x,dy=p.y-c.centre.y,inside=c.landShape==='rectangle'?Math.abs(dx)<=c.land.rx&&Math.abs(dy)<=c.land.ry:(dx/c.land.rx)**2+(dy/c.land.ry)**2<=1
 return inside&&(dx/c.bore.rx)**2+(dy/c.bore.ry)**2>1
}
