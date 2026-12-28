import type { CircuitDocV2, CircuitEndpointV2 } from '../circuitDocV2'
import { createNetIndexV2 } from '../circuitNetsV2'
import { freshFreestyleSampleWorkspace, getFreestyleBoard, parseFreestyleWorkspace, type FreestyleSampleId, type FreestyleWorkspace } from './freestyleCircuit'
import { prepareFreestyleSample } from './freestyleSampleCompatibility'
import { portableWorkspace } from './freestyleShare'
import { runBenchTrial, gradeLesson, type LessonCheck } from './benchGrader'

export type PredictOption = { id: string; label: string; /** The option is right when this holds for the running circuit. */ when: LessonCheck }
/** One exercise on the bench. Every field is data: built-in and teacher lessons share it. */
export type BenchExercise = {
  id: string
  kind: 'predict' | 'repair' | 'teacher'
  title: string
  goal: string
  background: string
  /** What the learner sees at the start, stated without naming the cause. */
  symptom?: string
  predict?: { question: string; options: PredictOption[] }
  /** From a nudge to nearly the answer. */
  hints: string[]
  checks: LessonCheck[]
  explanation: string
  extension?: string
  /** Built-in exercises start from a reviewed sample; a teacher's lesson carries its own circuit. */
  start: { sample: FreestyleSampleId; fault?: FaultId } | { workspace: FreestyleWorkspace }
}

export type FaultId = 'open-return' | 'reversed-led' | 'wrong-pin' | 'inverted-button' | 'small-resistor' | 'short-delay'
const steadyBlink: LessonCheck = { kind: 'led-blinks', minPeriodMs: 900, maxPeriodMs: 1100, minDuty: 0.4, maxDuty: 0.6 }

export const benchExercises: readonly BenchExercise[] = [
  {
    id: 'predict-blink', kind: 'predict', title: 'Đoán nhịp nháy LED', goal: 'Đọc code rồi đoán LED sáng tắt theo nhịp nào.',
    background: 'digitalWrite đổi mức chân. delay(500) giữ nguyên mức đó trong 500 ms.',
    predict: { question: 'Khi chạy, LED sẽ thế nào?', options: [
      { id: 'one-second', label: 'Sáng 0,5 giây rồi tắt 0,5 giây', when: steadyBlink },
      { id: 'half-second', label: 'Sáng 0,25 giây rồi tắt 0,25 giây', when: { kind: 'led-blinks', minPeriodMs: 400, maxPeriodMs: 600 } },
      { id: 'steady', label: 'Sáng liên tục', when: { kind: 'led-steady', on: true } },
    ] },
    hints: ['Tìm hai dòng delay trong loop.', 'Mỗi vòng loop có một lần sáng và một lần tắt, mỗi lần 500 ms.'],
    checks: [steadyBlink],
    explanation: 'Mỗi vòng loop mất 500 ms sáng và 500 ms tắt, nên chu kỳ là 1000 ms và tần số là 1 Hz.',
    extension: 'Đổi cả hai delay thành 250. Đoán chu kỳ mới trước khi chạy.', start: { sample: 'blink' },
  },
  {
    id: 'predict-button', kind: 'predict', title: 'Đoán LED khi chưa nhấn nút', goal: 'Hiểu vì sao đầu vào INPUT_PULLUP đọc HIGH khi nút thả.',
    background: 'INPUT_PULLUP nối chân lên nguồn qua một điện trở bên trong chip. Nút trong mạch này nối chân xuống GND khi nhấn.',
    predict: { question: 'Bấm Chạy nhưng không chạm vào nút. LED sẽ thế nào?', options: [
      { id: 'off', label: 'Tắt', when: { kind: 'led-steady', on: false } },
      { id: 'on', label: 'Sáng liên tục', when: { kind: 'led-steady', on: true } },
      { id: 'blink', label: 'Nháy', when: { kind: 'led-blinks', minPeriodMs: 20, maxPeriodMs: 5000 } },
    ] },
    hints: ['Khi nút thả, chân đầu vào không chạm GND.', 'Code chỉ bật LED khi đọc được LOW.'],
    checks: [{ kind: 'led-follows-button', pressed: 'on' }],
    explanation: 'Nút thả thì chân đọc HIGH nhờ điện trở kéo lên, nên điều kiện == LOW sai và LED tắt. Nhấn nút nối chân xuống GND, chân đọc LOW và LED sáng.',
    extension: 'Đổi code để LED sáng khi thả nút. Đoán chân đọc mức nào ở mỗi trạng thái.', start: { sample: 'button-led' },
  },
  {
    id: 'predict-pot', kind: 'predict', title: 'Đoán độ sáng theo biến trở', goal: 'Nối giá trị ADC với độ rộng xung PWM.',
    background: 'analogRead đổi điện áp thành số. analogWrite đổi số từ 0 đến 255 thành tỉ lệ thời gian chân ở mức HIGH.',
    predict: { question: 'Vặn biến trở từ 10% lên 90%. LED sẽ thế nào?', options: [
      { id: 'brighter', label: 'Sáng dần lên', when: { kind: 'led-follows-pot' } },
      { id: 'steady', label: 'Sáng như cũ', when: { kind: 'led-current', minMa: 0, maxMa: 0, forwardVolts: 2 } },
    ] },
    hints: ['Tìm dòng map trong code.', 'Giá trị ADC lớn hơn cho độ rộng xung lớn hơn.'],
    checks: [{ kind: 'led-follows-pot' }],
    explanation: 'Điện áp ở cần gạt tăng thì ADC tăng, map đưa ra số PWM lớn hơn, LED sáng nhiều thời gian hơn trong mỗi chu kỳ nên mắt thấy sáng hơn.',
    extension: 'Đảo hai số cuối của map và đoán lại.', start: { sample: 'pot-dimmer' },
  },
  {
    id: 'repair-open-return', kind: 'repair', title: 'LED không sáng dù chân đang đổi mức', goal: 'Tìm chỗ hở trong mạch LED và nối lại.',
    background: 'Dòng điện cần một đường kín: từ chân điều khiển, qua điện trở và LED, rồi về GND.',
    symptom: 'Chạy mạch: chân điều khiển đổi giữa HIGH và LOW nhưng LED luôn tắt.',
    predict: { question: 'Bạn nghi phần nào trước?', options: [
      { id: 'wiring', label: 'Dây nối: mạch bị hở', when: { kind: 'led-steady', on: false } },
      { id: 'code', label: 'Code: chân không đổi mức', when: { kind: 'serial-contains', text: 'KHONG CHAY' } },
    ] },
    hints: ['Lần theo dây từ chân điều khiển qua từng linh kiện.', 'Đã tới được LED. Kiểm tra đường từ LED về GND.', 'Nối chân cathode (K) của LED vào thanh GND.'],
    checks: [steadyBlink, { kind: 'no-wiring-errors' }],
    explanation: 'Cathode của LED chưa về GND nên không có dòng chạy qua, dù chân điều khiển vẫn đổi mức. Nối lại đường về làm mạch kín.',
    extension: 'Đặt điện trở ở phía GND thay vì phía chân điều khiển. LED còn nháy không?', start: { sample: 'blink', fault: 'open-return' },
  },
  {
    id: 'repair-reversed-led', kind: 'repair', title: 'LED nối đủ dây mà vẫn tắt', goal: 'Tìm linh kiện có cực đang bị nối ngược.',
    background: 'LED chỉ dẫn dòng từ anode (A) sang cathode (K).',
    symptom: 'Mạch kín, code chạy, nhưng LED không sáng lần nào.',
    predict: { question: 'Linh kiện nào trong mạch có phân biệt chiều?', options: [
      { id: 'led', label: 'LED', when: { kind: 'led-steady', on: false } },
      { id: 'resistor', label: 'Điện trở', when: { kind: 'serial-contains', text: 'KHONG CHAY' } },
    ] },
    hints: ['Điện trở nối chiều nào cũng được. LED thì không.', 'Xem chân nào của LED đang nối về GND.', 'Đổi hai dây ở hai chân LED: A về phía điện trở, K về GND.'],
    checks: [steadyBlink, { kind: 'no-wiring-errors' }],
    explanation: 'Anode đang ở phía GND nên LED bị phân cực ngược và không dẫn. Đổi chiều đưa anode về phía chân điều khiển.',
    extension: 'Nối thêm một LED ngược chiều song song với LED cũ. Đoán xem LED nào sáng.', start: { sample: 'blink', fault: 'reversed-led' },
  },
  {
    id: 'repair-wrong-pin', kind: 'repair', title: 'Code chạy, LED đứng yên', goal: 'Tìm chỗ code và dây nối không khớp nhau.',
    background: 'Số chân trong code phải là chân đang có dây nối tới LED.',
    symptom: 'Serial vẫn in BAT và TAT đều đặn, còn LED không sáng.',
    predict: { question: 'Vì sao Serial vẫn in đúng?', options: [
      { id: 'running', label: 'Chương trình vẫn chạy, chỉ điều khiển nhầm chân', when: { kind: 'serial-contains', text: 'BAT' } },
      { id: 'cached', label: 'Serial in kết quả cũ', when: { kind: 'serial-contains', text: 'KHONG CHAY' } },
    ] },
    hints: ['So số chân ở dòng đầu của code với chân có dây ra LED.', 'Dòng const int LED đang trỏ sang một chân khác.', 'Sửa số chân trong code, hoặc chuyển dây sang chân mà code đang dùng.'],
    checks: [steadyBlink, { kind: 'no-wiring-errors' }],
    explanation: 'digitalWrite đổi mức một chân không nối gì. Code và dây phải nói về cùng một chân. Sửa bên nào cũng được.',
    extension: 'Chuyển LED sang một chân số khác và sửa code theo.', start: { sample: 'blink', fault: 'wrong-pin' },
  },
  {
    id: 'repair-inverted-button', kind: 'repair', title: 'LED sáng khi không nhấn nút', goal: 'Sửa điều kiện để LED chỉ sáng khi nhấn nút.',
    background: 'Với INPUT_PULLUP và nút nối GND, nhấn nút thì chân đọc LOW.',
    symptom: 'LED sáng sẵn. Nhấn nút thì LED tắt.',
    predict: { question: 'Phần nào quyết định LED sáng lúc nào?', options: [
      { id: 'condition', label: 'Điều kiện so sánh trong code', when: { kind: 'led-follows-button', pressed: 'off' } },
      { id: 'resistor', label: 'Trị số điện trở', when: { kind: 'serial-contains', text: 'KHONG CHAY' } },
    ] },
    hints: ['Viết ra giấy: thả nút đọc mức nào, nhấn nút đọc mức nào.', 'Tìm dòng so sánh trangThai với HIGH hoặc LOW.', 'LED cần sáng khi trangThai == LOW.'],
    checks: [{ kind: 'led-follows-button', pressed: 'on' }, { kind: 'no-wiring-errors' }],
    explanation: 'Điều kiện đang bật LED khi đọc HIGH, tức là lúc thả nút. Đổi sang LOW thì LED sáng khi nhấn.',
    extension: 'Giữ nguyên code lỗi và sửa bằng dây: nối nút lên nguồn và dùng INPUT với một điện trở kéo xuống.', start: { sample: 'button-led', fault: 'inverted-button' },
  },
  {
    id: 'repair-small-resistor', kind: 'repair', title: 'LED sáng nhưng dòng quá lớn', goal: 'Chọn điện trở để dòng LED ước tính nằm trong 3 đến 15 mA.',
    background: 'Dòng LED gần bằng (điện áp chân − điện áp rơi trên LED) chia cho điện trở. Bài này giả định LED đỏ sụt 2,0 V.',
    symptom: 'LED vẫn nháy trên mô phỏng, nhưng điện trở quá nhỏ cho một chân vi điều khiển.',
    predict: { question: 'Tăng điện trở thì dòng qua LED thế nào?', options: [
      { id: 'less', label: 'Giảm', when: { kind: 'led-blinks', minPeriodMs: 900, maxPeriodMs: 1100 } },
      { id: 'more', label: 'Tăng', when: { kind: 'serial-contains', text: 'KHONG CHAY' } },
    ] },
    hints: ['Mở linh kiện điện trở và xem trị số.', 'Lấy điện áp chân trừ 2,0 V rồi chia cho 0,010 A để có khoảng 10 mA.', '220 Ω hoặc 330 Ω đều nằm trong khoảng cần tìm.'],
    checks: [{ kind: 'led-current', minMa: 3, maxMa: 15, forwardVolts: 2 }, steadyBlink],
    explanation: 'Điện trở lớn hơn làm dòng nhỏ hơn. Đây là phép ước tính với LED sụt 2,0 V; LED và board thật cần đối chiếu datasheet.',
    extension: 'Tính điện trở cho LED xanh dương với điện áp rơi 3,0 V. Board 3,3 V còn lại bao nhiêu cho điện trở?', start: { sample: 'blink', fault: 'small-resistor' },
  },
  {
    id: 'repair-short-delay', kind: 'repair', title: 'LED chỉ chớp rất ngắn', goal: 'Sửa code để LED sáng và tắt đều nhau, mỗi nhịp 500 ms.',
    background: 'Thời gian LED sáng bằng khoảng chờ nằm sau digitalWrite(LED, HIGH).',
    symptom: 'LED chớp một cái rất ngắn rồi tắt lâu.',
    predict: { question: 'Khoảng chờ nào quyết định thời gian LED sáng?', options: [
      { id: 'after-high', label: 'delay sau lệnh HIGH', when: { kind: 'led-blinks', minPeriodMs: 100, maxPeriodMs: 5000, maxDuty: 0.3 } },
      { id: 'after-low', label: 'delay sau lệnh LOW', when: { kind: 'serial-contains', text: 'KHONG CHAY' } },
    ] },
    hints: ['Mở Dạng sóng và so thời gian HIGH với thời gian LOW.', 'Hai số trong hai dòng delay đang khác nhau.', 'Đặt cả hai delay thành 500.'],
    checks: [steadyBlink],
    explanation: 'Sau lệnh HIGH chỉ chờ 20 ms nên LED tắt gần như ngay. Hai khoảng chờ bằng nhau cho nhịp đều.',
    extension: 'Đặt HIGH 200 ms và LOW 800 ms. Tỉ lệ thời gian sáng là bao nhiêu phần trăm?', start: { sample: 'blink', fault: 'short-delay' },
  },
]

const legHoles = (doc: CircuitDocV2, partId: string, pinId: string) => [...createNetIndexV2({ ...doc, wires: [] }).netOf(`${partId}:${pinId}`)?.holes ?? []]

/** Which LED leg a wire end sits on, through the breadboard strip under that leg. */
function ledLegs(doc: CircuitDocV2) {
  const bare = createNetIndexV2({ ...doc, wires: [] })
  const legs = doc.parts.filter(part => part.type === 'led').flatMap(part => (['anode', 'cathode'] as const).map(pin => ({ part, pin, holes: bare.netOf(`${part.id}:${pin}`)?.holes ?? new Set<string>() })))
  return (end: CircuitEndpointV2) => legs.find(leg => end.kind === 'pin' ? end.partId === leg.part.id && end.pinId === leg.pin : leg.holes.has(end.holeId))
}

function break_(workspace: FreestyleWorkspace, fault: FaultId): FreestyleWorkspace {
  const { doc, code } = workspace
  const recount = (next: CircuitDocV2): CircuitDocV2 => ({ ...next, expect: { ...next.expect, wireCount: next.wires.length, netCount: createNetIndexV2(next).netsList().filter(net => net.endpoints.size > 1 || net.wireIds.size > 0).length } })
  const edit = (from: string | RegExp, to: string) => {
    const next = code.replace(from, to)
    if (next === code) throw new Error(`Không tạo được lỗi ${fault} trong code mẫu.`)
    return { ...workspace, sampleId: undefined, code: next }
  }
  switch (fault) {
    case 'open-return': {
      const legOf = ledLegs(doc)
      return { ...workspace, sampleId: undefined, doc: recount({ ...doc, wires: doc.wires.filter(wire => legOf(wire.from)?.pin !== 'cathode' && legOf(wire.to)?.pin !== 'cathode') }) }
    }
    case 'reversed-led': {
      const legOf = ledLegs(doc)
      const swap = (end: CircuitEndpointV2): CircuitEndpointV2 => {
        const leg = legOf(end)
        if (!leg) return end
        const pinId = leg.pin === 'anode' ? 'cathode' : 'anode'
        if (end.kind === 'pin') return { ...end, pinId }
        const row = end.holeId.slice(-1), other = legHoles(doc, leg.part.id, pinId).find(hole => hole.endsWith(row))
        return other ? { ...end, holeId: other } : end
      }
      return { ...workspace, sampleId: undefined, doc: recount({ ...doc, wires: doc.wires.map(wire => ({ ...wire, from: swap(wire.from), to: swap(wire.to) })) }) }
    }
    case 'wrong-pin': {
      const free = getFreestyleBoard(workspace.boardId).id.startsWith('esp32') ? '27' : '7'
      return edit(/const int LED = [^;]+;/, `const int LED = ${free};`)
    }
    case 'inverted-button': return edit('trangThai == LOW', 'trangThai == HIGH')
    case 'small-resistor': return { ...workspace, sampleId: undefined, doc: { ...doc, parts: doc.parts.map(part => part.type === 'resistor' ? { ...part, value: { ohm: 47 } } : part) } }
    case 'short-delay': return edit('delay(500)', 'delay(20)')
  }
}

const exerciseBoards = ['arduino-uno-r3', 'esp32-devkit'] as const
/** The learner's own board when the reviewed sample runs there, otherwise Uno. */
export function exerciseBoard(exercise: BenchExercise, preferred: string): string {
  if ('workspace' in exercise.start) return exercise.start.workspace.boardId
  const { sample } = exercise.start
  return (exerciseBoards as readonly string[]).includes(preferred) && prepareFreestyleSample(preferred, sample).support.canRun ? preferred : 'arduino-uno-r3'
}

export function startExercise(exercise: BenchExercise, preferredBoard = ''): FreestyleWorkspace {
  if ('workspace' in exercise.start) return structuredClone(exercise.start.workspace)
  const { sample, fault } = exercise.start
  const workspace = freshFreestyleSampleWorkspace(exerciseBoard(exercise, preferredBoard), sample)
  return fault ? break_(workspace, fault) : workspace
}

/** Finds the right prediction by running the starting circuit, so the answer cannot drift from the simulator. */
export function predictionOutcome(exercise: BenchExercise, workspace: FreestyleWorkspace): PredictOption | undefined {
  return exercise.predict?.options.find(option => gradeLesson(workspace, [option.when]).status === 'pass')
}

// ---------------- Teacher lessons ----------------
export const TEACHER_LESSON_FORMAT = 'mach-mo-bench-lesson'
export const teacherLessonLimits = { title: 120, goal: 600, background: 1200, hint: 300, explanation: 1200, hints: 4, checks: 6, bytes: 400_000 }

export function serializeTeacherLesson(exercise: BenchExercise): string {
  if (!('workspace' in exercise.start)) throw new Error('Bài này chưa có mạch.')
  return JSON.stringify({ format: TEACHER_LESSON_FORMAT, version: 1, lesson: { ...exercise, start: { workspace: portableWorkspace(exercise.start.workspace) } } }, null, 2)
}

const finite = (value: unknown, min: number, max: number) => typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max
function readCheck(value: unknown): LessonCheck {
  const item = (value ?? {}) as Record<string, unknown>
  const bad = () => new Error('Bài có điều kiện chấm mà phiên bản này không hiểu.')
  switch (item.kind) {
    case 'led-blinks': {
      if (!finite(item.minPeriodMs, 20, 20_000) || !finite(item.maxPeriodMs, 20, 20_000) || Number(item.minPeriodMs) > Number(item.maxPeriodMs)) throw bad()
      if (item.minDuty !== undefined && !finite(item.minDuty, 0, 1) || item.maxDuty !== undefined && !finite(item.maxDuty, 0, 1)) throw bad()
      return { kind: 'led-blinks', minPeriodMs: Number(item.minPeriodMs), maxPeriodMs: Number(item.maxPeriodMs),
        ...(item.minDuty === undefined ? {} : { minDuty: Number(item.minDuty) }), ...(item.maxDuty === undefined ? {} : { maxDuty: Number(item.maxDuty) }) }
    }
    case 'led-steady': if (typeof item.on !== 'boolean') throw bad(); return { kind: 'led-steady', on: item.on }
    case 'led-follows-button': if (item.pressed !== 'on' && item.pressed !== 'off') throw bad(); return { kind: 'led-follows-button', pressed: item.pressed }
    case 'led-follows-pot': return { kind: 'led-follows-pot' }
    case 'led-current':
      if (!finite(item.minMa, 0, 100) || !finite(item.maxMa, 0, 100) || !finite(item.forwardVolts, 0.5, 5) || Number(item.minMa) > Number(item.maxMa)) throw bad()
      return { kind: 'led-current', minMa: Number(item.minMa), maxMa: Number(item.maxMa), forwardVolts: Number(item.forwardVolts) }
    case 'no-wiring-errors': return { kind: 'no-wiring-errors' }
    case 'serial-contains': if (typeof item.text !== 'string' || !item.text.trim() || item.text.length > 80) throw bad(); return { kind: 'serial-contains', text: item.text }
    default: throw bad()
  }
}

/** Refuses anything it cannot fully read, with a sentence for the person who opened the file. */
export function parseTeacherLesson(raw: string): BenchExercise {
  if (raw.length > teacherLessonLimits.bytes) throw new Error('Tệp bài học quá lớn.')
  let file: Record<string, unknown>
  try { file = JSON.parse(raw) as Record<string, unknown> } catch { throw new Error('Tệp không phải JSON hợp lệ.') }
  if (file?.format !== TEACHER_LESSON_FORMAT) throw new Error('Đây không phải bài thực hành trên bàn lắp mạch của Mạch Mở.')
  if (file.version !== 1) throw new Error('Bài thuộc phiên bản mới hơn. Tải lại trang rồi thử lại.')
  const lesson = (file.lesson ?? {}) as Record<string, unknown>
  const text = (field: 'title' | 'goal' | 'background' | 'explanation', required = false) => {
    const value = lesson[field]
    if (typeof value !== 'string' || value.length > teacherLessonLimits[field] || required && !value.trim()) throw new Error('Nội dung bài bị thiếu hoặc quá dài.')
    return value
  }
  const { hints, checks } = lesson
  if (!Array.isArray(hints) || hints.length > teacherLessonLimits.hints || hints.some(hint => typeof hint !== 'string' || hint.length > teacherLessonLimits.hint)) throw new Error('Phần gợi ý của bài không hợp lệ.')
  if (!Array.isArray(checks) || !checks.length || checks.length > teacherLessonLimits.checks) throw new Error('Bài cần từ 1 đến 6 điều kiện chấm.')
  const start = (lesson.start as { workspace?: unknown } | undefined)?.workspace
  const workspace = start === undefined ? null : parseFreestyleWorkspace(JSON.stringify(start))
  if (!workspace?.boardId) throw new Error('Mạch trong bài không đọc được.')
  return { id: 'teacher', kind: 'teacher', title: text('title', true), goal: text('goal', true), background: text('background'), explanation: text('explanation'),
    hints: hints as string[], checks: checks.map(readCheck), start: { workspace } }
}

/** What the teacher sees before sending: would the starting circuit already pass? */
export function reviewTeacherLesson(exercise: BenchExercise) {
  const workspace = startExercise(exercise)
  const trial = runBenchTrial(workspace, {}, 200)
  return { grade: gradeLesson(workspace, exercise.checks), problem: trial.problem }
}
