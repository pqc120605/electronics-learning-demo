import { normalizeGuideText, searchGuide } from './guideSearch'
import { getGuideSafetyAdvice } from './guideSafety'
import { getBeginnerGuideArticle, type BeginnerGuideContext, type BeginnerGuideAction } from './beginnerGuide'

export type GuideSnapshot = {
  owner: string
  priority?: number
  lesson?: string
  board?: { id: string; name: string; sourceUrl?: string; reference?: boolean }
  part?: { id: string; type: string; name: string; summary: string; pins: string[]; note: string }
  status?: string
  circuit?: { parts: number; wires: number; connections: string[] }
  issues?: string[]
  next?: string
  beginner?: BeginnerGuideContext
  actions?: readonly BeginnerGuideAction[]
}
export type GuideSource = { label: string; href: string }
export type GuideArticle = { id: string; title: string; aliases: string[]; paragraphs: string[]; source: GuideSource; sources?: GuideSource[]; evidence: string[] }
export type GuideSearchResult = { kind: 'matches'; articles: GuideArticle[] } | { kind: 'unknown'; message: string; sources?: GuideSource[] }
export const CURRENT_CIRCUIT_QUESTION = 'Tôi nên kiểm tra gì trong mạch đang lắp?'
const article = (id: string, title: string, aliases: string[], paragraphs: string[], href: string, label: string, evidence: string[]): GuideArticle => ({id,title,aliases,paragraphs,source:{label,href},evidence})
const sourcedArticle = (id: string, title: string, aliases: string[], paragraphs: string[], href: string, label: string, sources: GuideSource[], evidence: string[] = []): GuideArticle => ({
  ...article(id, title, aliases, paragraphs, href, label, [...evidence, ...sources.map(source => source.href)]), sources,
})
const idfConceptScope = 'Nguồn giải thích là ESP-IDF 6.1.1 cho ESP32; không xác nhận SDK hay biến thể bạn đang dùng. Cần đúng chip, board/revision và phiên bản SDK để áp dụng. Bàn học không tự thực thi các chức năng này.'
const ledSource = { label:'Adafruit · Cực tính LED trong ví dụ nhập môn', href:'https://learn.adafruit.com/all-about-leds/what-is-an-led' }
const ledCurrentSource = { label:'Adafruit · LED, nguồn và hạn dòng', href:'https://learn.adafruit.com/lets-put-leds-in-things/from-scratch' }
const digitalInputSource = { label:'Arduino · Digital Pins, INPUT và INPUT_PULLUP', href:'https://docs.arduino.cc/learn/microcontrollers/digital-pins/' }

/** Curated, local explanations. This is retrieval, not a generative AI or an electrical checker. */
export const GUIDE_ARTICLES: readonly GuideArticle[] = [
  sourcedArticle('adc-wifi','ADC2 và Wi-Fi: phải đối chiếu đúng chip/driver',['adc2 wifi','adc2 wi-fi'],[
    'Trong tài liệu ESP-IDF 5.5 cho chip ESP32 gốc, ADC2 được dùng chung với Wi-Fi. Tranh chấp tài nguyên có thể làm phép đọc không thành công; không được coi dữ liệu của phép đọc lỗi là một mẫu hợp lệ.',
    'Cần đúng chip, board/revision, SDK, chế độ ADC và log/mã lỗi trước khi kết luận dùng đồng thời được hay không. Không suy quy tắc của ESP32 gốc cho mọi biến thể ESP32, và không chọn chân ADC thay thế từ tên họ board.',
    'Nguồn này mô tả cơ chế chia sẻ tài nguyên, không chứng minh bàn học đang chạy Wi-Fi hoặc ADC vật lý. Tài liệu 5.5 ở đây cũng không xác nhận SDK của thiết bị bạn dùng.',
  ],'/boards','Đối chiếu đúng chip, board và nguồn',[{label:'Espressif · ESP-IDF 5.5 ESP32, ADC oneshot hardware limitations',href:'https://docs.espressif.com/projects/esp-idf/en/v5.5/esp32/api-reference/peripherals/adc_oneshot.html#hardware-limitations'}]),
  sourcedArticle('mixed-logic-levels', 'Ghép thiết bị 3,3 V với module 5 V', [], [
    'Trước hết, phân biệt điện áp nguồn cấp của module và mức logic trên chân tín hiệu. Module dùng nguồn 5 V có thể có mạch chuyển mức sẵn. Hãy đọc sơ đồ hoặc datasheet đúng mã module để biết mức ngõ ra và mức mà ngõ vào trên từng chân tín hiệu chấp nhận.',
    'Không nối trực tiếp ngõ ra tín hiệu 5 V vào ngõ vào 3,3 V khi chưa xác nhận khả năng chịu áp. Chiều từ 3,3 V sang module cũng cần kiểm tra ngưỡng nhận mức HIGH của ngõ vào 5 V. Với I²C, kiểm tra điện áp mà điện trở kéo lên SDA/SCL đang nối tới và cách chuyển mức hai chiều cho bus open-drain.',
    'Ghi đầy đủ mã board, mã module và giao tiếp đang dùng để đối chiếu. Chỉ từ hai mức điện áp chưa thể chọn bộ chuyển mức, điện trở hoặc sơ đồ dây cụ thể.',
  ], '/boards', 'Đối chiếu hồ sơ board', [
    { label: 'Tra linh kiện và module', href: '/components' },
    { label: 'Espressif · Khả năng chịu áp của GPIO', href: 'https://docs.espressif.com/projects/esp-faq/en/latest/hardware-related/hardware-design.html' },
    { label: 'TI · Hướng dẫn chuyển mức logic', href: 'https://www.ti.com/lit/ml/scyb018h/scyb018h.pdf' },
  ]),
  sourcedArticle('atmega328p-io-current', 'ATmega328P: dòng trên chân I/O', [], [
    'Datasheet Atmel ghi 40 mA mỗi chân I/O ở mục giới hạn tuyệt đối. Thiết kế phải chọn dòng làm việc theo yêu cầu mức logic và giới hạn vận hành của chip, với khoảng dự phòng cho tải.',
    'Bảng đặc tính DC dùng độ lớn dòng 20 mA khi VCC = 5 V và 10 mA khi VCC = 3 V để kiểm mức HIGH và LOW đầu ra. Đó là các điều kiện thử. Khi chọn tải, đọc cả đặc tính điện áp ngõ ra và giới hạn tổng dòng qua từng nhóm chân, chân nguồn và chân GND.',
    'Nội dung này dùng cho chip ATmega328P. Để áp dụng cho một board, đối chiếu chip, nguồn cấp, tải và mạch nối sẵn của đúng revision.',
  ], '/boards', 'Đối chiếu hồ sơ board', [
    { label: 'Atmel · ATmega328/P, giới hạn tuyệt đối', href: 'https://docs.arduino.cc/resources/datasheets/Atmel-42735-8-bit-AVR-Microcontroller-ATmega328-328P_Datasheet.pdf#page=365' },
    { label: 'Atmel · ATmega328/P, điều kiện thử đầu ra và tổng dòng', href: 'https://docs.arduino.cc/resources/datasheets/Atmel-42735-8-bit-AVR-Microcontroller-ATmega328-328P_Datasheet.pdf#page=366' },
  ]),
  sourcedArticle('esp32-deep-sleep-current', 'ESP32: dòng tiêu thụ khi ngủ sâu', [], [
    'Khi ESP32 gốc vào Deep-sleep, CPU và vô tuyến ngừng hoạt động. Dòng tiêu thụ của chip còn phụ thuộc phần RTC duy trì, nguồn đánh thức và chế độ giữ bộ nhớ. Tra bảng chế độ nguồn trong datasheet của đúng chip và so đúng điều kiện thử.',
    'Dòng ở chip và dòng của toàn board được đo ở hai phạm vi khác nhau. Sơ đồ board cho biết những tải nào vẫn được cấp điện, chẳng hạn bộ ổn áp, LED nguồn, cầu USB–UART và cảm biến rời. ESP32-DevKitC V4 là một ví dụ có LED nguồn hoạt động khi có nguồn 5 V.',
    'Để biết dòng của toàn board, đo ở đầu vào nguồn sau khi chế độ ngủ ổn định. Ghi mã board/revision, điện áp cấp, thiết bị đang nối và cách đánh thức để có thể so sánh các lần đo.',
  ], '/boards', 'Chọn đúng chip và revision', [
    { label: 'Espressif · Deep-sleep và các miền nguồn RTC', href: 'https://docs.espressif.com/projects/esp-idf/en/latest/esp32/api-reference/system/sleep_modes.html#sleep-modes' },
    { label: 'Espressif · ESP32-DevKitC V4 và LED nguồn', href: 'https://docs.espressif.com/projects/esp-dev-kits/en/latest/esp32/esp32-devkitc/user_guide.html#functional-description' },
  ]),
  sourcedArticle('freertos-priority','FreeRTOS: mức ưu tiên của task',['freertos','task priority','ưu tiên tác vụ'],[
    'Task là một tác vụ được bộ lập lịch chọn chạy. Với lập lịch ưu tiên cố định, task sẵn sàng (ready) có ưu tiên cao nhất mà core có thể chạy sẽ được chọn. Trong IDF FreeRTOS đa core, affinity và việc task đang chạy ở core khác cũng ảnh hưởng lựa chọn.',
    'Task ưu tiên cao chạy liên tục có thể làm task thấp hơn thiếu thời gian CPU. Khi debug, ghi trạng thái ready/blocked, priority, affinity và chỗ chờ sự kiện hoặc nhường CPU; không tăng priority hàng loạt để che lỗi.',
    idfConceptScope,
  ],'/tools/sketch','Xem phạm vi chạy code',[{label:'Espressif · ESP-IDF 6.1.1, Fixed Priority',href:'https://docs.espressif.com/projects/esp-idf/en/v6.1.1/esp32/api-reference/system/freertos_idf.html#fixed-priority'}]),
  sourcedArticle('watchdog','Watchdog: phát hiện hệ thống không đáp ứng',['watchdog','wdt','bộ giám sát'],[
    'Watchdog theo dõi hoạt động để phát hiện hệ thống không đáp ứng. Trong ESP-IDF, IWDT phát hiện ngắt bị chặn quá lâu; TWDT phát hiện task chạy quá lâu mà không nhường CPU. Hành vi cảnh báo/reset còn tùy loại watchdog và cấu hình.',
    'Giữ log đầu tiên và backtrace, tên task/core và thời điểm lỗi. Kiểm tra vòng lặp chiếm CPU, đoạn chặn, critical section hoặc ISR quá dài. Chưa có log thì chưa kết luận nguyên nhân; không tắt watchdog hay chỉ tăng timeout để che triệu chứng.',
    idfConceptScope,
  ],'/tools/sketch','Đọc giới hạn runtime và thông báo lỗi',[{label:'Espressif · ESP-IDF 6.1.1, Watchdogs',href:'https://docs.espressif.com/projects/esp-idf/en/v6.1.1/esp32/api-reference/system/wdts.html'}]),
  sourcedArticle('ota','OTA: cập nhật firmware qua mạng',['ota','cập nhật qua mạng'],[
    'OTA cho phép thiết bị nhận dữ liệu cập nhật trong lúc firmware hiện tại đang chạy. Trong luồng cập nhật ứng dụng của ESP-IDF, ảnh firmware mới được ghi vào slot ứng dụng khác, xác minh rồi mới chọn cho lần khởi động tiếp theo.',
    'Rollback là khả năng quay về ứng dụng trước khi bản mới có lỗi; cần cấu hình và kiểm tra riêng. Không suy rằng mọi cập nhật bootloader/partition đều chịu được mất nguồn. Cần biết target, ảnh firmware, bố trí partition, cách xác minh và phục hồi trước triển khai.',
    'Đây là giải thích cơ chế; Mở chưa thực hiện kết nối mạng, OTA hay flash thiết bị từ câu hỏi tra cứu. ' + idfConceptScope,
  ],'/tools/firmware-hex','Đọc phạm vi công cụ firmware',[{label:'Espressif · ESP-IDF 6.1.1, OTA và app rollback',href:'https://docs.espressif.com/projects/esp-idf/en/v6.1.1/esp32/api-reference/system/ota.html'}]),
  sourcedArticle('mqtt-qos','MQTT: ba mức QoS',['mqtt','qos'],[
    'MQTT truyền thông điệp giữa bên gửi và bên nhận. QoS 0 gửi tối đa một lần, có thể mất tin. QoS 1 bảo đảm ít nhất một lần theo giao thức, có thể nhận lặp. QoS 2 thêm trao đổi xác nhận để giao đúng một lần trong chặng giao thức đó.',
    'Theo MQTT 5.0 mục 4.3, mỗi chặng sender–receiver và mỗi người nhận được xử lý riêng; QoS đầu ra có thể khác đầu vào. QoS không bảo đảm tác vụ vật lý như bật bơm xảy ra đúng một lần và không thay mã hóa, xác thực hay kiểm tra an toàn.',
    'Khi phân tích mất/lặp tin, cần phiên bản giao thức, QoS từng chặng, session và log gửi/nhận. Tra cứu này không kết nối broker hoặc gửi lệnh tới thiết bị.',
  ],'/topics','Quay về chủ đề học',[{label:'OASIS · MQTT 5.0, mục 4.3 Quality of Service',href:'https://docs.oasis-open.org/mqtt/mqtt/v5.0/os/mqtt-v5.0-os.html'}]),
  sourcedArticle('esd','ESD: xung tĩnh điện ở đầu vào/ra',['esd','phóng tĩnh điện','xung tĩnh điện'],[
    'ESD là phóng tĩnh điện; đầu nối/GPIO tiếp xúc bên ngoài có thể nhận xung gây hỏng mạch. Diode bảo vệ cần được xét theo đặc tính giao diện và linh kiện phía sau, không chọn chỉ vì cùng nhãn GPIO.',
    'Theo TI SLVAFQ4, cần xét điện áp làm việc, cực tính, điện áp kẹp (clamping), điện dung và mức thử nghiệm. Giới hạn cụ thể phải lấy từ datasheet đúng chip/board và yêu cầu hệ thống; các ví dụ điện áp trong tài liệu không phải định mức chung của GPIO.',
    'Cần đúng board/revision, giao diện đưa ra ngoài và điều kiện thử để chọn giải pháp. Mở chưa chọn diode, trị số hoặc layout. Chịu ESD ở cấp IC không chứng minh toàn hệ thống đã qua thử nghiệm; vết logic cũng không mô phỏng xung ESD.',
  ],'/boards','Chọn hồ sơ board và nguồn',[{label:'Texas Instruments · SLVAFQ4, ESD Protection for GPIO Pins',href:'https://www.ti.com/document-viewer/lit/html/SLVAFQ4/GUID-E87DB142-562D-408B-802B-30488CFE68C5'}]),
  sourcedArticle('brownout','Brownout reset: kiểm tra bối cảnh nguồn',['brownout','sụt nguồn','sụt áp reset'],[
    'Brownout detector có thể reset chip khi nguồn xuống dưới mức an toàn. Log “Brownout detector was triggered” có thể bị in thiếu nếu nguồn sụt nhanh. Reset khi bật Wi-Fi là dấu hiệu cần kiểm tra nguồn, không đủ để kết luận nguyên nhân duy nhất là Wi-Fi hay code.',
    'Giữ log từ lúc khởi động và thời điểm bật Wi-Fi, ghi đúng board/revision, SDK, nguồn, cáp và các tải đang dùng. Đối chiếu tài liệu nguồn của board; cần bằng chứng điện áp theo thời gian để xác nhận sụt nguồn, vết GPIO không đo được nguồn quá độ.',
    'Không bỏ bảo vệ brownout hoặc tự chọn ngưỡng reset/tụ/nguồn khi chưa xác minh cấu hình. ' + idfConceptScope,
  ],'/boards','Đối chiếu đúng board và nguồn',[
    {label:'Espressif · ESP-IDF 6.1.1, Brownout',href:'https://docs.espressif.com/projects/esp-idf/en/v6.1.1/esp32/api-guides/fatal-errors.html#brownout'},
    {label:'Espressif · ESP-FAQ, Debugging brownout',href:'https://docs.espressif.com/projects/esp-faq/en/latest/development-environment/debugging.html'},
  ]),
  sourcedArticle('debounce','Debounce: phân biệt một lần nhấn với dội tiếp điểm',['debounce','dội phím','dội nút','chống dội'],[
    'Tiếp điểm cơ có thể đóng/mở nhiều lần trong một lần nhấn. Nếu coi mỗi chuyển mức là một sự kiện, chương trình có thể đếm nhiều lần. Debounce chỉ chấp nhận trạng thái mới sau khi nó ổn định trong khoảng quan sát phù hợp.',
    'Quan sát chuỗi mức theo thời gian: nhiều cạnh sát lúc nhấn/thả gợi ý dội; mức đổi lung tung ngay cả khi không chạm nút còn có thể do đầu vào thả nổi hoặc kết nối. Pull-up định mức nghỉ, còn debounce lọc chuyển mức; hai việc không thay nhau.',
    'Đọc ví dụ Arduino để hiểu cách lọc, rồi kiểm đúng board và runtime trước áp dụng. Mô hình nút lý tưởng của bài học không xác nhận tiếp điểm thật đã được chống dội.',
  ],'/build?lesson=button-led&guided=1','Quan sát logic bài nút nhấn',[{label:'Arduino · Debounce on a Pushbutton',href:'https://docs.arduino.cc/built-in-examples/digital/Debounce/'}]),
  sourcedArticle('button-noise','Nút nhấn đọc 0/1 không ổn định',['nút nhấn nhiễu','button noise','floating input'],[
    'Đầu vào INPUT có trở kháng cao; khi thả nổi (floating), nhiễu có thể làm số đọc đổi dù không nhấn. Đối chiếu sơ đồ, đường về GND và trạng thái nghỉ đã định bởi pull-up/pull-down của đúng cấu hình.',
    'Nếu các chuyển mức tập trung quanh lúc nhấn/thả, xem thêm dội tiếp điểm và debounce. Ghi riêng dữ liệu khi thả, khi nhấn và khi giữ yên để phân biệt; chưa có quan sát thì chưa kết luận chỉ do code.',
    'Trong bài INPUT_PULLUP, thả thường đọc HIGH và nhấn nối về GND đọc LOW. Không mặc định mọi chân/board có pull-up nội; kiểm hồ sơ trước khi đổi cấu hình phần cứng.',
  ],'/build?lesson=button-led&guided=1','Mở bài nút nhấn',[digitalInputSource,{label:'Arduino · Dội tiếp điểm và debounce',href:'https://docs.arduino.cc/built-in-examples/digital/Debounce/'}]),
  sourcedArticle('adc-saturation','ADC luôn đọc 4095: kiểm tra miền số và đầu vào',['adc bão hòa','analogread luôn 4095'],[
    'Nếu kết quả được cấu hình 12 bit không dấu, 4095 là đầu trên của miền số. Số đọc kẹt ở đó có thể là đầu vào chạm/vượt miền đo hoặc cấu hình/đường nối không như dự kiến; không chứng minh mọi board dùng 12 bit hay cảm biến đã hỏng.',
    'Xác nhận đúng board, SDK, độ phân giải, miền đo/attenuation và kênh ADC trong code. Với LDR, đối chiếu bộ chia áp, điểm lấy tín hiệu và đường về GND. Ghi số đọc khi thay ánh sáng để xem có thay đổi; không suy điện áp thật chỉ từ số đếm.',
    'Bài LDR của Mở dùng giả định giáo dục; đầu vào ảo không đo điện áp cảm biến thật. Kiểm datasheet và giới hạn đầu vào trước mọi thao tác đo/nối thật, không thử tăng nguồn để thoát bão hòa.',
  ],'/learn/analog-ldr','Đối chiếu mô hình bài LDR',[{label:'Espressif · Arduino-ESP32 ADC, raw value và resolution',href:'https://docs.espressif.com/projects/arduino-esp32/en/latest/api/adc.html'}],['src/data/simulationTargets.ts','src/data/componentRegistry.ts: ldr']),
  sourcedArticle('led-reversed','LED ngược chiều có hỏng không?',['led ngược chiều','led ngược cực'],[
    'LED là diode có cực tính; mắc ngược thường không sáng, nhưng không thể kết luận chắc chắn không hỏng. Mở chưa xác minh giới hạn điện áp ngược của LED bạn dùng; hình không sáng trong mô hình không chứng minh LED thật còn tốt.',
    'Với mạch học thấp áp, ngắt nguồn trước khi kiểm tra chiều anode/cathode, điện trở hạn dòng và đường nối theo bài. Nếu LED đã nóng hoặc có dấu hỏng, ngừng dùng và nhờ giáo viên kiểm tra; không đảo qua lại khi đang cấp nguồn.',
    'Đối chiếu datasheet của LED thật; không dùng hình dạng/chân dài làm căn cứ duy nhất khi chân đã cắt hoặc package khác.',
  ],'/components?component=led','Xem hồ sơ và cực tính LED',[ledSource]),
  sourcedArticle('led-direct-power','Có nối pin thẳng vào LED được không?',['pin thẳng led','led trực tiếp nguồn'],[
    'Không nối LED bất kỳ trực tiếp vào pin/nguồn để thử. Dòng quá lớn có thể làm hỏng LED; mạch bài học dùng điện trở nối tiếp để hạn dòng.',
    'Cần biết nguồn, điện áp thuận và dòng mục tiêu theo datasheet LED trước khi tính điện trở và công suất. Ví dụ đặc biệt dùng pin cúc áo không chứng minh mọi pin hay LED đều dùng trực tiếp được.',
    'Mở bộ tính LED để đọc các đầu vào và giả định; chưa có dữ kiện thì chưa có trị số an toàn cho mạch thật.',
  ],'/tools/electronics-calculators','Bộ tính điện trở LED và giả định',[ledCurrentSource]),
  sourcedArticle('servo-jitter','Servo giật: tách nguồn, tín hiệu và tải',['servo giật','servo rung'],[
    'Servo có thể đòi dòng lớn lúc khởi động; nguồn sụt có thể làm board reset hoặc chuyển động thất thường. Tuy vậy chưa đủ bằng chứng để kết luận servo giật chỉ do nguồn: tín hiệu, kết nối và tải cơ cũng cần đối chiếu.',
    'Ghi đúng servo và board/revision, nguồn/cáp, tải cơ, log reset và thời điểm giật. Đối chiếu nguồn cho servo, đường GND tham chiếu và yêu cầu tín hiệu theo tài liệu đúng thiết bị. Tên “chân 5V” không tự chứng minh đủ công suất cho servo.',
    'Chưa chọn nguồn, tụ hay cấu hình đấu dây cho bạn. Mô hình servo hiện là minh họa, không kiểm dòng khởi động/kẹt, sụt nguồn hoặc tải cơ thật.',
  ],'/components?component=servo','Xem servo và giới hạn mô hình',[{label:'Adafruit · Servo misbehaves: tải khởi động và nguồn',href:'https://learn.adafruit.com/adafruit-arduino-lesson-14-servo-motors/if-the-servo-misbehaves'}],['src/data/componentRegistry.ts: servo']),
  article('irrigation-plan','Lập yêu cầu cho mô hình tưới cây',['tưới cây','tưới tự động'],[
    'Một mô hình tưới cây cần nhóm cảm biến độ ẩm đất, board xử lý, tải bơm/van, mạch lái và nguồn phù hợp, cùng dây/đầu nối. Đây là danh sách chức năng để lập yêu cầu, chưa phải BOM hay cấu hình được duyệt.',
    'Trước khi chọn linh kiện, ghi loại cây/đất, cách hiệu chuẩn cảm biến, lượng nước mong muốn, loại bơm/van, nguồn và cách ngừng khi lỗi. Không cấp bơm trực tiếp từ GPIO; tải và bảo vệ cần đối chiếu đúng thiết bị. Chỉ dùng mô hình thấp áp trong học tập.',
    'Thư viện có cảm biến đất và driver để tìm hiểu; mức ADC cần hiệu chuẩn theo module/đất/nguồn. Mở chưa mô phỏng đầy đủ nước, bơm hay hệ tưới, chưa xác nhận một bộ phần cứng tương thích.',
  ],'/components','Tra cứu cảm biến và mạch lái',['src/data/componentRegistry.ts: soil, dc-motor, h-bridge','src/data/componentReferences.ts: soil']),
  article('electricity-basics','Điện trong mạch học tập',['điện là gì','dien la gi vay'],[
    'Điện áp là độ chênh giữa hai điểm; dòng điện là dòng điện tích đi qua một đường dẫn kín. Nguồn thấp áp, đường đi và đường về tạo thành mạch học tập.',
    'Bắt đầu bằng thử nghiệm mạch kín, sau đó thêm điện trở và LED. Quan sát mô hình giúp học khái niệm; không dùng điện lưới để thử.',
  ],'/learn/basics','Thử mạch kín và LED',['src/data/beginnerCourse.ts']),
  article('potentiometer-basics','Biến trở và chân giữa',['biến trở','biến chở'],[
    'Biến trở trong mô hình có hai đầu dải điện trở và một chân giữa (wiper). Chân giữa lấy tín hiệu thay đổi khi xoay; bài biến trở đọc tín hiệu này qua đầu vào analog của target đã chọn.',
    'Mở bài, chọn đúng board rồi đối chiếu sơ đồ. Vị trí chân thật và điện áp cho phép phụ thuộc đúng biến trở và board; không tự suy ra từ hình linh kiện.',
  ],'/learn/analog-potentiometer','Mở bài biến trở',['src/data/builderLessons.ts: analog-potentiometer']),
  article('teacher-workflow','Chuẩn bị kit và giao bài cho lớp',['giao bài','tiến độ học sinh','kit cho','bao nhiêu kit','giáo viên'],[
    'Không cần đăng nhập để lập kế hoạch kit cục bộ: chọn board, bài học và số trạm thực hành. Số kit phụ thuộc cách chia nhóm, không mặc định một kit cho mỗi học sinh. Có thể xuất gói để chia sẻ thủ công.',
    'Mục lớp học trực tuyến tùy chọn trên cùng trang yêu cầu đăng nhập để tạo/tham gia lớp, giao bài và xem số bài cùng project đã nộp. Bài đã nộp không chứng minh mức thành thạo. Kế hoạch kit cục bộ không tự đồng bộ hoặc biến thành hồ sơ học sinh; trạng thái dịch vụ và quyền tài khoản quyết định thao tác online.',
    'BOM là kế hoạch tham khảo; trị số chưa biết phải được xác minh trước khi mua hoặc lắp, không tự thay bằng điện trở của một bài khác.',
  ],'/app/classroom-kits','Mở lớp học và kế hoạch kit',['src/pages/ClassroomKitPage.tsx','src/components/ClassroomOnlinePanel.tsx']),
  article('classroom-basics','Chọn hoạt động nhập môn cho lớp',['học sinh lớp 7','học sinh cấp 2','bài cho người mới'],[
    'Có thể bắt đầu từ năm thử nghiệm nền tảng: mạch kín, breadboard, LED, nút nhấn và ngưỡng cảm biến. Giáo viên chọn theo kiến thức và điều kiện lớp; kho chưa chứng minh phù hợp cho mọi độ tuổi.',
    'Cho học sinh dự đoán, quan sát mô hình rồi giải thích. Tiến độ cục bộ và checklist không chứng minh năng lực thao tác phần cứng thật.',
  ],'/learn/basics','Mở năm hoạt động nền tảng',['src/data/beginnerCourse.ts']),
  article('debug-led','Kiểm tra LED không sáng',[],[
    'Chọn LED trên mạch 2D để xem anode và cathode. Lần từ chân OUTPUT qua điện trở nối tiếp tới anode, rồi từ cathode về GND. Trên breadboard, kiểm tra hai điểm cắm có chung dải và có bị tách bởi rãnh giữa.',
    'Chạy lại code rồi mở dạng sóng. Nếu chân OUTPUT không đổi mức như mong đợi, đối chiếu số chân và nhánh code. Nếu mức đã đúng, kiểm tra lại net, đầu dây và chiều LED. Kết quả của trình thông dịch hoặc emulator chỉ xác nhận hành vi mô phỏng.',
  ],'/build/freestyle','Mở bàn mạch để kiểm tra',['src/lib/freestyle/freestyleCircuit.ts','src/components/builder/BreadboardEditor.tsx']),
  article('edit-value','Đổi trị số điện trở hoặc tụ điện',[],[
    'Chọn thân linh kiện trên mạch lắp 2D. Nhập trị số lớn hơn 0, chọn đơn vị rồi bấm Áp dụng. Trong bài mẫu chỉ đọc, tạo bản nháp trước khi đổi.',
    'Bàn mạch cập nhật trị số trên hình lắp và sơ đồ. Để xem dòng điện hoặc quá trình nạp/xả, dùng mạch analog tương đương trong công cụ SPICE.',
  ],'/build/freestyle','Mở bàn lắp mạch',['src/components/builder/CircuitPartInspector.tsx']),
  article('wheel-zoom','Thu phóng khi lắp mạch',[],[
    'Đưa con trỏ vào vùng mạch 2D rồi cuộn lên để phóng to hoặc cuộn xuống để thu nhỏ. Dùng hai nút −/+ bằng bàn phím hoặc chọn Vừa khung 2D để lấy lại toàn cảnh.',
    'Rê chuột lên dấu chân board hoặc Tab tới chân để đọc nhãn. Tọa độ và nhãn trên mạch theo đúng hồ sơ board đang chọn.',
  ],'/build/freestyle','Mở mạch 2D',['src/components/builder/BreadboardDiagram.tsx']),
  article('live-waveform','Xem tín hiệu ngay khi chạy mạch',[],[
    'Trong bàn tự do, bấm Chạy. Khi runtime trả mẫu GPIO, cửa sổ dạng sóng mở cạnh mạch. Có thể đóng cửa sổ rồi mở lại ở tab Dạng sóng hoặc mục Dạng sóng đã thu.',
    'Chọn một kênh và đặt A/B để đọc mức HIGH/LOW tại mẫu và khoảng cách giữa hai mốc thời gian. Vì chỉ lấy mẫu, một số xung nhanh có thể nằm giữa hai mốc.',
  ],'/build/freestyle','Mở bàn mạch có dạng sóng',['src/components/freestyle/FreestyleBench.tsx','src/components/freestyle/FreestyleWaveform.tsx']),
  article('pwm-meaning','Đọc tín hiệu PWM trên dạng sóng',[],[
    'PWM bật và tắt theo chu kỳ. Duty là tỉ lệ thời gian ở mức HIGH trong một chu kỳ. Tải và mạch lọc quyết định tác động của chuỗi xung lên hệ thống.',
    'Ở bàn tự do, phần trăm PWM là dữ liệu runtime cung cấp. Các điểm GPIO lấy mẫu hiện tại dùng để đọc mức tại A/B và khoảng thời gian giữa hai mẫu.',
  ],'/build/freestyle','Xem mức logic theo thời gian',['src/lib/freestyle/freestyleTraceMeasure.ts','src/components/freestyle/FreestyleWaveform.tsx']),
  article('led','Vì sao LED cần điện trở?',['led','đèn không sáng','hạn dòng','diode phát sáng'],[
    'LED là diode phát sáng, có cực anode và cathode. Trong bài LED, dòng đi qua điện trở nối tiếp rồi qua LED về GND. Đổi cực LED có thể làm đường dẫn không hoạt động.',
    'Điện trở hạn dòng; giá trị phù hợp phụ thuộc nguồn, điện áp thuận của LED và dòng mục tiêu. Không dùng một giá trị của bài mẫu cho mọi LED hoặc mọi nguồn. Hãy mở bộ tính LED để xem các giả định.'
  ],'/tools/electronics-calculators','Bộ tính LED và các giả định',['src/data/componentRegistry.ts: led','src/pages/ElectronicsCalculatorsPage.tsx']),
  article('resistor','Điện trở và trị số trong từng mạch',['điện trở','resistor','220 ohm','10k','10 k ohm'],[
    'Điện trở hai chân thông thường không phân cực. Nó có thể hạn dòng hoặc tham gia cầu chia áp; hai vai trò này cần những trị số khác nhau.',
    'Ví dụ LED và cầu chia áp LDR trong Mạch Mở dùng các biến thể khác nhau. Trị số trong mạch đang mở mới là căn cứ; khi chưa xác nhận, giữ là chưa biết. Mạch thật còn phải kiểm tra dung sai và công suất.'
  ],'/components','Hồ sơ điện trở trong thư viện',['src/data/componentRegistry.ts: resistorVariants']),
  article('breadboard','Các lỗ breadboard nối với nhau thế nào?',['breadboard','bảng cắm','lỗ cắm','dải nối'],[
    'Trong vùng cắm linh kiện của mô hình, mỗi cột có hai nhóm độc lập. Năm lỗ a–e nối với nhau. Năm lỗ f–j nối với nhau thành nhóm thứ hai của chính cột đó. Rãnh giữa tách hai nhóm. Hai cột cạnh nhau không tự nối.',
    'Các ray nguồn ở mép breadboard, bên ngoài vùng a–j. Mỗi ray thuộc net riêng theo cấu hình và không nối sẵn với các nhóm lỗ a–j. Số lỗ và cách chia ray là giả định của mô hình. Hãy kiểm tra thông mạch trên bo thật khi chưa cấp điện.',
    'Chọn một chân rồi chọn lỗ đích để nối dây. Chọn dây để xem, đổi hoặc xóa kết nối; rút dây trong mô hình không chứng minh rằng mạch thật đã mất điện.'
  ],'/build','Thực hành breadboard theo bài',['src/lib/breadboardGrid.ts','src/components/builder/BreadboardDiagram.tsx']),
  article('ground','Vì sao cần GND chung?',['gnd','ground','mass','đất chung','gnd chung'],[
    'Tín hiệu điện áp cần một mốc tham chiếu. Trong các bài thấp áp của ứng dụng, GND là mốc dùng chung cho board và phần mạch liên quan.',
    'Một đường tín hiệu đơn lẻ không thay thế đường hồi dòng. Hãy lần theo toàn bộ đường đi của bài mẫu. GND của mạch thấp áp không đồng nghĩa với dây đất bảo vệ của điện lưới.'
  ],'/learn/source-led','Bài nguồn, điện trở và LED',['src/data/builderLessons.ts: source-led']),
  sourcedArticle('pullup','INPUT_PULLUP và nút nhấn',['input_pullup','pull up','pullup','nút nhấn','button','active low'],[
    'INPUT là đầu vào trở kháng cao; nếu không có mạch định mức nghỉ, đầu vào có thể thả nổi và đọc nhiễu. INPUT_PULLUP bật kéo lên nội trên chân/board có hỗ trợ để định mức nghỉ HIGH; khả năng và trị số kéo lên phụ thuộc đúng chip.',
    'Trong bài nút nhấn dùng INPUT_PULLUP, khi thả nút đầu vào thường là HIGH; nhấn nút nối đầu vào về GND nên đọc LOW.',
    'Vì vậy điều kiện digitalRead(buttonPin) == LOW có thể có nghĩa là đang nhấn. Đây là logic của bài này; một module khác có thể có cách nối hoặc cực tính khác. Tiếp điểm cơ thật còn có dội phím.'
  ],'/build?lesson=button-led&guided=1','Bài nút nhấn điều khiển LED',[digitalInputSource],['src/data/builderLessons.ts: button-led']),
  article('gpio','GPIO, số chân và đúng phiên bản board',['gpio','pinout','chân board','sơ đồ chân','mức logic'],[
    'GPIO là chân vào/ra có thể cấu hình. Chức năng, giới hạn điện áp và cách đánh số phụ thuộc đúng board, MCU và revision; tên chân học tập có thể chỉ là alias.',
    'Mở hồ sơ board đang chọn để đối chiếu chân và nguồn. Không suy ra chân vật lý của một board clone từ một board khác. Mở không tự chọn chân hoặc xác nhận phần cứng cho bạn.'
  ],'/boards','Hồ sơ board và pinout',['src/data/simulationTargets.ts','src/data/componentRegistry.ts: board']),
  article('adc','analogRead và ADC',['adc','analogread','analog','biến trở','ldr','quang trở'],[
    'ADC biến mức đầu vào analog thành số. Miền điện áp, độ phân giải và cấu hình phụ thuộc board và phần mềm; không mặc định mọi board đều trả cùng dải số.',
    'Các bài analog hỗ trợ trong ứng dụng có bảng cấu hình theo target. Thanh trượt ảo là đầu vào của mô hình bài học, không phải số đo điện áp của một cảm biến thật.'
  ],'/build?lesson=analog-potentiometer&guided=1','Bài đọc biến trở',['src/data/simulationTargets.ts: adcFullScale','src/data/builderLessons.ts']),
  article('pwm','PWM có phải điện áp analog không?',['pwm','analogwrite','duty','độ rộng xung'],[
    'PWM thay đổi tỉ lệ thời gian HIGH/LOW của một chuỗi xung. Duty cycle lớn hơn không có nghĩa chân GPIO tạo ra một điện áp DC chính xác tương ứng.',
    'Độ sáng LED hay tốc độ motor còn phụ thuộc tải và mạch lái. Vết logic giúp quan sát HIGH/LOW; muốn tính dạng sóng analog cần mô hình và công cụ điện phù hợp.'
  ],'/tools/sketch','Quan sát code và vết logic',['src/lib/logicTrace.ts','src/lib/educationalProgram.ts']),
  article('simulation','Trace bài học, firmware và SPICE khác gì?',['mô phỏng','trace','firmware','spice','ngspice','kết quả đến từ đâu'],[
    'Trace bài học diễn giải một tập cú pháp và hành vi giáo dục đã hỗ trợ. Nó không phải thực thi đầy đủ firmware MCU và không tính toàn bộ dòng điện hay điện áp.',
    'Công cụ firmware chạy các target/artifact được công bố riêng. SPICE giải mạch analog với netlist và model tương thích. Một hình 3D đẹp hay đường đồng được tô sáng không phải kết quả solver hoặc phép đo trên kit.'
  ],'/tools/spice','Công cụ SPICE và phạm vi model',['src/simulation/contracts.ts','src/lib/simulationProviders.ts']),
  article('wires','Cách chọn và sửa dây nối',['dây nối','nối dây','xóa dây','chọn dây','wire'],[
    'Trong mạch chỉnh sửa được, chọn hai điểm để nối. Chọn dây và dùng Đổi điểm bắt đầu hoặc Đổi điểm kết thúc để sửa kết nối. Kéo chốt trên dây (hoặc dùng phím mũi tên) để đổi đường hiển thị trong khung, giữ nguyên kết nối.',
    'Mạch xem trước theo bài có thể chỉ đọc. Nếu chưa có nút sửa, hãy mở bản nháp hoặc bàn tự do thay vì coi đó là lỗi mất dây. Các view cùng mạch dùng chung định danh chân và net.'
  ],'/build/freestyle','Mở bàn lắp mạch tự do',['src/components/builder/BreadboardDiagram.tsx','src/components/freestyle/FreestyleBench.tsx']),
  article('serial','Đọc Serial Monitor thế nào?',['serial','serial monitor','serial print','uart'],[
    'Serial Monitor hiển thị thông điệp mà chương trình hoặc runtime hỗ trợ gửi ra. Nó hữu ích để theo dõi giá trị và biết chương trình đã đến bước nào.',
    'Nhật ký của runtime mô phỏng không đồng nghĩa đã giao tiếp với board thật. Hãy đọc nhãn provider và target cạnh kết quả trước khi suy luận.'
  ],'/tools/sketch','Chạy code và xem Serial',['src/pages/SketchRunnerPage.tsx']),
  article('code','Code báo lỗi hoặc không chạy',['code','lỗi code','biên dịch','compile','chương trình','delay'],[
    'Bắt đầu từ ví dụ đúng với board và runtime đang chọn. Khi có lỗi, đọc vị trí dòng, sửa từng vấn đề rồi chạy lại.',
    'Không phải mọi thư viện và cú pháp Arduino/ESP-IDF đều được hỗ trợ trong mọi công cụ. Thông báo giới hạn của runtime đang mở là căn cứ; việc chọn tên board không tự tạo ra khả năng thực thi firmware cho board đó.'
  ],'/tools/sketch','Ví dụ và thông báo lỗi code',['src/pages/SketchRunnerPage.tsx','src/lib/educationalProgram.ts']),
  article('hex','Tệp HEX và target MCU',['hex','intel hex','atmega','avr8js'],[
    'Tệp Intel HEX chứa dữ liệu và địa chỉ, không tự mô tả đầy đủ board MCU đích. Phải xác nhận target tương thích trước khi chạy trong emulator.',
    'Công cụ HEX công bố riêng các target đang hỗ trợ. Kiểm tra checksum thành công không chứng minh firmware đúng với mạch thật, và việc đọc tệp không đồng nghĩa đã nạp thiết bị.'
  ],'/tools/firmware-hex','Kiểm tra firmware HEX',['src/pages/FirmwareHexToolPage.tsx']),
  article('capacitor','Tụ điện dùng để làm gì?',['tụ điện','capacitor','tụ hóa','rc'],[
    'Tụ điện tích và phóng điện; cùng điện trở nó có thể tạo quá trình RC. Tụ hóa có phân cực, cần xem dấu cực và điện áp định mức của đúng linh kiện.',
    'Hình tụ trong cảnh lắp không có nghĩa mô hình bài học đã tính quá trình nạp/xả. Dùng ví dụ RC trong SPICE để xem dạng sóng theo model.'
  ],'/tools/spice','Thử mạch RC trong SPICE',['src/data/componentRegistry.ts: capacitor','src/pages/SpiceWorkbenchPage.tsx']),
  article('motor','Vì sao motor cần mạch lái?',['motor','động cơ','h bridge','driver','relay'],[
    'Motor là tải có dòng và năng lượng cảm ứng. Không nối một motor bất kỳ trực tiếp vào GPIO. Cần driver, nguồn và biện pháp bảo vệ được chọn cho đúng tải.',
    'Chuyển động trong mô hình là minh họa. Nó không xác nhận dòng khởi động, kẹt rotor, nhiệt hoặc độ an toàn của motor và driver thật.'
  ],'/components','Tra cứu motor và driver',['src/data/componentRegistry.ts: dc-motor, h-bridge']),
  article('save','Bản nháp và dữ liệu được lưu ở đâu?',['lưu','bản nháp','offline','mất dữ liệu','dự án'],[
    'Mạch Mở ưu tiên làm việc cục bộ. Tùy bề mặt, bản nháp có thể nằm trong bộ nhớ của trình duyệt hoặc phiên tab; hãy đọc trạng thái lưu cạnh công cụ.',
    'Xóa dữ liệu trang hoặc đổi trình duyệt có thể làm mất dữ liệu cục bộ. Xuất tệp với project V4; bản V5 chỉ lưu cục bộ, chưa có tệp chuyển máy giữ đủ dây và chân. Câu hỏi tra cứu nằm trong phiên giao diện. Khi bạn chọn gửi trong Hỏi AI, mục này hiển thị nơi xử lý câu hỏi.'
  ],'/projects','Quản lý và xuất dự án',['src/lib/workspaceStorage.ts','src/pages/PrivacyPage.tsx']),
  article('views','Breadboard, schematic, 3D và PCB',['schematic','sơ đồ nguyên lý','3d','pcb','đường đồng'],[
    'Breadboard thể hiện điểm cắm; schematic trình bày ký hiệu và kết nối; 3D giúp quan sát hình dạng. Hãy dùng view phù hợp với câu hỏi bạn đang tìm hiểu.',
    'PCB 2D là dữ liệu board tham chiếu với nguồn và revision riêng. Dây trong workspace không tự biến thành đường đồng sản xuất trên PCB.'
  ],'/boards','Xem nguồn và revision board',['src/components/builder/CircuitSchematicV2.tsx','src/components/pcb/Pcb2DViewer.tsx']),
  article('theme','Đổi giao diện hoặc mở lại hướng dẫn',['giao diện','chế độ tối','theme','hướng dẫn','tour'],[
    'Mở Trợ giúp để đổi Sáng, Tối hoặc Theo hệ thống, và mở lại tour của trang đang dùng. Mặc định hiện vẫn là Sáng.',
    'Bạn có thể thu gọn Mở, ẩn nút nổi và mở lại từ Trợ giúp. Khi bật giảm chuyển động trên thiết bị, mascot sẽ đứng yên; các nút và nội dung hướng dẫn vẫn dùng được.'
  ],'/app','Không gian học',['src/components/onboarding/Onboarding.tsx','src/lib/theme.ts']),
]

export function findGuideAnswers(question: string, snapshot?: GuideSnapshot): GuideSearchResult {
  const safety = getGuideSafetyAdvice(question)
  if (safety) return { kind: 'matches', articles: [{ ...safety, aliases: [], source: { label: 'Học bằng mô hình thấp áp', href: '/learn/basics' }, evidence: ['src/lib/guideSafety.ts'] }] }
  const intent = normalizeGuideText(question)
  if (snapshot?.circuit && intent === normalizeGuideText(CURRENT_CIRCUIT_QUESTION)) {
    return { kind: 'matches', articles: [{
      id: 'current-workspace', title: 'Kiểm tra mạch đang lắp',
      aliases: [], paragraphs: [...getContextAdvice(snapshot), 'Đối chiếu đường tín hiệu và đường về GND trên sơ đồ rồi chạy mô phỏng để quan sát kết quả.'],
      source: { label: 'Hướng dẫn bàn lắp', href: '/build/freestyle' }, evidence: ['Mạch đang mở trong bàn lắp'],
    }] }
  }
  const articleByTitle = GUIDE_ARTICLES.find(article => normalizeGuideText(article.title) === intent)
  if (articleByTitle) return { kind: 'matches', articles: [articleByTitle] }
  if (snapshot?.beginner && ['toi nen lam gi tiep', 'giai thich ket qua hien tai'].includes(intent)) {
    const current = getBeginnerGuideArticle(snapshot)
    if (current) return { kind: 'matches', articles: [current] }
  }
  return searchGuide(question, GUIDE_ARTICLES, snapshot)
}
export function getContextAdvice(snapshot?: GuideSnapshot): string[] {
  if (!snapshot) return ['Chưa có ngữ cảnh mạch được chia sẻ ở trang này. Bạn có thể hỏi về một khái niệm hoặc mở hướng dẫn trang.']
  const result: string[] = []
  if(snapshot.lesson)result.push(`Bài đang mở: ${snapshot.lesson}.`)
  if(snapshot.board)result.push(`${snapshot.board.reference?'Board tham chiếu đang hiển thị':'Board đang chọn'}: ${snapshot.board.name}. Đối chiếu đúng hồ sơ và revision trước khi dùng trên phần cứng thật.`)
  if (snapshot.circuit) {
    const { parts, wires, connections } = snapshot.circuit
    result.push(`Bàn lắp có ${parts} linh kiện và ${wires} dây nối.`)
    if (connections.length) result.push('Đường nối đang hiển thị: ' + connections.join(' · ') + '.')
  }
  if(snapshot.part){result.push(`Đang chọn ${snapshot.part.name} (${snapshot.part.id}). ${snapshot.part.summary}`);if(snapshot.part.pins.length)result.push(`Chân trong mô hình: ${snapshot.part.pins.slice(0,14).join(', ')}.`);if(snapshot.part.note)result.push(snapshot.part.note)}
  if(snapshot.status)result.push(`Trạng thái ứng dụng: ${snapshot.status}`)
  for(const issue of snapshot.issues?.slice(0,3)??[])result.push(`Ứng dụng đang báo: ${issue}`)
  if(snapshot.next)result.push(`Gợi ý bước tiếp theo: ${snapshot.next}`)
  return result.length ? result : ['Chưa có đủ thông tin để giải thích mạch đang mở.']
}
export function guideRoute(pathname: string) {
  const aliases:Record<string,string>={'/app':'/','/app/learn':'/topics','/app/lab':'/build','/app/lab/freestyle':'/build/freestyle','/app/boards':'/boards','/app/components':'/components','/app/projects':'/projects','/app/tools/sketch':'/tools/sketch','/app/tools/spice':'/tools/spice','/app/tools/firmware':'/tools/firmware-hex','/app/tools/calculators':'/tools/electronics-calculators'}
  const p=aliases[pathname]??pathname.replace(/^\/app\/learn\//,'/learn/')
  if(p==='/build/freestyle')return {title:'Bàn lắp mạch tự do',steps:['Bàn tự do bắt đầu trống; chọn board đúng biến thể rồi tự thêm linh kiện.','Thêm linh kiện; nối chân hoặc lỗ theo topology mong muốn.','Đọc giới hạn runtime, sửa code rồi bấm Chạy.','Quan sát vết logic và Serial; đọc lỗi trước khi thay đổi tiếp.'],href:'/build/freestyle'}
  if(p==='/build')return {title:'Phòng lắp mạch theo bài',steps:['Chọn bài và đọc mục tiêu trước khi chạy.','Dùng breadboard, schematic hoặc 3D để lần theo cùng một kết nối.','Chọn linh kiện, chân hoặc dây để xem thông tin; bản xem trước có thể chỉ đọc.','Đọc panel bước tiếp theo và giới hạn provider rồi mới chạy hoặc chạy từng bước.'],href:'/build'}
  if(p==='/learn/basics')return {title:'Khóa nền tảng điện tử',steps:['Chọn một trong năm hoạt động: mạch kín, breadboard, LED, nút nhấn hoặc ngưỡng cảm biến.','Đặt thử nghiệm và chọn dự đoán trước khi bấm Quan sát mô hình.','So sánh kết quả với dự đoán, chọn cách giải thích rồi thử trường hợp còn thiếu.','Mở mục Đang làm để xem bước tiếp theo; Mở chỉ đưa bạn tới điều khiển, không chạy hoặc chọn đáp án hộ.'],href:'/learn/basics'}
  if(p.startsWith('/learn/'))return {title:'Bài học',steps:['Chọn đúng board/biến thể rồi đọc mục tiêu và mức mô phỏng của bài.','Chọn linh kiện để tìm hiểu chân, vai trò và lưu ý.','Đối chiếu lắp dây với sơ đồ và đoạn code.','Thay một điều mỗi lần, quan sát kết quả và xem lại phần chưa rõ.'],href:p}
  if(p==='/boards'||p==='/components')return {title:'Thư viện board và linh kiện',steps:['Tìm theo tên hoặc nhóm rồi chọn hồ sơ cần xem.','Đọc pinout, nguồn, revision và mức hỗ trợ; hình minh họa không thay datasheet.','Dùng liên kết lắp thử nếu hồ sơ có hỗ trợ.'],href:p}
  if(p==='/tools/spice')return {title:'Mô phỏng SPICE',steps:['Chọn ví dụ analog hoặc nhập netlist nằm trong phạm vi model hỗ trợ.','Chọn analysis và chạy SPICE để nhận kết quả solver.','Dùng probe và cursor để đọc waveform; đối chiếu đơn vị và trục thời gian.'],href:p}
  if(p==='/tools/firmware-hex')return {title:'Kiểm tra firmware HEX',steps:['Chọn tệp Intel HEX và xem checksum, vùng địa chỉ.','Xác nhận target MCU đích tương thích trước khi chạy emulator.','Đọc giới hạn quan sát của target; đây không phải thao tác flash board.'],href:p}
  if(p==='/tools/sketch')return {title:'Chạy code trên web',steps:['Chọn ví dụ đúng board và runtime đang hỗ trợ.','Sửa một đoạn nhỏ rồi Chạy; đọc lỗi theo dòng nếu có.','Quan sát Serial và GPIO; đây là runtime được ghi tên cạnh kết quả.'],href:p}
  if(p==='/tools/electronics-calculators')return {title:'Bộ tính điện tử',steps:['Chọn loại phép tính, nhập giá trị và đúng đơn vị.','Đọc kết quả cùng giả định và giới hạn.','Đối chiếu datasheet của linh kiện thật trước khi áp dụng.'],href:p}
  if(p==='/app/classroom-kits')return {title:'Lớp học và kế hoạch kit',steps:['Chọn board, bài học và số trạm để lập kế hoạch kit cục bộ.','Xuất gói để chia sẻ thủ công; trị số chưa rõ cần xác minh trước khi mua hoặc lắp.','Mục lớp học trực tuyến tùy chọn yêu cầu đăng nhập; đọc trạng thái dịch vụ trước khi tạo lớp hoặc giao bài.'],href:p}
  if(p==='/projects')return {title:'Dự án của bạn',steps:['Mở project đã lưu hoặc nhập một bản xuất trước đó.','Đọc cảnh báo phiên bản hoặc xung đột bản nháp trước khi chọn giữ dữ liệu.','Xuất tệp project V4; giữ bản V5 trong Dự án trên thiết bị này (chưa xuất được tệp).'],href:p}
  if(p==='/community'||p.startsWith('/community/')||p==='/app/community'||p.startsWith('/app/community/'))return {title:'Cộng đồng và nguồn dữ liệu',steps:['Xem nhãn nguồn để biết bạn đang dùng cộng đồng online hay bản xem trước trên thiết bị.','Bản xem trước giữ bài và tệp trên thiết bị, không tự tải bài cũ lên máy chủ.','Khi đăng lỗi, giữ nội dung/tệp và đọc thông báo; chưa coi là đã gửi thành công.'],href:'/community'}
  if(p==='/feedback'||p==='/app/feedback')return {title:'Góp ý và báo lỗi',steps:['Soạn nội dung, xem trước và bỏ thông tin riêng tư không cần thiết.','Sao chép hoặc tải báo cáo rồi tự gửi bằng kênh liên hệ đã chọn.','Nháp trong phiên tab hoặc bộ nhớ không phải biên nhận gửi góp ý.'],href:'/feedback'}
  return {title:'Bắt đầu cùng Mở',steps:['Bắt đầu với bài LED nếu bạn mới học điện tử.','Dùng thư viện để đọc linh kiện và đúng phiên bản board.','Lắp theo bài trước, rồi thử mạch riêng ở bàn tự do.'],href:'/learn/blink'}
}
