import { flushSync } from 'react-dom'
import { useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { appNavigationGroups, productFeatureRegistry } from '../data/productFeatureRegistry'
import { PRODUCT_ROUTES as R } from '../data/productRoutes'
import { motionModels } from '../data/motionSignalModels'
import { matchesCatalogSearch } from '../lib/catalogSearch'
import './BenchFocus.css'

const terms: Partial<Record<keyof typeof productFeatureRegistry, string>> = {
  tools: 'dụng cụ máy tính tools',
  calculators: 'điện trở LED ADC RC I2C chia áp',
  freestyle: 'breadboard nối dây sơ đồ tự do',
  sketch: 'Arduino C++ Pico ESP32 Serial',
  classroom: 'giáo viên dụng cụ chuẩn bị trạm CSV',
  projects: 'mở bản đã lưu JSON',
  boards: 'chân vi điều khiển pinout 2D 3D CAD',
  components: 'cảm biến động cơ điện trở',
  spice: 'ngspice đo analog',
}
type PartsGallery = typeof import('../data/partsGallery').partsGallery
const clean = (value: string) => value.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').trim()

/** A native modal keeps the active lesson mounted, including code and unsaved wire edits. */
export function LabNavigator({ app = false }: { app?: boolean }) {
  const { pathname } = useLocation()
  const panel = useRef<HTMLDialogElement>(null)
  const field = useRef<HTMLInputElement>(null)
  const [query, setQuery] = useState('')
  const [focused, setFocused] = useState(false)
  const [navExpanded, setNavExpanded] = useState(false)
  const [hints, setHints] = useState(false)
  // The gallery pulls in every board model, so it loads when the finder opens and never blocks app startup.
  const [gallery, setGallery] = useState<PartsGallery | 'loading' | 'failed'>('loading')
  const loadGallery = () => {
    if (typeof gallery !== 'string') return
    setGallery('loading')
    import('../data/partsGallery').then(module => setGallery(module.partsGallery), () => setGallery('failed'))
  }
  const assemblyDesk = app
  const onBench = [R.appLab, R.publicLab, R.appFreestyle, R.publicFreestyle].some(path => path === pathname)
  const groups = appNavigationGroups.map(group => {
    const links = group.features.map(id => {
      const feature = productFeatureRegistry[id]
      return { label: feature.appLabel, to: app ? feature.appRoute : feature.publicRoute, tags: terms[id] || '' }
    }) as Array<{ label: string; to: string; tags: string }>
    if (group.id === 'learn') links.push(
      { label: 'Nền tảng điện tử', to: app ? R.appBasics : R.publicBasics, tags: 'người mới mạch kín' },
      { label: 'Thử nối dây GND', to: (app ? R.appLesson : R.publicLesson) + '?board=esp32-devkit&exercise=ground&step=wiring', tags: 'đèn LED ESP32' },
      { label: 'Đo xung GPIO 23', to: (app ? R.appLesson : R.publicLesson) + '?board=esp32-devkit&step=measure', tags: 'đèn LED chu kỳ tần số' },
      { label: 'IC và giao tiếp số', to: app ? R.appDigitalLab : R.publicDigitalLab, tags: 'logic digital' },
    )
    if (group.id === 'library') links.unshift({ label: 'Mô hình & tín hiệu', to: (app ? R.appComponents : R.publicComponents) + '?lab=motion', tags: 'cơ khí liên kết tín hiệu servo' })
    if (group.id === 'projects') links.push({ label: 'Đèn cảnh báo', to: app ? R.appCapstone : R.publicCapstone, tags: 'mini-project' })
    return { ...group, links: links.filter(link => clean(query).split(/\s+/).every(word => clean(link.label + ' ' + link.tags).includes(word))) }
  }).filter(group => group.links.length)
  const catalogPath = app ? R.appComponents : R.publicComponents
  const models = query.trim() ? motionModels.filter(model => matchesCatalogSearch([
    model.id, model.title, model.domain, model.formula, ...model.parts, ...model.ports.flat(), ...model.controls.map(control => control.name),
  ].join(' '), query)) : []
  const components = query.trim() && typeof gallery !== 'string' ? gallery.filter(({ part, variant }) => matchesCatalogSearch([part.id, part.name, variant?.mpn, ...part.tags].join(' '), query)).slice(0, 8) : []
  const close = () => panel.current?.close()
  return <>
    {assemblyDesk && <button type="button" className="lab-desk-navigation lab-widen" aria-expanded={navExpanded}
      aria-label={navExpanded ? 'Ẩn điều hướng' : 'Hiện điều hướng'} title={navExpanded ? 'Ẩn điều hướng' : 'Hiện điều hướng'} onClick={() => {
      if (!navExpanded) setFocused(false)
      setNavExpanded(!navExpanded)
    }}><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M4 6h16M4 12h16M4 18h16" /></svg></button>}
    {app && (onBench || pathname === R.appLesson) && <button type="button" className="bench-guide-toggle"
      aria-label={hints ? 'Ẩn gợi ý' : 'Hiện gợi ý'} aria-expanded={hints} aria-controls="main-content"
      title={hints ? 'Thu gọn chú thích và hướng dẫn trên bàn' : 'Hiện chú thích và hướng dẫn trên bàn'}
      onClick={() => setHints(value => !value)}>
      <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
        <path d="M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1Zm0 0v14" />
      </svg>
    </button>}
    {onBench && <button type="button" className="lab-widen" aria-label="Tập trung vào bàn mạch" title={focused ? 'Thoát tập trung' : 'Tập trung vào bàn mạch'} aria-pressed={focused} onClick={() => { if (!focused) setNavExpanded(false); setFocused(!focused) }}>
      <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" /></svg>
    </button>}
    <button type="button" className="lab-find" aria-haspopup="dialog" aria-label="Tìm nhanh bài và công cụ" title="Tìm bài và công cụ" onClick={() => {
      setQuery('')
      loadGallery()
      panel.current?.showModal()
      field.current?.focus()
    }}>
      <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.4"><circle cx="10" cy="10" r="6.5" /><path d="M15 15l6 6" /></svg><span>Tìm nhanh</span>
    </button>
    <dialog className="lab-finder" ref={panel} aria-labelledby="lab-find-title" onKeyDown={event => {
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close() }
    }}>
      <div className="lab-finder-head">
        <h2 id="lab-find-title">Tìm bài và công cụ</h2>
        <button type="button" onClick={close}>Đóng</button>
        <input ref={field} type="search" aria-label="Tìm theo tên hoặc tác vụ" placeholder="VD: điện trở, GPIO, cơ khí…" value={query} onChange={event => setQuery(event.target.value)} />
      </div>
      <div className="lab-finder-body">
        {groups.map(group => <section key={group.id}>
          <h3>{group.label}</h3>
          {group.links.map(link => <Link key={link.to} to={link.to} onClick={close}>{link.label}<span aria-hidden="true">↗</span></Link>)}
        </section>)}
        {models.length > 0 && <section><h3>Mô hình và tín hiệu</h3>{models.map(model => <Link key={model.id} to={catalogPath + '?lab=motion&model=' + encodeURIComponent(model.id)} onClick={close}>{model.title}<span aria-hidden="true">↗</span></Link>)}</section>}
        {components.length > 0 && <section><h3>Linh kiện khớp</h3>{components.map(({ part }) => <Link key={part.id} to={catalogPath + '?component=' + encodeURIComponent(part.id)} onClick={close}>{part.name}<span aria-hidden="true">↗</span></Link>)}
          <Link to={catalogPath + '?q=' + encodeURIComponent(query.trim())} onClick={close}>Xem tất cả trong kho ↗</Link></section>}
        {query.trim() && gallery === 'loading' && <p role="status">Đang tìm trong kho linh kiện…</p>}
        {query.trim() && gallery === 'failed' && <p role="alert">Chưa tải được kho linh kiện nên kết quả có thể thiếu. Tải lại trang để thử lại.</p>}
        {!groups.length && !models.length && !components.length && typeof gallery !== 'string' && <p role="status">Không tìm thấy. Thử tên công cụ hoặc từ khóa khác.</p>}
      </div>
    </dialog>
  </>
}

export function LabJump({ title, items, current, onSelect }: { title: string; items: [string, string][]; current?: string; onSelect?: (id: string) => void }) {
  return <nav className="lab-jump" aria-label={title}>
    {items.map(([id, label]) => <a key={id} href={'#' + id} aria-current={current === id || undefined} onClick={onSelect && (() => flushSync(() => onSelect(id)))}>{label}</a>)}
  </nav>
}
