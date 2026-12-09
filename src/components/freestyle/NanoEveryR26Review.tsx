import {hasNanoEveryR26,nanoEveryR26Contacts,nanoEveryR26Target} from '../../lib/nanoEveryUsbTestpointsR26'
import type {FreestyleWorkspace} from '../../lib/freestyle/freestyleCircuit'

type Props = {
  workspace:FreestyleWorkspace
  readOnly:boolean
  reviewed:boolean
  onReviewed:(value:boolean)=>void
  onBegin:()=>void
  onCancel:()=>void
  onAdopt:()=>void
  onDownload:()=>void
}

export function NanoEveryR26Review({workspace,readOnly,reviewed,onReviewed,onBegin,onCancel,onAdopt,onDownload}:Props){
  if(workspace.boardId!==nanoEveryR26Target.boardId)return null
  const profile=workspace.doc.parts.find(part=>part.type==='board')?.boardProfile
  const latest=hasNanoEveryR26(workspace.boardId,profile)
  const review=workspace.nanoEveryR26Upgrade?.state==='review'
  return <section className="freestyle-mapping-review" aria-label="Tiếp điểm Nano Every R26">
    <h3>{review?'Rà soát bản sao Nano Every R26':latest?'Nano Every R26 · 38 chân':'Nano Every · bộ chân cũ'}</h3>
    <p>D+ và D− là pad hàn thụ động. Khi có dây đến hai pad này, mô phỏng và firmware dừng vì chưa có mô hình USB.</p>
    {!latest&&!readOnly&&<button type="button" className="freestyle-button" onClick={onBegin}>Tạo bản sao Nano Every R26</button>}
    {workspace.nanoEveryR26Upgrade&&<button type="button" className="freestyle-button" onClick={onDownload}>Tải bản gốc Nano Every</button>}
    {review&&<details open><summary>Tám pad mặt dưới đã đối chiếu</summary>
      <ul>{nanoEveryR26Contacts.map(contact=><li key={contact.pinId}>{contact.reference}{contact.reference==='J2'?'.'+contact.pad:''} · {contact.net}</li>)}</ul>
      <p>38 chân gồm 36 chân trong bản gốc và hai testpoint USB mới. Khi xác nhận, bản gốc được lưu trong Bản nháp của trình duyệt này.</p>
    </details>}
    {review&&!readOnly&&<>
      <label><input type="checkbox" checked={reviewed} onChange={event=>onReviewed(event.target.checked)}/> Tôi đã rà soát các pad và giới hạn mô phỏng.</label>
      <button type="button" className="freestyle-button" onClick={onCancel}>Hủy bản sao Nano Every R26</button>
      <button type="button" className="freestyle-button" onClick={onAdopt} disabled={!reviewed}>Chấp nhận và lưu Nano Every R26</button>
    </>}
  </section>
}
