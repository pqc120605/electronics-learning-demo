import type { BoardDiagramPresentation } from './boardTopView'
import { createNetIndexV2 } from './circuitNetsV2'
import type { CircuitDocV2, CircuitEndpointV2 } from './circuitDocV2'
import { guidedBoardPart, guidedBoardPinScope, guidedPinRestriction, guidedSourceScope, guidedSTM32Binding, STM32_BUTTON_INTERPRETER_ALIAS } from './guidedBoardPinScope'
import type { GuidedEsp32Pin, GuidedEsp32PinView } from './guidedEsp32V5Pins'
import type { Vec3 } from './assemblyLayout'

export type GuidedV5BoardView = GuidedEsp32PinView & { readonlyReason?: string }

/** The original circuit is not saved or rewritten here. The source-derived
 * profile is committed only by an explicit wire edit that validates end to end. */
export function guidedV5BoardView(doc: CircuitDocV2, boardId: string): GuidedV5BoardView | undefined {
  const scope = guidedSourceScope(boardId, doc.lessonId, Boolean(guidedSTM32Binding(doc,boardId)))
  const part = guidedBoardPart(doc)
  if (!scope || !part || (part.boardProfile && !guidedBoardPinScope(doc, boardId))) return
  const profile = scope.profile
  const projected = part.boardProfile ? doc : {...doc, parts:doc.parts.map(p=>p===part ? {...part, boardProfile:profile} : p)}
  const logicalEnds = doc.wires.flatMap(w=>[w.from,w.to]).filter((e):e is Extract<CircuitEndpointV2,{kind:'pin'}>=>e.kind==='pin' && e.partId===part.id)
  const byId = new Map(scope.pins.map(p=>[p.id,p]))
  const blocked = logicalEnds.find(e=>{
    const pin = byId.get(profile.aliases[e.pinId] ?? e.pinId)
    return !pin || guidedPinRestriction(boardId, pin)
  })
  const side = (id: string) => id.startsWith('left-') ? ' · hàng trái' : id.startsWith('right-') ? ' · hàng phải' : ''
  const fullLabel = (label: string, id: string, header?: string, pad?: string) =>
    (header && pad ? header + '.' + pad + ' · ' : '') + label + side(id)
  const inputsOnly = new Set(['D34','D35','VP','VN'])
  const pins: GuidedEsp32Pin[] = scope.pins.map(pin=>{
    const inspectOnly = guidedPinRestriction(boardId,pin)
    const roles = Object.entries(profile.aliases).filter(([,pad])=>pad===pin.id).map(([role])=>role)
    const description = inspectOnly ?? (boardId==='esp32-devkit' && inputsOnly.has(pin.label)
      ? 'Chỉ nhận tín hiệu; không dùng làm đầu ra.' : pin.role==='ground'
      ? 'Chân mass (GND); không nối tắt với nguồn.' : pin.role==='power'
      ? 'Chân nguồn trên mô hình tham chiếu; không nối tắt với GND.'
      : roles.includes('ledOut') ? 'Đầu ra của bài học.'
      : roles.includes('input') ? 'Đầu vào của bài học.'
      : 'Có thể nối dây ảo; bài này không mô phỏng riêng chức năng của chân.')
    return {key:part.id+':'+pin.id, label:fullLabel(pin.label,pin.id,pin.header,pin.pad), description, inspectOnly}
  })
  const presentation: BoardDiagramPresentation = {
    ...scope.view, id:boardId, revision:scope.source.revision,
    pinAnchors:Object.fromEntries(scope.pins.map(pin=>[pin.id,pin.anchorMm as Vec3])),
    pinLabels:Object.fromEntries(pins.map(pin=>[pin.key.slice(part.id.length+1),pin.label])),
  }
  for (const [role,id] of Object.entries(profile.aliases)) {
    presentation.pinAnchors[role]=presentation.pinAnchors[id]
    presentation.pinLabels[role]=presentation.pinLabels[id]
  }
  const conflicts = !part.boardProfile && savedNetChanges(doc, projected)
  return {doc:projected, partId:part.id, presentation,pins,readonlyReason: blocked
    ? 'Dây ' + blocked.pinId + ' của bài chưa có ánh xạ vật lý được xác nhận. Giữ nguyên bản gốc; chỉ tra cứu. Có thể xem kịch bản logic hoặc sơ đồ.'
    : conflicts ? 'Bản cũ dùng các alias trên các mạng khác nhau. Không gộp mạng hay ghi đè; chỉ tra cứu.' : undefined}
}

/** Check even through common physical pads and their ground aliases: never
 * combine nets of a saved lesson when adding opt-in physical metadata. */
function savedNetChanges(before: CircuitDocV2, after: CircuitDocV2) {
  const key = (point:CircuitEndpointV2) => point.kind==='pin' ? point.partId + ':' + point.pinId : point.holeId
  const ends = [...new Set(before.wires.flatMap(wire=>[key(wire.from),key(wire.to)]))]
  const a=createNetIndexV2(before), b=createNetIndexV2(after)
  const relation=(index:ReturnType<typeof createNetIndexV2>,x:string,y:string)=>Boolean(index.netOf(x) && index.netOf(x)?.key===index.netOf(y)?.key)
  return ends.some((x,i)=>ends.slice(i+1).some(y=>relation(a,x,y)!==relation(b,x,y)))
}


/** Only the two named declarations of the explicitly approved virtual sample
 * enter the numeric teaching parser. This is not an Arduino pin-number map. */
export function encodeGuidedSTM32Sample(source:string) {
  return source.replace(/(\bconst\s+int\s+ledPin\s*=\s*)\d+(\s*;)/,'$1PA5$2')
    .replace(/(\bconst\s+int\s+buttonPin\s*=\s*)\d+(\s*;)/,'$1PA10$2')
}
export function translateGuidedSTM32Sample(source:string, outputAlias:number): string | undefined {
  const clean=source.replace(/\/\*[\s\S]*?\*\//g,'').replace(/\/\/[^\r\n]*/g,'')
  const led = /(\b(?:const\s+)?int\s+ledPin\s*=\s*)PA5(\s*;)/
  const button = /(\b(?:const\s+)?int\s+buttonPin\s*=\s*)PA10(\s*;)/
  if (!led.test(clean) || !button.test(clean)) return undefined
  return source.replace(led,(_,a,b)=>a+String(outputAlias)+b)
    .replace(button,(_,a,b)=>a+String(STM32_BUTTON_INTERPRETER_ALIAS)+b)
}
