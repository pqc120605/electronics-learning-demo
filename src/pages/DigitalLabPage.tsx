import { TechnicalPanes } from '../components/TechnicalPanes'
import { useRef, useState, type ReactElement } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { digitalLabLessons, type DigitalLabId } from '../data/digitalLabLessons'
import { BcdLab, NandLab, TimerLab, WirelessLab } from '../components/learning/DigitalLabControls'
import { LcdLab, MatrixLab, OledLab } from '../components/learning/DigitalLabDisplays'
import { useProductRoute } from '../lib/useProductRoute'
import './DigitalLabPage.css'

function FirmwareLab() {
  const route = useProductRoute()
  return <Link className="button-primary" to={route('/tools/firmware-hex')}>Mở trình chạy HEX</Link>
}

const panels = {
  nand: NandLab, bcd: BcdLab, timer: TimerLab, lcd: LcdLab,
  oled: OledLab, matrix: MatrixLab, firmware: FirmwareLab, wireless: WirelessLab,
} satisfies Record<DigitalLabId, () => ReactElement>

export function DigitalLabPage() {
  const [params, setParams] = useSearchParams()
  const [pane, setPane] = useState('practice')
  const lessonIndex = Math.max(0, digitalLabLessons.findIndex(candidate => candidate.id === params.get('lab')))
  const lesson = digitalLabLessons[lessonIndex]
  const next = digitalLabLessons[lessonIndex + 1]
  const Panel = panels[lesson.id]
  const route = useProductRoute()
  const heading = useRef<HTMLHeadingElement>(null)
  function revealActivity() {
    setPane('practice')
    requestAnimationFrame(() => heading.current?.focus())
  }

  return <div className="digital-lab-page technical-workbench mm-fit tw-workspace tw-digital">
    <header className="tw-title">
      <h1>Phòng thực hành IC và giao tiếp số</h1><p>Mạch và giao tiếp ảo · không nối phần cứng</p>
      <Link to={route('/topics')}>Chủ đề học ↗</Link>
    </header>
    <div className="tw-tools">
      <label htmlFor="tw-digital-lesson">Chọn bài</label>
      <select id="tw-digital-lesson" value={lesson.id} onChange={event => {
        const next = new URLSearchParams(params)
        next.set('lab', event.currentTarget.value)
        setParams(next)
        setPane('practice')
      }}>{digitalLabLessons.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select>
    </div>
    <TechnicalPanes active={pane} onActive={setPane} panes={[
      { id: 'lessons', label: 'Bài thực hành', mobile: false, content:
      <nav className="digital-lab-menu" aria-label="Bài thực hành IC và giao tiếp số">
        {digitalLabLessons.map(item => <Link key={item.id} to={`?lab=${item.id}`} onClick={revealActivity} aria-current={item.id === lesson.id ? 'page' : undefined}>
          <strong>{item.name}</strong><small>{item.model}</small>
        </Link>)}
      </nav>
      },
      { id: 'practice', label: 'Thực hành', content: <section className="digital-lab-activity" aria-labelledby="digital-activity-title">
        <h2 id="digital-activity-title" tabIndex={-1} ref={heading}>{lesson.name}</h2>
        <Panel key={lesson.id} />
      </section> },
      { id: 'guide', label: 'Hướng dẫn & nguồn', content: <div className="tw-digital-guide">
        <h2 className="tw-guide-head">Cách thử</h2><p>{lesson.goal}</p>
        <details className="tw-note" open>
          <summary>Các bước thực hành</summary>
          <ol>{lesson.steps.map(step => <li key={step}>{step}</li>)}</ol>
        </details>
        <details className="tw-note digital-lab-scope">
          <summary>Phạm vi của model</summary>
          <p>{lesson.scope}</p>
          {'sources' in lesson && <ul>{lesson.sources.map(source => <li key={source.href}><a href={source.href} target="_blank" rel="noreferrer">{source.name} ↗</a></li>)}</ul>}
        </details>
        {next && <Link className="digital-lab-next" to={`?lab=${next.id}`} onClick={revealActivity}>Bài tiếp theo · {next.name} →</Link>}
      </div> },
    ]}/>
  </div>
}
