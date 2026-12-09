import {useCallback,useEffect,useRef,useState} from 'react'
import {loadBoardGeometry} from '../board/loadBoardGeometry'
import {J5GeometryOwnerR21,type J5GeometryContextR21} from '../../lib/freestyle/j5GeometryOwnerR21'
import type {J5CurrentGeometry,J5WireGeometryBinding} from '../../lib/freestyle/j5VerifiedWireEditR21'

/** Render-time context revocation closes the gap before effect cleanup. */
export function useJ5GeometryR21(context:J5GeometryContextR21|undefined){
 const owner=useRef(new J5GeometryOwnerR21()).current
 const [attempt,setAttempt]=useState(0)
 const token=owner.configure(context?{...context,identity:JSON.stringify([context.identity,attempt])}:undefined)
 const [loaded,setLoaded]=useState<{token:typeof token;binding?:J5WireGeometryBinding;state:'loading'|'ready'|'unavailable'}>()
 const [,refreshScene]=useState(0)
 useEffect(()=>{
  const ticket=owner.begin2D()
  if(!token||!ticket||!context)return
  const controller=new AbortController(),partId=context.partId
  setLoaded({token,state:'loading'})
  void loadBoardGeometry(context.assetUrl,controller.signal).then(geometry=>{
   if(!controller.signal.aborted){const ready=owner.complete2D(ticket,geometry);setLoaded({token,state:ready?'ready':'unavailable',binding:owner.get(partId)})}
  }).catch(()=>{if(!controller.signal.aborted){owner.cancel2D(ticket);setLoaded({token,state:'unavailable'})}})
  return()=>{controller.abort();owner.cancel2D(ticket)}
 },[owner,token])
 const register3D=useCallback((get:J5CurrentGeometry)=>owner.register3D(token,get),[owner,token])
 const changed3D=useCallback(()=>refreshScene(value=>value+1),[])
 const retry=useCallback(()=>setAttempt(value=>value+1),[])
 const binding=token&&context?.view==='breadboard'&&loaded?.token===token?owner.get(context.partId):undefined
 // Reading the scene getter is deliberately live, including context loss.
 const state=!token?'inactive':context?.view==='3d'?(owner.get(context.partId)?'ready':'unavailable'):loaded?.token===token?loaded.state:'loading'
 return {token,get:owner.get,register3D,changed3D,retry,binding,state}
}
