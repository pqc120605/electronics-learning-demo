import { TechnicalPanes } from '../components/TechnicalPanes'
import { useState } from 'react'
import './RobotSimulationLessonPage.css'

const steps = ['Quan sát hướng', 'Thử một lệnh', 'Gặp chướng ngại vật']

const progressKey = 'machmo-robot-lesson-steps-v1'
const firstMark = 0
const lastMark = 4
const middleMark = 2
const markX = (mark: number) => 22 + mark * 14

function readCompletedSteps(): string[] {
  try {
    const stored: unknown = JSON.parse(window.localStorage.getItem(progressKey) ?? '[]')
    return Array.isArray(stored) ? steps.filter(step => stored.includes(step)) : []
  } catch { return [] }
}

export function RobotSimulationLessonPage() {
  const [motion, setMotion] = useState('Đứng yên')
  const [mark, setMark] = useState(middleMark)
  const [obstacle, setObstacle] = useState(false)
  const [completed, setCompleted] = useState(readCompletedSteps)
  const [storageFailed, setStorageFailed] = useState(false)
  const move = (direction: string, step = 0) => {
    setObstacle(false)
    const next = Math.min(lastMark, Math.max(firstMark, mark + step))
    setMark(next)
    setMotion(step && next === mark ? 'Đã tới biên đường ảo' : direction)
  }
  const tryObstacle = () => {
    // A separate example starts at the middle mark; no sensor/physical control.
    setMark(middleMark)
    setObstacle(true)
    setMotion('Dừng trước chướng ngại vật')
  }
  const toggleStep = (step: string) => {
    const next = completed.includes(step) ? completed.filter(item => item !== step) : [...completed, step]
    setCompleted(next)
    try {
      window.localStorage.setItem(progressKey, JSON.stringify(next))
      setStorageFailed(false)
    } catch { setStorageFailed(true) }
  }

  return <div className="robot-lesson technical-workbench mm-fit tw-workspace tw-robot">
    <header className="tw-title">
      <h1 id="robot-lesson-title">Khám phá chuyển động của robot</h1><p>Minh họa khái niệm · không điều khiển robot thật</p>
    </header>
    <TechnicalPanes panes={[
      { id: 'field', label: 'Sân thử ảo', content:
    <section className="robot-simulator" aria-labelledby="robot-simulator-title">
      <div className="robot-simulator-heading"><div><p className="robot-lesson-eyebrow">SÂN THỬ ẢO</p><h2 id="robot-simulator-title">Thử lệnh trên đường ảo</h2></div><span className="robot-concept-badge">Mô phỏng khái niệm</span></div>
      <div className="robot-world" aria-label="Hoạt cảnh robot ảo">
        <div className="robot-track" aria-hidden="true">
          {Array.from({ length: lastMark + 1 }, (_, index) => <span key={index} data-current={index === mark} style={{ left: markX(index) + '%' }} />)}
        </div>
        <div className={`robot-avatar ${motion === 'Rẽ trái' ? 'turn-left' : motion === 'Rẽ phải' ? 'turn-right' : ''}`}
          data-mark={mark + 1} style={{ left: markX(mark) + '%' }} aria-hidden="true">🤖</div>
        {obstacle && <div className="robot-obstacle" aria-hidden="true">▧</div>}
        <span className="robot-world-label">{obstacle ? 'Vật cản ảo' : 'Đường đi ảo'}</span>
      </div>
      <p className="robot-status" role="status" aria-label="Trạng thái robot ảo">Trạng thái ảo: <strong>{motion}</strong> <small>· Mốc {mark + 1}/{lastMark + 1}</small></p>
      <div className="robot-controls" aria-label="Lệnh robot ảo">
        <button type="button" onClick={() => move('Đi thẳng', 1)}>Tiến</button>
        <button type="button" onClick={() => move('Lùi lại', -1)}>Lùi</button>
        <button type="button" onClick={() => move('Rẽ trái')}>Rẽ trái</button>
        <button type="button" onClick={() => move('Rẽ phải')}>Rẽ phải</button>
        <button type="button" onClick={() => move('Đứng yên')}>Dừng</button>
      </div>
      <button className="robot-obstacle-button" type="button" onClick={tryObstacle}>Thử tình huống chướng ngại vật</button>
    </section>

      },
      { id: 'lesson', label: 'Các bước & giới hạn', content: <>
    <section className="robot-lesson-steps" aria-labelledby="robot-steps-title">
      <p className="robot-lesson-eyebrow">LÀM THEO TỪNG BƯỚC</p><h2 id="robot-steps-title">Quan sát, thử và suy nghĩ</h2>
      <ol>{steps.map((step, index) => <li key={step}><div><strong>{index + 1}. {step}</strong><p>{index === 0 ? 'Nhấn Tiến hoặc Lùi để dịch một mốc.' : index === 1 ? 'Thử rẽ trái, rẽ phải rồi nhấn Dừng.' : 'Tình huống vật cản bắt đầu ở mốc giữa.'}</p></div><button type="button" aria-pressed={completed.includes(step)} onClick={() => toggleStep(step)} aria-label={completed.includes(step) ? `Đã hoàn thành: ${step}` : `Hoàn thành: ${step}`}>{completed.includes(step) ? 'Đã hoàn thành' : 'Hoàn thành'}</button></li>)}</ol>
      <p className="robot-completion">Đã tự đánh dấu {completed.length}/{steps.length} bước. {storageFailed ? 'Trình duyệt chỉ giữ tiến độ cho lần mở này.' : 'Tiến độ được lưu trên trình duyệt này.'}</p>
    </section>
      <details className="tw-note robot-lesson-limit"><summary>Giới hạn của sân thử</summary><p>Đây là các mốc và lệnh minh họa trong trình duyệt, không mô phỏng cảm biến, quỹ đạo động lực học hay điều khiển, đo đạc hoặc xác nhận robot thật.</p></details>
      </> },
    ]}/>
  </div>
}
