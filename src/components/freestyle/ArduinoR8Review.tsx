import {hasR8Contacts,r8Target,r8SourceNote} from '../../lib/arduinoFlatContactsR8'
import {arduinoR8ContactReview} from '../../lib/freestyle/arduinoR8Upgrade'
import type {FreestyleWorkspace} from '../../lib/freestyle/freestyleCircuit'
export function ArduinoR8Review({workspace,readOnly,reviewed,onReviewed,onBegin,onCancel,onAdopt,onDownload}:{workspace:FreestyleWorkspace;readOnly:boolean;reviewed:boolean;onReviewed:(value:boolean)=>void;onBegin:()=>void;onCancel:()=>void;onAdopt:()=>void;onDownload:()=>void}){
 const target=r8Target(workspace.boardId)
 if(!target)return null
 const present=hasR8Contacts(workspace.doc.parts.find(p=>p.type==='board')?.boardProfile),review=workspace.arduinoR8Upgrade?.state==='review'
 return <section className="freestyle-mapping-review freestyle-contact-summary" aria-label="Tiếp điểm Arduino R8">
  <div className="freestyle-contact-state">
  <h3>{review?'Rà soát bản sao R8':present?`R8 · ${target.contacts.length} tiếp điểm hàn/test`:'Bộ chân cũ · chưa thêm tiếp điểm R8'}</h3>
  <p>{review ? 'Chỉ rà soát bản sao · chưa lưu hoặc chạy.' : 'Hàn/test thụ động · không phải GPIO, chân cắm hay nguồn; chưa đo board thật.'}</p>
  </div>
  {!present&&!readOnly&&<button className="freestyle-button" onClick={onBegin}>Tạo bản sao R8 để rà soát {target.contacts.length} tiếp điểm</button>}
  {workspace.arduinoR8Upgrade&&<button className="freestyle-button" onClick={onDownload}>Tải dữ liệu gốc R8</button>}
  <details className="freestyle-contact-details" open={review || undefined}>
   <summary>Chi tiết R8</summary>
   <div className="freestyle-contact-detail-body">
    <p>{r8SourceNote} {present?'Bộ chân header và cấu hình breadboard vẫn giữ nguyên.':'Bản nháp này giữ bộ chân cũ; không tự thêm chân hoặc nối các net mới.'}</p>
    {workspace.arduinoR8Upgrade&&<details open={review}><summary>{target.contacts.length} tiếp điểm: nguồn và net trước / sau</summary><div className="freestyle-mapping-table"><table><thead><tr><th>Tiếp điểm</th><th>Net / mặt / tọa độ mm</th><th>Net trước</th><th>Net bản sao</th></tr></thead><tbody>{arduinoR8ContactReview(workspace).map(c=><tr key={c.id}><th>{c.sourceReference}</th><td>{c.sourceNet} · {c.side==='back'?'mặt dưới':'mặt trên'} · {c.anchorMm.join(', ')}</td><td>{c.beforeNet}</td><td>{c.afterNet}</td></tr>)}</tbody></table></div></details>}
  {review&&!readOnly&&<><p>Chỉ sửa bản sao trong phiên; chưa tự lưu hay chạy. Tải bản nháp để giữ phiên rà soát trước khi đóng. Dữ liệu gốc được giữ riêng để khôi phục.</p><label><input type="checkbox" checked={reviewed} onChange={e=>onReviewed(e.target.checked)}/> Tôi đã rà soát tiếp điểm R8, net trước/sau và các giới hạn mô phỏng.</label><button className="freestyle-button" onClick={onCancel}>Hủy bản sao R8</button><button className="freestyle-button" disabled={!reviewed} onClick={onAdopt}>Chấp nhận và lưu bản sao R8</button></>}
   </div>
  </details>
 </section>
}
