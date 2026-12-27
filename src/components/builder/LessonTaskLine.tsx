import { useState } from 'react'
import type { LessonTask } from '../../lib/lessonTask'

type Props = {
  task: LessonTask
  blocked: boolean
  showLabel?: string
  shown?: string
  onShow?: () => void
}

/** One line per step: what to do, a pointer on the circuit, and hints that open one at a time. */
export function LessonTaskLine({ task, blocked, showLabel = 'Chỉ cho tôi', shown, onShow }: Props) {
  const [open, setOpen] = useState(false)
  const [level, setLevel] = useState(1)
  return <section className="lesson-task" data-blocked={blocked || undefined} aria-label="Việc của bước này">
    <p aria-live="polite"><strong>{blocked ? 'Cần sửa' : task.title}:</strong> {shown ?? task.requirement}</p>
    {onShow && <button type="button" onClick={onShow}>{showLabel}</button>}
    <button type="button" aria-expanded={open} aria-controls="lesson-hints" onClick={() => setOpen(value => !value)}>Gợi ý</button>
    {open && <div id="lesson-hints" className="lesson-hints" onKeyDown={event => { if (event.key === 'Escape') setOpen(false) }}>
      <ol>{task.hints.slice(0, level).map((hint, index) => <li key={index}>{hint}</li>)}</ol>
      <div>
        {level < task.hints.length && <button type="button" onClick={() => setLevel(value => value + 1)}>{level === 2 ? 'Xem lời giải' : 'Gợi ý rõ hơn'}</button>}
        <button type="button" onClick={() => setOpen(false)}>Đóng</button>
      </div>
    </div>}
  </section>
}
