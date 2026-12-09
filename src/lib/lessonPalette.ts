import { circuitForLesson } from '../data/lessonCircuits'
import type { BuilderLessonId } from '../data/builderLessons'
import type { ComponentId } from '../data/componentRegistry'

/** A display suggestion only; existing documents and all-components stay editable. */
export function getLessonPaletteIds(lessonId: BuilderLessonId): ReadonlySet<ComponentId> {
  return new Set<ComponentId>(['board', 'breadboard', ...circuitForLesson(lessonId).placed.map(part => part.type)])
}
