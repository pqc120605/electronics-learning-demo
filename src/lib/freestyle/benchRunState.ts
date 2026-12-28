import type { CircuitIssue } from './circuitIssues'

/** The one answer to "what is the bench doing now". Every label on screen comes from here. */
export type BenchStateKind = 'empty' | 'not-ready' | 'ready' | 'checking' | 'running' | 'code-error' | 'circuit-error' | 'warning' | 'stopped' | 'unsupported'

export type BenchState = {
  kind: BenchStateKind
  /** Short chip text. */
  label: string
  tone: 'idle' | 'ok' | 'busy' | 'warn' | 'error'
  /** What to do next, in one sentence. */
  text: string
  /** The problem behind the text. A running program keeps it, because the two states are separate. */
  cause?: CircuitIssue
  /** Whether readings belong to the program that is running now, to an earlier run, or do not exist. */
  readings: 'live' | 'previous' | 'none'
}

export function benchRunState(input: {
  hasBoard: boolean; hasParts: boolean; running: boolean; preparing: boolean
  blocked?: string; unsupported?: boolean; codeIssue?: CircuitIssue; issues: readonly CircuitIssue[]
  /** Readings on screen came from a run that already ended. */
  finished?: boolean
}): BenchState {
  const { issues, codeIssue, blocked } = input
  const error = issues.find(issue => issue.severity === 'error'), first = issues[0]
  const readings = input.running ? 'live' as const : input.finished && !codeIssue ? 'previous' as const : 'none' as const
  const state = (kind: BenchStateKind, label: string, tone: BenchState['tone'], text: string, cause?: CircuitIssue): BenchState => ({ kind, label, tone, text, readings, ...(cause ? { cause } : {}) })

  if (input.preparing) return state('checking', 'Đang kiểm tra', 'busy', 'Đang kiểm tra code và chuẩn bị chạy.')
  if (input.running) return error ? state('running', 'Đang chạy · lỗi mạch', 'error', `Mạch đang chạy nhưng cần sửa: ${error.title}`, error)
    : first ? state('running', 'Đang chạy · cần xem', 'warn', `Mạch đang chạy. Cần xem: ${first.title}`, first)
    : state('running', 'Đang chạy', 'ok', 'Mạch đang chạy. Thử nút hoặc thanh trượt rồi xem kết quả.')
  if (!input.hasBoard && !input.hasParts) return state('empty', 'Chưa có mạch', 'idle', blocked || 'Chọn board trước khi chạy hoặc dựng mạch mẫu.')
  if (error && !codeIssue) return state('circuit-error', 'Lỗi mạch', 'error', error.title, error)
  if (codeIssue) return state('code-error', 'Lỗi code', 'error', codeIssue.title, codeIssue)
  if (blocked) return input.unsupported ? state('unsupported', 'Chưa hỗ trợ', 'warn', blocked, first) : state('not-ready', 'Chưa sẵn sàng', 'idle', blocked, first)
  if (first) return state('warning', first.severity === 'todo' ? 'Chưa xong' : 'Cảnh báo', 'warn', first.title, first)
  if (input.finished) return state('stopped', 'Đã dừng', 'idle', 'Đã dừng. Bấm Chạy để thử lại, hoặc sửa mạch và code.')
  return state('ready', 'Sẵn sàng', 'ok', 'Mạch đã sẵn sàng. Bấm Chạy để xem kết quả.')
}
