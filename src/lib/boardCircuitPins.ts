import {bottomContact,hasR6Auxiliary,auxiliaryIssue,validR6Parent,r6Auxiliary,xiaoC3Bottom} from './xiaoC3AuxRevision'
import {r8Contact,r8Target,hasR8Contacts,r8ScopeIssue,type ArduinoR8Scope} from './arduinoFlatContactsR8'
import {r11Contact,unoR11,hasR11Contacts,r11ScopeIssue,type ArduinoR11Scope} from './unoAnnularContactsR11'
import {getJ5R21Target,hasJ5R21,j5ScopeIssue,type J5R21Scope} from './j5MeasurementContactsR21'
import {hasNanoEveryR26,nanoEveryR26Contact,nanoEveryR26ScopeIssue,nanoEveryR26NewPins,nanoEveryR26Target,matchesNanoEveryR26Baseline,type NanoEveryR26Scope} from './nanoEveryUsbTestpointsR26'
import { arduinoTestPadScopeIssue, arduinoTestPads, arduinoTestPadTarget, type ArduinoTestPadScope } from './arduinoTestPadSurfacesR38'
import data from '../data/benchBoardPins.json'
import auxR2 from '../data/benchBoardAuxPinsR2.json'
import approvedMounts from '../../docs/research/2026-11-29-c49-direct-board-mount-r2-proposal.json'
import { componentRegistry, type ComponentPin } from '../data/componentRegistry'
import type { CircuitDocV2, CircuitPartV2 } from './circuitDocV2'
import { XIAO_C3, isR5Mapping, mappingIssue, r5Mapping, xiaoC3Correction, type XiaoC3Mapping } from './xiaoC3PinRevision'
import {XIAO_S3,isR13Mapping,s3MappingIssue,r13Mapping,xiaoS3Correction} from './xiaoS3PinRevision'
import { normalizeCatalogText } from './catalogSearch'
import { mandatoryOpenPinReason } from './mandatoryOpenContactsR29'
import { boardC49SeatOf, c49Position } from './c49BoardMount'

export function createCircuitPinSearch(query: string) {
  // Catalog normalization removes punctuation, including the polarity in D+ and D−.
  const signedTerms = query.toLowerCase().replaceAll('−', '-').match(/[a-z0-9]+[+-](?![a-z0-9])/g) ?? []
  const terms = normalizeCatalogText(query).split(' ').filter(Boolean)
  if (!terms.length) return () => true

  return (label: string) => {
    if (signedTerms.length) {
      const signedLabels: string[] = label.toLowerCase().replaceAll('−', '-').match(/[a-z0-9]+[+-](?![a-z0-9])/g) ?? []
      if (!signedTerms.every(term => signedLabels.includes(term))) return false
    }
    const searchable = normalizeCatalogText(label)
    const words = searchable.split(' ')
    return terms.every(term => /\d$/.test(term) ? words.includes(term) : searchable.includes(term))
  }
}

export type BenchBoardPin = {
  id: string; label: string; header?: string; pad?: string; net?: string; gpio?: number|null
  anchorMm: number[]; status: string; role: string; auxiliary: boolean; inspectionOnly?: boolean; side?:string; normal?:number[]; sameNetMainPin?:string|null
}
export type BenchBoardProfile = { id: string; name: string; revision: string; assetPath: string; assetSha256: string; geometrySource: 'parametric' | 'cad'; pins: BenchBoardPin[] }
export type BoardContactScope=XiaoC3Mapping & ArduinoR8Scope & ArduinoR11Scope & J5R21Scope & NanoEveryR26Scope & ArduinoTestPadScope
export type BoardCircuitProfile = { version: 1; boardId: string; revision: string; aliases: Record<string, string> } & BoardContactScope
export const benchBoardProfiles: BenchBoardProfile[] = (data.boards as unknown as BenchBoardProfile[]).map(board=>({ ...board,
  pins:[...board.pins,...(auxR2.boards.find(extra=>extra.id===board.id)?.pins??[]).map(pin=>({
    id:pin.id,label:pin.functionalSignal??`${pin.connector}${pin.padNumber?'.'+pin.padNumber:' · '+pin.id.split('-').slice(2).join('-')} · Chưa gán tín hiệu`,
    header:pin.connector,pad:pin.padNumber??undefined,net:pin.cadNet??undefined,anchorMm:pin.anchorMm,
    status:pin.status,role:pin.role,inspectionOnly:pin.inspectionOnly,auxiliary:true,
  }))],
}))
const canonical: Record<string, string> = { 'arduino-nano': 'arduino-nano-classic', 'arduino-mega-2560': 'arduino-mega-2560-r3', 'stm32-nucleo-f401re': 'stm32-nucleo' }
export function getBenchBoardProfile(id: string, mapping?: BoardContactScope): BenchBoardProfile | undefined {
  if(nanoEveryR26ScopeIssue(id,mapping)||arduinoTestPadScopeIssue(id,mapping))return undefined
  const board = benchBoardProfiles.find(board => board.id === (canonical[id] ?? id))
  const testPads = arduinoTestPads(board?.id, mapping)
  if (board && testPads.length) {
    if (board.assetSha256 !== arduinoTestPadTarget(board.id)?.baselineAssetSha256) return undefined
    return { ...board, pins: [...board.pins, ...testPads.map(pad => ({
      id: pad.id,
      header: pad.reference,
      pad: pad.pad,
      label: pad.label ?? pad.net ?? 'Không có net',
      net: pad.net ?? undefined,
      anchorMm: pad.anchorMm,
      side: pad.side,
      normal: [0, pad.side === 'front' ? 1 : -1, 0],
      status: pad.inspectionOnly ? 'nc' : 'named',
      role: 'passive',
      auxiliary: true,
      inspectionOnly: pad.inspectionOnly,
    }))] }
  }
  if(board&&hasNanoEveryR26(board.id,mapping)){
    if(board.assetSha256!==nanoEveryR26Target.baseAssetSha256||!matchesNanoEveryR26Baseline(board.pins))return undefined
    return {...board,pins:[...board.pins,...nanoEveryR26NewPins]}
  }
  if(board&&hasJ5R21(board.id,mapping))return {...board,pins:[...board.pins,...getJ5R21Target(board.id)!.contacts.map(c=>({id:c.id,label:c.sourceNet,header:c.connector,pad:c.pad,net:c.sourceNet,anchorMm:c.logicalAnchorMm,status:'named',role:c.role,auxiliary:true,inspectionOnly:c.inspectionOnly}))]}
  if(board?.id===XIAO_S3&&isR13Mapping(mapping))return {...board,pins:board.pins.map(pin=>{const row=xiaoS3Correction.assignments.find(p=>p.pinId===pin.id);return row?{...pin,anchorMm:row.newAnchorMm}:pin})}
  const r8=board&&hasR8Contacts(mapping)&&r8Target(board.id)
  if(r8)return {...board,pins:[...board.pins,...r8.contacts.map(c=>({id:c.id,label:c.sourceNet,header:c.reference,pad:c.pad,net:c.sourceNet,anchorMm:c.anchorMm,status:'named',role:'passive',auxiliary:true,side:c.side,normal:c.normal,inspectionOnly:false})),...(board.id===unoR11.boardId&&hasR11Contacts(mapping)?unoR11.contacts.map(c=>({id:c.id,label:c.sourceNet,header:c.canonicalReference,pad:c.canonicalPad,net:c.sourceNet,anchorMm:c.anchorMm,status:'named',role:'passive',auxiliary:true,side:c.side,normal:c.normal,inspectionOnly:false})):[])]}
  if (!board || board.id !== XIAO_C3 || !isR5Mapping(mapping)) return board
  return { ...board, pins: [...board.pins.map(pin => {
    const correction = xiaoC3Correction.assignments.find(point => point.pinId === pin.id)
    return correction ? { ...pin, anchorMm: correction.newMainPthAnchorMm } : pin
  }),...(hasR6Auxiliary(mapping)?xiaoC3Bottom.contacts.map(contact=>({id:contact.id,label:contact.reference+'.'+contact.pad+' · '+contact.sourceNet,
    header:contact.reference,pad:contact.pad,net:contact.sourceNet,anchorMm:contact.anchorMm,status:contact.status,role:contact.role,auxiliary:true,
    inspectionOnly:false,side:contact.side,normal:contact.normal,sameNetMainPin:contact.sameNetMainPin})):[])] }
}
const legacyPins = componentRegistry.find(part => part.id === 'board')!.pins
export const canWireBoardPin = (pin: BenchBoardPin) => pin.status === 'named' && !pin.inspectionOnly

export function boardPinInspectionReason(pin: BenchBoardPin): string | undefined {
  if (canWireBoardPin(pin)) return undefined
  if (pin.status === 'nc') return 'Chân này chỉ để tra cứu vì không có kết nối trên phiên bản board này.'
  if (pin.status === 'reserved') return 'Chân này chỉ để tra cứu vì được dành riêng trên phiên bản board này.'
  if (pin.status === 'named') return 'Tiếp điểm này chỉ để tra cứu theo cấu hình board hiện hành.'
  return 'Chân này chỉ để tra cứu vì tín hiệu chưa được xác minh.'
}

/** Only contacts with a verified, single inspection face request a view change. */
export function boardContactInspectionFace(part: CircuitPartV2 | undefined, endpointKey: string | null): 'top' | 'bottom' | undefined {
  const scope = part?.boardProfile
  if (part?.type !== 'board' || !scope || !endpointKey?.startsWith(`${part.id}:`)) return undefined
  const endpointId = endpointKey.slice(part.id.length + 1)
  const pinId = scope.aliases[endpointId] ?? endpointId
  if (scope.boardId === XIAO_C3 && hasR6Auxiliary(scope) && bottomContact(pinId)) return 'bottom'
  if (nanoEveryR26Contact(scope.boardId, pinId, scope)) return 'bottom'
  const testPad = arduinoTestPads(scope.boardId, scope).find(pad => pad.id === pinId)
  if (testPad) return testPad.side === 'front' ? 'top' : 'bottom'
  if (hasR11Contacts(scope) && r11Contact(scope.boardId, pinId)) return 'bottom'
  const flatContact = hasR8Contacts(scope) && r8Contact(scope.boardId, pinId)
  return flatContact ? (flatContact.side === 'back' ? 'bottom' : 'top') : undefined
}

/** Selection uses the same revision/alias and wireability rules as circuit validation. */
export function boardPinConnectionIssue(part: CircuitPartV2 | undefined, pinId: string): string | undefined {
  if (part?.type !== 'board') return mandatoryOpenPinReason(part, pinId)
  if (!part.boardProfile) return undefined
  const issue = boardProfileIssue(part.boardProfile)
  if (issue) return issue
  const profile = part.boardProfile
  const board = getBenchBoardProfile(profile.boardId, profile)!
  const physical = board.pins.find(pin => pin.id === pinId)
    ?? board.pins.find(pin => pin.id === profile.aliases[pinId])
  if (!physical) return 'Chân không thuộc cấu hình board hiện hành; chỉ tra cứu, không cho nối dây.'
  return boardPinInspectionReason(physical)
}

export function boardProfileIssue(value: unknown): string | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return 'Cấu hình chân board không hợp lệ.'
  const profile = value as BoardCircuitProfile
  const testPadIssue = arduinoTestPadScopeIssue(profile.boardId, profile)
  if (testPadIssue) return testPadIssue
  const nanoEveryIssue=nanoEveryR26ScopeIssue(profile.boardId,profile)
  if(nanoEveryIssue)return nanoEveryIssue
  const j5Issue=j5ScopeIssue(profile.boardId,profile)
  if(j5Issue)return j5Issue
  if(r8ScopeIssue(profile.boardId,profile))return 'Phiên bản tiếp điểm R8 chưa được hỗ trợ; giữ nguyên bản nháp gốc để khôi phục.'
  if(r11ScopeIssue(profile.boardId,profile))return 'Phiên bản tiếp điểm R11 hoặc bộ chân R8 cha chưa hợp lệ; giữ bản nháp gốc để khôi phục.'
  const board = getBenchBoardProfile(profile.boardId, profile)
  if (auxiliaryIssue(profile) || !validR6Parent(profile) || (profile.boardId!==XIAO_C3 && (profile.auxiliaryRevision!==undefined||profile.auxiliarySha256!==undefined)) || (profile.boardId===XIAO_S3?s3MappingIssue(profile):mappingIssue(profile)) || (![XIAO_C3,XIAO_S3].includes(profile.boardId) && (profile.mappingRevision !== undefined || profile.mappingSha256 !== undefined))) return 'Phiên bản ánh xạ chân chưa được hỗ trợ; giữ bản nháp gốc để khôi phục.'
  if (profile.version !== 1 || !board || profile.revision !== board.revision) return 'Phiên bản cấu hình chân board chưa được hỗ trợ; giữ bản nháp gốc để khôi phục.'
  if (!profile.aliases || typeof profile.aliases !== 'object' || Array.isArray(profile.aliases)) return 'Thiếu ánh xạ chân của board.'
  for (const [alias, id] of Object.entries(profile.aliases)) {
    const logical = legacyPins.find(pin => pin.id === alias)
    const pin = board.pins.find(pin => pin.id === id)
    if (!logical || !pin || !canWireBoardPin(pin)) return 'Alias chân không thuộc đúng cấu hình board.'
    if (logical.electricalType === 'ground' ? pin.role !== 'ground' : logical.electricalType === 'power' ? pin.role !== 'power' : pin.role !== 'signal' && pin.role !== 'control') return 'Alias nguồn/tín hiệu không khớp vai trò chân vật lý.'
  }
}

export function boardPartPins(part: CircuitPartV2): ComponentPin[] {
  if (part.type !== 'board') return componentRegistry.find(def => def.id === part.type)?.pins ?? []
  if (!part.boardProfile) return legacyPins
  if (boardProfileIssue(part.boardProfile)) return []
  const board = getBenchBoardProfile(part.boardProfile.boardId, part.boardProfile)!
  return [...board.pins.map(pin => ({ id: pin.id, label: `${pin.header ? pin.header + '.' + pin.pad + ' · ' : ''}${pin.label}`, electricalType: (pin.role === 'ground' ? 'ground' : pin.role === 'power' ? 'power' : 'bidirectional') as ComponentPin['electricalType'] })),
    ...legacyPins.filter(pin => part.boardProfile!.aliases[pin.id])]
}

export function boardProfilePinsMm(profile: BoardCircuitProfile): Record<string, number[]> {
  if (boardProfileIssue(profile)) return {}
  const pins = getBenchBoardProfile(profile.boardId, profile)!.pins
  const points = Object.fromEntries(pins.map(pin => [pin.id, pin.anchorMm]))
  for (const [alias, id] of Object.entries(profile.aliases)) points[alias] = points[id]
  return points
}

/** Only source-identical coordinates create aliases; unmatched roles remain unresolved. */
export function withBoardPinProfile(doc: CircuitDocV2, boardId: string, anchors: Record<string, readonly number[]>, explicitMapping?: BoardContactScope, options?: { refreshSeatedAliases: true }): CircuitDocV2 {
  // This historical workspace ID uses a different educational-reconstruction asset.
  if (boardId === 'stm32-nucleo-f401re') return doc
  const existing = doc.parts.find(part => part.type === 'board')?.boardProfile
  if ([XIAO_C3,XIAO_S3].includes(boardId) && !existing && !explicitMapping) return doc
  const mapping = explicitMapping ?? existing
  if(nanoEveryR26ScopeIssue(boardId,mapping))return doc
  if(j5ScopeIssue(boardId,mapping))return doc
  const board = getBenchBoardProfile(boardId, mapping)
  if (!board) return doc
  // Contact-scope upgrades preserve saved aliases. A confirmed, validated seat
  // can bind the roles of its already-approved LED circuit to physical pads.
  const seat = options?.refreshSeatedAliases && boardC49SeatOf(doc.parts.find(part => part.type === 'board'), doc.breadboards[0]?.spec)
  const refreshSeatedAliases = seat && c49Position(seat).boardId === boardId
  const retainedAliases = mapping?.adafruitTestPadRevision && existing?.boardId === board.id && !refreshSeatedAliases ? existing.aliases : undefined
  const aliases = retainedAliases ?? Object.fromEntries(legacyPins.flatMap(role => {
    const anchor = anchors[role.id]
    const pin = anchor && board.pins.find(pin => !/^aux-r3[89]-/.test(pin.id) && canWireBoardPin(pin) && pin.anchorMm.every((x, i) => Math.abs(x - anchor[i]) < 1e-6))
    return pin ? [[role.id, pin.id]] : []
  }))
  const profile: BoardCircuitProfile = { version: 1, boardId: board.id, revision: board.revision, aliases,
    ...(mapping?.arduinoTestPadRevision !== undefined || mapping?.arduinoTestPadSha256 !== undefined ? {
      arduinoTestPadRevision: mapping.arduinoTestPadRevision, arduinoTestPadSha256: mapping.arduinoTestPadSha256,
    } : {}),
    ...(mapping?.adafruitTestPadRevision !== undefined || mapping?.adafruitTestPadSha256 !== undefined ? {
      adafruitTestPadRevision: mapping.adafruitTestPadRevision, adafruitTestPadSha256: mapping.adafruitTestPadSha256,
    } : {}),
    ...(mapping?.nanoEveryUsbRevision!==undefined||mapping?.nanoEveryUsbSha256!==undefined?{nanoEveryUsbRevision:mapping.nanoEveryUsbRevision,nanoEveryUsbSha256:mapping.nanoEveryUsbSha256}:{}),
    ...(mapping?.measurementContactsRevision!==undefined||mapping?.measurementContactsSha256!==undefined?{measurementContactsRevision:mapping.measurementContactsRevision,measurementContactsSha256:mapping.measurementContactsSha256}:{}),
    ...(mapping?.sourceContactsRevision!==undefined||mapping?.sourceContactsSha256!==undefined?{sourceContactsRevision:mapping.sourceContactsRevision,sourceContactsSha256:mapping.sourceContactsSha256}:{}),
    ...(mapping?.annularContactsRevision!==undefined||mapping?.annularContactsSha256!==undefined?{annularContactsRevision:mapping.annularContactsRevision,annularContactsSha256:mapping.annularContactsSha256}:{}),
    ...(boardId===XIAO_S3&&isR13Mapping(mapping)?r13Mapping:{}),...(boardId === XIAO_C3 && isR5Mapping(mapping) ? r5Mapping : {}),...(boardId===XIAO_C3&&hasR6Auxiliary(mapping)?r6Auxiliary:{}) }
  if (boardProfileIssue(profile)) return doc
  const unresolved = doc.wires.some(wire => [wire.from,wire.to].some(end => end.kind === 'pin'
    && doc.parts.some(part => part.id === end.partId && part.type === 'board')
    && legacyPins.some(pin=>pin.id===end.pinId) && !Object.hasOwn(aliases,end.pinId)))
  const unresolvedOpen = doc.openPins?.some(end => doc.parts.some(part=>part.id===end.partId&&part.type==='board') && legacyPins.some(pin=>pin.id===end.pinId) && !Object.hasOwn(aliases,end.pinId))
  if (unresolved || unresolvedOpen) return doc
  return { ...doc, parts: doc.parts.map(part => part.type === 'board' ? { ...part, boardProfile: profile } : part) }
}

/** Old R39 seating could save an empty role map. Keep it readable for explicit
 * repair without activating any source or changing its physical contacts. */
export function c49RoleBindingIssue(doc: CircuitDocV2, boardId: string): string | undefined {
  const boards = doc.parts.filter(part => part.type === 'board')
  if (boards.length !== 1) return undefined
  const board = boards[0], profile = board.boardProfile
  if (!profile?.adafruitTestPadRevision || profile.boardId !== boardId || boardProfileIssue(profile)) return undefined
  const seat = boardC49SeatOf(board, doc.breadboards[0]?.spec)
  const circuit = approvedMounts.profiles.find(item => item.workspaceBoardId === boardId)?.acceptanceCircuit
  if (!seat || c49Position(seat).boardId !== boardId || !circuit) return undefined
  if (profile.aliases.gnd !== circuit.groundPinId || profile.aliases.ledOut !== circuit.outputPinId)
    return 'Board đang cắm thiếu liên kết LED/GND của mạch mẫu. Mở Thêm linh kiện, chọn Dời rồi xác nhận lại vị trí cắm. Bản nháp hiện tại được giữ nguyên.'
}

/** Join aliases and exact source net names only, never equal labels or estimated functions. */
export function boardPinNetJoins(part: CircuitPartV2): Array<[string, string]> {
  const profile = part.boardProfile
  if (!profile || boardProfileIssue(profile)) return []
  const pairs = Object.entries(profile.aliases) as Array<[string, string]>
  const pins = getBenchBoardProfile(profile.boardId, profile)!.pins
  // Reuse the common-plane declarations already approved for these exact boards.
  // Debug/auxiliary labels alone never establish a jumper or ground-plane connection.
  const common = profile.boardId === 'esp32-devkit' ? ['left-2','right-2']
    : approvedMounts.profiles.find(board=>board.boardId===profile.boardId)?.acceptanceCircuit.physicalCommonGroundPads ?? []
  const grounds = common.filter(id=>pins.some(pin=>pin.id===id&&pin.role==='ground'&&!pin.auxiliary&&canWireBoardPin(pin)))
  for(const id of grounds.slice(1))pairs.push([grounds[0],id])
  const testPads = arduinoTestPads(profile.boardId, profile)
  const testPadIds = new Set(testPads.map(pad => pad.id))
  const first = new Map<string, string>()
  for (const pin of pins) {
    if (testPadIds.has(pin.id)) continue
    // R21 explicitly leaves internal power/rail connectivity outside the model.
    if(hasJ5R21(profile.boardId,profile)&&getJ5R21Target(profile.boardId)!.contacts.some(c=>c.id===pin.id))continue
    if (!canWireBoardPin(pin) || !pin.net || /^(?:NC|N\/C|unconnected|reserved)(?:$|[ _(-])/i.test(pin.net)) continue
    const prior = first.get(pin.net)
    if (prior) pairs.push([prior, pin.id])
    else first.set(pin.net, pin.id)
  }
  const passivePadsByNet = new Map<string, string>()
  for (const pad of testPads) {
    if (pad.inspectionOnly || !pad.net) continue
    for (const id of pad.headerIds) {
      const header = pins.find(pin => pin.id === id)
      if (header?.net === pad.net && canWireBoardPin(header)) pairs.push([id, pad.id])
    }
    const previous = passivePadsByNet.get(pad.net)
    if (previous) pairs.push([previous, pad.id])
    else passivePadsByNet.set(pad.net, pad.id)
  }
  return pairs
}

/** Fresh creation only. Resolve roles by stable GPIO/net identity, never by the newest screen geometry. */
export function installFreshXiaoC3Profile(doc:CircuitDocV2,pinMap:Record<string,number>):CircuitDocV2 {
  const board=getBenchBoardProfile(XIAO_C3,r5Mapping)!
  const aliases=Object.fromEntries(legacyPins.flatMap(role=>{
    if(role.id==='v5')return [] // A3's supported logical projection exposes 3V3; 5V remains its stable physical pin.
    const net=role.id==='gnd'?'GND':role.id==='vcc'?'VCC_3V3':undefined
    const pin=board.pins.find(pin=>!pin.auxiliary && (net?pin.net===net:Number.isInteger(pinMap[role.id])&&pin.gpio===pinMap[role.id]))
    return pin?[[role.id,pin.id]]:[]
  }))
  return {...doc,parts:doc.parts.map(part=>part.type==='board'?{...part,boardProfile:{version:1,boardId:XIAO_C3,revision:board.revision,aliases,...r5Mapping,...r6Auxiliary}}:part)}
}
