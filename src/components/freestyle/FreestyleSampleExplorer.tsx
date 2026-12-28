import { sampleWebSupport } from '../../lib/freestyle/runCapability'
import { useEffect, useId, useRef, useState } from 'react'
import { matchesCatalogSearch } from '../../lib/catalogSearch'
import { freestyleSamples, type FreestyleSampleId } from '../../lib/freestyle/freestyleSampleLibrary'
import type { SampleCompatibility } from '../../lib/freestyle/freestyleSampleCompatibility'
import { missingParts, ownablePartTypes, partName, readOwnedParts, saveOwnedParts } from '../../lib/freestyle/ownedParts'
import { getBrowserStorage } from '../../lib/workspaceStorage'
import './FreestyleSampleExplorer.css'

const categories = [...new Set(freestyleSamples.map(sample => sample.level))]

type Props = {
  boardName?: string
  selectedId: FreestyleSampleId
  support: SampleCompatibility
  onClose: () => void
  onSelect: (id: FreestyleSampleId) => void
}

export function FreestyleSampleExplorer({ boardName, selectedId, support, onClose, onSelect }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('')
  const [owned, setOwned] = useState(() => readOwnedParts(getBrowserStorage('localStorage')))
  const [ownedOnly, setOwnedOnly] = useState(false)
  const [saved, setSaved] = useState(true)
  function toggleOwned(type: string) {
    const next = new Set(owned)
    if (!next.delete(type)) next.add(type)
    setOwned(next)
    setSaved(saveOwnedParts(getBrowserStorage('localStorage'), next))
  }
  const matches = freestyleSamples.filter(sample => (
    (!ownedOnly || missingParts(sample.id, owned).length === 0)
    && (!category || sample.level === category)
    && matchesCatalogSearch(`${sample.title} ${sample.summary} ${sample.parts.join(' ')} ${sample.level}`, query)
  ))

  useEffect(() => {
    const element = dialog.current
    if (element && !element.open) element.showModal()
  }, [])

  return <dialog ref={dialog} className="freestyle-tools freestyle-sample-explorer" aria-labelledby={titleId} onClose={onClose}>
    <header className="freestyle-tools-head">
      <h2 id={titleId}>Khám phá mạch mẫu</h2>
      <button className="freestyle-button" type="button" onClick={() => dialog.current?.close()}>Đóng</button>
    </header>
    <div className="freestyle-tools-body">
      <div className="freestyle-sample-filters">
        <label>Tìm mạch mẫu
          <input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="DHT22, HC-SR04, PWM…" />
        </label>
        <label>Chủ đề
          <select value={category} onChange={event => setCategory(event.target.value)}>
            <option value="">Tất cả chủ đề</option>
            {categories.map(item => <option key={item}>{item}</option>)}
          </select>
        </label>
      </div>
      <details className="freestyle-owned-parts"><summary>Linh kiện tôi có · {owned.size}/{ownablePartTypes.length}</summary>
        <fieldset><legend>Đánh dấu loại linh kiện đang có. Danh sách chỉ lưu trên máy này.</legend>
          {ownablePartTypes.map(type => <label key={type}><input type="checkbox" checked={owned.has(type)} onChange={() => toggleOwned(type)} />{partName(type)}</label>)}
        </fieldset>
        <p>Trang chỉ so theo loại, không so mã, phiên bản hay trị số. Chưa có linh kiện thay thế nào được kiểm chứng để gợi ý.</p>
        {!saved && <p role="alert">Trình duyệt chưa lưu được danh sách này.</p>}
      </details>
      <label className="freestyle-owned-only"><input type="checkbox" checked={ownedOnly} disabled={!owned.size} onChange={event => setOwnedOnly(event.target.checked)} />Chỉ hiện mạch đủ linh kiện</label>
      <p role="status" className="freestyle-sample-count">{matches.length} mạch mẫu</p>
      {matches.length ? <ul className="freestyle-sample-results">
        {matches.map(sample => <li key={sample.id}>
          <h3>{sample.title}</h3>
          <p>{sample.summary}</p>
          {owned.size > 0 && <p>{missingParts(sample.id, owned).length ? `Còn thiếu: ${missingParts(sample.id, owned).map(partName).join(', ')}.` : 'Đủ loại linh kiện.'}</p>}
          <p><strong>Cách kiểm tra trên board được hỗ trợ</strong><br />{sample.observe}</p>
          {sample.id === selectedId && boardName && <div role="note">
            <strong>{boardName} · {sampleWebSupport(support)}{support.canOpen ? ` · 2D ${support.drawn2d}/${support.wires} · 3D ${support.drawn3d}/${support.wires} dây` : ''}</strong>
            <p>{support.reason ?? support.runReason ?? 'Chạy bằng mô hình giáo dục, không phải trên board thật.'}</p>
            {!support.canOpen && <p>Muốn thực hành mẫu này: mở bàn trống, chọn Arduino Uno R3, rồi chọn lại mẫu. Mạch đang mở không thay đổi khi đọc.</p>}
          </div>}
          <button type="button" className="freestyle-button" onClick={() => {
            onSelect(sample.id)
            dialog.current?.close()
          }}>Chọn mẫu <span className="sr-only">{sample.title}</span></button>
        </li>)}
      </ul> : <p>Không tìm thấy mạch. Thử từ khóa khác hoặc đổi chủ đề.</p>}
    </div>
  </dialog>
}
