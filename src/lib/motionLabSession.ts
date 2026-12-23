import type { Fault, MotionModel } from '../data/motionSignalModels'
import type { InspectionCamera } from './kinematicMesh'
import { modelDefaults, validateModelSettings, type LabBoard, type Settings } from '../simulation/motionSignalLab'

type Scope = 'app' | 'public'
export type Inspection = { camera: InspectionCamera; selected: number }
export type LabSession = { settings: Settings; fault?: Fault; solid: boolean; inspection: Inspection }
export const initialInspection: Inspection = { camera: { yaw: 24, pitch: 34, zoom: 1 }, selected: -1 }

/** The key excludes draft/project IDs. Only this tab's educational model controls are stored. */
export function motionSessionKey(scope: Scope, model: MotionModel, board: LabBoard) {
  return ['machmo.motion-session.v1', scope, model.id, model.revision, board].join(':')
}

const record = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x)
const inRange = (x: unknown, low: number, high: number): x is number =>
  typeof x === 'number' && Number.isFinite(x) && x >= low && x <= high
const partCounts: Partial<Record<MotionModel['id'], number>> = { gear: 2, belt: 3, rack: 2, screw: 2, crank: 4, 'servo-pulse': 4, lever: 5, encoder: 3 }
const fallback = new Map<string, string>()

export function initialLabSession(model: MotionModel): LabSession {
  return { settings: modelDefaults(model), solid: false, inspection: initialInspection }
}

export function parseMotionSession(model: MotionModel, source: string | null | undefined): LabSession | undefined {
  if (!source || source.length > 2048) return
  try {
    const value: unknown = JSON.parse(source)
    if (!record(value) || !record(value.settings) || Object.keys(value.settings).length !== model.controls.length) return
    const stored = value.settings
    const entries = model.controls.map(c => [c.key, stored[c.key]] as const)
    if (entries.some(([, n]) => typeof n !== 'number')) return
    const settings = validateModelSettings(model, Object.fromEntries(entries) as Settings)
    const fault = typeof value.fault === 'string' && model.faults && Object.hasOwn(model.faults, value.fault) ? value.fault as Fault : undefined
    const available = partCounts[model.id] ?? 0
    const solid = available > 0 && value.solid === true
    const camera = record(value.inspection) ? value.inspection.camera : undefined
    const part = record(value.inspection) ? value.inspection.selected : undefined
    const inspection = available && record(camera) && inRange(camera.yaw, 0, 360) &&
      inRange(camera.pitch, -90, 90) && inRange(camera.zoom, .6, 2) ? {
        camera: { yaw: camera.yaw % 360, pitch: camera.pitch, zoom: camera.zoom },
        selected: inRange(part, -1, available - 1) && Number.isInteger(part) ? part : -1,
      } : initialInspection
    return { settings, fault, solid, inspection }
  } catch { return undefined }
}

export function readMotionSession(key: string, model: MotionModel) {
  let source = fallback.get(key)
  if (source === undefined) {
    try { source = window.sessionStorage.getItem(key) ?? undefined } catch { /* no storage in this browser */ }
  }
  return parseMotionSession(model, source)
}

export function saveMotionSession(key: string, value: LabSession) {
  const json = JSON.stringify(value)
  try {
    window.sessionStorage.setItem(key, json)
    fallback.delete(key)
  } catch { fallback.set(key, json) }
}
