import { getComponentDefinition } from '../../data/componentRegistry'
import { createNetIndexV2 } from '../circuitNetsV2'
import { circuitIssues } from './circuitIssues'
import { estimateLedCurrents } from './benchGrader'
import { getFreestyleBoard, type FreestyleWorkspace } from './freestyleCircuit'

export type BuildFinding = { title: string; detail: string; endpoints?: string[] }
export type BuildCheck = {
  /** Wrong on the drawing itself. Fix before touching real parts. */
  known: BuildFinding[]
  /** Depends on the real parts. Check them by hand or with a meter. */
  risks: BuildFinding[]
  /** The drawing does not carry enough about a part. */
  missing: BuildFinding[]
  /** This page has no way to tell. */
  unknown: BuildFinding[]
}
const ASSUMED_LED_VOLTS = 2
const number = (value: number) => value.toLocaleString('vi-VN', { maximumFractionDigits: 1 })

/** A checklist before building for real. It lists what is known and what is not; it never declares a circuit safe. */
export function checkBeforeBuilding(workspace: FreestyleWorkspace): BuildCheck {
  const { doc, boardId } = workspace, issues = boardId ? circuitIssues(workspace) : []
  const known = issues.filter(issue => issue.severity === 'error').map(issue => ({ title: issue.title, detail: issue.fix, endpoints: issue.endpoints }))
  const risks: BuildFinding[] = issues.filter(issue => issue.severity !== 'error').map(issue => ({ title: issue.title, detail: issue.fix, endpoints: issue.endpoints }))
  const missing: BuildFinding[] = []
  if (!boardId) missing.push({ title: 'Chưa chọn board', detail: 'Chọn đúng board đang có để đối chiếu chân và mức điện áp.' })
  const parts = doc.parts.filter(part => part.type !== 'board'), has = (...types: string[]) => parts.some(part => types.includes(part.type))
  const five = boardId ? getFreestyleBoard(boardId).logic.startsWith('5') : false

  const currents = boardId ? estimateLedCurrents(workspace, ASSUMED_LED_VOLTS) : []
  for (const led of currents) risks.push({ title: `${led.ledId}: dòng ước tính ${number(led.milliamps)} mA`, endpoints: [`${led.ledId}:anode`],
    detail: `(${number(led.volts)} V − ${number(ASSUMED_LED_VOLTS)} V) / ${number(led.ohms)} Ω, giả định LED sụt 2 V. Đối chiếu dòng tối đa của LED và của chân board trong datasheet.` })
  for (const led of parts.filter(part => part.type === 'led' && !currents.some(item => item.ledId === part.id))) missing.push({ title: `${led.id}: chưa tính được dòng`, detail: 'Không thấy LED nối tiếp đúng một điện trở giữa chân điều khiển và GND.', endpoints: [`${led.id}:anode`] })
  for (const part of parts) {
    const labelled = part.value?.ohm ?? part.value?.farad ?? part.value?.henry ?? part.value?.label
    if (['resistor', 'capacitor', 'electrolytic-capacitor', 'inductor'].includes(part.type) && labelled === undefined) missing.push({ title: `${part.id}: chưa ghi trị số`, detail: `${getComponentDefinition(part.type)?.label ?? part.type} đang dùng trị số mặc định của bản vẽ. Đo hoặc đọc vạch màu của linh kiện thật rồi nhập lại.` })
  }
  if (has('dc-motor', 'servo', 'relay-module')) risks.push({ title: 'Có tải tiêu thụ dòng lớn', detail: 'Cấp nguồn riêng cho motor, servo hoặc relay, nối chung GND với board. Không lấy dòng tải từ chân GPIO.' })
  if (!five && has('ultrasonic')) risks.push({ title: 'Echo của HC-SR04 có thể ra 5 V', detail: 'Board này dùng mức 3,3 V. Kiểm tra mạch chia áp ở chân Echo trước khi cắm.' })
  if (has('electrolytic-capacitor')) risks.push({ title: 'Tụ hóa có cực', detail: 'Đối chiếu vạch âm trên thân tụ thật với bản vẽ.' })
  const index = createNetIndexV2(doc)
  const loose = parts.flatMap(part => (getComponentDefinition(part.type)?.pins ?? []).filter(pin => { const net = index.netOf(`${part.id}:${pin.id}`); return !net || !net.wireIds.size && net.endpoints.size < 2 }).map(pin => `${part.id}:${pin.id}`))
  if (loose.length) risks.push({ title: `${loose.length} chân linh kiện chưa nối`, detail: 'Có thể đúng ý bạn. Xem từng chân trên bản vẽ trước khi lắp.', endpoints: loose })
  return {
    known, risks, missing,
    unknown: [
      { title: 'Thứ tự chân của linh kiện thật', detail: 'Transistor, cảm biến và module cùng tên có thể đảo chân theo hãng. Đọc ký hiệu in trên linh kiện.' },
      { title: 'Mối cắm và dây trên breadboard thật', detail: 'Trang này không thấy tiếp xúc lỏng, dây đứt ngầm hay dải nguồn bị tách đôi.' },
      { title: 'Nguồn cấp và nhiệt', detail: 'Chưa có số liệu về nguồn, cổng USB và nhiệt độ của bạn, nên không kết luận được.' },
    ],
  }
}
