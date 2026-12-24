import { validateCircuitDoc, type CircuitDocV2, type CircuitEndpointV2 } from '../circuitDocV2'
import { boardProfileIssue, getBenchBoardProfile, withBoardPinProfile } from '../boardCircuitPins'
import { XIAO_S3, r13Mapping, xiaoS3DocIssue } from '../xiaoS3PinRevision'
import { boardContactRuntimeIssue } from '../nanoEveryUsbTestpointsR26'
import { getFreestyleBoard, type PinMap } from './freestyleBoards'
import { buttonLedCircuit } from './buttonLedCircuit'
import { a4Revision, getA4Board, getA4Fixture, type A4Board } from './a4EspProfiles'

export const a4ButtonId = 'a4-button'
export const a4LedId = 'a4-led'
const a4Circuit = buttonLedCircuit('a4', 5, 6)

function a4Pads(profile: A4Board) {
  return { input: profile.button.pinId, ledOut: profile.led.pinId, vcc: profile.power.pinId, gnd: profile.ground.pinId }
}

function boardLabel(profile: A4Board) {
  return `${a4Revision} · ${profile.hardwareVariant} · ${profile.revision}`
}

function installedBoard(doc: CircuitDocV2) {
  return doc.parts.find(part => part.id === 'board' && part.type === 'board')
}

export function getActiveA4Board(boardId: string, doc: CircuitDocV2) {
  const profile = getA4Board(boardId)
  const label = installedBoard(doc)?.value?.label
  // Legacy DevKit drafts use the same board ID but carry no A4 circuit marker.
  return profile && (label?.startsWith(a4Revision + ' · ') || doc.parts.some(part => part.id === a4ButtonId || part.id === a4LedId))
    ? profile : undefined
}

export function buildA4Fixture(fixtureId: string) {
  const profile = getA4Fixture(fixtureId)
  if (!profile) return
  const boardId = profile.id
  const doc = a4Circuit.build()
  const board = installedBoard(doc)
  if (board) board.value = { label: boardLabel(profile) }
  // The generic DevKit also uses GPIO6 for TRIG, which is unused in A4.
  const pinMap = { ...getFreestyleBoard(boardId).defaultPins, input: profile.button.gpio, ledOut: profile.led.gpio, trig: -1, echo: -1 }
  if (boardId === XIAO_S3) {
    // Only new presets get the approved contact map. Never upgrade a saved draft here.
    const current = getBenchBoardProfile(boardId, r13Mapping)
    if (!current || current.revision !== profile.revision) return
    const anchors: Record<string, readonly number[]> = {}
    for (const [role, pad] of Object.entries(a4Pads(profile))) {
      const pin = current.pins.find(p => p.id === pad)
      if (!pin) return
      anchors[role] = pin.anchorMm
    }
    const fresh = withBoardPinProfile(doc, boardId, anchors, r13Mapping)
    if (xiaoS3DocIssue(fresh, boardId)) return
    return { boardId, doc: fresh, pinMap }
  }
  return { boardId, doc, pinMap }
}

export function validateA4Circuit(doc: CircuitDocV2, boardId: string, pinMap: PinMap) {
  const profile = getA4Board(boardId)
  if (!profile || installedBoard(doc)?.value?.label !== boardLabel(profile)
    || pinMap.input !== profile.button.gpio || pinMap.ledOut !== profile.led.gpio) {
    return ['Chọn đúng phiên bản board và hai chân GPIO của mạch mẫu A4.']
  }
  if (boardId === XIAO_S3) {
    const blocked = boardContactRuntimeIssue(doc) ?? xiaoS3DocIssue(doc, boardId)
    if (blocked) return [blocked]
    const controller = installedBoard(doc)
    const mapping = controller?.boardProfile
    const expected = a4Pads(profile)
    if (!controller || !mapping || mapping.boardId !== boardId || boardProfileIssue(mapping)
      || Object.keys(mapping.aliases).length !== Object.keys(expected).length
      || Object.entries(expected).some(([role, pad]) => mapping.aliases[role] !== pad)) {
      return ['Ánh xạ chân R13 không khớp với mạch mẫu XIAO S3 A4.']
    }
    const errors = validateCircuitDoc(doc).filter(issue => issue.severity === 'error')
    if (errors.length) return errors.map(issue => issue.message)
    // The fixture expects one logical terminal per pad. Project only for comparison,
    // after checking the physical document, without changing a single saved wire.
    const roles = new Map(Object.entries(expected).map(([role, pad]) => [pad, role]))
    const normalize = (end: CircuitEndpointV2): CircuitEndpointV2 => {
      if (end.kind !== 'pin' || end.partId !== controller.id) return end
      const role = roles.get(end.pinId)
      return role ? { ...end, pinId: role } : end
    }
    return a4Circuit.validate({
      ...doc,
      parts: doc.parts.map(part => part === controller ? { ...part, boardProfile: undefined } : part),
      wires: doc.wires.map(wire => ({ ...wire, from: normalize(wire.from), to: normalize(wire.to) })),
    })
  }
  return a4Circuit.validate(doc, profile)
}

export const a4DcNetlist = a4Circuit.dcNetlist
