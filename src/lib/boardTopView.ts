import atlas from '../data/boardTopViews.json'
import type { BoardModelManifest, BoardPin } from '../components/board/boardSceneTypes'

export type TopViewBounds = {minX:number;maxX:number;minZ:number;maxZ:number}
export type BoardTopView = {id:string;image:string;width:number;height:number;boundsMm:TopViewBounds;projection:'orthographic-xz';asset:string;assetSha256:string;imageSha256:string;revision:string}
export type BoardDiagramPresentation = {id:string;name:string;revision:string;pinLabels:Record<string,string>;pinAnchors:Record<string,readonly number[]>;topView?:BoardTopView;model?:BoardModelManifest}
export function getBoardTopView(id:string):BoardTopView|undefined {
 return (atlas as Record<string,BoardTopView>)[id]
}
export function boardPinMatchesAnchor(pin: BoardPin, anchor: readonly number[] | undefined): boolean {
 return Boolean(anchor && pin.anchor?.every((meters, axis) => Math.abs(meters * 1000 - anchor[axis]) < 1e-6))
}
/** Body geometry and solder lands are separate; only project a matching source asset. */
export function projectReferenceBodyOutline(top:BoardTopView,body:{originalAssetSha256:string;side:string;boundsMm:{min:readonly number[];max:readonly number[]}},frame={x:0,y:0,width:top.width,height:top.height}) {
 if(body.originalAssetSha256!==top.assetSha256||body.side!=='front')return null
 const {min,max}=body.boundsMm
 if(min.length!==3||max.length!==3||[...min,...max].some(v=>!Number.isFinite(v))||max.some((v,i)=>v<=min[i]))return null
 const start=projectTopViewPoint(top.boundsMm,frame,min),end=projectTopViewPoint(top.boundsMm,frame,max)
 return start&&end?{x:start.x,y:start.y,width:end.x-start.x,height:end.y-start.y}:null
}
/** The image renderer uses this same linear X/Z projection. Height has no effect. */
export function projectTopViewPoint(bounds:TopViewBounds,rect:{x:number;y:number;width:number;height:number},point:readonly number[],
 sourceImageForEdgeRounding?: { width: number; height: number }):{x:number;y:number}|null {
 const values=[bounds.minX,bounds.maxX,bounds.minZ,bounds.maxZ,rect.x,rect.y,rect.width,rect.height,...point]
 if(point.length!==3||values.some(value=>!Number.isFinite(value))||bounds.maxX<=bounds.minX||bounds.maxZ<=bounds.minZ||rect.width<=0||rect.height<=0)return null
 const u=(point[0]-bounds.minX)/(bounds.maxX-bounds.minX),v=(point[2]-bounds.minZ)/(bounds.maxZ-bounds.minZ)
 // A verified overlay can end up within one source pixel of a cropped image boundary.
 const marginX = sourceImageForEdgeRounding?.width ? 1 / sourceImageForEdgeRounding.width : 0
 const marginZ = sourceImageForEdgeRounding?.height ? 1 / sourceImageForEdgeRounding.height : 0
 if(u<-marginX||u>1+marginX||v<-marginZ||v>1+marginZ)return null
 return {x:rect.x+Math.min(1,Math.max(0,u))*rect.width,y:rect.y+Math.min(1,Math.max(0,v))*rect.height}
}
