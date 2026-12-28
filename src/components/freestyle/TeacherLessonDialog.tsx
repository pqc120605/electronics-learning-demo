import { useEffect, useRef, useState, type FormEvent } from 'react'
import { reviewTeacherLesson, serializeTeacherLesson, teacherLessonLimits as limits, type BenchExercise } from '../../lib/freestyle/benchExercises'
import type { LessonCheck } from '../../lib/freestyle/benchGrader'
import type { FreestyleWorkspace } from '../../lib/freestyle/freestyleCircuit'
import { downloadBlob } from '../../lib/communityAttachments'

/** Turns the circuit on the bench into a lesson file. Nothing is uploaded and no account is needed. */
export function TeacherLessonDialog({ workspace, onClose, onPreview }: { workspace: FreestyleWorkspace; onClose: () => void; onPreview: (lesson: BenchExercise) => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [title, setTitle] = useState(''), [goal, setGoal] = useState(''), [background, setBackground] = useState(''), [hints, setHints] = useState(''), [explanation, setExplanation] = useState('')
  const [wiring, setWiring] = useState(true), [behaviour, setBehaviour] = useState<'none' | 'blink' | 'on' | 'button' | 'button-off' | 'pot'>('none')
  const [period, setPeriod] = useState(1000), [tolerance, setTolerance] = useState(10)
  const [current, setCurrent] = useState(false), [minMa, setMinMa] = useState(3), [maxMa, setMaxMa] = useState(15), [volts, setVolts] = useState(2)
  const [serial, setSerial] = useState('')
  const [message, setMessage] = useState<{ error: boolean; text: string }>()
  useEffect(() => { if (dialog.current && !dialog.current.open) dialog.current.showModal() }, [])
  const ready = Boolean(workspace.boardId && workspace.doc.parts.length)

  function build(): BenchExercise {
    const checks: LessonCheck[] = []
    if (behaviour === 'blink') checks.push({ kind: 'led-blinks', minPeriodMs: Math.round(period * (1 - tolerance / 100)), maxPeriodMs: Math.round(period * (1 + tolerance / 100)) })
    if (behaviour === 'on') checks.push({ kind: 'led-steady', on: true })
    if (behaviour === 'button' || behaviour === 'button-off') checks.push({ kind: 'led-follows-button', pressed: behaviour === 'button' ? 'on' : 'off' })
    if (behaviour === 'pot') checks.push({ kind: 'led-follows-pot' })
    if (current) checks.push({ kind: 'led-current', minMa, maxMa, forwardVolts: volts })
    if (serial.trim()) checks.push({ kind: 'serial-contains', text: serial.trim() })
    if (wiring) checks.push({ kind: 'no-wiring-errors' })
    if (!title.trim() || !goal.trim()) throw new Error('Điền tên bài và nhiệm vụ.')
    if (!checks.length) throw new Error('Chọn ít nhất một điều kiện chấm.')
    if (current && minMa > maxMa) throw new Error('Dòng nhỏ nhất phải không lớn hơn dòng lớn nhất.')
    return { id: 'teacher', kind: 'teacher', title: title.trim(), goal: goal.trim(), background: background.trim(), explanation: explanation.trim(),
      hints: hints.split('\n').map(line => line.trim()).filter(Boolean).slice(0, limits.hints), checks, start: { workspace } }
  }
  function act(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const action = (event.nativeEvent as SubmitEvent).submitter?.getAttribute('value')
    try {
      const lesson = build(), review = reviewTeacherLesson(lesson)
      if (action === 'preview') { dialog.current?.close(); onPreview(lesson); return }
      const raw = serializeTeacherLesson(lesson)
      downloadBlob(new Blob([raw], { type: 'application/json' }), 'mach-mo-bai-thuc-hanh.json')
      setMessage({ error: false, text: review.grade.status === 'pass' ? 'Đã tải tệp. Lưu ý: mạch ban đầu đã đạt mọi điều kiện, học sinh không cần sửa gì.'
        : review.grade.status === 'insufficient' ? `Đã tải tệp. Lưu ý: mạch ban đầu chưa đủ căn cứ để chấm. ${review.grade.note ?? review.grade.results.find(item => item.passed === undefined)?.observed ?? ''}` : 'Đã tải tệp. Gửi tệp này cho học sinh.' })
    } catch (reason) { setMessage({ error: true, text: reason instanceof Error ? reason.message : 'Chưa tạo được bài.' }) }
  }
  const amount = (label: string, value: number, set: (value: number) => void, min: number, max: number, step = 1) => <label>{label}<input type="number" required min={min} max={max} step={step} value={value} onChange={event => set(Number(event.target.value))} /></label>
  return <dialog ref={dialog} className="freestyle-tools lesson-maker" aria-labelledby="lesson-maker-title" onClose={onClose}>
    <header className="freestyle-tools-head"><h2 id="lesson-maker-title">Tạo bài từ mạch này</h2><button type="button" className="freestyle-button" onClick={() => dialog.current?.close()}>Đóng</button></header>
    <div className="freestyle-tools-body">
      <p>Học sinh bắt đầu từ đúng mạch và code đang mở. Muốn ra bài tìm lỗi, hãy làm hỏng mạch trước rồi mở lại bảng này.</p>
      {!ready ? <p role="alert">Chọn board và lắp mạch trước khi tạo bài.</p> : <form onSubmit={act}>
        <label>Tên bài<input type="text" required maxLength={limits.title} value={title} onChange={event => setTitle(event.target.value)} /></label>
        <label>Nhiệm vụ<textarea required rows={2} maxLength={limits.goal} value={goal} onChange={event => setGoal(event.target.value)} /></label>
        <label>Kiến thức nền (không bắt buộc)<textarea rows={2} maxLength={limits.background} value={background} onChange={event => setBackground(event.target.value)} /></label>
        <fieldset><legend>Điều kiện chấm</legend>
          <label>LED phải<select value={behaviour} onChange={event => setBehaviour(event.target.value as typeof behaviour)}>
            <option value="none">Không chấm LED</option><option value="blink">nháy đều</option><option value="on">sáng liên tục</option><option value="button">sáng khi nhấn nút</option><option value="button-off">tắt khi nhấn nút</option><option value="pot">sáng dần theo biến trở</option>
          </select></label>
          {behaviour === 'blink' && <>{amount('Chu kỳ (ms)', period, setPeriod, 50, 10_000)}{amount('Sai lệch cho phép (%)', tolerance, setTolerance, 1, 50)}</>}
          <label><input type="checkbox" checked={current} onChange={event => setCurrent(event.target.checked)} />Dòng LED ước tính nằm trong khoảng</label>
          {current && <>{amount('Từ (mA)', minMa, setMinMa, 0, 100, 0.5)}{amount('Đến (mA)', maxMa, setMaxMa, 0, 100, 0.5)}{amount('Điện áp rơi trên LED (V)', volts, setVolts, 0.5, 5, 0.1)}</>}
          <label>Serial phải in ra<input type="text" maxLength={80} value={serial} onChange={event => setSerial(event.target.value)} /></label>
          <label><input type="checkbox" checked={wiring} onChange={event => setWiring(event.target.checked)} />Không còn lỗi nối dây</label>
        </fieldset>
        <label>Gợi ý, mỗi dòng một gợi ý, tối đa {limits.hints}<textarea rows={3} maxLength={limits.hint * limits.hints} value={hints} onChange={event => setHints(event.target.value)} /></label>
        <label>Giải thích, chỉ hiện sau khi đạt<textarea rows={2} maxLength={limits.explanation} value={explanation} onChange={event => setExplanation(event.target.value)} /></label>
        <p>Tệp chứa điều kiện chấm và phần giải thích. Học sinh mở tệp bằng trình soạn văn bản sẽ đọc được, nên đừng dùng làm bài kiểm tra lấy điểm.</p>
        {message && <p role={message.error ? 'alert' : 'status'}>{message.text}</p>}
        <div className="exercise-actions"><button type="submit" value="preview" className="freestyle-button">Xem như học sinh</button><button type="submit" value="export" className="freestyle-button">Tải tệp bài học</button></div>
      </form>}
    </div>
  </dialog>
}
