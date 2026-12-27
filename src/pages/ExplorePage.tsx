import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { LabSpotlight } from '../components/LabSpotlight'
import { BeginnerResumeCard } from '../components/learning/BeginnerResumeCard'
import { Link } from 'react-router-dom'

const FreestyleBench = lazy(() => import('../components/freestyle/FreestyleBench').then(module => ({ default: module.FreestyleBench })))

/** 2026-11-15: ba luồng chính, mỗi luồng tối đa ba bước. */
const startFlows = [
  { kicker: 'Người mới', title: 'Học bài đầu tiên', to: '/learn/basics', action: 'Thử mạch kín', steps: ['Dự đoán LED sáng hay tắt', 'Nối đường về nguồn', 'Quan sát và giải thích'] },
  { kicker: 'Tự làm', title: 'Lắp mạch tự do', to: '/build/freestyle', action: 'Mở bàn lắp mạch', steps: ['Chọn board', 'Thêm linh kiện, nối dây', 'Viết code và bấm Chạy'] },
  { kicker: 'Tra cứu', title: 'Tìm linh kiện, board', to: '/components', action: 'Mở thư viện', steps: ['Tìm theo tên hoặc chức năng', 'Xem chân và lưu ý an toàn', 'Bấm “Lắp thử trên bàn tự do”'] },
] as const

export function ExplorePage() {
  const bench = useRef<HTMLElement>(null)
  const [benchReady, setBenchReady] = useState(() => window.location.hash === '#ban-lap-mach')
  useEffect(() => {
    if (benchReady || !bench.current) return
    if (!('IntersectionObserver' in window)) { setBenchReady(true); return }
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.intersectionRatio >= 0.4)) setBenchReady(true)
    }, { threshold: 0.4 })
    observer.observe(bench.current)
    return () => observer.disconnect()
  }, [benchReady])
  return <>
    <LabSpotlight onOpenBench={() => setBenchReady(true)} />
    <BeginnerResumeCard />
    <section id="ban-lap-mach" ref={bench} className="home-freestyle" aria-label="Bàn lắp mạch tự do" tabIndex={-1}>
      {benchReady ? <Suspense fallback={<div className="home-freestyle-placeholder"><p role="status">Đang mở bàn lắp mạch…</p></div>}>
        <FreestyleBench />
      </Suspense> : <div className="home-freestyle-placeholder"><button type="button" className="button-secondary" onClick={() => setBenchReady(true)}>Mở bàn tự do tại đây</button></div>}
    </section>
    <section className="home-start" id="bat-dau" aria-labelledby="home-start-title">
      <div className="home-section-heading"><p className="eyebrow">BA CÁCH BẮT ĐẦU</p><h2 id="home-start-title">Chọn một đường, mỗi đường ba bước</h2><p>Không chắc bắt đầu từ đâu? Chọn “Học bài đầu tiên”.</p></div>
      <ul className="home-start-grid">
        {startFlows.map(flow => <li key={flow.to}><Link className="home-flow-card" to={flow.to}>
          <span className="home-flow-kicker">{flow.kicker}</span>
          <strong>{flow.title}</strong>
          <ol>{flow.steps.map(step => <li key={step}>{step}</li>)}</ol>
          <span className="home-flow-action">{flow.action} <span aria-hidden="true">↗</span></span>
        </Link></li>)}
      </ul>
    </section>
    <p className="home-ask">Có câu hỏi về mạch hay code? <Link to="/community">Hỏi cộng đồng</Link> · <Link to="/projects">Xem dự án</Link></p>
  </>
}
