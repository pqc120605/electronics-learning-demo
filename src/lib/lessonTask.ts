import { componentRegistry } from '../data/componentRegistry'
import type { CircuitDocV2 } from './circuitDocV2'
import { createNetIndexV2 } from './circuitNetsV2'
import { circuitPartLabel } from './breadboardDiagram'

export type LessonTaskStep = 'assemble' | 'code' | 'run'

export type LessonTask = {
  title: string
  requirement: string
  /** From a nudge to the full answer. Every line is read from the open circuit or code. */
  hints: [string, string, string]
}

export type LessonTaskInput = {
  step: LessonTaskStep
  lessonTitle: string
  /** Left out when the lesson has no editable circuit on this board. */
  doc?: CircuitDocV2
  /** Steps written for the lesson, used when there is no circuit to read. */
  guidedSteps?: string[]
  code: string
  boardName: string
  pinLabels: Record<string, string>
  lockReason?: string
  wiringError?: string
  codeIssue?: string
  running: boolean
  hasRun: boolean
  /** What the lesson asks the learner to compare after running. */
  expected?: string
}

type Endpoint = CircuitDocV2['wires'][number]['from']

const partOf = (doc: CircuitDocV2, id: string) => doc.parts.find(part => part.id === id)
const isComponent = (part: CircuitDocV2['parts'][number]) => part.type !== 'board' && part.type !== 'breadboard'
const isBoard = (doc: CircuitDocV2, id: string) => partOf(doc, id)?.type === 'board'

/** Board labels carry the header position first ("IOH0.6 · D13"). Learners need the printed name. */
const printedName = (label: string) => label.split(' · ').at(-1) ?? label

function holeName(holeId: string): string {
  const hole = holeId.replace(/^bb\d+:/, ''), rail = /^([TB])([+-]):(\d+)$/.exec(hole)
  return rail ? `ray ${rail[2] === '+' ? 'dương (+)' : 'âm (−)'} phía ${rail[1] === 'T' ? 'trên' : 'dưới'}, lỗ ${rail[3]}` : `lỗ ${hole}`
}

export function endpointName(doc: CircuitDocV2, endpoint: Endpoint, input: Pick<LessonTaskInput, 'boardName' | 'pinLabels'>): string {
  if (endpoint.kind !== 'pin') return holeName(endpoint.holeId)
  if (isBoard(doc, endpoint.partId)) return `${input.boardName} chân ${printedName(input.pinLabels[endpoint.pinId] ?? endpoint.pinId)}`
  const definition = componentRegistry.find(item => item.id === partOf(doc, endpoint.partId)?.type)
  return `${circuitPartLabel(partOf(doc, endpoint.partId)?.type ?? '', definition?.label)} · ${definition?.pins.find(pin => pin.id === endpoint.pinId)?.label ?? endpoint.pinId}`
}

/** "D13 → Điện trở · Chân 1": what each used board pin reaches through wires and breadboard rows. */
export function boardConnections(doc: CircuitDocV2, input: Pick<LessonTaskInput, 'boardName' | 'pinLabels'>): string[] {
  const index = createNetIndexV2(doc)
  const pins = new Map<string, string>()
  for (const wire of doc.wires) for (const end of [wire.from, wire.to]) {
    if (end.kind === 'pin' && isBoard(doc, end.partId)) pins.set(`${end.partId}:${end.pinId}`, end.pinId)
  }
  return [...pins].map(([key, pinId]) => {
    const reached = doc.parts.filter(isComponent).flatMap(part =>
      (componentRegistry.find(item => item.id === part.type)?.pins ?? [])
        .filter(pin => index.netOf(`${part.id}:${pin.id}`)?.endpoints.has(key))
        .map(pin => endpointName(doc, { kind: 'pin', partId: part.id, pinId: pin.id }, input)))
    return `${printedName(input.pinLabels[pinId] ?? pinId)} → ${reached.length ? reached.join(', ') : 'chưa tới linh kiện nào'}`
  })
}

const pinCall = /\b(pinMode|digitalWrite|analogWrite|digitalRead|analogRead|pulseIn)\s*\(/

export function pinLines(code: string): string[] {
  return code.split('\n').flatMap((line, index) => pinCall.test(line.replace(/\/\/.*$/, '')) ? [`Dòng ${index + 1}: ${line.trim()}`] : [])
}

function withoutCircuit(input: LessonTaskInput): LessonTask {
  const steps = input.guidedSteps ?? []
  const fallback = 'Đọc phần “Mục tiêu bài” ở kệ linh kiện.'
  return {
    title: input.step === 'assemble' ? 'Tìm hiểu mạch' : input.step === 'code' ? 'Đọc code' : 'Quan sát',
    requirement: input.lockReason ?? input.wiringError ?? input.codeIssue ?? steps[input.step === 'assemble' ? 0 : input.step === 'code' ? 1 : 2] ?? fallback,
    hints: [steps[0] ?? fallback, steps[1] ?? fallback, steps.slice(2).join('\n') || input.expected || fallback],
  }
}

export function lessonTask(input: LessonTaskInput): LessonTask {
  const { step, doc, code } = input
  if (!doc) return withoutCircuit(input)
  const parts = [...new Set(doc.parts.filter(isComponent).map(part => circuitPartLabel(part.type)))]
  const links = boardConnections(doc, input)
  const wires = doc.wires.map((wire, index) => `Dây ${index + 1}: ${endpointName(doc, wire.from, input)} ↔ ${endpointName(doc, wire.to, input)}`)
  const lines = pinLines(code)
  const nothing = 'Mạch đang trống. Chọn lại bài ở bước “Chọn bài” để nạp mạch mẫu.'

  if (step === 'assemble') return {
    title: 'Lắp mạch',
    requirement: input.lockReason ?? input.wiringError ?? `Lần theo ${doc.wires.length} dây của mạch “${input.lessonTitle}”, từ board tới linh kiện rồi về GND.`,
    hints: [
      parts.length ? `Mạch này dùng: ${parts.join(', ')}. Mỗi linh kiện phải có đường đi và đường về.` : nothing,
      links.length ? `Chân board đang dùng: ${links.join('; ')}.` : nothing,
      wires.length ? wires.join('\n') : nothing,
    ],
  }
  if (step === 'code') return {
    title: 'Viết code',
    requirement: input.lockReason ?? input.codeIssue ?? 'Kiểm tra code dùng đúng các chân đã nối trên mạch.',
    hints: [
      'So số chân trong code với tên chân có dây cắm trên board. Hai bên phải nói về cùng một chân.',
      links.length ? `Mạch đang nối: ${links.join('; ')}.` : nothing,
      lines.length ? `Các dòng điều khiển chân:\n${lines.join('\n')}` : 'Code chưa có lệnh nào đọc hoặc ghi chân. Dùng “Khôi phục” để lấy lại code mẫu của bài.',
    ],
  }
  return {
    title: 'Dự đoán và chạy',
    requirement: input.lockReason ?? input.wiringError ?? input.codeIssue
      ?? (input.running ? 'Mô phỏng đang chạy. So những gì bạn thấy với dự đoán.'
        : input.hasRun ? 'Đã có kết quả. So với dự đoán, rồi đổi một thứ và chạy lại.'
          : 'Đoán trước linh kiện sẽ phản hồi thế nào, rồi bấm Chạy mô phỏng.'),
    hints: [
      'Đọc code từ trên xuống và ghi ra giấy trạng thái sau mỗi dòng.',
      lines.length ? `Các dòng làm đổi mạch:\n${lines.join('\n')}` : 'Mở bảng “Đo / Serial” để xem mức tín hiệu ở từng bước.',
      input.expected ? `Kết quả cần thấy: ${input.expected}` : 'Mở bảng “Đo / Serial” để xem mức tín hiệu ở từng bước.',
    ],
  }
}
