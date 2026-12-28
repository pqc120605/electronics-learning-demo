import { useEffect, useMemo, useRef } from 'react'
import { checkBeforeBuilding, type BuildFinding } from '../../lib/freestyle/buildCheck'
import type { FreestyleWorkspace } from '../../lib/freestyle/freestyleCircuit'

const sections = [
  ['known', 'Lỗi đã thấy trên bản vẽ', 'Không thấy lỗi nối dây trên bản vẽ.'],
  ['risks', 'Cần tự kiểm tra', 'Không có mục nào.'],
  ['missing', 'Thiếu dữ liệu linh kiện', 'Không có mục nào.'],
  ['unknown', 'Trang này không kết luận được', ''],
] as const

export function BuildCheckDialog({ workspace, onClose, onLocate }: { workspace: FreestyleWorkspace; onClose: () => void; onLocate: (endpoint: string) => void }) {
  const dialog = useRef<HTMLDialogElement>(null), check = useMemo(() => checkBeforeBuilding(workspace), [workspace])
  useEffect(() => { if (dialog.current && !dialog.current.open) dialog.current.showModal() }, [])
  const row = (item: BuildFinding) => <li key={item.title}><strong>{item.title}</strong><br />{item.detail}
    {item.endpoints?.[0] && <> <button type="button" className="freestyle-button" onClick={() => { dialog.current?.close(); onLocate(item.endpoints![0]) }}>Chỉ trên mạch<span className="sr-only">: {item.title}</span></button></>}</li>
  return <dialog ref={dialog} className="freestyle-tools build-check" aria-labelledby="build-check-title" onClose={onClose}>
    <header className="freestyle-tools-head"><h2 id="build-check-title">Kiểm tra trước khi lắp thật</h2><button type="button" className="freestyle-button" onClick={() => dialog.current?.close()}>Đóng</button></header>
    <div className="freestyle-tools-body">
      <p>Danh sách này đọc từ bản vẽ và code. Nó không thay việc đo mạch thật, và không có mục nào nghĩa là mạch đã đúng hoàn toàn.</p>
      {sections.map(([key, title, empty]) => <section key={key} aria-label={title}><h3>{title} ({check[key].length})</h3>{check[key].length ? <ul>{check[key].map(row)}</ul> : <p>{empty}</p>}</section>)}
    </div>
  </dialog>
}
