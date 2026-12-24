import {hasR6Auxiliary,xiaoC3BottomPins} from '../xiaoC3AuxRevision'
import {getJ5R21Target,hasJ5R21} from '../j5MeasurementContactsR21'
import {withJ5R21Model} from '../j5ModelR21'
import {hasNanoEveryR26} from '../nanoEveryUsbTestpointsR26'
import {withNanoEveryR26Model} from '../nanoEveryModelR26'
import {hasR8Contacts,r8BoardPins} from '../arduinoFlatContactsR8'
import {hasR11Contacts,r11BoardPins} from '../unoAnnularContactsR11'
import { esp32DevkitModel } from '../../data/esp32DevkitModel'
import { arduinoBoardModels } from '../../data/arduinoBoardModels'
import { espressifBoardModels } from '../../data/espressifBoardModels'
import { raspberryPiBoardModels } from '../../data/raspberryPiBoardModels'
import { stm32BoardModels } from '../../data/stm32BoardModels'
import { remainingCatalogBoardModels } from '../../data/remainingCatalogBoardModels'
import { seeedBoardModels } from '../../data/seeedBoardModels'
import { adafruitBoardModels } from '../../data/adafruitBoardModels'
import { getBoardModelEvidence } from '../../data/boardModelSources'
import { getFreestyleBoard, pinDisplayName, SIGNAL_PINS, type PinMap, type SignalPin } from './freestyleBoards'
import type { BoardModelManifest } from '../../components/board/boardSceneTypes'
import type { Bounds, Vec3 } from '../assemblyLayout'
import {getBoardTopView,type BoardDiagramPresentation} from '../boardTopView'
import { getA3Board } from './a3EspProfiles'
import { getA4Board } from './a4EspProfiles'
import { getA5Board } from './a5PicoProfiles'
import { getA6Board } from './a6PicoProfiles'
import { getA8Board } from './a8Ra4m1Profiles'
import { getA9Board } from './a9Stm32Profiles'
import { getA10Board } from './a10AvrRuntime'
import { getA11Board } from './a11EspRuntime'
import { getA12Board } from './a12Profiles'
import { getActiveA4Board } from './a4EspFixture'
import { getActiveA5Board } from './a5PicoFixture'
import { getActiveA6Board } from './a6PicoFixture'
import { getActiveA7Board } from './a7Stm32Fixture'
import { getA7Board } from './a7Stm32Profiles'
import { getActiveA8Board } from './a8Ra4m1Fixture'
import { getActiveA9Board } from './a9Stm32Fixture'
import { getActiveA10Board } from './a10AvrFixture'
import { getActiveA11Board } from './a11EspFixture'
import { getActiveA12Board } from './a12Fixture'
import { approvedArduinoBoardModels } from '../../data/approvedArduinoBoardModels'
import type { CircuitDocV2 } from '../circuitDocV2'
import { canWireBoardPin, getBenchBoardProfile } from '../boardCircuitPins'
import { boardC49SeatOf, isC49VersionedSeat, getC49R2Profile } from '../c49BoardMount'
import type { BoardCircuitProfile } from '../boardCircuitPins'
import {XIAO_S3} from '../xiaoS3PinRevision'
import { sourceInspectionAssetUrl } from '../sourceBoardInspection'
import { sourceInspectionBasePath } from '../sourcePrimitiveInspection'

const models = [esp32DevkitModel,...arduinoBoardModels,...espressifBoardModels,...raspberryPiBoardModels,...stm32BoardModels,
  ...remainingCatalogBoardModels, ...seeedBoardModels, ...adafruitBoardModels, ...approvedArduinoBoardModels]
const canonical: Record<string,string> = {'arduino-nano':'arduino-nano-classic','arduino-mega-2560':'arduino-mega-2560-r3','stm32-nucleo-f401re':'stm32-nucleo'}

export type FreestylePresentation = BoardDiagramPresentation & {canonicalId:string;family:string;photo?:string;pinMap?:PinMap;model:BoardModelManifest;bounds?:Bounds;fullPinContext?:true;boardProfile?:BoardCircuitProfile;seatProfile?:ReturnType<typeof getC49R2Profile>;fixture?: ReturnType<typeof getA3Board> | ReturnType<typeof getA4Board> | ReturnType<typeof getActiveA5Board> | ReturnType<typeof getActiveA6Board> | ReturnType<typeof getActiveA7Board> | ReturnType<typeof getActiveA8Board> | ReturnType<typeof getActiveA9Board> | ReturnType<typeof getActiveA10Board> | ReturnType<typeof getActiveA11Board> | ReturnType<typeof getActiveA12Board>}
/** Bounds extracted from the existing GLBs by parseBoardGlb, in mm; visualization only. */
export const freestyleModelBounds: Record<string,Bounds> = {
 'esp32-devkit':{min:[120.799999,-8.625,91.465399],max:[173.65402,4.695,120.650001]},
 'esp32-s2-devkitc-1':{min:[-12.7,-1.5,-37.769999],max:[12.7,5.9,31.819999]},
 'arduino-nano-every':{min:[-21.59,0,-8.89],max:[21.59,4.35,8.89]},
 'esp32-devkitm-1':{min:[-12.7,-1.5,-21.905],max:[12.7,5.9,22.355]},
 'esp32-c3-devkitm-1':{min:[-12.7,-1.5,-19.455],max:[12.7,5.9,19.905]},
 'seeed-xiao-esp32c3':{min:[137.8706,-0.075,95.478602],max:[158.978596,3.145,114.528596]},
 'adafruit-qtpy-esp32-c3-5405':{min:[-8.89,-1.885,-11.397831],max:[8.89,4.006878,10.3505]},
 'esp32-c6-devkitc-1':{min:[-12.7,-1.5,-32.299999],max:[12.7,5.9,26.350001]},
 'esp32-h2-devkitm-1':{min:[-12.7,-1.5,-30.53],max:[12.7,5.9,24.58]},
 'esp32-s3-devkitc-1':{min:[-271.238988,-8.62429,170.1788],max:[-245.558988,8.88429,239.318803]},
 'seeed-xiao-esp32-s3':{min:[-10.4775,-0.625,-8.89],max:[12.004481,3.835,8.89]},
 'adafruit-feather-esp32-s3-5323':{min:[-26.482999,-0.785,-11.43],max:[25.739999,5.585,11.43]},
 'adafruit-feather-esp32-s3-tft-5483':{min:[-25.4,-5.585,-11.43],max:[26.482999,3.335,11.43]},
 'arduino-nano-esp32':{min:[-22.701954,-3.2,-8.89],max:[21.59,8.5,8.890076]},
 'arduino-uno-r3':{min:[107.450001,-2.305,78.333601],max:[182.791099,12.5,132.073596]},
 'arduino-nano-classic':{min:[126.911104,-8.545,96.1136],max:[170.091093,5.590904,113.8936]},
 'arduino-uno-r4-minima':{min:[-36.25004,-4.686002,-26.67],max:[34.290001,9.813998,26.67]},
 'arduino-uno-r4-wifi':{min:[-36.25004,-4.606321,-26.67],max:[34.290001,9.893678,26.67]},
 'arduino-mega-2560-r3':{min:[90.970002,-2.305,78.333601],max:[199.301094,12.5,131.673604]},
 'raspberry-pi-pico':{min:[0,-0.5,-52.299999],max:[21,3.23,0]},
 'raspberry-pi-pico-w':{min:[0,-0.9607,-52.35],max:[21,2.694706,0]},
 'raspberry-pi-pico-2':{min:[-10.5,-0.075,-26.8],max:[10.5,3.69,25.5]},
 'raspberry-pi-pico-2-h':{min:[-10.5,-6,-26.8],max:[10.5,6.569583,25.5]},
 'stm32-blue-pill-f103':{min:[-2.319751,-8.625,0],max:[60.84,10.135,22.86]},
 'stm32-nucleo-l476rg':{min:[-35,-1.5,-42.5],max:[35,10.91,41.499998]},
 'stm32-nucleo':{min:[0,-1.505,-2.2],max:[70,10.135,82.500003]},
}
export function freestylePresentation(boardId: string, pinMap: PinMap, doc?: CircuitDocV2): FreestylePresentation {
  const board = getFreestyleBoard(boardId), id = canonical[board.id] ?? board.id
  const a7 = getA7Board(board.id)
  const model = id === 'esp32-devkit' ? esp32DevkitModel : (a7 ? remainingCatalogBoardModels : models).find(item => item.id === id)!
  const view:FreestylePresentation={ id: board.id,canonicalId:id,name:board.name,family:board.id.startsWith('esp32')?'esp32':board.id.startsWith('arduino')?'arduino':board.id.includes('pico')?'pico':'stm32',photo:`/board-reference/freestyle/${board.id}-top.png`,topView:getBoardTopView(id),pinMap,pinAnchors:{},revision:model.audit?.revision??getBoardModelEvidence(model.id)?.revision??'Mô hình tham chiếu',model,pinLabels:{...Object.fromEntries(SIGNAL_PINS.map(role=>[role,pinDisplayName(board.id,pinMap[role])])),gnd:'GND',vcc:board.id==='raspberry-pi-pico'?'3V3(OUT)':board.logic==='5 V'?'5V':'3V3',v5:board.id==='raspberry-pi-pico'?'VBUS':'5V'} }
  // Supplying the current document opts into R1's explicit full-pin context.
  // Lesson-only callers retain their role projection and provenance contract.
  if(doc) view.fullPinContext = true
  if(id===XIAO_S3)view.family='esp32'
  const seat = doc && boardC49SeatOf(doc.parts.find(part => part.type === 'board'), doc.breadboards[0]?.spec)
  if (isC49VersionedSeat(seat)) view.seatProfile = getC49R2Profile(board.id)
  view.boardProfile = doc?.parts.find(part => part.type === 'board')?.boardProfile
  if(view.boardProfile?.boardId===id&&hasJ5R21(id,view.boardProfile))view.model=withJ5R21Model(view.model,view.boardProfile)
  if(view.boardProfile?.boardId===id&&hasNanoEveryR26(id,view.boardProfile))view.model=withNanoEveryR26Model(view.model,view.boardProfile)
  const a4 = doc && getActiveA4Board(id, doc)
  const a5 = doc && getActiveA5Board(id, doc)
  const a6 = doc && getActiveA6Board(id, doc)
  if (a7) view.bounds = { min: [-35, -1.5, -42.5], max: [35, 10.91, 41.499998] }
  const activeA7 = doc && getActiveA7Board(board.id, doc)
  const activeA8 = doc && getActiveA8Board(board.id, doc)
  const activeA9 = doc && getActiveA9Board(board.id, doc)
  const activeA10 = doc && getActiveA10Board(board.id, doc)
  const activeA11 = doc && getActiveA11Board(board.id, doc)
  const activeA12 = doc && getActiveA12Board(board.id, doc)
  const pinned = activeA12 || activeA11 || activeA10 || activeA9 || activeA8 || activeA7 || a6 || a5 || a4
  const fixture = pinned || getA3Board(id)
  if (fixture) {
    view.fixture = fixture
    view.family = activeA8 || activeA10 || activeA12?.id === 'arduino-nano-every' ? 'arduino' : activeA7 || activeA9 ? 'stm32' : a6 || a5 ? 'pico' : 'esp32'
    view.photo = view.topView?.image
    view.revision = fixture.revision
    view.pinLabels = {
      input: pinned && pinMap.input === pinned.button.gpio ? pinned.button.label : pinDisplayName(board.id, pinMap.input),
      ledOut: pinned && pinMap.ledOut === pinned.led.gpio ? pinned.led.label : pinDisplayName(board.id, pinMap.ledOut),
      vcc: fixture.power.label, gnd: fixture.ground.label,
    }
  }
  view.pinAnchors=Object.fromEntries(Object.keys(view.pinLabels).flatMap(role=>{const point=freestylePinAnchor(view,pinMap,role);return point?[[role,point]]:[]}))
  if(hasR6Auxiliary(view.boardProfile))view.model={...view.model,pins:[...view.model.pins,...xiaoC3BottomPins()]}
  if(hasR8Contacts(view.boardProfile))view.model={...view.model,pins:[...view.model.pins,...r8BoardPins(id)]}
  if(hasR11Contacts(view.boardProfile))view.model={...view.model,pins:[...view.model.pins,...r11BoardPins(id)]}
  const physicalProfile = getBenchBoardProfile(id, view.boardProfile)
  const inspectionAsset = sourceInspectionAssetUrl(id, view.model.assetUrl)
  if (inspectionAsset !== view.model.assetUrl) view.model = { ...view.model, assetUrl: inspectionAsset,
    scenes: view.model.scenes.map(scene => scene.id === 'pcb' ? { ...scene, assetUrl: inspectionAsset } : scene) }
  if(id===XIAO_S3&&doc&&physicalProfile)view.model={...view.model,pins:view.model.pins.map(pin=>{const p=physicalProfile.pins.find(p=>p.id===pin.id);return p?{...pin,anchor:p.anchorMm.map(v=>v/1000) as [number,number,number]}:pin})}
  const sourcePath = sourceInspectionBasePath(view.model.assetUrl)
  const exactAsset = view.fullPinContext && physicalProfile?.assetPath === sourcePath
  if (view.topView?.asset.split('?')[0] !== sourcePath) view.topView = undefined
  if (exactAsset && view.boardProfile?.boardId === id) {
    for (const [role, pad] of Object.entries(view.boardProfile.aliases)) {
      const source = physicalProfile!.pins.find(item => item.id === pad && canWireBoardPin(item))
      if (!source || !matchesSignalMap(id, pinMap, role, source.label)) continue
      // Current source label matches the physical endpoint, not an interpreter alias.
      view.pinLabels[role] = source.label
      view.pinAnchors[role] = source.anchorMm as Vec3
    }
  }
  for (const pin of exactAsset ? physicalProfile!.pins : []) {
    // An empty drill centre remains a logical identity, never a generic hit marker.
    // R21 surface projection/resolution supplies the verified face separately.
    if(hasJ5R21(id,view.boardProfile)&&getJ5R21Target(id)!.contacts.some(c=>c.id===pin.id))continue
    view.pinAnchors[pin.id] = pin.anchorMm
    view.pinLabels[pin.id] = `${pin.header ? pin.header + '.' + pin.pad + ' · ' : ''}${pin.label}`
  }
  return view
}
/** Exact pad IDs shared by the approved fixture and the same board source.
 *  For a new educational sample only. This does not activate that firmware or
 *  choose a new GPIO. A numerical -1/different number has no approved alias.
 */
export function freshSampleRoleAnchors(view: FreestylePresentation, pinMap: PinMap): Record<string, readonly number[]> {
  const id = view.canonicalId
  const profile = getBenchBoardProfile(id, view.boardProfile)
  if (!profile || profile.assetPath !== sourceInspectionBasePath(view.model.assetUrl)) return {}
  const fixture = getA3Board(id) ?? getA4Board(id) ?? getA5Board(id) ?? getA6Board(id)
    ?? getA7Board(id) ?? getA8Board(id) ?? getA9Board(id) ?? getA10Board(id) ?? getA11Board(id) ?? getA12Board(id)
  const anchors: Record<string, readonly number[]> = { ...view.pinAnchors }
  if (!fixture) return anchors
  const assign = (role: string, id: string | undefined) => {
    const pin = profile.pins.find(item => item.id === id && !item.auxiliary && canWireBoardPin(item))
    if (pin && pin.anchorMm.length === 3 && pin.anchorMm.every(Number.isFinite)) anchors[role] = pin.anchorMm
  }
  assign('gnd', fixture.ground.pinId)
  if (Number.isInteger(pinMap.input) && pinMap.input >= 0 && pinMap.input === fixture.button.gpio) assign('input', fixture.button.pinId)
  if (Number.isInteger(pinMap.ledOut) && pinMap.ledOut >= 0 && pinMap.ledOut === fixture.led.gpio
      && matchesSignalMap(id, pinMap, 'ledOut', profile.pins.find(pin => pin.id === fixture.led.pinId)?.label ?? '')) assign('ledOut', fixture.led.pinId)
  const power = fixture.power.label.toUpperCase()
  const fiveVolt = /^(?:\+?5V|VBUS)(?:\b|$)/.test(power)
  if (fiveVolt) assign('v5', fixture.power.pinId)
  if (fiveVolt === (getFreestyleBoard(view.id).logic === '5 V')
      && (fiveVolt || /^(?:\+?3V3|3\.3V)(?:\b|$)/.test(power))) assign('vcc', fixture.power.pinId)
  return anchors
}

// A saved Uno or Blue Pill alias belongs to its original GPIO. If a draft remaps
// the signal, both the label and 3D endpoint must use the new pin map.
function matchesSignalMap(boardId: string, map: PinMap, role: string, label: string) {
  if (!SIGNAL_PINS.includes(role as SignalPin)) return true
  // Blue Pill numbers pins as port x 16 + pin, while its A9 firmware fixture
  // stores the bare port pin: 5 means PA5 here and PB5 there.
  if (boardId === 'stm32-blue-pill-f103') return label.split(/[ /·]+/).includes(pinDisplayName(boardId, map[role as SignalPin]))
  if (boardId !== 'arduino-uno-r3') return true
  return label.split('/')[0] === pinDisplayName(boardId, map[role as SignalPin])
}

/** Registered pad centers; provenance stays CAD or educational reference, never a physical-kit observation. */
export function freestylePinAnchor(view: FreestylePresentation, pinMap: PinMap, role: string): Vec3 | undefined {
  if(hasJ5R21(view.canonicalId,view.boardProfile)&&getJ5R21Target(view.canonicalId)?.contacts.some(c=>c.id===role))return undefined
  const profile = getBenchBoardProfile(view.canonicalId, view.boardProfile)
  const sourcePath = sourceInspectionBasePath(view.model.assetUrl)
  const physical = view.fullPinContext && profile?.assetPath === sourcePath && profile.pins.find(pin => pin.id === role)
  if (physical) return physical.anchorMm as Vec3
  // A newly generated sample can carry exact aliases even when this is not
  // the signed firmware fixture itself. Reuse only the recorded pad identity
  // on the identical source asset. Never infer a point for an unmatched role.
  const alias = view.boardProfile?.aliases[role]
  if (alias && view.fullPinContext && view.boardProfile?.boardId === view.canonicalId && profile?.assetPath === sourcePath) {
    const bound = profile.pins.find(pin => pin.id === alias && canWireBoardPin(pin))
    if (bound && matchesSignalMap(view.canonicalId, pinMap, role, bound.label)) return bound.anchorMm as Vec3
  }
  if(view.canonicalId===XIAO_S3&&view.fullPinContext&&profile){
    const net=role==='gnd'?'GND':role==='vcc'?'VCC_3V3':role==='v5'?'VBUS':undefined
    const pin=profile.pins.find(pin=>net?pin.net===net:Number.isInteger(pinMap[role as SignalPin])&&pin.gpio===pinMap[role as SignalPin])
    return pin?.anchorMm as Vec3|undefined
  }
  const seated = view.seatProfile?.acceptanceCircuit
  const seatedPad = role === 'gnd' ? seated?.groundPinId : role === 'ledOut' && seated && pinMap.ledOut === seated.simulationPin ? seated.outputPinId : undefined
  if (seatedPad && view.fullPinContext && profile?.assetPath === sourcePath) return profile.pins.find(pin => pin.id === seatedPad)?.anchorMm as Vec3 | undefined
  const fixture = view.fixture
  if (fixture) {
    const pads: Record<string, string> = { vcc: fixture.power.pinId, gnd: fixture.ground.pinId }
    if (pinMap.input === fixture.button.gpio) pads.input = fixture.button.pinId
    if (pinMap.ledOut === fixture.led.gpio) pads.ledOut = fixture.led.pinId
    if (view.fullPinContext && profile?.assetPath === sourcePath) {
      const point = profile.pins.find(pin => pin.id === pads[role])
      if (point) return point.anchorMm as Vec3
    }
    const pad = view.model.pins.find(pin => pin.id === pads[role])
    return pad?.anchor?.map(value => value * 1000) as Vec3 | undefined
  }
  // R1 permits inspecting Blue Pill's educational reference coordinates only
  // in an explicit workspace context; this is not a vendor-CAD promotion.
  // The legacy F401 asset must not borrow coordinates from the newer A7 asset.
  if(view.family==='stm32') {
    if(!view.fullPinContext||view.id!=='stm32-blue-pill-f103'||profile?.assetPath!==view.model.assetUrl.split('?')[0])return undefined
    const label=view.pinLabels[role]
    const pad=profile.pins.find(pin=>pin.label.split(/[ /·]+/).includes(label))
    return pad?.anchorMm as Vec3|undefined
  }
  if (view.id === 'esp32-c3-devkitm-1') {
    const pads: Record<string, string> = { vcc: 'J1:2', gnd: 'J1:1', ledOut: 'J1:11', input: 'J3:11' }
    const pin = view.model.pins.find(pin => `${pin.headerReference}:${pin.padNumber}` === pads[role])
    return pin?.anchor?.map(value => value * 1000) as Vec3 | undefined
  }
  const label = view.pinLabels[role]
  if (view.family==='arduino') {
    const pin = view.model.pins.find(pin => /^pin-\d+$/.test(pin.id) && pin.label.split('/')[0] === label)
    return pin?.anchor?.map(value => value * 1000) as Vec3 | undefined
  }
  const num=pinMap[role as SignalPin]
  const pin = view.model.pins.find(pin=> Number.isFinite(num) && pin.gpio===num || (label && (pin.label===label || pin.label.split(' ')[0]===label)))
  return pin?.anchor ? pin.anchor.map(value=>value*1000) as Vec3 : undefined
}
