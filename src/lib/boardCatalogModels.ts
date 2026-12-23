import {xiaoC3BottomPins} from './xiaoC3AuxRevision'
import {r8BoardPins} from './arduinoFlatContactsR8'
import {r11BoardPins} from './unoAnnularContactsR11'
import {withR12Inspection} from './boardBodyOverlayR12'
import { withXiaoC3SwitchInspectionR33 } from './xiaoC3SwitchReferenceR33'
import { withXiaoC3UsbInspectionR34 } from './xiaoC3UsbReferenceR34'
import { withXiaoC3X4ReferenceR35 } from './xiaoC3X4ReferenceR35'
import {withPicoR3InspectionIdentity} from './picoR3InspectionIdentity'
import {withPicoPassiveInspectionR15} from './boardBodyOverlayR15'
import {boardInspectionFeatures,boardInspectionModel,withPicoC1C2InspectionR16,type BoardInspectionFeature} from './boardInspection'
import type { BoardModelManifest } from '../components/board/boardSceneTypes'
import { esp32DevkitModel } from '../data/esp32DevkitModel'
import { boards } from '../data/boards'
import { indexBoardHeaderPins } from './boardHeaderPins'
import { withA2DebugFunctions } from './boardAuxConnectors'
import {withNamedPinInspectionR14} from './namedPinInspectionR14'
import {getJ5R21Target,j5R21Scope} from './j5MeasurementContactsR21'
import {withJ5R21Model} from './j5ModelR21'
import {nanoEveryR26Scope,nanoEveryR26Target} from './nanoEveryUsbTestpointsR26'
import {withNanoEveryR26Model} from './nanoEveryModelR26'
import { withAdafruitSourceInspection, withSourceBoardInspection } from './sourceBoardInspection'
import { withFeatherOnboardPadLookupR17, withFeatherPadLookupFailureR17 } from './featherOnboardPadLookupR17'
import { withQtPyOnboardPadLookupR18, withQtPyPadLookupFailureR18 } from './qtPyOnboardPadLookupR18'
import { hasVerifiedSourceInspection, inspectionDisplayGeometry, loadAdafruitSourceInspection, loadArduinoPcbLookupRecords, sourceInspectionPath } from './sourcePrimitiveInspection'
import { withArduinoPcbLookupR28 } from './arduinoPcbLookupR28'
import { withArduinoAssemblyVariantR36 } from './arduinoAssemblyVariantR36'
import { getNanoEveryR26GeometryRequest } from './nanoEveryGeometryR26'

export const boardCatalogModelFamilies = [
  { ids: ['arduino-uno-r3', 'arduino-nano-classic', 'arduino-mega-2560-r3'], load: () => import('../data/arduinoBoardModels').then(module => module.arduinoBoardModels) },
  { ids: ['arduino-uno-r4-minima', 'arduino-uno-r4-wifi', 'arduino-nano-esp32'], load: () => import('../data/approvedArduinoBoardModels').then(module => module.approvedArduinoBoardModels) },
  { ids: ['raspberry-pi-pico', 'raspberry-pi-pico-w', 'raspberry-pi-pico-2', 'raspberry-pi-pico-2-h'], load: () => import('../data/raspberryPiBoardModels').then(module => module.raspberryPiBoardModels) },
  { ids: ['adafruit-qtpy-esp32-c3-5405', 'adafruit-feather-esp32-s3-5323', 'adafruit-feather-esp32-s3-tft-5483'], load: () => import('../data/adafruitBoardModels').then(module => module.adafruitBoardModels) },
  { ids: ['seeed-xiao-esp32c3', 'seeed-xiao-esp32-s3'], load: () => import('../data/seeedBoardModels').then(module => module.seeedBoardModels) },
  { ids: ['esp32-s3-devkitc-1'], load: () => import('../data/espressifBoardModels').then(module => module.espressifBoardModels) },
  { ids: ['stm32-blue-pill-f103'], load: () => import('../data/stm32BoardModels').then(module => module.stm32BoardModels) },
  {
    ids: ['esp32-c3-devkitm-1', 'esp32-devkitm-1', 'esp32-c6-devkitc-1', 'esp32-s2-devkitc-1', 'esp32-h2-devkitm-1',
      'stm32-nucleo', 'stm32-nucleo-f411re', 'stm32-nucleo-l476rg', 'stm32-nucleo-f446re', 'arduino-nano-every'],
    load: () => import('../data/remainingCatalogBoardModels').then(module => module.remainingCatalogBoardModels),
  },
]

export const boardCatalogModelIds = new Set(['esp32-devkit', ...boardCatalogModelFamilies.flatMap(({ ids }) => ids)])

export async function loadBoardCatalogModel(id: string): Promise<BoardModelManifest | undefined> {
  const family = boardCatalogModelFamilies.find(({ ids }) => ids.includes(id))
  const model = id === 'esp32-devkit' ? esp32DevkitModel : (await family?.load())?.find(model => model.id === id)
  if (!model) return undefined
  const revision = boards.find(board => board.id === id)?.revision ?? model.audit?.revision ?? 'Phiên bản chưa xác định'
  const catalogInspection = withNamedPinInspectionR14(withPicoC1C2InspectionR16(withPicoPassiveInspectionR15(withPicoR3InspectionIdentity(withR12Inspection({ ...model, pins: [...withA2DebugFunctions(id, indexBoardHeaderPins(model, revision)),...(id==='seeed-xiao-esp32c3'?xiaoC3BottomPins():[]),...r8BoardPins(id),...r11BoardPins(id)] })))))
  const inspected = withXiaoC3X4ReferenceR35(withXiaoC3UsbInspectionR34(withXiaoC3SwitchInspectionR33(catalogInspection)))
  if (id === 'arduino-uno-r4-minima' || id === 'arduino-uno-r4-wifi' || id === 'arduino-nano-esp32') {
    const [source, pcb] = await Promise.all([
      withSourceBoardInspection(inspected),
      loadArduinoPcbLookupRecords().catch(() => undefined),
    ])
    return pcb ? withArduinoAssemblyVariantR36(withArduinoPcbLookupR28(source, pcb)) : { ...source, sourceInspectionUnavailable: true }
  }
  const qtPy = id === 'adafruit-qtpy-esp32-c3-5405'
  if (qtPy || id === 'adafruit-feather-esp32-s3-5323' || id === 'adafruit-feather-esp32-s3-tft-5483') {
    const addPadLookup = qtPy ? withQtPyOnboardPadLookupR18 : withFeatherOnboardPadLookupR17
    const markPadLookupFailure = qtPy ? withQtPyPadLookupFailureR18 : withFeatherPadLookupFailureR17
    const [withPads, records] = await Promise.all([
      addPadLookup(inspected).catch((): BoardModelManifest => ({ ...markPadLookupFailure(inspected), sourceInspectionUnavailable: true })),
      loadAdafruitSourceInspection(sourceInspectionPath(inspected.assetUrl)).catch(() => undefined),
    ])
    return withAdafruitSourceInspection(withPads, records)
  }
  if (id === 'esp32-devkit') {
    const { withEsp32IndividualInspectionR19, withEsp32InspectionFailureR19 } = await import('./esp32IndividualInspectionR19')
    const {withEsp32CloneSourceCaveatR22}=await import('./esp32CloneSourceCaveatR22')
    try { return withEsp32CloneSourceCaveatR22(await withEsp32IndividualInspectionR19(inspected)) }
    catch { return withEsp32CloneSourceCaveatR22(withEsp32InspectionFailureR19(inspected)) }
  }
  if (id === 'arduino-nano-every') {
    let source = await withSourceBoardInspection(inspected)
    try {
      const { withNanoEveryC190InspectionR30 } = await import('./nanoEveryC190ReferenceR30')
      source = withNanoEveryC190InspectionR30(source)
    } catch { /* Keep the independent R31 layer available. */ }
    try {
      const { withNanoEveryReferenceR31 } = await import('./nanoEveryReferenceR31')
      source = withNanoEveryReferenceR31(source)
    } catch { /* Keep already loaded source/R30 metadata available. */ }
    return source
  }
  return withSourceBoardInspection(inspected)
}

export async function getBoardHeaderPins(boardId: string): Promise<BoardModelManifest['pins']> {
  return (await loadBoardCatalogModel(boardId))?.pins.filter(pin=>pin.surfaceSide!=='bottom'&&!pin.id.startsWith('aux-r8-')) ?? []
}

/** Catalog UI explicitly requests latest contacts. Historical lesson/fixture
 * loaders keep their original scope and never share a mutated manifest. */
export async function loadLatestBoardCatalogModel(id:string):Promise<BoardModelManifest|undefined>{
  return withLatestBoardContacts(id, await loadBoardCatalogModel(id))
}

function withLatestBoardContacts(id: string, model: BoardModelManifest | undefined) {
  if(model&&id===nanoEveryR26Target.boardId)return withNanoEveryR26Model(model,nanoEveryR26Scope)
  return model&&getJ5R21Target(id)?withJ5R21Model(model,j5R21Scope):model
}

type AssetInspection = { model: BoardModelManifest; features: BoardInspectionFeature[] }
type AssetInspectionEntry = { manifest: Promise<BoardModelManifest>; withGeometry?: Promise<AssetInspection> }
const inspectionByAsset = new Map<string, AssetInspectionEntry>()

/** Resolve the exact asset shown by the workbench, including approved overlays. */
export async function loadBoardInspectionForAsset(
  boardId: string,
  assetUrl: string,
  signal?: AbortSignal,
  onManifest?: (model: BoardModelManifest) => void,
  preparedModel?: BoardModelManifest,
) {
  signal?.throwIfAborted()
  const key = JSON.stringify([boardId, assetUrl])
  let entry = inspectionByAsset.get(key)
  if (!entry) {
    const manifest = (async () => {
      const legacy = preparedModel ?? await loadBoardCatalogModel(boardId)
      const model = legacy?.assetUrl === assetUrl ? legacy : withLatestBoardContacts(boardId, legacy)
      if (!model || model.assetUrl !== assetUrl || !model.scenes.some(scene => scene.id === 'pcb')) {
        throw new Error('Chưa có mô hình đúng phiên bản board để kiểm tra.')
      }
      return model
    })()
    entry = { manifest }
    inspectionByAsset.set(key, entry)
    if (inspectionByAsset.size > 2) inspectionByAsset.delete(inspectionByAsset.keys().next().value!)
    const current = entry
    manifest.catch(() => { if (inspectionByAsset.get(key) === current) inspectionByAsset.delete(key) })
  }
  const model = await entry.manifest
  signal?.throwIfAborted()
  const current = entry
  // If the fallback is already visible, a retry must not join its failed manifest.
  if (model.sourceInspectionUnavailable && inspectionByAsset.get(key) === current) inspectionByAsset.delete(key)
  onManifest?.(model)
  if (!current.withGeometry) {
    const geometry = (async () => {
      const { loadBoardGeometry } = await import('../components/board/loadBoardGeometry')
      const url = model.scenes.find(scene => scene.id === 'pcb')!.assetUrl
      const nano = getNanoEveryR26GeometryRequest(url)
      // Inspection only needs the base SMT geometry. R26 contact callers load and own their proof.
      const sourceUrl = nano ? `${nano.baseAssetPath}?v=${nano.baseAssetSha256.slice(0, 12)}` : url
      const original = await loadBoardGeometry(sourceUrl, undefined, !model.sourceGeometryRecordsUnavailable)
      const parsed = inspectionDisplayGeometry(original)
      const inspected = boardInspectionModel(model, parsed.nodeBounds, hasVerifiedSourceInspection(original))
      return { model: inspected, features: boardInspectionFeatures(inspected, parsed.nodeBounds) }
    })()
    current.withGeometry = geometry
    geometry.catch(() => { if (current.withGeometry === geometry) current.withGeometry = undefined })
  }
  const value = await current.withGeometry
  if (value.model.sourceInspectionUnavailable && inspectionByAsset.get(key) === current) inspectionByAsset.delete(key)
  signal?.throwIfAborted()
  return value
}
