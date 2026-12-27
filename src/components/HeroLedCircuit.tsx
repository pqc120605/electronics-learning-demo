const beats = [
  { ms: 2000, label: 'Chậm' },
  { ms: 1000, label: 'Vừa' },
  { ms: 400, label: 'Nhanh' },
] as const

/** A drawn circuit with one wire missing. It illustrates the idea; it is not a simulation result. */
export function HeroLedCircuit({ closed, beat, onDisconnect, onBeat }: {
  closed: boolean; beat: number; onDisconnect: () => void; onBeat: (ms: number) => void
}) {
  return <div className="led-hero" data-closed={closed}>
    <svg viewBox="0 0 540 290" role="img" aria-label={closed
      ? 'GPIO 23 nối qua điện trở và LED rồi về GND. Mạch kín.'
      : 'GPIO 23 nối qua điện trở tới LED. Dây từ chân âm của LED về GND còn thiếu.'}>
      <rect className="hero-board" x="20" y="36" width="148" height="220" rx="8" />
      <text className="hero-board-name" x="94" y="152" textAnchor="middle">ESP32</text>
      <text className="hero-pin-name" x="150" y="85" textAnchor="end">GPIO 23</text>
      <text className="hero-pin-name" x="150" y="225" textAnchor="end">GND</text>
      <path className="hero-wire is-signal" d="M168 80H240M320 80H424V112" />
      <rect className="hero-resistor" x="240" y="66" width="80" height="28" rx="8" />
      <path className="hero-band" d="M258 66v28M274 66v28M290 66v28" />
      <text x="280" y="52" textAnchor="middle">Điện trở</text>
      <circle className="hero-glow" cx="424" cy="140" r="46" style={{ animationDuration: `${beat}ms` }} />
      <circle className="hero-led" cx="424" cy="140" r="28" style={{ animationDuration: `${beat}ms` }} />
      <text x="436" y="106">+</text>
      <text x="436" y="188">−</text>
      <text x="480" y="146">LED</text>
      <path className="hero-wire is-ground" d="M424 168V220H168" />
      <circle className="hero-pin" cx="168" cy="80" r="7" />
      <circle className="hero-pin" cx="168" cy="220" r="7" />
      <circle className="hero-pin" cx="424" cy="168" r="7" />
    </svg>
    <p className="hero-status" role="status">
      {closed
        ? `LED nháy vì dòng điện đã có đường về GND. Mỗi nhịp dài ${beat} ms.`
        : 'LED tắt vì chân âm chưa có đường về GND.'}
    </p>
    {closed
      ? <div className="hero-beat" role="group" aria-label="Nhịp nháy">
        {beats.map(item => <button key={item.ms} type="button" aria-pressed={beat === item.ms} onClick={() => onBeat(item.ms)}>{item.label}</button>)}
        <button type="button" onClick={onDisconnect}>Bỏ dây</button>
      </div>
      : <small>Hình minh họa, không phải kết quả đo.</small>}
  </div>
}
