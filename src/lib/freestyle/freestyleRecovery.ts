import type { CircuitDocV2 } from '../circuitDocV2'
import { validateCircuitDoc } from '../circuitDocV2'
import { matchStaleBoardAliases, parseFreestyleWorkspace, type DraftIssue, type FreestyleWorkspace } from './freestyleCircuit'
import { SIGNAL_PIN_LABELS, type SignalPin } from './freestyleBoards'

export const projectFormat = 'mach-mo-freestyle'
/** Newest project envelope and workspace schema this build can read. */
export const projectVersion = 1

/** `valid` opens as is. `repaired` and `partial` differ from the file, so the learner has to see `changes`.
 * `invalid` never opens, but any readable code stays available. The input text is never modified. */
export type DraftReading =
  | { status: 'valid'; workspace: FreestyleWorkspace }
  | { status: 'repaired' | 'partial'; workspace: FreestyleWorkspace; changes: string[]; issues: DraftIssue[] }
  | { status: 'invalid'; issues: DraftIssue[]; code?: string }

const isRecord = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === 'object' && !Array.isArray(value)
const wireIndex = (path: string | undefined) => /^wires\[(\d+)\]/.exec(path ?? '')?.[1]

/** Reads a bare workspace or a .machmo.json project and says exactly what is wrong when it cannot be opened. */
export function readFreestyleDraft(raw: string): DraftReading {
  let value: unknown
  try { value = JSON.parse(raw) } catch {
    return { status: 'invalid', issues: [{ field: 'JSON', message: 'Tệp bị cắt cụt hoặc không phải JSON.' }] }
  }
  if (!isRecord(value)) return { status: 'invalid', issues: [{ field: 'JSON', message: 'Tệp không chứa dữ liệu mạch.' }] }
  const wrapped = Object.hasOwn(value, 'format')
  const source = wrapped ? value.workspace : value
  const code = isRecord(source) && typeof source.code === 'string' && source.code.trim() ? source.code : undefined
  const invalid = (issues: DraftIssue[]): DraftReading => ({ status: 'invalid', issues, ...(code === undefined ? {} : { code }) })
  if (wrapped && value.format !== projectFormat) return invalid([{ field: 'format', message: 'Tệp này không phải dự án bàn lắp tự do của Mạch Mở.' }])
  for (const [field, version] of [['version', wrapped ? value.version : undefined], [wrapped ? 'workspace.version' : 'version', isRecord(source) ? source.version : undefined]] as const) {
    if (typeof version === 'number' && version > projectVersion) return invalid([{ field, message: `Tệp dùng phiên bản dữ liệu ${version}, mới hơn bản Mạch Mở đang mở. Tải lại trang để cập nhật rồi thử lại.` }])
  }
  if (wrapped && value.version !== projectVersion) return invalid([{ field: 'version', message: 'Thiếu số phiên bản của tệp dự án.' }])
  if (!isRecord(source)) return invalid([{ field: 'workspace', message: 'Tệp dự án không có phần mạch.' }])

  const issues: DraftIssue[] = []
  const parse = (candidate: unknown) => parseFreestyleWorkspace(JSON.stringify(candidate), issue => issues.push(issue))
  const workspace = parse(source)
  if (workspace) return { status: 'valid', workspace }
  const first = issues[0]?.field ?? ''

  // Older builds changed a GPIO number without moving its pad. The number the learner chose is explicit, the pad was derived.
  if (first === 'doc.parts.boardProfile.aliases') {
    const found = matchStaleBoardAliases(source as unknown as FreestyleWorkspace)
    const repaired = found && parse({ ...source, doc: found.doc })
    if (repaired) return { status: 'repaired', workspace: repaired, issues: issues.slice(0, 1),
      changes: found.roles.map(role => `${SIGNAL_PIN_LABELS[role as SignalPin] ?? role}: đã đặt lại vị trí chân trên board theo số chân ghi trong dự án.`) }
  }
  // Never drop a wire quietly: this result is only offered, with each dropped wire named.
  if (first.startsWith('doc.wires')) {
    const doc = source.doc as CircuitDocV2
    const bad = new Set(validateCircuitDoc({ ...doc, lessonId: 'freestyle' }).filter(issue => issue.severity === 'error').map(issue => wireIndex(issue.path)))
    if (bad.size && !bad.has(undefined)) {
      const wires = doc.wires.filter((_, index) => !bad.has(String(index)))
      const partial = parse({ ...source, doc: { ...doc, wires, expect: { ...doc.expect, wireCount: wires.length } } })
      if (partial) return { status: 'partial', workspace: partial, issues: issues.slice(0, 1),
        changes: [...bad].map(index => `Bỏ dây ${String((doc.wires[Number(index)] as { id?: unknown })?.id ?? Number(index) + 1)} vì đầu nối không còn đọc được.`) }
    }
  }
  return invalid(issues.length ? issues : [{ field: 'workspace', message: 'Dữ liệu mạch không đúng cấu trúc.' }])
}

/** One sentence for a notice line. */
export const describeDraftIssue = (issues: readonly DraftIssue[]) => issues[0] ? `${issues[0].message} (trường “${issues[0].field}”)` : 'Dữ liệu mạch không đọc được.'
