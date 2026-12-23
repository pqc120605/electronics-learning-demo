import {hasR8Contacts} from '../../lib/arduinoFlatContactsR8'
import {hasR11Contacts,unoR11,r11SourceNote} from '../../lib/unoAnnularContactsR11'
import {arduinoR11ContactReview} from '../../lib/freestyle/arduinoR11Upgrade'
import type {FreestyleWorkspace} from '../../lib/freestyle/freestyleCircuit'
export function ArduinoR11Review({workspace,readOnly,reviewed,onReviewed,onBegin,onCancel,onAdopt,onDownload}:{workspace:FreestyleWorkspace;readOnly:boolean;reviewed:boolean;onReviewed:(value:boolean)=>void;onBegin:()=>void;onCancel:()=>void;onAdopt:()=>void;onDownload:()=>void}){
 if(workspace.boardId!==unoR11.boardId)return null
 const profile=workspace.doc.parts.find(p=>p.type==='board')?.boardProfile,present=hasR11Contacts(profile),parent=hasR8Contacts(profile)&&workspace.arduinoR8Upgrade?.state!=='review',review=workspace.arduinoR11Upgrade?.state==='review'
 return <section className="freestyle-mapping-review freestyle-contact-summary" aria-label="Tiếp điểm Uno R11">
  <div className="freestyle-contact-state">
  <h3>{review?'Rà soát bản sao R11':present?'R11 · 12 tiếp điểm theo vành đồng':'Bộ chân cũ · chưa thêm tiếp điểm R11'}</h3>
  <p>{review ? 'Chỉ rà soát bản sao · chưa lưu hoặc chạy.' : !present && !parent ? 'Cần rà soát và chấp nhận R8 trước; không tự đổi chân.' : 'Vành đồng thụ động · không thêm GPIO, USB, clock hay nguồn; chưa xác minh tiếp cận board thật.'}</p>
  </div>
  {!present&&parent&&!readOnly&&<button className="freestyle-button" onClick={onBegin}>Tạo bản sao R11 để rà soát 12 tiếp điểm</button>}
  {workspace.arduinoR11Upgrade&&<button className="freestyle-button" onClick={onDownload}>Tải dữ liệu gốc R11</button>}
  <details className="freestyle-contact-details" open={review || undefined}>
   <summary>Chi tiết R11</summary>
   <div className="freestyle-contact-detail-body">
    <p>{r11SourceNote}</p>
    {!present&&!parent&&<p>Trước tiên rà soát và chấp nhận bộ tiếp điểm R8. R11 không tự thêm R8 vào bản nháp cũ.</p>}
    {workspace.arduinoR11Upgrade&&<details open={review}><summary>12 tiếp điểm: tâm chuẩn, alias và net trước / sau</summary><div className="freestyle-mapping-table"><table><thead><tr><th>Chân chuẩn / alias</th><th>Net / tọa độ mm</th><th>Net trước</th><th>Net bản sao</th></tr></thead><tbody>{arduinoR11ContactReview(workspace).map(c=><tr key={c.id}><th>{c.canonicalReference}.{c.canonicalPad} · {c.aliases.map(a=>a.reference).join(' / ')}</th><td>{c.sourceNet} · mặt dưới · {c.anchorMm.join(', ')}{c.aliases.some(a=>a.deltaToCanonicalXzMm.some(v=>v!==0))&&<p>Annotation nguồn lệch tâm chân; chỉ là tên tham chiếu, không tạo tiếp điểm thứ hai.</p>}</td><td>{c.beforeNet}</td><td>{c.afterNet}</td></tr>)}</tbody></table></div></details>}
  {review&&!readOnly&&<><p>Bản sao chưa tự lưu/chạy. Giữ dữ liệu gốc và tải bản nháp để khôi phục; localStorage có thể bị trình duyệt xóa.</p><label><input type="checkbox" checked={reviewed} onChange={e=>onReviewed(e.target.checked)}/> Tôi đã rà soát 12 tiếp điểm R11, alias, net và giới hạn mô phỏng.</label><button className="freestyle-button" onClick={onCancel}>Hủy bản sao R11</button><button className="freestyle-button" disabled={!reviewed} onClick={onAdopt}>Chấp nhận và lưu bản sao R11</button></>}
   </div>
  </details>
 </section>
}
