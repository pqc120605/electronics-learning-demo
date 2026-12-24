import {bottomContact,hasR6Auxiliary} from '../xiaoC3AuxRevision'
import { installFreshXiaoC3Profile } from '../boardCircuitPins'
import {withBoardPinProfile} from '../boardCircuitPins'
import {freestylePresentation} from './freestylePresentation'
import {hasJ5R21,j5ScopeIssue} from '../j5MeasurementContactsR21'
import {boardContactRuntimeIssue} from '../nanoEveryUsbTestpointsR26'
import { XIAO_C3, xiaoC3DocIssue } from '../xiaoC3PinRevision'
import { validateCircuitDoc } from '../circuitDocV2'
import type { CircuitDocV2 } from '../circuitDocV2'
import { getFreestyleBoard, type PinMap } from './freestyleBoards'
import { buttonLedCircuit } from './buttonLedCircuit'
import { getA3Board, getA3Fixture } from './a3EspProfiles'

export { getA3Board, getA3Fixture } from './a3EspProfiles'
export const a3ButtonId = 'a3-button'
export const a3LedId = 'a3-led'

export function getActiveA3Board(boardId: string, doc: CircuitDocV2) {
  const profile = getA3Board(boardId)
  return profile && doc.parts.some(part => part.id === a3ButtonId || part.id === a3LedId || part.type === 'board' && part.value?.label === profile.revision)
    ? profile : undefined
}

export function buildA3Fixture(fixtureId: string) {
  const profile = getA3Fixture(fixtureId)
  if (!profile) return
  const { id: boardId, button, revision } = profile
  const doc = buttonLedCircuit('a3', button.gpio).build()
  doc.parts = doc.parts.map(part => part.type === 'board' ? { ...part, value: { label: revision } } : part)
  const pinMap = { ...getFreestyleBoard(boardId).defaultPins }
  return { boardId, doc:boardId === XIAO_C3 ? installFreshXiaoC3Profile(doc,pinMap) : doc, pinMap }
}

export function validateA3Circuit(doc: CircuitDocV2, boardId: string, pinMap: PinMap) {
  const j5Issue=boardContactRuntimeIssue(doc)
  if(j5Issue)return [j5Issue]
  const profile = getA3Board(boardId)
  const installed = doc.parts.find(part => part.id === 'board' && part.type === 'board')
  const scopeIssue=j5ScopeIssue(boardId,installed?.boardProfile)
  if(scopeIssue)return [scopeIssue]
  if (!profile || profile.revision !== installed?.value?.label || pinMap.input !== profile.button.gpio || pinMap.ledOut !== profile.led.gpio) {
    return ['Chọn đúng board và hai chân GPIO của mạch mẫu A3.']
  }
  if (boardId === XIAO_C3) {
    const issue=xiaoC3DocIssue(doc,boardId)
    if(issue)return [issue]
    const errors=validateCircuitDoc(doc).filter(issue=>issue.severity==='error')
    if(errors.length)return errors.map(issue=>issue.message)
    const expected=installFreshXiaoC3Profile(doc,pinMap).parts.find(part=>part.type==='board')!.boardProfile!.aliases
    const aliases=installed!.boardProfile!.aliases
    if(Object.keys(aliases).length!==Object.keys(expected).length || Object.entries(expected).some(([key,id])=>aliases[key]!==id))return ['Alias chân R5 không khớp GPIO của mạch firmware A3.']
    // The fixed firmware fixture validates its logical terminal set. Physical aliases
    // add equivalent endpoints to net indexing, without changing that fixture topology.
    const normalize=(end:typeof doc.wires[number]['from'])=>{
      if(end.kind!=='pin'||end.partId!==installed!.id)return end
      const contact=hasR6Auxiliary(installed!.boardProfile)?bottomContact(end.pinId):undefined
      if(!contact?.sameNetMainPin)return end
      const roles=Object.entries(aliases).filter(([,id])=>id===contact.sameNetMainPin).map(([role])=>role)
      return roles.length===1?{...end,pinId:roles[0]}:end
    }
    const logical={...doc,wires:doc.wires.map(wire=>({...wire,from:normalize(wire.from),to:normalize(wire.to)})),parts:doc.parts.map(part=>part.type==='board'?{...part,boardProfile:undefined}:part)}
    return buttonLedCircuit('a3',profile.button.gpio).validate(logical)
  }
  if(hasJ5R21(boardId,installed?.boardProfile)){
    if(installed!.boardProfile!.boardId!==boardId)return ['J5 R21: cấu hình nguồn không thuộc đúng board A3.']
    const errors=validateCircuitDoc(doc).filter(issue=>issue.severity==='error')
    if(errors.length)return errors.map(issue=>issue.message)
    // Reconstruct fixture roles before comparing against the imported board profile.
    const basis = { ...doc, parts: doc.parts.map(part => part.id === installed!.id ? { ...part, boardProfile: undefined } : part) }
    const expected=withBoardPinProfile(basis,boardId,freestylePresentation(boardId,pinMap,basis).pinAnchors,installed!.boardProfile).parts.find(p=>p.id===installed!.id)?.boardProfile?.aliases
    const aliases=installed!.boardProfile!.aliases
    if(!expected||Object.keys(aliases).length!==Object.keys(expected).length||Object.entries(expected).some(([key,id])=>aliases[key]!==id))return ['Alias chân R21 không khớp GPIO của mạch firmware A3.']
    // Equivalent declared role/physical aliases are one fixture terminal. This
    // projection never drops a wire or models J5/internal power; the guard above
    // rejects every J5 endpoint before source profile removal in this local copy.
    const normalize=(end:typeof doc.wires[number]['from'])=>{
      if(end.kind!=='pin'||end.partId!==installed!.id||Object.hasOwn(aliases,end.pinId))return end
      const roles=Object.entries(aliases).filter(([,id])=>id===end.pinId).map(([role])=>role)
      return roles.length===1?{...end,pinId:roles[0]}:end
    }
    const logical={...doc,wires:doc.wires.map(wire=>({...wire,from:normalize(wire.from),to:normalize(wire.to)})),parts:doc.parts.map(part=>part.id===installed!.id?{...part,boardProfile:undefined}:part)}
    return buttonLedCircuit('a3',profile.button.gpio).validate(logical)
  }
  return buttonLedCircuit('a3', profile.button.gpio).validate(doc, profile)
}

export function a3DcNetlist(boardId: string, pressed: boolean, outputHigh: boolean) {
  const profile = getA3Board(boardId)
  if (!profile) throw new Error('Chọn board ESP32 được hỗ trợ cho A3.')
  return buttonLedCircuit('a3', profile.button.gpio).dcNetlist(pressed, outputHigh)
}
