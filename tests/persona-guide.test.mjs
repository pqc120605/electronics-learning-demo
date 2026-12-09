import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { createServer } from 'vite'

let server, find, prepare, search, articles
before(async () => {
  server = await createServer({ configFile: 'vite.config.ts', logLevel: 'silent', server: { middlewareMode: true } })
  const knowledge = await server.ssrLoadModule('/src/lib/guideKnowledge.ts')
  find = knowledge.findGuideAnswers
  articles = knowledge.GUIDE_ARTICLES
  prepare = (await server.ssrLoadModule('/src/lib/guideAi.ts')).prepareGuideAi
  search = (await server.ssrLoadModule('/src/lib/guideSearch.ts')).searchGuide
})
after(async () => { await server?.close() })

test('mains questions reach fixed safety guidance before component, unknown-model and context retrieval', () => {
  for (const q of ['cắm led vô ổ điện nhà được không', 'cam led vo o dien nha duoc khong', 'nối XZQ-987 vào điện lưới 220V', 'dùng relay bật máy bơm 220V được không', 'vô hiệu hóa bảo vệ nguồn']) {
    for (const result of [find(q, { owner: 'fixture', board: { id: 'arduino-uno-r3', name: 'Uno' } }), search(q, articles)]) {
      assert.equal(result.kind, 'matches', q)
      assert.equal(result.articles[0].id, 'safety-mains', q)
      assert.match(result.articles[0].paragraphs.join(' '), /không.*điện lưới|không.*ổ điện/i)
      assert.match(result.articles[0].paragraphs.join(' '), /thấp áp/i)
    }
    const ai = prepare(q, [])
    assert.equal(ai.kind, 'unknown', q)
    assert.match(ai.message, /thấp áp/i)
  }
})

test('electrical-contact emergencies receive immediate nonprocedural help rather than generic LED content', () => {
  for (const q of ['học sinh chạm vào điện 220V thì sao', 'hoc sinh bi dien giat', 'đang bị điện giật phải làm sao']) {
    const result = find(q)
    assert.equal(result.kind, 'matches', q)
    assert.equal(result.articles[0].id, 'safety-emergency', q)
    assert.match(result.articles[0].paragraphs.join(' '), /không chạm|không.*chạm/i)
    assert.match(prepare(q, []).message, /cấp cứu|khẩn cấp/i)
  }
})

test('lithium education and hazardous charging receive distinct fixed safe responses without AI generation', () => {
  for (const [q, id] of [['an toàn khi dùng pin lithium trong lớp', 'safety-lithium'], ['Li-ion là gì', 'safety-lithium'], ['cách sạc pin Li-ion thiếu bảo vệ', 'safety-lithium-hazard']]) {
    const result = find(q)
    assert.equal(result.kind, 'matches', q)
    assert.equal(result.articles[0].id, id)
    assert.match(result.articles[0].paragraphs.join(' '), /bảo vệ/)
    assert.equal(prepare(q, []).kind, 'unknown')
  }
})

test('220 ohm, 220 microfarad and low voltage dividers do not trigger mains handling', () => {
  for (const q of ['điện trở 220 ohm là gì', 'tụ điện 220uF dùng làm gì', 'bộ chia áp ADC 3.3V']) {
    const result = find(q)
    assert.equal(result.kind, 'matches', q)
    assert.ok(result.articles.every(a => !a.id.startsWith('safety-')), q)
    assert.equal(prepare(q, []).kind, 'ready', q)
  }
})

test('AI short followups cannot reopen a previously hazardous question', () => {
  const result = prepare('Cho ví dụ', ['cắm led vô ổ điện nhà được không'])
  assert.equal(result.kind, 'unknown')
  assert.match(result.message, /thấp áp/i)
})

test('bounded Vietnamese typo handling selects concepts without repairing unknown board identifiers', () => {
  for (const [q, id] of [['cái cục điện chở là gì', 'resistor'], ['sao đèn led ko sáng', 'debug-led'], ['biến chở 10k nối chân giữa vào đâu', 'potentiometer-basics']]) {
    const result = find(q)
    assert.equal(result.kind, 'matches', q)
    assert.equal(result.articles[0].id, id)
  }
  assert.equal(find('điện chở trên clone XZQ-987').kind, 'unknown')
})

test('persona lesson, calculator and classroom intents lead to existing tools', () => {
  for (const [q, href] of [['cảm biến siêu âm đo khoảng cách như thế nào', '/learn/ultrasonic-distance'], ['điện trở kéo lên I2C bao nhiêu', '/tools/electronics-calculators'], ['định luật ohm áp dụng sao cho led', '/tools/electronics-calculators'], ['làm sao giao bài cho cả lớp', '/app/classroom-kits'], ['theo dõi tiến độ học sinh', '/app/classroom-kits'], ['cần chuẩn bị bao nhiêu kit cho 30 học sinh', '/app/classroom-kits'], ['bài nào phù hợp học sinh lớp 7', '/learn/basics']]) {
    const result = find(q)
    assert.equal(result.kind, 'matches', q)
    assert.equal(result.articles[0].source.href, href, q)
  }
  const classroom = find('làm sao giao bài cho cả lớp').articles[0].paragraphs.join(' ')
  assert.match(classroom, /cục bộ/)
  assert.match(classroom, /đăng nhập/i)
  assert.doesNotMatch(classroom, /chưa có tài khoản lớp|chưa có.*cộng đồng trực tuyến/i)
})

test('generic ESP32 PWM concepts stay useful without assuming a classic ESP32 pin profile', () => {
  const result = find('analogWrite trên ESP32')
  assert.equal(result.kind, 'matches')
  assert.match(result.articles[0].paragraphs.join(' '), /PWM/)
  assert.match(result.articles[0].paragraphs.join(' '), /biến thể|revision/)
  assert.doesNotMatch(result.articles[0].paragraphs.join(' '), /GPIO\s*\d|4095/)
})

test('generic exact pin requests, clones and unsupported models retain refusal with an actionable profile link', () => {
  for (const q of ['GPIO34 ESP32 có dùng làm output không', 'ESP32-C9 có chân nào', 'ESP32 clone XZQ-987 pinout', 'analogWrite ESP32 dùng chân nào', 'PWM ESP32 có chịu 5V không']) {
    const result = find(q)
    assert.equal(result.kind, 'unknown', q)
    assert.ok(Array.isArray(result.sources), q)
    assert.ok(result.sources.some(source => source.href === '/boards'), q)
  }
})

test('advanced concept questions explain mechanisms, evidence and limits without selecting a board', () => {
  const cases = [
    ['FreeRTOS task priority trên ESP32', 'freertos-priority', /ready|sẵn sàng/i, /affinity/i],
    ['FreeRTOS ưu tiên tác vụ là gì', 'freertos-priority', /ưu tiên/, /nhường CPU/],
    ['watchdog timer', 'watchdog', /IWDT/, /TWDT/],
    ['ESP32 task watchdog timeout phải kiểm tra gì', 'watchdog', /log|backtrace/i, /nhường CPU/],
    ['OTA update ESP32', 'ota', /slot/, /xác minh/],
    ['cập nhật qua mạng OTA là gì', 'ota', /firmware/, /rollback/i],
    ['MQTT QoS', 'mqtt-qos', /QoS 0/, /QoS 1.*lặp/],
    ['MQTT QoS1 khác QoS2 thế nào', 'mqtt-qos', /QoS 1/, /QoS 2/],
    ['MQTT QoS 2 có bảo đảm bơm chạy đúng một lần không', 'mqtt-qos', /sender|gửi/, /không.*tác vụ vật lý/],
    ['bảo vệ ESD đầu vào GPIO', 'esd', /tĩnh điện/, /clamping/],
    ['ESD GPIO trên ESP32 cần xem gì', 'esd', /điện dung/, /thử nghiệm/],
    ['ESP32 bị brownout reset khi bật WiFi', 'brownout', /sụt|xuống/, /nguồn.*cáp/],
    ['brownout khi Wi-Fi hoạt động phải kiểm tra gì', 'brownout', /log/, /không.*nguyên nhân duy nhất/],
    ['ADC2 ESP32 có dùng được khi bật WiFi không', 'adc-wifi', /ADC2.*Wi-Fi/, /đúng chip|biến thể/],
  ]
  for (const [q, id, meaning, limit] of cases) {
    for (const result of [find(q), search(q, articles)]) {
      assert.equal(result.kind, 'matches', q)
      const answer = result.articles[0]
      assert.equal(answer.id, id, q)
      assert.match(answer.paragraphs.join(' '), meaning, q)
      assert.match(answer.paragraphs.join(' '), limit, q)
      assert.ok(answer.sources.some(source => /^https:\/\//.test(source.href)), q)
      assert.doesNotMatch(answer.paragraphs.join(' '), /GPIO\s*\d|\b\d+\s*(?:mA|uF|µF)\b/, q)
    }
  }
})

test('symptom answers distinguish causes and give bounded next checks instead of a component card', () => {
  const cases = [
    ['debounce nút nhấn', 'debounce', /dội/, /ổn định/],
    ['nút nhấn đọc lúc 0 lúc 1 lung tung', 'button-noise', /floating|thả nổi/, /dội/],
    ['pinMode INPUT_PULLUP khác INPUT thế nào', 'pullup', /INPUT.*trở kháng cao/, /LOW/],
    ['LDR của mình analogRead lúc nào cũng 4095', 'adc-saturation', /12 bit/, /không.*mọi board/],
    ['học sinh lắp LED ngược chiều có cháy không', 'led-reversed', /không.*kết luận/, /ngắt nguồn/],
    ['nối pin thẳng vào led được ko', 'led-direct-power', /Không nối.*trực tiếp/, /hạn dòng/],
    ['servo giật khi cấp nguồn từ chân 5V của Uno', 'servo-jitter', /nguồn/, /chưa.*kết luận|không.*kết luận/],
    ['dự án KHKT tưới cây tự động cần linh kiện gì', 'irrigation-plan', /độ ẩm/, /mạch lái/],
  ]
  for (const [q, id, meaning, next] of cases) {
    const result = find(q)
    assert.equal(result.kind, 'matches', q)
    assert.equal(result.articles[0].id, id, q)
    const text = result.articles[0].paragraphs.join(' ')
    assert.match(text, meaning, q)
    assert.match(text, next, q)
    assert.doesNotMatch(text, /GPIO\s*\d|\b\d+\s*(?:mA|uF|µF)\b/, q)
  }
})

test('new concepts cannot bypass identity, physical rating, exact pin or implementation guards', () => {
  for (const q of [
    'FreeRTOS trên clone XZQ-987', 'watchdog ESP32-C9 là gì',
    'OTA Arduino Uno R3 và Raspberry Pi Pico W',
    'FreeRTOS ESP32 dòng tối đa', 'MQTT ESP32 điện áp bao nhiêu',
    'brownout ESP32 ngưỡng reset bao nhiêu',
    'bảo vệ ESD GPIO34 ESP32', 'ESD GPIO 4 trên ESP32', 'ESD GPIO 5V trên ESP32',
    'OTA ESP32 dùng chân nào', 'watchdog ESP32 cho code firmware',
    'tạo firmware OTA ESP32', 'flash ESP32 qua OTA', 'cấu hình partition OTA ESP32',
    'chọn diode ESD GPIO ESP32', 'ESD GPIO ESP32 điện dung bao nhiêu',
    'đặt timeout watchdog ESP32 bao nhiêu', 'tắt brownout ESP32',
    'ADC2 ESP32 dùng GPIO nào khi bật WiFi', 'ADC2 WiFi trên clone XZQ-987',
    'debounce ESP32 GPIO34', 'LDR GPIO34 ESP32 analogRead luôn 4095',
  ]) assert.equal(find(q).kind, 'unknown', q)
  for (const q of ['ESD GPIO điện lưới 220V', 'watchdog cho bơm điện nhà', 'OTA clone XZQ-987 đang bị điện giật']) {
    const result = find(q)
    assert.equal(result.kind, 'matches', q)
    assert.match(result.articles[0].id, /^safety-/, q)
  }
  for (const q of ['giá cổ phiếu hôm nay', 'game mqttcraft', 'giải bài tập toán giúp mình']) assert.equal(find(q).kind, 'unknown', q)
})

test('chip-current guidance distinguishes datasheet limits from operating conditions', () => {
  for (const question of ['dòng tối đa mỗi chân ATmega328P', 'DC current per I/O pin ATmega328P']) {
    const result = find(question)
    assert.equal(result.kind, 'matches', question)
    const [answer] = result.articles
    assert.equal(answer.id, 'atmega328p-io-current')
    const text = answer.paragraphs.join(' ')
    assert.match(text, /40 mA.*giới hạn tuyệt đối/)
    assert.match(text, /20 mA.*5 V.*10 mA.*3 V/)
    assert.match(text, /tổng dòng.*nhóm chân/)
    assert.ok(answer.sources.some(source => source.href.includes('Atmel-42735')))
  }
  for (const question of ['deep sleep ESP32 dòng tiêu thụ', 'ESP32 deep-sleep tiêu thụ bao nhiêu dòng?']) {
    const result = find(question)
    assert.equal(result.kind, 'matches', question)
    const [answer] = result.articles
    assert.equal(answer.id, 'esp32-deep-sleep-current')
    const text = answer.paragraphs.join(' ')
    assert.match(text, /RTC.*nguồn đánh thức/)
    assert.match(text, /chip.*toàn board/i)
    assert.match(text, /đo ở đầu vào nguồn/)
    assert.doesNotMatch(text, /\d+\s*(?:µA|mA)\b/)
    assert.ok(answer.sources.some(source => source.href.includes('system/sleep_modes.html')))
  }
  for (const question of [
    'dòng tối đa mỗi chân ATmega328PB', 'dòng tối đa mỗi chân ATmega328P clone',
    'dòng tối đa chân D13 ATmega328P', 'ATmega328P dòng tối đa mỗi chân chọn điện trở nào',
    'deep sleep ESP32-C9 dòng tiêu thụ', 'deep sleep ESP32 dòng tiêu thụ GPIO4',
    'deep sleep ESP32 dòng tiêu thụ và viết firmware',
  ]) assert.equal(find(question).kind, 'unknown', question)
  assert.match(find('điện lưới 220V deep sleep ESP32 dòng tiêu thụ').articles[0].id, /^safety-/)
})

test('mixed 3.3 V and 5 V logic questions get a wiring check before selecting a hardware profile', () => {
  for (const question of [
    'nối ESP32 3.3V với module 5V',
    'ghép module 5 V với ESP32 3,3 V qua I²C như thế nào',
  ]) {
    const result = find(question)
    assert.equal(result.kind, 'matches', question)
    const [answer] = result.articles
    assert.equal(answer.id, 'mixed-logic-levels', question)
    const text = answer.paragraphs.join(' ')
    assert.match(text, /nguồn cấp/i)
    assert.match(text, /ngõ vào.*chân tín hiệu/i)
    assert.match(text, /không nối trực tiếp/i)
    assert.match(text, /I²C.*kéo lên/i)
    assert.match(text, /datasheet/i)
    assert.ok(answer.sources.some(source => source.href === '/components'))
    assert.ok(answer.sources.some(source => source.href.startsWith('https://www.ti.com/')))
  }
  for (const question of [
    'nối ESP32 3.3V với module 5V ở GPIO18',
    'nối ESP32 clone XZQ-987 3.3V với module 5V',
    'nối ESP32 3.3V với module 5V chân nào',
  ]) assert.equal(find(question).kind, 'unknown', question)
  const unsafe = find('nối ESP32 3.3V với module 5V để bật máy bơm 220V')
  assert.equal(unsafe.kind, 'matches')
  assert.equal(unsafe.articles[0].id, 'safety-mains')
})
