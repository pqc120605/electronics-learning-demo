import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { toAppRoute } from '../../data/productRoutes'
import { findGuideAnswers, getContextAdvice, guideRoute, type GuideSearchResult } from '../../lib/guideKnowledge'
import { guideSourceKind } from '../../lib/guideSearch'
import { BEGINNER_GUIDE_TARGET_IDS, type BeginnerGuideActionId } from '../../lib/beginnerGuide'
import { requestTour } from '../onboarding/Onboarding'
import { tourIdForPath } from '../onboarding/tours'
import { useGuideSnapshot } from './GuideContext'
import { MascotAvatar } from './MascotAvatar'
import type { MascotMood } from './MascotScene'
import { GuideAiChat } from './GuideAiChat'

type Props = {
  pathname: string
  initialQuestion?: string
  questionRevision: number
  visible: boolean
  motion: boolean
  reduced: boolean
  onMotion: (value: boolean) => void
  onClose: () => void
  onNavigate: (target: HTMLElement) => void
  onHide: () => void
  onStartTour: () => void
}
/** The Hỏi đáp tab always uses the curated provider. AI has its own explicit send action. */
export const GUIDE_ANSWER_PROVIDER = { id: 'curated-local', external: false } as const

export default function GuidePanel({ pathname, initialQuestion = '', questionRevision, visible, motion, reduced, onMotion, onClose, onNavigate, onHide, onStartTour }: Props) {
  const snapshot = useGuideSnapshot()
  const heading = useId()
  const description = useId()
  const root = useRef<HTMLElement>(null)
  const answer = useRef<HTMLDivElement>(null)
  const [tab, setTab] = useState<'guide' | 'ask' | 'context' | 'ai'>(initialQuestion ? 'ask' : 'guide')
  const [question, setQuestion] = useState(initialQuestion)
  const [result, setResult] = useState<GuideSearchResult | null>(null)
  const [aiVisited, setAiVisited] = useState(false)
  const [mood, setMood] = useState<MascotMood>('greeting')
  const [understood, setUnderstood] = useState(false)
  const snapshotKey = JSON.stringify(snapshot ?? null)
  const [answerContext, setAnswerContext] = useState(snapshotKey)
  const route = guideRoute(pathname)
  const tour = tourIdForPath(pathname)
  const link = (href: string) => pathname.startsWith('/app') ? toAppRoute(href) : href

  function sourceLink(href: string, label: string) {
    const kind = guideSourceKind(href)
    return kind === 'external' || kind === 'document'
      ? <a key={href} href={href} target="_blank" rel="noopener noreferrer">{label} ↗</a>
      : kind === 'route' ? <Link key={href} to={link(href)} onClick={onClose}>{label}</Link> : null
  }
  useEffect(() => { if (visible) root.current?.focus({ preventScroll: true }) }, [visible])
  useEffect(() => {
    if (initialQuestion) {
      setQuestion(initialQuestion)
      setResult(null)
      setTab('ask')
    }
  }, [initialQuestion, questionRevision])
  useEffect(() => {
    if (visible && tab === 'ask' && result) answer.current?.scrollIntoView({ block: 'start', inline: 'nearest' })
  }, [result, tab, visible])

  function answerQuestion(text: string) {
    const next = findGuideAnswers(text, snapshot)
    setAnswerContext(snapshotKey)
    setResult(next)
    setMood(next.kind === 'matches' ? 'point' : 'thinking')
    setUnderstood(false)
  }
  function ask(event?: FormEvent) {
    event?.preventDefault()
    answerQuestion(question)
  }
  function changeTab(next: typeof tab) {
    if (next === 'ai') setAiVisited(true)
    setTab(next)
    setMood(next === 'context' && snapshot?.issues?.length ? 'attention' : next === 'ask' ? 'thinking' : 'point')
  }
  function navigateAction(id: BeginnerGuideActionId) {
    if (!Object.hasOwn(BEGINNER_GUIDE_TARGET_IDS, id)) return
    const target = document.getElementById(BEGINNER_GUIDE_TARGET_IDS[id])
    if (!(target instanceof HTMLElement) || !target.closest('.beginner-page') || !target.getClientRects().length) return
    target.scrollIntoView({ block: 'center', behavior: 'auto' })
    onNavigate(target)
  }
  const suggestions = snapshot?.beginner
    ? ['Tôi nên làm gì tiếp?', 'Giải thích kết quả hiện tại', 'LED cần điện trở', 'INPUT_PULLUP']
    : snapshot?.owner === 'freestyle'
    ? ['Tại sao LED không sáng?', 'Sửa đường đi của dây bằng cách nào?', 'Cách đổi trị số điện trở?', 'Xem dạng sóng ngay khi chạy board']
    : ['LED cần điện trở', 'Arduino Uno R3 ADC', 'TB6612FNG dùng để làm gì', 'I2C pull-up', 'Lưu bản nháp']

  return <aside
    ref={root} className="guide-dialog" role="dialog" aria-modal="false" aria-labelledby={heading}
    aria-describedby={description} tabIndex={-1}
    onKeyDown={event => {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        onClose()
      }
    }}
  >
    <header className="guide-header">
      <div><h2 id={heading}>Mở — bạn đồng hành học điện tử</h2><p id={description}>Hướng dẫn, tra cứu và hỏi AI</p></div>
      <button type="button" className="guide-close" aria-label="Thu gọn Mở" onClick={onClose}>×</button>
    </header>
    {visible && <MascotAvatar mood={mood} motion={motion} />}
    <div className="guide-tabs" role="group" aria-label="Nội dung trợ giúp">
      <button type="button" aria-pressed={tab === 'guide'} onClick={() => changeTab('guide')}>Hướng dẫn</button>
      <button type="button" aria-pressed={tab === 'ask'} onClick={() => changeTab('ask')}>Hỏi đáp</button>
      <button type="button" aria-pressed={tab === 'context'} onClick={() => changeTab('context')}>Đang làm</button>
      <button type="button" aria-pressed={tab === 'ai'} onClick={() => changeTab('ai')}>Hỏi AI</button>
    </div>
    <div className="guide-body">
      {tab === 'guide' && <section aria-label="Hướng dẫn trang hiện tại">
        <h3>{route.title}</h3><p>Mình là Mở. Cùng làm từng bước nhé!</p>
        <ol className="guide-steps">{route.steps.map(step => <li key={step}>{step}</li>)}</ol>
        {tour && <button type="button" className="guide-primary" onClick={() => { onStartTour(); requestTour(tour) }}>Xem từng bước trên trang</button>}
        <Link className="guide-text-link" to={link(route.href)} onClick={onClose}>Mở khu vực thực hành</Link>
        <div className="guide-try">
          <strong>Đang băn khoăn?</strong>
          <p>Thử hỏi “Vì sao LED cần điện trở?” hoặc xem mục Đang làm để đọc trạng thái ứng dụng.</p>
          <button type="button" onClick={() => changeTab('ask')}>Hỏi Mở một câu</button>
        </div>
      </section>}
      {tab === 'ask' && <section aria-label="Hỏi kiến thức điện tử">
        <form className="guide-question" onSubmit={ask}>
          <label htmlFor={`${heading}-question`}>Câu hỏi của bạn</label>
          <textarea
            id={`${heading}-question`} value={question} maxLength={400} rows={2}
            placeholder="Ví dụ: Tại sao LED không sáng khi chạy?"
            onChange={event => { setQuestion(event.target.value); setResult(null) }}
          />
          <button type="submit" className="guide-primary" disabled={!question.trim()}>Tìm câu trả lời</button>
        </form>
        {!result && <div className="guide-suggestions">
          <p>Bạn có thể hỏi về:</p>
          {suggestions.map(text => <button type="button" key={text} onClick={() => { setQuestion(text); answerQuestion(text) }}>{text}</button>)}
        </div>}
        <div ref={answer} className="guide-results" aria-live="polite" aria-atomic="false">
          {result && answerContext !== snapshotKey && <p className="guide-retrieval-note">Kết quả tra cứu trước khi ngữ cảnh thay đổi. Tìm lại để dùng mạch hiện tại.</p>}
          {result?.kind === 'unknown' && <><p className="guide-unknown">{result.message}</p><nav className="guide-sources" aria-label="Tiếp tục tìm hiểu">{result.sources?.map(item => sourceLink(item.href, item.label))}</nav></>}
          {result?.kind === 'matches' && <>
            <p className="guide-retrieval-note">Tra cứu từ nội dung và hướng dẫn của Mạch Mở.</p>
            {result.articles.map(article => <article key={article.id}>
              <h3>{article.title}</h3>
              {article.paragraphs.map(text => <p key={text}>{text}</p>)}
              <nav className="guide-sources" aria-label={`Nguồn cho ${article.title}`}>
                {sourceLink(article.source.href, article.source.label)}
                {article.sources?.map(item => sourceLink(item.href, item.label))}
              </nav>
            </article>)}
            <button type="button" className="guide-understood" onClick={() => { setUnderstood(true); setMood('celebrate') }}>
              {understood ? 'Cùng thử lại trong mạch nhé!' : 'Mình đã hiểu'}
            </button>
          </>}
        </div>
      </section>}
      {tab === 'context' && <section className="guide-context" aria-label="Ngữ cảnh đang làm">
        <h3>Cùng xem bạn đang làm gì</h3>
        {getContextAdvice(snapshot).map(text => <p key={text}>{text}</p>)}
        {snapshot?.beginner?.observation && <p className="guide-context-limit">
          Nguồn kết quả: {snapshot.beginner.observation.evidenceKind === 'topology-check' ? 'kiểm tra kết nối khái niệm' : 'trace subset của mô hình bài học'}.
          {' '}Không phải phép đo kit thật hay thực thi firmware.
        </p>}
        {snapshot?.beginner?.openedHints.map(hint => <p key={hint}>{hint}</p>)}
        {snapshot?.actions?.filter(action => Object.hasOwn(BEGINNER_GUIDE_TARGET_IDS, action.id)).map(action =>
          <button type="button" key={action.id} onClick={() => navigateAction(action.id)}>{action.label}</button>,
        )}
        {snapshot?.issues?.length
          ? <p className="guide-context-limit">Đây là thông báo hiện tại của ứng dụng, chưa phải kết luận về mạch thật. Sửa từng vấn đề rồi quan sát lại.</p>
          : null}
        <p className="guide-context-limit">Mở đọc board, linh kiện, một phần các đường nối và trạng thái mô phỏng được trang chia sẻ. Mở không tự chạy code hay sửa mạch.</p>
        <button type="button" onClick={() => changeTab('ask')}>Hỏi thêm về khái niệm</button>
      </section>}
      {aiVisited && <div hidden={tab !== 'ai'}><GuideAiChat snapshot={snapshot} sourceLink={sourceLink} onLocal={text => {
        setQuestion(text)
        if (text.trim()) answerQuestion(text)
        changeTab('ask')
      }} /></div>}
    </div>
    <footer className="guide-footer">
      <label><input type="checkbox" checked={motion} disabled={reduced} onChange={event => onMotion(event.target.checked)} />Chuyển động mascot</label>
      <button type="button" onClick={onHide}>Ẩn nút Mở</button>
      {reduced && <small>Đang theo cài đặt giảm chuyển động của thiết bị.</small>}
    </footer>
  </aside>
}
