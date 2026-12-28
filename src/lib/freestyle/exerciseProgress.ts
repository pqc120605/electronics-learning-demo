import { benchExercises, parseTeacherLesson, serializeTeacherLesson, type BenchExercise } from './benchExercises'

export const EXERCISE_KEY = 'machmo-bench-exercise-v1'
export type ExerciseProgress = {
  exercise: BenchExercise
  boardId: string
  /** Option id, or 'skipped'. Undefined while the learner is still deciding. */
  prediction?: string
  hints: number
  /** True once the circuit was run after the prediction. */
  compared: boolean
  passed: boolean
}
type Store = Pick<Storage, 'getItem' | 'setItem'>
type Saved = { version: 1; active: null | { id: string; lesson?: string; boardId: string; prediction?: string; hints: number; compared: boolean; passed: boolean }; done: string[] }

export const beginProgress = (exercise: BenchExercise, boardId: string): ExerciseProgress => ({ exercise, boardId, hints: 0, compared: false, passed: false })

function read(storage: Store): Saved {
  try {
    const value = JSON.parse(storage.getItem(EXERCISE_KEY) ?? 'null') as Saved | null
    if (value?.version === 1 && Array.isArray(value.done)) return { ...value, done: value.done.filter(id => typeof id === 'string') }
  } catch { /* unreadable progress only loses the marks, never a circuit */ }
  return { version: 1, active: null, done: [] }
}

export function readExercise(storage: Store): ExerciseProgress | undefined {
  const { active } = read(storage)
  if (!active) return undefined
  try {
    const exercise = active.lesson ? parseTeacherLesson(active.lesson) : benchExercises.find(item => item.id === active.id)
    if (!exercise) return undefined
    const known = active.prediction === 'skipped' || exercise.predict?.options.some(option => option.id === active.prediction)
    return { exercise, boardId: String(active.boardId), hints: Math.min(exercise.hints.length, Math.max(0, Number(active.hints) || 0)), compared: active.compared === true, passed: active.passed === true, ...(known ? { prediction: active.prediction } : {}) }
  } catch { return undefined }
}
export const readDone = (storage: Store): ReadonlySet<string> => new Set(read(storage).done)

export function saveExercise(storage: Store, progress: ExerciseProgress | undefined): boolean {
  try {
    const saved = read(storage)
    const done = progress?.passed && progress.exercise.kind !== 'teacher' ? [...new Set([...saved.done, progress.exercise.id])] : saved.done
    const next: Saved = { version: 1, done, active: progress ? {
      id: progress.exercise.id, boardId: progress.boardId, hints: progress.hints, compared: progress.compared, passed: progress.passed, prediction: progress.prediction,
      ...(progress.exercise.kind === 'teacher' ? { lesson: serializeTeacherLesson(progress.exercise) } : {}),
    } : null }
    storage.setItem(EXERCISE_KEY, JSON.stringify(next))
    return true
  } catch { return false }
}
