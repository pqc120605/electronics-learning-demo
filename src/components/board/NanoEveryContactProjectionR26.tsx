import {useEffect,useMemo,useState} from 'react'
import type {ParsedBoardGlb} from './glbParser'
import {loadBoardGeometry} from './loadBoardGeometry'
import {getNanoEveryR26GeometryState,getNanoEveryR26GeometryRequest} from '../../lib/nanoEveryGeometryR26'

/** Returned geometry must belong to the current view key, including before
 * effect cleanup and after a fetch resolves late. */
export function useNanoEveryR26Geometry(assetUrl?:string, identity?:string) {
  const [attempt,setAttempt]=useState(0)
  const request=useMemo(()=>({assetUrl,identity,attempt}),[assetUrl,identity,attempt])
  const [loaded,setLoaded]=useState<{request:typeof request;geometry?:ParsedBoardGlb}>()
  useEffect(()=>{
    if(!assetUrl)return
    const controller=new AbortController()
    const deadline=window.setTimeout(()=>{
      setLoaded({request})
      controller.abort()
    },30_000)
    void loadBoardGeometry(assetUrl,controller.signal).then(geometry=>{
      if(!controller.signal.aborted)setLoaded({request,geometry})
    }).catch(()=>{
      if(!controller.signal.aborted)setLoaded({request})
    }).finally(()=>window.clearTimeout(deadline))
    return ()=>{window.clearTimeout(deadline);controller.abort()}
  },[assetUrl,request])
  const current=Boolean(assetUrl&&loaded?.request===request)
  const geometry=current?loaded?.geometry:undefined
  const ready=nanoEveryR26GeometryReady(assetUrl,geometry)
  return {geometry:ready?geometry:undefined,state:!assetUrl?'inactive':!current?'loading':ready?'ready':'unavailable',retry:()=>setAttempt(value=>value+1)}
}

export function nanoEveryR26GeometryReady(assetUrl?:string,geometry?:ParsedBoardGlb):boolean {
  if(!assetUrl||!geometry)return false
  try{
    const request=getNanoEveryR26GeometryRequest(assetUrl),state=getNanoEveryR26GeometryState(geometry)
    return Boolean(request&&state?.state==='ready'&&state.boardId===request.boardId&&state.patchSha256===request.patchSha256&&state.baseSha256===request.baseAssetSha256)
  }catch{return false}
}
