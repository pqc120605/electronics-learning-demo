import arduinoData from '../data/arduinoTestPadSurfacesR38.json'
import adafruitData from '../data/adafruitTestPadSurfacesR39.json'
import type { CircuitDocV2 } from './circuitDocV2'

export type ArduinoTestPadScope = {
  arduinoTestPadRevision?: string
  arduinoTestPadSha256?: string
  adafruitTestPadRevision?: string
  adafruitTestPadSha256?: string
}

export const arduinoTestPadRevision = 'MM-ARDUINO-R28-TEST-PAD-SURFACES-R38'
export const arduinoTestPadApprovalSha256 = '3e2b985f8f92ea7326801b1c57c0fe035c3afb366b9537a8729d8278bc75f5b4'
export const arduinoTestPadScope = {
  arduinoTestPadRevision,
  arduinoTestPadSha256: arduinoTestPadApprovalSha256,
} as const
export const adafruitTestPadScope = {
  adafruitTestPadRevision: 'MM-ADAFRUIT-SOURCE-TEST-PAD-SURFACES-R39',
  adafruitTestPadSha256: '2895ca58473792b59b7e3b5734c7202f8789ce333da5a6d06017787753c980f7',
} as const

type ArduinoTestPad = typeof arduinoData.targets[number]['pins'][number] & { assetGeometry?: false; label?: undefined }
type AdafruitTestPad = typeof adafruitData.targets[number]['pins'][number] & { assetGeometry: true }
type TestPad = ArduinoTestPad | AdafruitTestPad
type TestPadTarget = {
  boardId: string
  baselineAssetSha256: string
  assetPath: string
  revision: 'R38' | 'R39'
  pins: TestPad[]
  geometryAsset?: { path: string; sha256: string }
}

const targets: TestPadTarget[] = [
  ...arduinoData.targets.map(target => ({ ...target, revision: 'R38' as const })),
  ...adafruitData.targets.map(target => ({ ...target, revision: 'R39' as const,
    pins: target.pins.map(pin => ({ ...pin, assetGeometry: true as const })),
  })),
]

/** R38 was the first consumer. R39 shares selection, recovery, and runtime checks. */
export const arduinoTestPadTarget = (boardId: string) => targets.find(target => target.boardId === boardId)

export function testPadScopeForBoard(boardId: string): ArduinoTestPadScope | undefined {
  const revision = arduinoTestPadTarget(boardId)?.revision
  return revision === 'R38' ? arduinoTestPadScope : revision === 'R39' ? adafruitTestPadScope : undefined
}

export function arduinoTestPadScopeIssue(boardId: string, value: unknown): string | undefined {
  if (!value || typeof value !== 'object') return undefined
  const scope = value as ArduinoTestPadScope
  const arduino = 'arduinoTestPadRevision' in scope || 'arduinoTestPadSha256' in scope
  const adafruit = 'adafruitTestPadRevision' in scope || 'adafruitTestPadSha256' in scope
  if (!arduino && !adafruit) return undefined
  const prototype = Object.getPrototypeOf(scope)
  const target = arduinoTestPadTarget(boardId)
  const expected = testPadScopeForBoard(boardId)
  const matches = expected && Object.entries(expected).every(([key, data]) =>
    Object.hasOwn(scope, key) && scope[key as keyof ArduinoTestPadScope] === data)
  const sealed = target?.revision === 'R38'
    ? arduinoData.revision === arduinoTestPadRevision && arduinoData.approvalSha256 === arduinoTestPadApprovalSha256
    : adafruitData.revision === adafruitTestPadScope.adafruitTestPadRevision && adafruitData.approvalSha256 === adafruitTestPadScope.adafruitTestPadSha256
  if (arduino === adafruit || (prototype !== Object.prototype && prototype !== null) || !matches || !sealed) {
    return (arduino ? 'Arduino R38' : 'Adafruit R39') + ': phiên bản pad không khớp board. Giữ bản nháp gốc để khôi phục.'
  }
}

export function arduinoTestPads(boardId: string | undefined, scope: ArduinoTestPadScope | undefined) {
  if (!boardId || !(scope?.arduinoTestPadRevision || scope?.adafruitTestPadRevision) || arduinoTestPadScopeIssue(boardId, scope)) return []
  return arduinoTestPadTarget(boardId)?.pins ?? []
}

type TestPadSurfaceGeometry = {
  pointsMm: Array<[number, number]>
  rings: number[][]
  faces: Array<[number, number, number]>
  boreMask: Array<{ centreXzMm: [number, number]; drillDiameterMm: number }>
}
export type AdafruitTestPadGeometry = {
  boardId: string
  modelSha256: string
  revision: string
  pads: Record<string, TestPadSurfaceGeometry>
}

const geometryRequests = new Map<string, Promise<AdafruitTestPadGeometry>>()
const failedGeometry = new Set<string>()

export function loadAdafruitTestPadGeometry(boardId: string): Promise<AdafruitTestPadGeometry | undefined> {
  const target = arduinoTestPadTarget(boardId)
  const asset = target?.geometryAsset
  if (!target || !asset) return Promise.resolve(undefined)
  const existing = geometryRequests.get(boardId)
  if (existing) return existing

  const url = asset.path + '?v=' + asset.sha256.slice(0, 12)
  const request = fetch(url, {
    cache: failedGeometry.has(boardId) ? 'reload' : 'default',
    signal: AbortSignal.timeout(12_000),
  }).then(async response => {
    if (!response.ok) throw Error('R39 pad geometry HTTP ' + response.status)
    const bytes = await response.arrayBuffer()
    const digest = await crypto.subtle.digest('SHA-256', bytes)
    const hash = Array.from(new Uint8Array(digest), value => value.toString(16).padStart(2, '0')).join('')
    if (hash !== asset.sha256) throw Error('R39 pad geometry SHA-256 mismatch')
    const geometry = JSON.parse(new TextDecoder().decode(bytes)) as AdafruitTestPadGeometry
    if (geometry.boardId !== boardId || geometry.modelSha256 !== target.baselineAssetSha256
      || geometry.revision !== adafruitTestPadScope.adafruitTestPadRevision
      || Object.keys(geometry.pads).length !== target.pins.length
      || target.pins.some(pin => !Object.hasOwn(geometry.pads, pin.id))) throw Error('R39 pad geometry target mismatch')
    failedGeometry.delete(boardId)
    return geometry
  }).catch(error => {
    geometryRequests.delete(boardId)
    failedGeometry.add(boardId)
    throw error
  })
  geometryRequests.set(boardId, request)
  return request
}

export function testPadGeometryContains(geometry: TestPadSurfaceGeometry, x: number, z: number): boolean {
  if (geometry.boreMask.some(bore =>
    Math.hypot(x - bore.centreXzMm[0], z - bore.centreXzMm[1]) <= bore.drillDiameterMm / 2)) return false
  const points = geometry.pointsMm
  // Even–odd treats disconnected copper and interior rings uniformly.
  let inside = false
  for (const ring of geometry.rings) for (let index = 0, previous = ring.length - 1; index < ring.length; previous = index++) {
    const [ax, az] = points[ring[previous]]
    const [bx, bz] = points[ring[index]]
    if ((az > z) !== (bz > z) && x < ax + (bx - ax) * (z - az) / (bz - az)) inside = !inside
  }
  return inside
}

const testPadRevisions = new Map(targets.flatMap(target => target.pins.map(pin => [pin.id, target.revision] as const)))

export const isReferenceTestPadId = (id: string) => testPadRevisions.has(id)

export function arduinoTestPadRuntimeIssue(doc: Pick<CircuitDocV2, 'parts' | 'wires'>): string | undefined {
  for (const wire of doc.wires) for (const end of [wire.from, wire.to]) {
    if (end.kind !== 'pin') continue
    const aliases = doc.parts.find(part => part.id === end.partId)?.boardProfile?.aliases
    let id = end.pinId
    const visited = new Set<string>()
    while (!visited.has(id)) {
      const revision = testPadRevisions.get(id)
      if (revision) return (revision === 'R38' ? 'Arduino R38' : 'Adafruit R39') + ': tiếp điểm chỉ nối dây thụ động. Chưa hỗ trợ chạy điện hoặc firmware khi mạch dùng pad này.'
      visited.add(id)
      if (!aliases || !Object.hasOwn(aliases, id)) break
      id = aliases[id]
    }
  }
}
