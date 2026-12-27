import { useState } from 'react'
import { Link } from 'react-router-dom'
import preview from '../assets/esp32-dev-kit-upright.png'
import { HeroLedCircuit } from './HeroLedCircuit'
import { useProductRoute } from '../lib/useProductRoute'
import { useBeginnerResume } from './learning/BeginnerResumeCard'
import { beginnerResumeUrl } from '../lib/beginnerRepair'
import { RecentProjectResume } from './learning/RecentProjectResume'
import { esp32LedLesson } from '../data/lessons'
import { getBoardModelEvidence } from '../data/boardModelSources'

const steps = [
  ['Xem board', 'Vị trí chân GPIO 23 và GND', '/boards?board=esp32-devkit&view=3d', 'M12 2 2 7v10l10 5 10-5V7ZM2 7l10 5 10-5M12 12v10'],
  ['Nối dây', 'Khép mạch còn thiếu một dây', '/learn/esp32-led?board=esp32-devkit&step=wiring&exercise=ground', 'M5 8v8a4 4 0 0 0 8 0V8a3 3 0 0 1 6 0v8M2 4h6v4H2zm14 12h6v4h-6z'],
  ['Sửa code', 'Ráp khối hoặc viết C++ cho LED ngoài', '/learn/esp32-led?board=esp32-devkit&step=code', 'm7 7-5 5 5 5m10-10 5 5-5 5M14 3l-4 18'],
  ['Đo tín hiệu', 'Đọc chu kỳ xung ở GPIO 23', '/learn/esp32-led?board=esp32-devkit&step=measure', 'M2 17h5V7h6v10h6V7h3'],
  ['Tìm lỗi', 'Kiểm tra chân, cực LED và nhịp', '/learn/esp32-led?board=esp32-devkit&step=check', 'M17 10a7 7 0 1 0-14 0 7 7 0 1 0 14 0Zm-2 5 6 6M10 7v3m0 3h.01'],
  ['Lắp ngoài đời', 'Đối chiếu linh kiện trước khi cấp nguồn', '/learn/esp32-led?board=esp32-devkit&step=physical', 'M5 5h14v17H5ZM9 3h6v5H9zm-1 11 3 3 5-5'],
] as const

export function LabJourneyLinks() {
  const route = useProductRoute()
  return <nav className="lab-sequence" aria-label="Thực hành LED với ESP32">
    <h2>Chọn thao tác <span>GPIO 23</span></h2>
    <ol>{steps.map(([title, desc, path, icon], index) => <li key={title}>
      <Link to={route(path)}>
        <span className="lab-index">0{index + 1}</span>
        <svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true"><path d={icon} /></svg>
        <span><strong>{title}</strong><small>{desc}</small></span>
        <span aria-hidden="true">↗</span>
      </Link>
    </li>)}</ol>
  </nav>
}

export function LabSpotlight({ onOpenBench }: { onOpenBench?: () => void }) {
  const [view, setView] = useState<'circuit' | 'board' | 'pins' | 'code'>('circuit')
  const [closed, setClosed] = useState(false)
  const [beat, setBeat] = useState(1000)
  const route = useProductRoute()
  const foundation = useBeginnerResume()
  const evidence = getBoardModelEvidence('esp32-devkit')
  const inApp = !onOpenBench
  return <>
    <section className="lab-landing" aria-label="Phòng thực hành điện tử">
      <div className="lab-instrument">
        <div className="lab-instrument-head"><span><i aria-hidden="true" /> MẠCH MỞ <b>/</b> {inApp ? 'BÀN HỌC' : 'PHÒNG THỰC HÀNH'}</span>
          <div role="group" aria-label="Xem trước bài ESP32">
            {(['circuit', 'board', 'pins', 'code'] as const).map((id, i) => <button key={id} type="button" aria-pressed={view === id} onClick={() => setView(id)}>{['Mạch', 'Board', 'Chân', 'Code'][i]}</button>)}
          </div>
        </div>
        <div className="lab-focus">
          <div className="lab-brief">
            <p className="lab-name">ESP32 DEVKIT V1</p>
            <h1 id={inApp ? 'app-home-title' : undefined}>Tự tay làm <br/><span>LED sáng.</span></h1>
            <p>Mạch này còn thiếu một dây. Nối lại, rồi đổi nhịp đèn. Không cần có sẵn board.</p>
            <div className={inApp ? 'app-home-actions' : 'hero-actions'}>
              {closed
                ? <Link className="button-primary" to={route(steps[3][2])}>Đo tín hiệu của LED <span aria-hidden="true">→</span></Link>
                : <button type="button" className="button-primary" onClick={() => { setClosed(true); setView('circuit') }}>Nối dây cuối để bật LED <span aria-hidden="true">→</span></button>}
              <Link className="lab-text-link" to={beginnerResumeUrl(route('/learn/basics'), foundation.session?.repairs)}>
                {foundation.session?.repairs?.active ? 'Tiếp tục sửa mạch' : foundation.session ? 'Tiếp tục thử nghiệm' : 'Học từ đầu'}
              </Link>
              {onOpenBench
                ? <a className="lab-text-link" href="#ban-lap-mach" onClick={onOpenBench}>Lắp tự do</a>
                : <Link className="lab-text-link" to={route('/build/freestyle')}>Lắp tự do</Link>}
            </div>
          </div>
          {view === 'circuit' ? <HeroLedCircuit closed={closed} beat={beat} onDisconnect={() => setClosed(false)} onBeat={setBeat} />
            : view === 'code'
            ? <div className="lab-display lab-display-code">
                <pre tabIndex={0} aria-label="Mã mẫu LED ngoài"><code>{esp32LedLesson.code}</code></pre>
                <Link to={route(steps[2][2])}>Sửa và chạy code mẫu ↗</Link>
              </div>
            : <div className="lab-display">
                <Link className="lab-image" to={route(view === 'board' ? steps[0][2] : '/boards?board=esp32-devkit&view=pins')}>
                  {view === 'board'
                    ? <img src={preview} alt="ESP32 DevKit V1 bản 30 chân, mở trình xem 3D" />
                    : <img className="lab-top" src="/board-reference/topview/esp32-devkit.png" alt="Mặt trên của ESP32, mở bảng chân" />}
                </Link>
                <Link className="lab-image-link" to={route(view === 'board' ? steps[0][2] : '/boards?board=esp32-devkit&view=pins')}>{view === 'board' ? 'Khám phá 3D' : 'Tra sơ đồ chân'} ↗</Link>
              </div>}
        </div>
        <div className="lab-caption">
          <span>30 chân <b>/</b> Logic 3,3 V <b>/</b> LED ngoài</span>
          {evidence && <a href={evidence.sourceUrl} target="_blank" rel="noreferrer">Mẫu tham chiếu · Brij Modi ↗</a>}
        </div>
      </div>
      <LabJourneyLinks />
    </section>
    <div className="lab-shortcuts">
      <Link to={route('/components?lab=motion')}><span aria-hidden="true">∿</span> Mô hình &amp; tín hiệu</Link>
      <Link to={route('/topics')}>Lộ trình học ↗</Link>
      <Link to={route('/components')}>Kho linh kiện ↗</Link>
      <Link to="/app/classroom-kits">Lớp học &amp; bộ kit ↗</Link>
      <small>Học miễn phí · Không cần đăng nhập</small>
    </div>
    <RecentProjectResume />
  </>
}
