import { useEffect, useRef } from 'react'
import { downloadBlob } from '../../lib/communityAttachments'
import type { FreestyleWorkspace } from '../../lib/freestyle/freestyleCircuit'
import { describeDraftIssue, type DraftReading } from '../../lib/freestyle/freestyleRecovery'

export type DraftRecovery = { name: string; raw: string; reading: Exclude<DraftReading, { status: 'valid' }> }

const heading = { repaired: 'Bản nháp cần chỉnh lại trước khi mở', partial: 'Chỉ khôi phục được một phần mạch', invalid: 'Chưa mở được bản nháp này' }

/** Nothing changes until the learner picks an action. The original text can always be downloaded unmodified. */
export function DraftRecoveryDialog({ recovery, onOpen, onUseCode, onClose }: {
  recovery: DraftRecovery; onOpen: (workspace: FreestyleWorkspace) => void; onUseCode: (code: string) => void; onClose: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const { name, raw, reading } = recovery
  const code = reading.status === 'invalid' ? reading.code : undefined
  useEffect(() => { dialog.current?.showModal() }, [])
  const save = (text: string, file: string, type: string) => downloadBlob(new Blob([text], { type }), file)
  return <dialog ref={dialog} className="freestyle-tools draft-recovery" aria-labelledby="draft-recovery-title" onClose={onClose}>
    <header className="freestyle-tools-head"><h2 id="draft-recovery-title">{heading[reading.status]}</h2>
      <button type="button" className="freestyle-button" onClick={onClose}>Đóng, giữ mạch hiện tại</button></header>
    <div className="freestyle-tools-body">
      <p><strong>{name}</strong></p>
      <p role="alert"><b>Lý do:</b> {describeDraftIssue(reading.issues)}</p>
      {reading.status !== 'invalid' && <><h3>Thay đổi khi mở</h3><ul>{reading.changes.map(change => <li key={change}>{change}</li>)}</ul>
        <p>Code giữ nguyên từng ký tự. Mạch đang mở được sao lưu trước khi thay.</p></>}
      {code !== undefined && <p>Phần code trong bản nháp vẫn đọc được ({code.split('\n').length} dòng).</p>}
      <div className="freestyle-transfer-actions">
        {reading.status !== 'invalid' && <button type="button" className="freestyle-button" onClick={() => onOpen(reading.workspace)}>Mở bản đã khôi phục</button>}
        {code !== undefined && <><button type="button" className="freestyle-button" onClick={() => onUseCode(code)}>Đưa code vào bàn đang mở</button>
          <button type="button" className="freestyle-button" onClick={() => save(code, 'mach-mo-code.txt', 'text/plain')}>Tải phần code</button></>}
        <button type="button" className="freestyle-button" onClick={() => save(raw, 'mach-mo-ban-goc.json', 'application/json')}>Tải nguyên bản gốc</button>
      </div>
    </div>
  </dialog>
}
