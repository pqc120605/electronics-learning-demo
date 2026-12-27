import { useId, useState } from 'react'

/** Arduino boards buffer 64 received bytes; anything past that is lost. */
export const SERIAL_BUFFER_BYTES = 64

export function SerialSender({ running, onSend, unavailable }: {
  running: boolean
  /** Returns how many bytes the running sketch accepted. */
  onSend: (text: string) => number
  unavailable?: string
}) {
  const id = useId()
  const [text, setText] = useState('')
  const [newline, setNewline] = useState(true)
  const [status, setStatus] = useState('')
  const help = unavailable ?? (running ? status || 'Code nhận bằng Serial.read(), Serial.parseInt() hoặc Serial.readStringUntil().' : 'Bấm Chạy trước, rồi gửi.')
  return <form className="serial-sender" aria-label="Gửi vào Serial" onSubmit={event => {
    event.preventDefault()
    if (!running || unavailable || (!text && !newline)) return
    const payload = text + (newline ? '\n' : ''), size = new TextEncoder().encode(payload).byteLength, accepted = onSend(payload)
    setStatus(accepted === size ? `Đã gửi ${size} byte: “${text}”.` : `Bộ đệm ${SERIAL_BUFFER_BYTES} byte đã đầy: nhận ${accepted}/${size} byte. Code cần đọc Serial thường xuyên hơn.`)
    if (accepted === size) setText('')
  }}>
    <label htmlFor={id}>Gửi vào Serial</label>
    <div>
      <input id={id} value={text} maxLength={60} autoComplete="off" spellCheck={false} disabled={!running || Boolean(unavailable)} aria-describedby={id + '-help'} onChange={event => setText(event.target.value)} />
      <button type="submit" className="freestyle-button" disabled={!running || Boolean(unavailable) || (!text && !newline)}>Gửi</button>
    </div>
    <label className="serial-sender-newline"><input type="checkbox" checked={newline} onChange={event => setNewline(event.target.checked)} />Kèm xuống dòng</label>
    <p id={id + '-help'} role="status">{help}</p>
  </form>
}
