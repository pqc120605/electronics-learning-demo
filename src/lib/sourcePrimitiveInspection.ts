import type { GpuBatch, NodeBounds, ParsedBoardGlb } from '../components/board/glbParser'
import arduinoUrl from '../data/arduinoSourceInspectionR23.json?url&no-inline'
import arduinoPcbUrl from '../data/arduinoPcbLookupR28.json?url&no-inline'
import adafruitUrl from '../data/adafruitSourceInspectionR24.json?url&no-inline'
import featherPadLookupUrl from '../data/featherOnboardPadLookupR17.json?url&no-inline'
import qtPyPadLookupUrl from '../data/qtPyOnboardPadLookupR18.json?url&no-inline'
import nanoEveryUrl from '../data/nanoEverySourceInspectionR25.json?url&no-inline'
import xiaoS3Url from '../data/xiaoS3SourceInspectionR27.json?url&no-inline'
import type arduinoRecords from '../data/arduinoSourceInspectionR23.json'
import type arduinoPcbRecords from '../data/arduinoPcbLookupR28.json'
import type adafruitRecords from '../data/adafruitSourceInspectionR24.json'
import type nanoEveryRecords from '../data/nanoEverySourceInspectionR25.json'
import type xiaoS3Records from '../data/xiaoS3SourceInspectionR27.json'

type SourceModel = {
  assetPath: string
  sha256: string
  sourceNode: string
  items: ReadonlyArray<{ nodeName: string | null; materials: number[] }>
}

export const sourceInspectionPath = (url: string) => url.split(/[?#]/, 1)[0]

// Only the URL aliases belong to the synchronous drawing and wire layout path.
// The full records are imported after a specific board/asset is requested.
const arduinoAssets = [
  ['arduino-uno-r4-minima', 'e95cc50ab51524c6a699d5590065b6cd8772a7fd85ae73850fbb01cb1cecd15e', '65d39aa9096ecc0f61df9ef6d1a2f657ea09fdfa97b011b5e396ec9e474372c8'],
  ['arduino-uno-r4-wifi', 'ec2299601bf417a4ac1d981e6a087785f54117819de6caded64cfe580e95a576', '389bef9c418462b47cefa1718d1d09358672711b904dc0fd685bae268aefba8b'],
  ['arduino-nano-esp32', 'aa402b945cb978ed1760d8fcc27367f61395f4c459cecf771e63fdaeadc92167', 'a9ef53018bc5a262a8eb75ed4a646476d1722a3e3725bb2e395b7a6e1bbc4c5d'],
].map(([boardId, baseSha256, sha256]) => ({ boardId, baseSha256, sha256,
  basePath: `/models/arduino-catalog-1/${boardId}.glb`, assetUrl: `/models/arduino-inspection-r23/${boardId}.glb?v=${sha256.slice(0,12)}` }))

const adafruitPaths = new Set(['adafruit-qtpy-esp32-c3-5405', 'adafruit-feather-esp32-s3-5323', 'adafruit-feather-esp32-s3-tft-5483'].map(id => `/models/${id}.glb`))
const nanoEveryPath = '/models/board-catalog-remaining-1/arduino-nano-every.glb'
const xiaoS3Path = '/models/seeed-xiao-esp32-s3.glb'

export function getArduinoInspectionAsset(boardId: string, url: string) {
  const path = sourceInspectionPath(url)
  return arduinoAssets.find(model => model.boardId === boardId && (model.basePath === path || model.assetUrl === url))
}

export function sourceInspectionBasePath(url: string) {
  return getPartitionedArduinoAsset(url)?.basePath ?? sourceInspectionPath(url)
}

export function hasSourcePrimitiveModel(url: string) {
  const path = sourceInspectionPath(url)
  return adafruitPaths.has(path) || path === nanoEveryPath || path === xiaoS3Path
}

const sourceRequests = new Map<string, Promise<unknown>>()

/** Unlike a failed ES module import, a failed data request can be tried again. */
function loadRecords<T>(url: string, integrity: string): Promise<T> {
  let result = sourceRequests.get(url)
  if (!result) {
    // The request is shared between views. Bound the transfer and body read together.
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 5000)
    result = fetch(url, { integrity: `sha256-${integrity}`, signal: controller.signal }).then(response => {
      if (!response.ok) throw Error(`Dữ liệu tra cứu trả HTTP ${response.status}.`)
      return response.json()
    }).finally(() => clearTimeout(timeout))
    const pending = result
    sourceRequests.set(url, pending)
    void pending.catch(() => { if (sourceRequests.get(url) === pending) sourceRequests.delete(url) })
  }
  return result as Promise<T>
}

export async function loadArduinoSourceInspection() {
  if (import.meta.env.SSR) return (await import('../data/arduinoSourceInspectionR23.json')).default
  return loadRecords<typeof arduinoRecords>(arduinoUrl, 'UlBBhz8iI9LD4TqX/45vhA3W/87nFLTp/3aLo/0UNLI=')
}

export async function loadArduinoPcbLookupRecords() {
  if (import.meta.env.SSR) return (await import('../data/arduinoPcbLookupR28.json')).default
  return loadRecords<typeof arduinoPcbRecords>(arduinoPcbUrl, 'jFKoVReetp6pPtmEjDBGGWJLN7AR5VTK1HqpK9c9C/8=')
}

export async function loadFeatherPadLookupRecords() {
  if (import.meta.env.SSR) return (await import('../data/featherOnboardPadLookupR17.json')).default
  return loadRecords<unknown>(featherPadLookupUrl, 'imXG7fktCDj7oz5sIWoFrtaYXQk93vTS1oblceau9A0=')
}

export async function loadQtPyPadLookupRecords() {
  if (import.meta.env.SSR) return (await import('../data/qtPyOnboardPadLookupR18.json')).default
  return loadRecords<unknown>(qtPyPadLookupUrl, 'Hrkji/c73ZM/O5RnYjyjz/o/VOnF75sLqaZ9GTWYayU=')
}

export async function loadAdafruitSourceInspection(path: string) {
  if (!adafruitPaths.has(path)) return undefined
  const records = import.meta.env.SSR ? (await import('../data/adafruitSourceInspectionR24.json')).default
    : await loadRecords<typeof adafruitRecords>(adafruitUrl, 'mzmPO/I6Q7K2UUMbKm10ptD56jMmFlHNc0r0rW0TvAw=')
  return records.find(record => record.assetPath === path)
}

export async function loadNanoEverySourceInspection(path: string) {
  if (path !== nanoEveryPath) return undefined
  if (import.meta.env.SSR) return (await import('../data/nanoEverySourceInspectionR25.json')).default
  return loadRecords<typeof nanoEveryRecords>(nanoEveryUrl, 'DHwyTlePKg11MfJyAIuG9rPnTfiJG+vIS/ny5PA5lfs=')
}

export async function loadXiaoS3SourceInspection(path: string) {
  if (path !== xiaoS3Path) return undefined
  if (import.meta.env.SSR) return (await import('../data/xiaoS3SourceInspectionR27.json')).default
  return loadRecords<typeof xiaoS3Records>(xiaoS3Url, 'MG0glBDl5u9KES/uZ8WXLMkHf8bCEgsehZoeJJ19HQ4=')
}

export async function loadSourcePrimitiveModel(url: string): Promise<SourceModel | undefined> {
  const path = sourceInspectionPath(url)
  try {
    return path === nanoEveryPath ? await loadNanoEverySourceInspection(path)
      : path === xiaoS3Path ? await loadXiaoS3SourceInspection(path)
      : await loadAdafruitSourceInspection(path)
  } catch { return undefined }
}

export function getPartitionedArduinoAsset(url: string) {
  return arduinoAssets.find(model => model.assetUrl === url)
}

const displayGeometry = new WeakMap<ParsedBoardGlb, ParsedBoardGlb>()
export const inspectionDisplayGeometry = (original: ParsedBoardGlb) => displayGeometry.get(original) ?? original
const verifiedPartitions = new WeakSet<ParsedBoardGlb>()
export const retainVerifiedPartition = (geometry: ParsedBoardGlb) => { verifiedPartitions.add(geometry); return geometry }
export const hasVerifiedSourceInspection = (geometry: ParsedBoardGlb) => displayGeometry.has(geometry) || verifiedPartitions.has(geometry)

function includeBatch(box: NodeBounds, batch: GpuBatch) {
  for (let i = 0; i < batch.positions.length; i += 3) {
    for (let axis = 0; axis < 3; axis++) {
      box.min[axis] = Math.min(box.min[axis], batch.positions[i + axis])
      box.max[axis] = Math.max(box.max[axis], batch.positions[i + axis])
    }
  }
}

/** All ranges were checked against the exact GLB in the data preparation step.
 * Keep the parsed object and arrays used by copper-readiness and wire proofs. */
export function registerSourceInspectionGeometry(original: ParsedBoardGlb, fallback: ParsedBoardGlb, model: SourceModel,
  verifiedSha256: string, overlay?: ParsedBoardGlb, correction?: { geometry: ParsedBoardGlb; remove: ReadonlyMap<number, string> }, reference?: ParsedBoardGlb) {
  if (model.sha256 !== verifiedSha256) return
  const owners = new Map<number, string>()
  for (const item of model.items) for (const material of item.materials) {
    if (!item.nodeName || owners.has(material)) return
    owners.set(material, item.nodeName)
  }
  const source = original.batches.filter(batch => batch.nodeName === model.sourceNode)
  if (source.length !== owners.size || new Set(source.map(batch => batch.materialIndex)).size !== owners.size
    || source.some(batch => !owners.has(batch.materialIndex))) return

  const names = new Set(owners.values())
  const boxes = new Map<string, NodeBounds>()
  const batches = fallback.batches.map(batch => {
    const owner = batch.nodeName === model.sourceNode ? owners.get(batch.materialIndex) : undefined
    const nodeName = owner ?? batch.nodeName
    if (!names.has(nodeName)) return batch
    let box = boxes.get(nodeName)
    if (!box) {
      box = { nodeName, min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity], center: [0, 0, 0], radius: 0 }
      boxes.set(nodeName, box)
    }
    includeBatch(box, batch)
    return owner ? { ...batch, nodeName } : batch
  })
  if (boxes.size !== names.size) return
  for (const box of boxes.values()) {
    for (let axis = 0; axis < 3; axis++) box.center[axis] = (box.min[axis] + box.max[axis]) / 2
    box.radius = Math.hypot(...box.max.map((value, axis) => value - box.center[axis]))
  }
  const nodeBounds = [...fallback.nodeBounds.filter(box => box.nodeName !== model.sourceNode && !names.has(box.nodeName)), ...boxes.values()]
  // Validate the optional removal against the partitioned source before altering the display only.
  const removed = correction && batches.filter(batch => correction.remove.get(batch.materialIndex) === batch.nodeName)
  const replace = correction && removed?.length === correction.remove.size &&
    [...correction.remove].every(([material, name]) => owners.get(material) === name)
  const removedBatches = new Set(replace ? removed : [])
  const removedNodes = new Set([...removedBatches].map(batch => batch.nodeName))
  const displayBatches = replace ? batches.filter(batch => !removedBatches.has(batch)) : batches
  const displayBounds = replace ? nodeBounds.filter(box => !removedNodes.has(box.nodeName) ||
    displayBatches.some(batch => batch.nodeName === box.nodeName)) : nodeBounds
  displayGeometry.set(fallback, {
    batches: [...displayBatches, ...(overlay?.batches ?? []), ...(replace ? correction.geometry.batches : []), ...(reference?.batches ?? [])],
    nodeBounds: [...displayBounds, ...(overlay?.nodeBounds ?? []), ...(replace ? correction.geometry.nodeBounds : []), ...(reference?.nodeBounds ?? [])],
  })
}
