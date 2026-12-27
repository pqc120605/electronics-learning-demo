import { useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { PRODUCT_ROUTES as R } from '../data/productRoutes'
import { matchesCatalogSearch } from '../lib/catalogSearch'
import './ToolsPage.css'

type Tool = {
  title: string
  use: string
  example: string
  limit: string
  app: string
  web: string
  action: string
  /** Query for the main link, when the tool shares a page with something else. */
  query?: string
  /** Opens the tool with something already in it. */
  sample?: { label: string; query: string }
}

const tools: Tool[] = [
  {
    title: 'Bộ tính điện tử', use: 'Tính điện trở cho LED, chia áp cho ADC, pull-up I²C và thời gian nạp RC.',
    example: 'LED đỏ trên chân 5 V cần điện trở bao nhiêu?', limit: 'Tính theo công thức lý tưởng, chưa có sai số linh kiện.',
    app: R.appCalculators, web: R.publicCalculators, action: 'Mở bộ tính',
  },
  {
    title: 'Chạy code', use: 'Chạy thử sketch Arduino C++ rồi xem chân, Serial và dạng xung.',
    example: 'Đoạn code này bật chân nào, vào lúc nào?', limit: 'Thông dịch một phần Arduino C++, không biên dịch firmware.',
    app: R.appSketch, web: R.publicSketch, action: 'Mở trình chạy code',
  },
  {
    title: 'Mô phỏng SPICE', use: 'Tính điện áp và dòng điện của mạch analog.',
    example: 'Tụ nạp đến 63% sau bao lâu?', limit: 'Chỉ mạch analog và các model có sẵn, không chạy vi điều khiển.',
    app: R.appSpice, web: R.publicSpice, action: 'Mở SPICE', sample: { label: 'Mở ví dụ nạp tụ RC', query: '?lab=rc-charge' },
  },
  {
    title: 'Kiểm tra HEX', use: 'Đọc tệp Intel HEX và chạy thử trên lõi AVR giả lập.',
    example: 'Tệp HEX này có đọc được không?', limit: 'Không nạp vào board thật.',
    app: R.appFirmware, web: R.publicFirmware, action: 'Mở kiểm tra HEX',
  },
  {
    title: 'Mô hình & tín hiệu', use: 'Kéo thanh trượt để xem cơ cấu, cảm biến và tín hiệu đổi theo.',
    example: 'Đổi độ rộng xung thì servo quay thế nào?', limit: 'Mô hình minh họa theo công thức, không phải số đo.',
    app: R.appComponents, web: R.publicComponents, action: 'Xem các mô hình', query: '?lab=motion',
  },
  {
    title: 'Vật tư lớp học', use: 'Tính số linh kiện theo số nhóm rồi tải danh sách.',
    example: 'Lớp 30 người, 2 người một nhóm cần mua gì?', limit: 'Phần nào chưa rõ giá trị sẽ được ghi là chưa rõ.',
    app: R.appClassroomKit, web: R.appClassroomKit, action: 'Lập danh sách',
  },
]

const glossary = [
  { term: 'Anode / cathode', meaning: 'Cực dương và cực âm của LED. Dòng điện đi từ anode sang cathode; đảo chiều thì LED không sáng.' },
  { term: 'ADC', meaning: 'Bộ đổi điện áp thành số. Uno đọc 0 đến 5 V thành 0 đến 1023.' },
  { term: 'Breadboard', meaning: 'Bo cắm dây không cần hàn. Năm lỗ cùng dải nối với nhau; rãnh giữa tách hai nửa.' },
  { term: 'Chân (pin)', meaning: 'Điểm nối trên board hoặc linh kiện. Tên in trên board có thể khác số GPIO của chip.' },
  { term: 'Chia áp', meaning: 'Hai điện trở nối tiếp tạo ra điện áp thấp hơn ở điểm giữa.' },
  { term: 'Datasheet', meaning: 'Tài liệu của hãng ghi chân, giới hạn điện áp và dòng điện.' },
  { term: 'Điện trở hạn dòng', meaning: 'Điện trở nối tiếp với LED để dòng điện không vượt mức cho phép.' },
  { term: 'Firmware', meaning: 'Chương trình đã biên dịch để nạp vào vi điều khiển.' },
  { term: 'GND', meaning: 'Điểm chung 0 V. Mọi phần muốn trao đổi tín hiệu phải chung GND.' },
  { term: 'GPIO', meaning: 'Chân số mà chương trình có thể đọc hoặc xuất mức HIGH và LOW.' },
  { term: 'HEX', meaning: 'Tệp văn bản chứa firmware dạng Intel HEX.' },
  { term: 'HIGH / LOW', meaning: 'Hai mức của tín hiệu số, gần điện áp nguồn và gần 0 V.' },
  { term: 'I²C', meaning: 'Giao tiếp hai dây SDA và SCL, nhiều thiết bị dùng chung và phân biệt bằng địa chỉ.' },
  { term: 'INPUT_PULLUP', meaning: 'Chế độ đầu vào có điện trở kéo lên bên trong. Nút nối xuống GND sẽ đọc LOW khi nhấn.' },
  { term: 'MOSFET', meaning: 'Công tắc điện tử điều khiển bằng điện áp ở cực gate, dùng để đóng cắt tải lớn.' },
  { term: 'Nối tắt', meaning: 'Nguồn nối thẳng về GND. Trên mạch thật có thể làm nóng dây hoặc hỏng board.' },
  { term: 'PWM', meaning: 'Bật tắt nhanh để đổi công suất trung bình. PWM 50% nghĩa là bật một nửa thời gian.' },
  { term: 'Serial', meaning: 'Đường gửi chữ và số giữa board và máy tính, xem trong Serial Monitor.' },
  { term: 'Sketch', meaning: 'Tên gọi chương trình Arduino, gồm setup() chạy một lần và loop() lặp lại.' },
  { term: 'SPICE', meaning: 'Phương pháp tính điện áp và dòng điện trong mạch analog.' },
  { term: 'SPI', meaning: 'Giao tiếp nhanh dùng dây xung nhịp, dây dữ liệu và một chân chọn cho mỗi thiết bị.' },
  { term: 'VCC', meaning: 'Chân nhận nguồn dương. Kiểm tra linh kiện cần 3,3 V hay 5 V trước khi nối.' },
]

function Glossary() {
  const [query, setQuery] = useState('')
  const found = glossary.filter(item => matchesCatalogSearch(`${item.term} ${item.meaning}`, query))
  return <section className="tools-glossary" id="thuat-ngu" aria-labelledby="tools-glossary-title">
    <h2 id="tools-glossary-title">Từ hay gặp</h2>
    <label>Tìm thuật ngữ
      <input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Ví dụ: PWM, chia áp, nối tắt" />
    </label>
    <p role="status">{found.length ? `${found.length}/${glossary.length} từ` : 'Không có từ này. Thử tên viết tắt hoặc một từ khác.'}</p>
    <dl>{found.map(item => <div key={item.term}><dt>{item.term}</dt><dd>{item.meaning}</dd></div>)}</dl>
  </section>
}

export function ToolsPage() {
  const app = useLocation().pathname.startsWith('/app')
  return <div className="catalog-page tools-page">
    <header>
      <h1>Công cụ</h1>
      <p>Mỗi công cụ trả lời một loại câu hỏi. Tất cả chạy trên trình duyệt, không cần đăng nhập.</p>
    </header>
    <ul className="tools-list">
      {tools.map(tool => {
        const to = app ? tool.app : tool.web
        return <li key={tool.title}>
          <div>
            <h2>{tool.title}</h2>
            <p>{tool.use}</p>
            <p className="tools-question">“{tool.example}”</p>
            <p className="tools-limit">{tool.limit}</p>
          </div>
          <div className="tools-actions">
            <Link className="tools-open" to={to + (tool.query ?? '')} aria-label={`${tool.action}: ${tool.title}`}>{tool.action}</Link>
            {tool.sample && <Link className="tools-sample" to={to + tool.sample.query}>{tool.sample.label}</Link>}
          </div>
        </li>
      })}
    </ul>
    <Glossary />
    <p className="tools-bench">Muốn nối dây và chạy cả mạch? <Link to={app ? R.appFreestyle : R.publicFreestyle}>Mở bàn lắp mạch tự do</Link></p>
  </div>
}
