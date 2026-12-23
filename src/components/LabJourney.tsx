import { useState } from 'react'
import { Link } from 'react-router-dom'
import { esp32LedLesson } from '../data/lessons'
import type { CircuitDocV2 } from '../lib/circuitDocV2'
import { inspectLessonLed } from '../lib/lessonLedCircuit'
import { compileSketch, sketchBoards } from '../lib/sketchInterpreter'
import { parseSupportedArduinoSubset } from '../lib/parseSupportedArduinoSubset'
import { useProductRoute } from '../lib/useProductRoute'

/** Compare topology only, prioritizing actual shorts in the net index. */
export const ledWiringIssue = (doc: CircuitDocV2) => inspectLessonLed(doc).message

export type LessonCapture = { error: string } | { high: number; low: number; period: number; frequency: number; duty: number }

export function captureBlink(source: string, seconds: 6 | 20): LessonCapture {
  const parsed = parseSupportedArduinoSubset(source)
  if (!parsed.ok) return { error: 'Dòng ' + parsed.line + ': ' + parsed.message }
  if (parsed.program.pin !== 23) return { error: 'Code dùng GPIO ' + parsed.program.pin + ' nhưng mạch này nối GPIO 23. Sửa khai báo chân trong Code.' }
  if (!parsed.program.loop.some(step => step.kind === 'delay' && step.milliseconds > 0)) {
    return { error: 'Thiếu thời gian chờ. Thêm delay sau mỗi lần đổi mức để tạo xung quan sát được.' }
  }
  const board = sketchBoards.find(item => item.id === 'esp32-devkit')
  if (!board) return { error: 'Chưa có trình thông dịch cho ESP32 DevKit V1.' }
  const result = compileSketch(source, board)
  if (!result.ok) return { error: 'Dòng ' + result.error.line + ': ' + result.error.message }
  const frame = result.run.advance(seconds * 1000 + 1)
  result.run.stop()
  if (frame.error) return { error: 'Dòng ' + frame.error.line + ': ' + frame.error.message }
  const events = frame.events[23] ?? []
  const first = events.findIndex(event => event.level)
  const rise = events[first]?.simulatedMilliseconds
  const fall = events[first + 1]?.simulatedMilliseconds
  const next = events[first + 2]?.simulatedMilliseconds
  if (first < 0 || !(rise < fall && fall < next)) return { error: 'Chưa thấy hai cạnh lên tách biệt trong ' + seconds + ' giây ảo. Kiểm tra HIGH/LOW hoặc chọn cửa sổ dài hơn.' }
  const period = next - rise
  return { high: fall - rise, low: next - fall, period, frequency: 1000 / period, duty: 100 * (fall - rise) / period }
}

const fmt = (value: number) => value.toLocaleString('vi-VN', { maximumFractionDigits: 2 })

/** The trace is captured from interpreted edges, not constructed from the delay slider. */
export type LessonSample = { code: string; capture: LessonCapture }

export function LessonDiagnostics({ wiring, code, capture }: { wiring: string; code: string; capture?: LessonCapture }) {
  return <dl className="lab-diagnosis" aria-label="Kết quả kiểm tra dây, code và tín hiệu">
    <div><dt>Dây</dt><dd>{wiring || 'Đường nối LED khớp mẫu.'}</dd></div>
    <div><dt>Code</dt><dd>{code || 'Cú pháp bài và GPIO 23 phù hợp.'}</dd></div>
    <div><dt>Tín hiệu</dt><dd>{!capture ? 'Chưa đo cho phiên bản code này.' : 'error' in capture ? capture.error : fmt(capture.frequency) + ' Hz · HIGH ' + fmt(capture.high) + ' ms · LOW ' + fmt(capture.low) + ' ms (xung GPIO)'}</dd></div>
  </dl>
}

export function LessonScope({ source, issue, edit, wire, next, sample, onSample }: { source: string; issue: string; edit: () => void; wire: () => void; next: () => void; sample?: LessonSample; onSample: (sample: LessonSample) => void }) {
  const [seconds, setSeconds] = useState<6 | 20>(6)
  const capture = sample?.code === source ? sample.capture : undefined
  return <div className="lab-observe">
    <p className="eyebrow">GPIO 23 · ĐẦU RA SỐ</p>
    <h2>Đo nhịp nhấp nháy</h2>
    <p>Thử tạo xung 1 Hz: mức cao 500 ms, mức thấp 500 ms. Bấm chạy để đo chu kỳ đầu tiên giữa hai cạnh lên.</p>
    {issue && <div className="lab-fault" role={issue.startsWith('Nối tắt') ? 'alert' : 'status'}><strong>Đấu dây: </strong>{issue} <button type="button" onClick={wire}>Kiểm tra dây</button></div>}
    <div className="lab-trigger">
      <button className="button-primary" type="button" onClick={() => onSample({ code: source, capture: captureBlink(source, seconds) })}>Chạy và đo GPIO 23</button>
      <button type="button" onClick={edit}>Sửa code</button>
      <label className="lab-capture-window">Cửa sổ đo <select value={seconds} onChange={e => setSeconds(e.target.value === '20' ? 20 : 6)}><option value={6}>6 giây ảo · mặc định</option><option value={20}>20 giây ảo · nhịp chậm</option></select></label>
    </div>
    <div role="status" aria-live="polite">
      {!capture ? <p>{sample ? 'Code đã đổi. Chạy lại để cập nhật phép đo.' : 'Chưa có mẫu đo.'}</p>
        : 'error' in capture ? <p className="lab-fault">{capture.error}</p>
        : <>
          <div className="lab-scope">
            <span>CH1 · GPIO 23</span>
            <svg viewBox="0 0 300 70" aria-hidden="true">
              <path d={'M4 58 H16 V12 H' + (16 + capture.duty * 2.64) + ' V58 H280 V12 H296'} stroke="currentColor" strokeWidth="3" fill="none" />
            </svg>
            <strong>{fmt(capture.period)} ms · {fmt(capture.frequency)} Hz</strong>
            <p>HIGH {fmt(capture.high)} ms · LOW {fmt(capture.low)} ms · {fmt(capture.duty)}%</p>
          </div>
          <p>{Math.abs(capture.high - 500) <= 5 && Math.abs(capture.low - 500) <= 5
            ? 'Chu kỳ GPIO đầu tiên khớp mục tiêu (±5 ms mỗi mức).'
            : 'Chu kỳ GPIO đầu tiên chưa khớp mục tiêu ±5 ms mỗi mức. Chỉnh riêng các khoảng chờ sau HIGH và LOW.'}
          </p>
          <p>{issue ? 'Đồ thị chỉ là xung từ code; LED nối sai vẫn có thể cho xung GPIO. Không dùng phép đo này để xác nhận đấu dây.' : 'Đường nối LED khớp mẫu.'}</p>
        </>}
    </div>
    {capture && <button className="button-primary" type="button" onClick={next}>Tiếp: Kiểm tra kết quả →</button>}
    <p>Thông dịch C++ rút gọn để ghi cạnh logic, không chạy firmware hay đo dòng điện qua LED.</p>
    <details><summary>Code dùng cho phép đo</summary><pre tabIndex={0}>{source}</pre></details>
  </div>
}

export function PhysicalChecklist({ issue, code, capture }: { issue: string; code: string; capture?: LessonCapture }) {
  const route = useProductRoute()
  return <div className="lab-observe">
    <p className="eyebrow">ĐỐI CHIẾU TRƯỚC KHI LẮP</p>
    <h2>Từ mô hình sang bàn thật</h2>
    <p>Đây là danh sách của mạch mẫu ESP32 DevKit V1 30 chân, không phải bản xuất các thay đổi của bạn.</p>
    <LessonDiagnostics wiring={issue} code={code} capture={capture} />
    {(issue || code) && <p className="lab-fault" role="status">Còn điểm cần sửa. Đừng cấp nguồn theo kết quả mô phỏng này.</p>}
    <ul>{esp32LedLesson.parts.map(part => <li key={part.id}>{part.name}</li>)}</ul>
    <h3>Rút nguồn trước khi đổi dây</h3>
    {esp32LedLesson.pinMap.map(pair => <p key={pair.from}><strong>{pair.from}</strong> → {pair.to}</p>)}
    <p>Đọc nhãn trên board thật, kiểm tra cực LED, điện trở nối tiếp và thanh nguồn có bị chia đoạn không. Một bản clone khác có thể đảo vị trí chân.</p>
    <p>Kiểm tra chân khai báo trong code là GPIO 23. Chỉ cấp nguồn sau khi đối chiếu xong. Kết quả mô phỏng không đảm bảo mạch thật an toàn.</p>
    <Link to={route('/tools/electronics-calculators')} target="_blank" rel="noreferrer">Mở bộ tính điện trở LED ở thẻ mới ↗</Link>
  </div>
}
