import { getInputAlias, getLessonBoardSupport, type BuilderLessonId } from '../data/builderLessons'
import { simulationTargets } from '../data/simulationTargets'
import approvedGuidedStm32 from '../../docs/research/2026-12-15-guided-stm32-button-r1-approved.json'
import { boardPinInspectionReason, boardProfileIssue, getBenchBoardProfile, type BenchBoardPin, type BoardCircuitProfile } from './boardCircuitPins'
import type { CircuitDocV2 } from './circuitDocV2'
import { getA7Board } from './freestyle/a7Stm32Profiles'
import { getA9Board } from './freestyle/a9Stm32Profiles'
import { getFreestyleBoard, type PinMap } from './freestyle/freestyleBoards'
import { freestyleModelBounds, freestylePresentation } from './freestyle/freestylePresentation'
import { isQualifiedGuidedV5Board } from './guidedV5LessonDraft'
import { lessonBoardPresentation } from './lessonBoardPresentation'
import { sourceInspectionBasePath } from './sourcePrimitiveInspection'

const compact = (value: string) => value.toUpperCase().replace(/[^A-Z0-9]/g, '')
const signalTags = (label: string) => label.toUpperCase().replace(/(?:^|\b)(GPIO|GP|IO)\s+(?=\d)/g,'$1').match(/[A-Z]+\d+[A-Z]*|\d[V]\d|\b5V\b|\bGND\b/g) ?? []
const pinTags = (pin: BenchBoardPin) => [
  ...signalTags(pin.label), ...signalTags(pin.net ?? ''), ...(pin.gpio == null ? [] : ['GPIO' + pin.gpio]),
].map(tag => tag.replace(/^(?:GPIO|IO)(?=\d)/, 'GPIO'))
const exactPoint = (a: readonly number[] | undefined, b: readonly number[]) =>
  a?.length === 3 && b.length === 3 && a.every((n, i) => Math.abs(n - b[i]) < 1e-6)
const stableScope = new Map<string, ReturnType<typeof deriveBoardScope>>()
export const GUIDED_STM32_BUTTON_SHA = '934e86adad90e4cfdf9ff311f6bbc52e9f0252b9fbb14b6c7e3c9484ebd152e6'
export type GuidedInputBinding = {boardId:string; sha256:typeof GUIDED_STM32_BUTTON_SHA}
function approvedInput(boardId:string,lessonId:string) {
  if (lessonId!==approvedGuidedStm32.lessonId || !approvedGuidedStm32.newDraftsOnly) return
  return approvedGuidedStm32.boards.find(b=>b.boardId===boardId)
}
export function guidedSTM32Binding(doc:CircuitDocV2, boardId:string) {
  const map=doc.guidedInput
  if (!map || map.boardId!==boardId || map.sha256!==GUIDED_STM32_BUTTON_SHA
    || Object.keys(map).some(k=>!['boardId','sha256'].includes(k))) return
  return approvedInput(boardId,doc.lessonId)
}
export function newGuidedSTM32ButtonDoc(doc:CircuitDocV2,boardId:string) {
  const board=approvedInput(boardId,doc.lessonId)
  const source=board && guidedSourceScope(boardId,doc.lessonId,true)
  if (!doc.guidedInput && board && source?.profile.aliases.input===board.input.pinId)
    return {...doc,guidedInput:{boardId,sha256:GUIDED_STM32_BUTTON_SHA}} satisfies CircuitDocV2
  return doc
}
export const STM32_BUTTON_INTERPRETER_ALIAS = approvedGuidedStm32.newInternalTeachingAlias

export function guidedPinRestriction(boardId: string, pin: BenchBoardPin): string | undefined {
  return boardPinInspectionReason(pin)
    ?? (pin.role === 'control' ? 'Chỉ tra cứu: chân điều khiển, không phải GPIO bài học.' : undefined)
    ?? (boardId === 'esp32-devkit' && pin.label === '5V' ? 'Chỉ tra cứu: bài học không cấp nguồn qua chân 5V/VIN.' : undefined)
}

export function guidedSourceScope(boardId: string, lessonId: string, r1=false) {
  const key = boardId + ':' + lessonId + (r1 ? ':r1' : '')
  if (!stableScope.has(key)) stableScope.set(key, deriveBoardScope(boardId, lessonId,r1))
  return stableScope.get(key)
}

/** No guessed mapping: signed pad identity comes from source labels, net names,
 * or a previously used anchor checked against that same signal. Code is not modified. */
function deriveBoardScope(boardId: string, lessonId: string, r1:boolean) {
  if (boardId === 'esp32-devkit' && lessonId === 'blink') return
  const target = simulationTargets.find(t => t.boardId === boardId)
  if (!target) return
  const lesson = lessonId as BuilderLessonId
  if (!['blink', 'button-led'].includes(lesson) && !isQualifiedGuidedV5Board(lesson, boardId)) return
  if (!getLessonBoardSupport(target, lesson).supported) return
  const approved=r1 ? approvedInput(boardId,lessonId) : undefined
  if (r1 && !approved) return
  const input = getInputAlias(target, lesson)
  const board = getFreestyleBoard(boardId)
  const pinMap: PinMap = { ...board.defaultPins, ledOut: target.codePin, input: input.pin, trig: input.pin, echo: input.pin+1 }
  const source = getBenchBoardProfile(boardId)
  const baseline = lessonBoardPresentation(target, lesson)
  const view = freestylePresentation(boardId, pinMap, { schema: 2, lessonId, parts: [], wires: [], breadboards: [], expect: {partCount: 0, wireCount: 0, netCount: 0} })
  const bounds = view.bounds ?? freestyleModelBounds[view.canonicalId]
  if (!source || !bounds || source.id !== view.canonicalId || !view.topView
    || view.topView.assetSha256.toLowerCase() !== source.assetSha256.toLowerCase()
    || sourceInspectionBasePath(view.model.assetUrl) !== source.assetPath
    || view.topView.asset.split('?')[0] !== source.assetPath) return
  const pins = source.pins.filter(pin => pin.anchorMm.length === 3 && pin.anchorMm.every(Number.isFinite))
  if (new Set(pins.map(pin=>pin.id)).size !== pins.length || pins.length !== source.pins.length) return
  const main = pins.filter(pin => !pin.auxiliary && !boardPinInspectionReason(pin))
  const oldAnchor = (role: string) => baseline.topView?.assetSha256.toLowerCase() === source.assetSha256.toLowerCase()
    ? baseline.pinAnchors[role] : undefined
  const signedFixture = getA7Board(boardId) ?? getA9Board(boardId)
  const bySignal = (role: string, label: string) => {
    if (label.toLowerCase().includes('chưa xác minh')) return
    const tags = signalTags(label.split('·')[0]).map(tag=>tag.replace(/^(?:GPIO|IO)(?=\d)/,'GPIO'))
    // D13 · PA5 is one combined name; if several pads carry PA5, prefer the one actually labeled D13.
    const choices = main.filter(pin => pin.role === 'signal' && tags.length > 0 && tags.every(tag=>pinTags(pin).includes(tag)))
    const canonical = compact(label.split('·')[0])
    const exact = choices.filter(pin=>compact(pin.label) === canonical)
    return choices.find(pin=>exactPoint(oldAnchor(role),pin.anchorMm)) ?? (exact.length===1 ? exact[0] : choices.length===1 ? choices[0] : undefined)
  }
  const byPower = (role: 'gnd'|'vcc'|'v5') => {
    const ground = role === 'gnd'
    const use5V = role === 'v5' || (role === 'vcc' && /^5\s*V\b/.test(target.logicLevel))
    const sameSignal = new Set(ground ? ['GND'] : use5V
      ? (role === 'v5' && boardId.startsWith('raspberry-pi-pico') ? ['VBUS'] : ['5V']) : ['3V3','3V3OUT','33V'])
    const candidates = main.filter(pin=>pin.role === (ground ? 'ground' : 'power') && sameSignal.has(compact(pin.label)))
    // These are the same actual voltage/reference node, never VIN, VSYS, AGND or VUSB.
    return candidates.find(pin=>exactPoint(oldAnchor(role),pin.anchorMm))
      ?? candidates.find(pin=>pin.id === (ground ? signedFixture?.ground.pinId : signedFixture?.power.pinId))
      ?? candidates.find(pin=>exactPoint(view.pinAnchors[role],pin.anchorMm)) ?? candidates[0]
  }
  const inputLabel = input.label.split('·')[0].trim()
  const matchNext = !input.label.includes('chưa xác minh') && /^(GPIO\s*|GP|D)(\d+)$/.exec(inputLabel)
  const echoLabel = matchNext ? matchNext[1] + (Number(matchNext[2]) + 1) : ''
  const signedInput=approved && (approved.assetSha256===source.assetSha256
    ? main.find(pin=>pin.id===approved.input.pinId && pin.role==='signal' && pinTags(pin).includes(approved.input.mcuPin))
    : undefined)
  const signedGround=approved && main.find(pin=>pin.id===approved.ground && pin.role==='ground' && compact(pin.label)==='GND')
  if (approved && (!signedInput || !signedGround || !bySignal('ledOut',target.pinLabel))) return
  const map = {
    ledOut: bySignal('ledOut', target.pinLabel), input: signedInput ?? bySignal('input', input.label),
    trig: bySignal('trig', input.label), echo: bySignal('echo', echoLabel),
    gnd: signedGround ?? byPower('gnd'), vcc: byPower('vcc'), v5: byPower('v5'),
    ...Object.fromEntries((target.sevenSegmentPins ?? []).map((pin,i)=>['seg'+i,bySignal('seg'+i, target.boardId.startsWith('esp32') ? 'GPIO '+pin : 'D'+pin)])),
  }
  const aliases = Object.fromEntries(Object.entries(map).flatMap(([role,pin])=>pin ? [[role,pin.id]] : []))
  const profile: BoardCircuitProfile = { version:1, boardId, revision:source.revision, aliases }
  if (boardProfileIssue(profile)) return
  return { source, pins, view, bounds, profile }
}

export function guidedBoardPart(doc: CircuitDocV2) {
  const boards = Array.isArray(doc.parts) ? doc.parts.filter(part=>part?.type==='board') : []
  const part = boards.length===1 && boards[0]
  if (part && part.id==='board-1' && part.mount?.kind==='bench' && part.mount.lane==='left' && part.mount.order===0 && !part.boardSeat) return part
}

/** Do not trust portable/disk alias maps. A recognized scope must match the
 * exact source-backed derivation, with no firmware fixture or contact revision. */
export function guidedBoardPinScope(doc: CircuitDocV2, boardId: string) {
  const scope = guidedSourceScope(boardId, doc.lessonId, Boolean(guidedSTM32Binding(doc,boardId)))
  const part = guidedBoardPart(doc)
  const profile = part?.boardProfile
  if (!scope || !part || !profile || profile.boardId !== boardId || boardProfileIssue(profile)
    || Object.keys(profile).some(key => !['version', 'boardId', 'revision', 'aliases'].includes(key))) return
  const aliases = Object.entries(profile.aliases)
  if (aliases.length!==Object.keys(scope.profile.aliases).length || aliases.some(([role,id])=>!Object.hasOwn(scope.profile.aliases,role) || scope.profile.aliases[role]!==id)) return
  return {...scope, part}
}
