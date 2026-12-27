import type { BoardFeature, BoardPin } from './board/boardSceneTypes'
import type { CircuitPart } from '../data/lessons'
import { boardFeatureDisplayName, boardFeatureUsefulText } from '../lib/boardInspectionPresentation'

type ComponentDetailsProps = {
  part: CircuitPart | BoardFeature | BoardPin
  /** The part belongs to a board being inspected, not to the lesson circuit. */
  referenceBoard?: boolean
}

export function ComponentDetails({ part, referenceBoard = false }: ComponentDetailsProps) {
  const onBoard = 'relatedLessonPartIds' in part || 'functions' in part
  const text = (value?: string) => onBoard ? boardFeatureUsefulText(value) : value
  const title = 'name' in part ? onBoard ? boardFeatureDisplayName(part) : part.name : part.label
  const plain = text(part.plainDescription), connection = text(part.connection), role = text(part.technicalRole), safety = text(part.safetyNote)
  return (
    <section className="component-details" aria-live="polite" aria-atomic="true">
      <div className="details-heading"><span className="details-marker" aria-hidden="true">i</span><div><p>{'functions' in part ? 'CHÂN ĐANG CHỌN' : referenceBoard ? 'TRÊN BOARD THAM CHIẾU' : 'LINH KIỆN ĐANG CHỌN'}</p><h3>{title}</h3></div></div>
      {plain && <p className="details-plain">{plain}</p>}
      {'functions' in part&&((part.inspectionOnly)||(part.catalog&&part.catalog.status!=='named'))&&<p role="note">Chỉ tra cứu: {part.catalog?.status==='nc'?'không kết nối ở phiên bản này':part.catalog?.status==='reserved'?'chân dành riêng':'chưa đủ bằng chứng gán tín hiệu'}. Chọn tên chân không xác nhận có thể nối dây hoặc chạy firmware.</p>}
      <dl className="details-list">
        {connection && <div><dt>{referenceBoard ? 'Kết nối' : 'Trong mạch này'}</dt><dd>{connection}</dd></div>}
        {role && <div><dt>Tên kỹ thuật</dt><dd>{role}</dd></div>}
        {'cadFootprint' in part && part.cadFootprint && <div><dt>Ký hiệu · trị số</dt><dd>{part.cadFootprint.reference} · {part.cadFootprint.value || 'chưa ghi'} · {part.cadFootprint.side === 'front' ? 'mặt trên' : 'mặt dưới'}</dd></div>}
      </dl>
      {'functions' in part && <div className="pin-functions"><span>CHỨC NĂNG CÓ THỂ DÙNG</span><div>{part.functions.map((item) => <small key={item}>{item}</small>)}</div></div>}
      {safety && <div className="safety-note"><span aria-hidden="true">!</span><p><strong>Lưu ý an toàn</strong>{safety}</p></div>}
    </section>
  )
}
