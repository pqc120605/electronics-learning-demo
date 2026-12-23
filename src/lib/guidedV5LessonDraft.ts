import { circuitForLesson } from '../data/lessonCircuits'
import { getComponentDefinition } from '../data/componentRegistry'
import { getLessonBoardSupport, type BuilderLessonId } from '../data/builderLessons'
import { getSimulationTarget } from '../data/simulationTargets'
import { lessonBoardPresentation } from './lessonBoardPresentation'
import { createNetIndex } from './circuitNets'
import { createNetIndexV2 } from './circuitNetsV2'
import { validateCircuitDoc, type CircuitDocV2, type CircuitMountV2 } from './circuitDocV2'
import { migrateWorkspaceV1ToV2 } from './migrateV1toV2'

const HOLES = (col: number, row: number, rotation: 0 | 180): CircuitMountV2 =>
  ({ kind: 'breadboard', board: 'bb1', col, row, rotation })

// Virtual placements for the existing lesson connections, not new hardware pin assignments.
const VIRTUAL_LAYOUT = {
  'analog-potentiometer': { 'pot-1': HOLES(6, 2, 180) },
  'analog-ldr': { 'ldr-1': HOLES(3, 2, 0), 'resistor-ldr-1': HOLES(3, 7, 0) },
  'ir-alert': {},
} satisfies Partial<Record<BuilderLessonId, Record<string, CircuitMountV2>>>
type MigratedLesson = keyof typeof VIRTUAL_LAYOUT

export function isGuidedV5Lesson(lessonId: BuilderLessonId): lessonId is MigratedLesson {
  return Object.hasOwn(VIRTUAL_LAYOUT, lessonId)
}

const BOARD_QUALIFICATION: Readonly<Record<string, { revision: string; lessons: readonly MigratedLesson[] }>> = {
  'esp32-devkit': {
    revision: 'ESP32 Dev Kit Clone · 30-pin reference design',
    lessons: ['analog-potentiometer', 'analog-ldr', 'ir-alert'],
  },
  'arduino-uno-r3': {
    revision: 'Arduino Uno Rev3 · source CAD import',
    lessons: ['analog-potentiometer', 'analog-ldr'],
  },
  'arduino-nano-classic': {
    revision: 'Arduino Nano classic · source CAD import (V3.3)',
    lessons: ['analog-potentiometer', 'ir-alert'],
  },
  'arduino-mega-2560-r3': {
    revision: 'Arduino Mega 2560 Rev3 · source CAD import',
    lessons: ['analog-potentiometer', 'analog-ldr'],
  },
}

export function isQualifiedGuidedV5Board(lessonId: BuilderLessonId, boardId: string): boolean {
  if (!isGuidedV5Lesson(lessonId) || !Object.hasOwn(BOARD_QUALIFICATION, boardId)) return false
  const qualified = BOARD_QUALIFICATION[boardId]
  if (!qualified.lessons.includes(lessonId)) return false
  const target = getSimulationTarget(boardId)
  return target.boardId === boardId && getLessonBoardSupport(target, lessonId).supported
    && lessonBoardPresentation(target, lessonId).revision === qualified.revision
}

/** Opt-in layout. Do not infer availability from a generic board or a similar lesson. */
export function getGuidedV5LessonDraft(lessonId: BuilderLessonId, boardId: string): CircuitDocV2 | undefined {
  if (!isGuidedV5Lesson(lessonId) || !isQualifiedGuidedV5Board(lessonId, boardId)) return
  const legacy = circuitForLesson(lessonId)
  const result = migrateWorkspaceV1ToV2({ schemaVersion: 4, lesson: lessonId, ...legacy })
  if (result.status !== 'migrated') return
  const mounts: Record<string, CircuitMountV2> = {
    'led-1': HOLES(15, 5, 180),
    'res-1': HOLES(10, 2, 0),
    ...VIRTUAL_LAYOUT[lessonId],
  }
  const doc = result.doc
  doc.parts = doc.parts.map(part => mounts[part.id] ? { ...part, mount: { ...mounts[part.id] } } : part)
  // The breadboard's synthetic row aliases are not component terminals. Compare
  // every real pin pair, including unconnected pins, for opens and new shorts.
  const keys = legacy.placed.filter(p => p.type !== 'breadboard').flatMap(p =>
    getComponentDefinition(p.type)?.pins.map(pin => p.id + ':' + pin.id) ?? [])
  const legacyNets = createNetIndex(legacy.wires)
  const nets = createNetIndexV2(doc)
  for (const [index, a] of keys.entries()) for (const b of keys.slice(index + 1)) {
    const net = nets.netOf(a)
    if (legacyNets.sameNet(a, b) !== Boolean(net && net.key === nets.netOf(b)?.key)) return
  }
  doc.expect.netCount = nets.netsList().filter(net => net.endpoints.size > 1 || net.wireIds.size > 0).length
  doc.openPins = doc.parts.flatMap(part =>
    (getComponentDefinition(part.type)?.pins ?? []).flatMap(pin => {
      const net = nets.netOf(part.id + ':' + pin.id)
      return !net || (!net.wireIds.size && net.endpoints.size < 2)
        ? [{ partId: part.id, pinId: pin.id, reason: 'Chân này không dùng trong bài mô phỏng đã có.' }]
        : []
    }))
  if (validateCircuitDoc(doc).some(issue => issue.severity === 'error')) return
  return doc
}
