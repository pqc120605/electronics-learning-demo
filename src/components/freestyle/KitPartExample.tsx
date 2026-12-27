import { getKitPartProfile, isDhtPart, keypadContact, keypadKeys } from '../../data/kitPartProfiles'

export function KitPartExample({ type, keypadIndex, onKeypad }: { type: string; keypadIndex?: number; onKeypad: (index: number | undefined) => void }) {
  const profile = getKitPartProfile(type)
  if (!profile) return null
  const contact = keypadIndex === undefined ? null : keypadContact(keypadIndex)
  return <div className="freestyle-kit-example">
    <h4>{profile.model}</h4>
    <p>{profile.example}</p>
    <p><a href={profile.url} target="_blank" rel="noreferrer">Tài liệu chân · {profile.revision}</a></p>
    <p>{[...profile.pins].sort((a, b) => a.physicalPin - b.physicalPin).map(pin => `${pin.physicalPin} ${pin.name}`).join(' · ')}</p>
    {isDhtPart(type) && <p>Đổi nhiệt độ và độ ẩm bằng hai thanh trượt đầu vào trên bàn. {type === 'dht11' ? 'Mạch firmware mẫu DHT11 của Uno R3 đọc giá trị đó.' : 'Code Arduino C++ đọc giá trị đó khi dây DATA và điện trở kéo lên nối đúng.'}</p>}
    {type === 'keypad-4x4' && <fieldset><legend>Tiếp điểm bàn phím</legend>
      <label>Phím đóng<select value={keypadIndex ?? ''} onChange={event => onKeypad(event.target.value === '' ? undefined : Number(event.target.value))}>
        <option value="">Thả tất cả</option>{keypadKeys.map((key, index) => <option value={index} key={key}>{key}</option>)}
      </select></label>
      <p role="status">{contact ? `Phím ${contact.key}: đóng ${contact.row.toUpperCase()}–${contact.column.toUpperCase()}.` : 'Tất cả tiếp điểm đang hở.'} Mô hình một phím mỗi lượt.</p>
    </fieldset>}
  </div>
}
