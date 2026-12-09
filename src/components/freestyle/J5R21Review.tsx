import {getJ5R21Target,hasJ5R21} from '../../lib/j5MeasurementContactsR21'
import type {FreestyleWorkspace} from '../../lib/freestyle/freestyleCircuit'

export function J5R21Review({workspace,readOnly,reviewed,onReviewed,onBegin,onCancel,onAdopt,onDownload}:{workspace:FreestyleWorkspace;readOnly:boolean;reviewed:boolean;onReviewed:(value:boolean)=>void;onBegin:()=>void;onCancel:()=>void;onAdopt:()=>void;onDownload:()=>void}){
 const target=getJ5R21Target(workspace.boardId)
 if(!target)return null
 const profile=workspace.doc.parts.find(p=>p.type==='board')?.boardProfile,present=hasJ5R21(workspace.boardId,profile),review=workspace.j5R21Upgrade?.state==='review',adopted=workspace.j5R21Upgrade?.state==='adopted'
 return <section className="freestyle-mapping-review" role="region" aria-label="Tiếp điểm J5 R21">
  <h3>{review?'Rà soát bản sao R21':adopted?'Bản sao R21 đã chấp nhận':present?'R21 · hai tiếp điểm J5':'Bộ chân cũ · chưa thêm J5 R21'}</h3>
  <p>J5.1 là VCC_3V3, J5.2 là ESP_3V3. Đây là tiếp điểm hàn thụ động, không phải GPIO hay header có sẵn. Không tự nối hai net, thêm jumper hoặc cấp nguồn. Mạch có dây J5 chưa chạy mô phỏng điện/firmware.</p>
  {!present&&!readOnly&&<button type="button" className="freestyle-button" onClick={onBegin}>Tạo bản sao R21 để rà soát J5</button>}
  {workspace.j5R21Upgrade&&<><button type="button" className="freestyle-button" onClick={onDownload}>Tải dữ liệu gốc J5</button><details open={review}><summary>J5: net, mặt tiếp xúc và nguồn</summary><div className="freestyle-mapping-table"><table><thead><tr><th>Tiếp điểm</th><th>Net nguồn</th><th>Tâm lỗ X/Z (mm)</th><th>Mặt đồng</th></tr></thead><tbody>{target.contacts.map(c=><tr key={c.id}><th>J5.{c.pad}</th><td>{c.sourceNet}</td><td>{c.sourceCentreModelXzMm.map(v=>v.toFixed(6)).join(', ')}</td><td>Trên / dưới · {c.landShape==='rectangle'?'chữ nhật':'ellipse'}; không chọn/nối tại tâm lỗ</td></tr>)}</tbody></table></div><p>Vị trí theo PCB/schematic và mô hình tham chiếu đúng revision, chưa phải xác nhận trên board thật. Phần nối dây J5 đang được hoàn thiện trên local.</p></details></>}
  {review&&!readOnly&&<><p>Bản sao chỉ trong phiên cho tới khi chấp nhận. Bản gốc được giữ nguyên và sao lưu trước khi ghi bản sao; localStorage có thể bị trình duyệt xóa, hãy tải tệp để giữ lâu dài.</p><label><input type="checkbox" checked={reviewed} onChange={event=>onReviewed(event.target.checked)}/> Tôi đã rà soát hai tiếp điểm J5, mặt đồng, net và giới hạn mô phỏng.</label><button type="button" className="freestyle-button" onClick={onCancel}>Hủy bản sao R21</button><button type="button" className="freestyle-button" disabled={!reviewed} onClick={onAdopt}>Chấp nhận và lưu bản sao R21</button></>}
 </section>
}
