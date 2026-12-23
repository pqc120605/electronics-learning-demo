import manifest from '../../data/freestyleTemplateContactsV1.json'
import { canWireBoardPin, getBenchBoardProfile, type BoardCircuitProfile } from '../boardCircuitPins'
import { sourceInspectionBasePath } from '../sourcePrimitiveInspection'
import { getFreestyleBoard, type PinMap } from './freestyleBoards'
import type { FreestylePresentation } from './freestylePresentation'

const approval = '9c0e683b484c64338898e380a1b905b2511248cd61236aebbfbb2983da2f3ec6'
type Manifest = typeof manifest
type RecordR1 = Manifest['records'][number]
type Role = keyof RecordR1['roles']
type Template = { sample: keyof Manifest['templates']; source: RecordR1; roles: Role[] }
export const templateBlocked = 'Chưa xác minh được nguồn chân hoặc mô hình R1. Giữ nguyên mạch đang mở.'
export const templateLimit = 'R1 chỉ minh họa đấu nối và mã C++. Không chạy firmware hoặc dùng để lắp thật.'

/** No canonical redirects: the historical Nucleo workspace is a different asset. */
export function templateFor(boardId: string, sample?: string): Template | undefined {
  if (sample !== 'dual-led' && sample !== 'ultrasonic' && sample !== 'seg-display') return
  const source = manifest.records.find(row => row.boardId === boardId)
  if (source) return { sample, source, roles: manifest.templates[sample].usedRoles as Role[] }
}

export function matchesTemplate({ source, roles, sample }: Template, map: PinMap, profile?: BoardCircuitProfile) {
  return roles.every(role => map[role] === source.roles[role].pinMapValue)
    && (!profile || (profile.boardId === source.boardId && profile.revision === source.boardRevision
      && profile.aliases.gnd === source.ground.padId
      && roles.every(role => profile.aliases[role] === source.roles[role].padId)
      && (sample !== 'ultrasonic' || source.logicVolts !== 5 || profile.aliases.vcc === source.virtualSonarSource.padId)))
}

export function templatePinLabel({ sample, source }: Template, role: Role) {
  const name = sample === 'dual-led' ? role === 'ledOut' ? 'LED A' : 'LED B'
    : sample === 'seg-display' ? ['Đoạn A', 'Đoạn B', 'Đoạn C'][Number(role.slice(-1))] : role.toUpperCase()
  const pin = source.roles[role]
  const label = source.codeNamespace === 'arduino-digital-header-index' ? 'D' + pin.sourceToken : pin.sourceToken
  return name + ' = ' + (/^D/.test(label) ? label + ' / ' : '') + pin.mcuSignal
}

/** Only project exact named contacts. Do not alter fixture maps, create pads,
 * approximate a position, or let geometry choose a different supply. */
export function templateAnchors({ source, roles }: Template, view: FreestylePresentation, map: PinMap) {
  const board = getBenchBoardProfile(source.boardId, view.boardProfile)
  const fail = (): never => { throw new Error(templateBlocked) }
  if (!board || board.id !== source.boardId || view.id !== board.id || view.canonicalId !== board.id
      || board.assetPath !== source.assetPath || sourceInspectionBasePath(view.model.assetUrl) !== source.assetPath
      || board.revision !== source.boardRevision || board.assetSha256 !== source.assetSha256
      || getFreestyleBoard(board.id).logic !== (source.logicVolts === 5 ? '5 V' : '3,3 V')
      || map.input !== source.reservedInput.existingFixtureEncodedValue
      || manifest.revision !== 'MM-EDU-ROLE-BINDINGS-R1' || manifest.mode !== 'simulated_educational_only'
      || manifest.records.length !== 16 || new Set(manifest.records.map(row => row.boardId)).size !== 16) return fail()
  const pad = (id: string, kind: string) => {
    const pin = board.pins.find(point => point.id === id)
    if (!pin || pin.auxiliary || !canWireBoardPin(pin) || pin.role !== kind
        || pin.anchorMm.length !== 3 || !pin.anchorMm.every(Number.isFinite)) return fail()
    return pin
  }
  const anchors: Record<string, readonly number[]> = { gnd: pad(source.ground.padId, 'ground').anchorMm }
  pad(source.reservedInput.padId, 'signal')
  const supply = source.virtualSonarSource
  if (source.logicVolts === 5) {
    if (!supply.padId || supply.kind !== 'existing-5V-board-rail-ideal') return fail()
    const power = pad(supply.padId, 'power')
    if (power.label !== '5V') return fail()
    anchors.vcc = power.anchorMm
  } else if (source.logicVolts !== 3.3 || supply.kind !== 'independent-5V-ideal-with-common-GND'
      || supply.echoDividerOhm?.join(',') !== '2200,3300') return fail()
  for (const pin of Object.values(source.roles)) {
    const contact = pad(pin.padId, 'signal')
    if (pin.padId === source.reservedInput.padId || !Number.isInteger(pin.pinMapValue) || pin.pinMapValue < 0
        || (contact.gpio != null && contact.gpio !== pin.pinMapValue)) return fail()
    if (source.codeNamespace === 'raw-gpio-in-doc_symbolic-Arduino-Dn-in-code') {
      if (pin.sourceToken !== contact.label || pin.mcuSignal !== 'GPIO' + pin.pinMapValue) return fail()
    } else if (pin.sourceToken !== String(pin.pinMapValue)
        || (source.codeNamespace === 'arduino-digital-header-index' && contact.label.split(' ')[0] !== 'D' + pin.sourceToken)) return fail()
  }
  if (new Set(roles.map(role => source.roles[role].padId)).size !== roles.length
      || new Set(roles.map(role => source.roles[role].pinMapValue)).size !== roles.length) return fail()
  for (const role of roles) anchors[role] = pad(source.roles[role].padId, 'signal').anchorMm
  return anchors
}

// The browser checks the actual approved bytes before replacing a draft. No
// fetch on startup, previews, saved circuits, or historical firmware fixtures.
async function sha256(data: ArrayBuffer) {
  const digest = await crypto.subtle.digest('SHA-256', data)
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('')
}

export async function verifyTemplateAsset({ source }: Template) {
  try {
    // The signed file uses JSON.stringify(..., null, 2) plus one final LF.
    // The e2e gate independently hashes the original bytes, before bundling.
    const canonical = JSON.stringify(manifest, null, 2) + '\n'
    if (await sha256(new TextEncoder().encode(canonical).buffer) !== approval) return false
    const response = await fetch(source.assetPath, { mode: 'same-origin', redirect: 'error', signal: AbortSignal.timeout(15000) })
    return response.ok && await sha256(await response.arrayBuffer()) === source.assetSha256
  } catch { return false }
}
