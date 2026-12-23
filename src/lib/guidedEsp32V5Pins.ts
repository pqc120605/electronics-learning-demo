import { boardPinInspectionReason, boardPinNetJoins, boardProfileIssue, getBenchBoardProfile, withBoardPinProfile, type BenchBoardPin } from './boardCircuitPins'
import { getBoardTopView, type BoardDiagramPresentation } from './boardTopView'
import type { CircuitDocV2, CircuitEndpointV2 } from './circuitDocV2'
import { getInputAlias } from '../data/builderLessons'
import { getSimulationTarget } from '../data/simulationTargets'
import { esp32DevkitModel } from '../data/esp32DevkitModel'

const BOARD = 'esp32-devkit'
const INPUT_ONLY = new Set(['D34', 'D35', 'VP', 'VN'])
const normalizeAsset = (path?: string) => path?.split('?')[0]
export type GuidedEsp32Pin = { key: string; label: string; description: string; inspectOnly?: string }
type PhysicalScope = { partId: string; assetPath: string; pins: BenchBoardPin[] }
export type GuidedEsp32PinView = { doc: CircuitDocV2; presentation: BoardDiagramPresentation; pins: GuidedEsp32Pin[]; partId: string }

/** The immutable 30-pin clone model is the only source for positions here, not DevKitC's different header. */
function sourceFor(doc: CircuitDocV2) {
  if (doc.lessonId !== 'blink') return
  const boards = doc.parts.filter(part => part?.type === 'board')
  const part = boards.length === 1 && boards[0]
  const source = getBenchBoardProfile(BOARD)
  const top = getBoardTopView(BOARD)
  if (!part || part.id !== 'board-1' || part.mount?.kind !== 'bench' || part.mount.lane !== 'left' || part.mount.order !== 0
    || !source || !top || top.assetSha256 !== source.assetSha256 || normalizeAsset(top.asset) !== source.assetPath
    || source.pins.length !== 30 || new Set(source.pins.map(pin => pin.id)).size !== 30
    || source.pins.some(pin => pin.anchorMm.length !== 3 || !pin.anchorMm.every(Number.isFinite))) return
  return { part, source }
}

/** Read-only projection. Saving is left to the existing validated circuit edit. */
export function guidedEsp32PinView(doc: CircuitDocV2, base: BoardDiagramPresentation): GuidedEsp32PinView | undefined {
  const exact = sourceFor(doc)
  if (!exact || base.id !== BOARD || base.model?.id !== esp32DevkitModel.id
    || normalizeAsset(base.model.assetUrl) !== exact.source.assetPath || base.topView?.assetSha256 !== exact.source.assetSha256) return
  // Preserve the old explicit v5-open annotation and exact anchor. It does
  // not get a new wiring or runtime role.
  const roleAnchors = base.pinAnchors
  const projected = exact.part.boardProfile ? doc : withBoardPinProfile(doc, BOARD, roleAnchors)
  const scope = guidedEsp32AssemblyPins(projected)
  if (!scope) return
  const mapping = projected.parts.find(part => part.id === scope.partId)?.boardProfile
  if (!mapping) return
  const anchors = {...roleAnchors}
  const labels = {...base.pinLabels}
  for (const pin of scope.pins) {
    anchors[pin.id] = pin.anchorMm
    const side = pin.id.startsWith('left-') ? 'hàng trái' : 'hàng phải'
    labels[pin.id] = `${pin.label} · ${side}`
  }
  for (const [alias, pinId] of Object.entries(mapping.aliases)) {
    const old = roleAnchors[alias], next = anchors[pinId]
    // Preserve every existing teaching alias exactly, not just the LED/GND pair.
    if (!old || !next || old.some((n, i) => Math.abs(n - next[i]) >= 1e-6)) return
  }
  return { doc:projected, presentation:{...base, pinAnchors:anchors, pinLabels:labels}, partId:scope.partId,
    pins:scope.pins.map(pin => {
      const inspectOnly = inspectionRestriction(pin)
      const description = inspectOnly ?? (INPUT_ONLY.has(pin.label)
        ? 'Chỉ nhận tín hiệu. Không đặt chân này làm đầu ra.'
        : pin.role === 'ground' ? 'Chân mass (GND).'
        : pin.role === 'power' ? 'Chân nguồn 3,3 V. Không nối tắt với GND.'
        : pin.label === 'D23' ? 'GPIO 23 đang được bài LED dùng làm đầu ra.'
        : 'Chân tín hiệu có thể nối dây; bài này không mô phỏng riêng chân này.')
      return { key:`${scope.partId}:${pin.id}`, label:labels[pin.id], description, inspectOnly }
    }),
  }
}

function inspectionRestriction(pin: BenchBoardPin) {
  return boardPinInspectionReason(pin)
    ?? (pin.label === '5V' ? 'Chỉ tra cứu: bài LED không cấp nguồn qua chân 5V/VIN.' : undefined)
    ?? (pin.role === 'control' ? 'Chỉ tra cứu: EN bật/tắt chip, không phải GPIO của bài LED.' : undefined)
}

// Derive the only accepted role table directly from the existing lesson's
// target and existing signed model coordinates; no validation/storage imports.
let expectedAliases: Record<string, string> | undefined
function approvedAliases(scope: NonNullable<ReturnType<typeof sourceFor>>) {
  if (expectedAliases) return expectedAliases
  const target = getSimulationTarget(BOARD)
  const input = getInputAlias(target, 'blink').pin
  const labels: Readonly<Record<string, string>> = {vcc:'3V3', v5:'5V', gnd:'GND'}
  const gpio = {ledOut:target.codePin, input, trig:input, echo:input+1,
    ...Object.fromEntries((target.sevenSegmentPins ?? []).map((n, i) => [`seg${i}`, n]))}
  const anchors = Object.fromEntries([
    ...Object.entries(labels).map(([role, label]) => [role, esp32DevkitModel.pins.find(pin => pin.label === label)?.anchor]),
    ...Object.entries(gpio).map(([role, value]) => [role, esp32DevkitModel.pins.find(pin => pin.gpio === value)?.anchor]),
  ].flatMap(([role, anchor]) => typeof role === 'string' && Array.isArray(anchor)
    ? [[role, anchor.map(n => n * 1000)]] : []))
  const {boardProfile: _profile, ...part} = scope.part
  const seed: CircuitDocV2 = {schema:2, lessonId:'blink', parts:[part], breadboards:[], wires:[], expect:{partCount:1,wireCount:0,netCount:0}}
  expectedAliases = withBoardPinProfile(seed, BOARD, anchors).parts[0].boardProfile?.aliases
  return expectedAliases
}

/** Used only by the ESP32 Blink V5 renderer and the exact native G1 guard. */
export function guidedEsp32AssemblyPins(doc: CircuitDocV2): PhysicalScope | undefined {
  const exact = sourceFor(doc)
  if (!exact || !Array.isArray(doc.wires)) return
  const profile = exact.part.boardProfile
  if (!profile || profile.boardId !== BOARD || boardProfileIssue(profile)
    || Object.keys(profile).some(key => !['version','boardId','revision','aliases'].includes(key))) return
  const expected = approvedAliases(exact)
  const actual = Object.entries(profile.aliases)
  if (!expected || !expected.ledOut || !expected.gnd || actual.length !== Object.keys(expected).length
    || actual.some(([alias, id]) => !Object.hasOwn(expected, alias) || expected[alias] !== id)) return
  const restricted = new Set(exact.source.pins.filter(inspectionRestriction).map(pin => pin.id))
  if (doc.wires.some(wire => [wire?.from, wire?.to].some(point => point?.kind === 'pin' && point.partId === exact.part.id
    && restricted.has(profile.aliases[point.pinId] ?? point.pinId)))) return
  return { partId:exact.part.id, assetPath:exact.source.assetPath, pins:exact.source.pins }
}

/** Keep the old LED diagnostics on their logical names, without counting an
 * authoritative alias as an extra pin wired into the LED branch. */
export function guidedEsp32LedAnalysisDoc(doc: CircuitDocV2): CircuitDocV2 {
  const scope = guidedEsp32AssemblyPins(doc)
  const board = scope && doc.parts.find(part => part.id === scope.partId)
  if (!board?.boardProfile) return doc
  const aliases = board.boardProfile.aliases
  const roleByPhysical = new Map<string, string>()
  for (const role of ['ledOut', 'gnd', 'vcc']) if (aliases[role]) roleByPhysical.set(aliases[role], role)
  for (const [a, b] of boardPinNetJoins(board)) {
    if (a === 'gnd' || a === aliases.gnd) roleByPhysical.set(b, 'gnd')
    if (b === 'gnd' || b === aliases.gnd) roleByPhysical.set(a, 'gnd')
  }
  const endpoint = (point: CircuitEndpointV2): CircuitEndpointV2 => {
    const role = point.kind === 'pin' && point.partId === board.id ? roleByPhysical.get(point.pinId) : undefined
    return role && point.kind === 'pin' ? {...point, pinId:role} : point
  }
  return {...doc, parts:doc.parts.map(part => {
    if (part !== board) return part
    const { boardProfile: _scope, ...rest } = part
    return rest
  }), wires:doc.wires.map(wire => ({...wire, from:endpoint(wire.from), to:endpoint(wire.to)}))}
}

export function guidedEsp32PinWireIssue(
  view: GuidedEsp32PinView, from: CircuitEndpointV2, to: CircuitEndpointV2, replacing?: string,
): string | undefined {
  const mapping = view.doc.parts.find(part => part.id === view.partId)?.boardProfile?.aliases ?? {}
  const canonical = (point: CircuitEndpointV2) => point.kind === 'pin' && point.partId === view.partId
    ? `${point.partId}:${mapping[point.pinId] ?? point.pinId}` : point.kind === 'pin' ? `${point.partId}:${point.pinId}` : point.holeId
  const a = canonical(from), b = canonical(to)
  const blocked = view.pins.find(pin => (pin.key === a || pin.key === b) && pin.inspectOnly)?.inspectOnly
  if (blocked) return blocked
  if (a === b) return 'Hai lựa chọn là cùng một tiếp điểm vật lý; không thể tự nối.'
  const duplicate = view.doc.wires.some(wire => wire.id !== replacing && (
    canonical(wire.from) === a && canonical(wire.to) === b || canonical(wire.from) === b && canonical(wire.to) === a))
  if (duplicate) return 'Hai đầu nối vật lý này đã có dây.'
}
