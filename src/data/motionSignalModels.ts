import type { FreestyleSampleId } from '../lib/freestyle/freestyleSampleLibrary'

/** Local educational contract. No placement, physical pin, signed asset or firmware revision is added here. */
export type ModelId = 'pot-dimmer' | 'night-light' | 'button-led' | 'ultrasonic' | 'rc-charge' | 'rl-current' | 'divider'
  | 'servo-pulse' | 'motor' | 'encoder' | 'gear' | 'belt' | 'rack' | 'screw' | 'crank' | 'lever'
export type Parameter = { key: string; name: string; unit: string; min: number; max: number; step: number; initial: number }
export type Fault = 'input' | 'ledOut' | 'echo'
export type MotionModel = {
  id: ModelId
  title: string
  domain: 'Điện tử' | 'Cơ điện' | 'Cơ khí'
  ports: readonly [id: string, label: string, unit: string, direction: 'in' | 'out'][]
  controls: readonly Parameter[]
  parts: readonly string[]
  sample?: FreestyleSampleId
  faults?: Partial<Record<Fault, string>>
  spice?: 'op' | 'tran'
  formula: string
  prompt: string
  limit: string
  source: readonly [name: string, href: string]
  revision: 'MS-1'
  origin: string
  evidence: 'interpreter' | 'analytic' | 'kinematic'
}
const ctrl = (key: string, name: string, unit: string, min: number, max: number, step: number, initial: number): Parameter =>
  ({ key, name, unit, min, max, step, initial })
const input = (key: string, label: string, unit: string): MotionModel['ports'][number] => [key, label, unit, 'in']
const output = (key: string, label: string, unit: string): MotionModel['ports'][number] => [key, label, unit, 'out']
const turn = ctrl('angle', 'Góc trục vào', '°', 0, 720, 5, 90)
const radius = ctrl('radius', 'Bán kính tay quay', 'mm', 10, 30, 1, 20)
const rod = ctrl('rod', 'Chiều dài thanh truyền', 'mm', 50, 100, 1, 70)
const z1 = ctrl('z1', 'Số răng chủ động', 'răng', 18, 36, 1, 20)
const mod = ctrl('module', 'Môđun răng', 'mm', 1, 3, 0.5, 2)
const ledSeries = ctrl('ohm', 'Điện trở hạn dòng', 'Ω', 220, 1000, 10, 220)
const tap = input('input', 'Điện áp vào ADC', 'V')
const led = output('ledOut', 'Dòng LED trung bình', 'mA')
const shaft = input('drive', 'Trục vào', '°')
const follower = output('follower', 'Trục ra', '°')
const carriage = output('carriage', 'Vị trí trượt', 'mm')
const cmu: MotionModel['source'] = ['CMU · Máy cơ đơn giản', 'https://www.scs.cmu.edu/~rapidproto/mechanisms/chpt2.html']
const gears: MotionModel['source'] = ['CMU · Bộ truyền bánh răng', 'https://www.cs.cmu.edu/~rapidproto/mechanisms/chpt7.html']
const rc: MotionModel['source'] = ['Boston University · RC/RL', 'https://sites.bu.edu/engcourses/files/2017/11/EK307A1_F17_Lecture17_rev2.pdf#page=14']
const divider: MotionModel['source'] = ['CU Boulder · Tải của cầu chia áp', 'https://physicslabs.colorado.edu/courses/phys-3330/lab-guides/lab2/']
const arduino: MotionModel['source'] = ['Arduino · Đọc tín hiệu analog', 'https://docs.arduino.cc/built-in-examples/analog/AnalogInput']
const generic = { revision: 'MS-1', origin: 'Mạch Mở · hình tham số tự dựng, không dùng CAD của hãng.' } as const
const electrical = { ...generic, domain: 'Điện tử', evidence: 'analytic' } as const
const mechanical = { ...generic, domain: 'Cơ khí', evidence: 'kinematic', parts: [], source: cmu } as const
const circuit = { ...generic, domain: 'Điện tử', evidence: 'interpreter', origin: 'Mạch Mở · net V2 và sketch mẫu bàn tự do, không phải firmware.' } as const
const faults = { input: 'Rút dây ADC', ledOut: 'Rút dây ra LED' }

export const motionModels: readonly MotionModel[] = [
  {
    ...circuit, id: 'pot-dimmer', sample: 'pot-dimmer', title: 'Biến trở → ADC → PWM → LED', spice: 'op',
    controls: [ctrl('percent', 'Vị trí cần gạt', '%', 0, 100, 1, 50), ledSeries, ctrl('ceiling', 'Trần PWM trong code', '/255', 0, 255, 1, 255)],
    ports: [tap, output('pwm', 'PWM', '%'), led], parts: ['potentiometer', 'resistor', 'led'], faults,
    formula: 'ADC = round(u × (2ⁿ − 1)); I = duty × max(VH − 2 V, 0) / R.',
    prompt: 'Tăng cần gạt lên 100%, rồi giảm trần PWM còn 128. Dòng LED thay đổi thế nào?',
    limit: 'Biến trở 10 kΩ không tải, ADC tuyến tính lý tưởng. Không hiệu chuẩn ADC ESP32. LED giả định sụt 2 V, bỏ qua trở kháng GPIO và nhiệt.', source: arduino,
  },
  {
    ...circuit, id: 'night-light', sample: 'night-light', title: 'Quang trở → đèn đêm',
    controls: [ctrl('light', 'Ánh sáng tương đối', '%', 0, 100, 1, 25), ledSeries],
    ports: [input('light', 'Ánh sáng', '%'), tap, led], parts: ['ldr', 'resistor', 'led'], faults,
    formula: 'Rₗ = 100 kΩ × 0,01ᵘ; V = Vs × 10 kΩ / (Rₗ + 10 kΩ).',
    prompt: 'Tăng ánh sáng cho tới khi LED tắt. Đối chiếu số ADC với ngưỡng trong code.',
    limit: 'Đặc tuyến LDR giả định, không quy đổi lux. Bàn tự do nhận tỉ lệ điện áp, không phải độ rọi. LED dùng Vf = 2 V.', source: divider,
  },
  {
    ...circuit, id: 'button-led', sample: 'button-led', title: 'Nút nhấn kéo lên → LED',
    controls: [ctrl('pressed', 'Nút nhấn', '0: thả · 1: nhấn', 0, 1, 1, 1), ledSeries],
    ports: [input('input', 'Chân nút', 'logic'), led], parts: ['button', 'resistor', 'led'], faults: { input: 'Rút dây nút', ledOut: faults.ledOut },
    formula: 'INPUT_PULLUP: thả = 1, nhấn xuống GND = 0. Sketch đảo mức.',
    prompt: 'Giữ nút ở 1 rồi rút dây nút. Vì sao chân vào lại đọc HIGH?',
    limit: 'Tiếp điểm lý tưởng, không có dội phím. LED dùng Vf = 2 V cố định.', source: ['Arduino · INPUT_PULLUP', 'https://docs.arduino.cc/built-in-examples/digital/InputPullupSerial'],
  },
  {
    ...circuit, id: 'ultrasonic', sample: 'ultrasonic', title: 'HC-SR04 → thời gian hồi âm',
    controls: [ctrl('distance', 'Khoảng cách', 'cm', 2, 400, 1, 42)],
    ports: [output('trig', 'Kích TRIG', 'µs'), input('echo', 'Xung ECHO', 'µs'), output('serial','Khoảng cách', 'cm')],
    parts: ['hc-sr04', 'resistor'], faults: { echo: 'Rút dây ECHO' },
    formula: 'Mô hình HC-SR04: t = 58 µs/cm × d; sketch đọc pulseIn rồi chia 58.',
    prompt: 'Đặt 42 cm. Ngắt đường ECHO và kiểm tra xem Serial còn trả khoảng cách không.',
    limit: 'Cảm biến ảo, không xét nhiệt độ, góc mặt phản xạ hay nhiễu. ECHO 5 V cần hạ mức theo board.',
    source: ['SparkFun · HC-SR04', 'https://cdn.sparkfun.com/datasheets/Sensors/Proximity/HCSR04.pdf'],
  },
  {
    ...electrical, id: 'rc-charge', title: 'RC · nạp tụ', spice: 'tran',
    controls: [ctrl('tau', 'Thời gian theo τ', 'τ', 0, 5, 0.05, 1), ctrl('cap', 'Điện dung', 'µF', 10, 22, 12, 10)],
    ports: [input('in','Nguồn bước','V'), output('out','Điện áp tụ','V')], parts: ['resistor', 'capacitor'],
    formula: 'τ = 1 kΩ × C; Vc(t) = 5 × (1 − exp(−t/τ)) V.',
    prompt: 'So sánh hai tụ tại 1τ: cùng điện áp, mất bao nhiêu mili giây?',
    limit: 'Ban đầu tụ chưa tích điện. Công thức dùng bước tức thời, SPICE lên nguồn trong 1 µs. Bỏ qua ESR và rò.', source: rc,
  },
  {
    ...electrical, id: 'rl-current', title: 'RL · dòng qua cuộn cảm', spice: 'tran',
    controls: [ctrl('tau', 'Thời gian theo τ', 'τ', 0, 5, 0.05, 1), ctrl('ind', 'Độ tự cảm', 'mH', 100, 220, 120, 100)],
    ports: [input('in','Nguồn bước','V'), output('l1','Dòng điện','mA')], parts: ['resistor'],
    formula: 'τ = L / 100 Ω; i(t) = 50 × (1 − exp(−t/τ)) mA.',
    prompt: 'Đổi cuộn cảm tại 1τ và so sánh thời gian với dòng đích 50 mA.',
    limit: 'Dòng ban đầu bằng 0. Công thức dùng bước tức thời; SPICE lên nguồn trong 1 µs. Bỏ qua điện trở dây và bão hòa.', source: rc,
  },
  {
    ...electrical, id: 'divider', title: 'Chia áp có tải', spice: 'op',
    controls: [ctrl('load', 'Điện trở tải', 'kΩ', 1, 100, 1, 10), ctrl('top','Điện trở trên','kΩ',1,20,1,10), ctrl('bottom','Điện trở dưới','kΩ',1,20,1,10)],
    ports: [input('in','Nguồn','V'), output('out','Điện áp trên tải','V')], parts: ['resistor'],
    formula: 'Rb = R₂ ∥ Rtải; Vout = 5 × Rb / (R₁ + Rb).',
    prompt: 'Tăng điện trở tải. Vì sao số đo tiến gần điện áp khi không tải?',
    limit: 'Nguồn 5 V lý tưởng, tải thuần trở. Không bao gồm dòng nạp của ngõ ADC.', source: divider,
  },
  {
    ...circuit, domain: 'Cơ điện', id: 'servo-pulse', sample: 'servo-pulse', title: 'Servo → tay quay → con trượt',
    controls: [ctrl('pulse', 'Độ rộng xung đặt', 'µs', 1000, 2000, 10, 1500), radius, rod],
    ports: [input('signal', 'Độ rộng mức cao', 'µs'), follower, carriage], parts: ['servo'], faults: { ledOut: 'Rút dây tín hiệu' },
    formula: 'θ ≈ 0,18 × (tµs − 1000)°; x = r cos θ + √(l² − r² sin²θ).',
    prompt: 'Thử 1.000, 1.500 và 2.000 µs. Liệu góc giữa có cho đúng nửa hành trình?',
    limit: 'Quy ước góc của Mạch Mở, không phải đặc tuyến SG90. Chỉ góc lệnh; con trượt lý tưởng, bỏ qua tải, kẹt và tốc độ.',
    source: ['Pololu · Xung servo', 'https://www.pololu.com/blog/16/electrical-characteristics-of-servos-and-introduction-to-the-servo-control-interface'],
  },
  {
    ...circuit, domain: 'Cơ điện', id: 'motor', sample: 'motor', title: 'Transistor → động cơ DC',
    controls: [ctrl('clock', 'Mốc đọc sau khi chạy', 'ms', 10, 3000, 10, 1000)],
    ports: [input('ledOut', 'Điều khiển', 'logic'), output('motor','Đường cấp tải','logic')], parts: ['dc-motor', 'transistor-bjt', 'resistor', 'diode'],
    faults: { ledOut: 'Rút dây điều khiển' },
    formula: 'Sketch đặt HIGH 2 giây rồi LOW 1 giây. Kiểm tra đường nguồn tải và khóa transistor theo net.',
    prompt: 'So sánh 1.000 và 2.500 ms. Thử rút dây khi code vẫn phát lệnh chạy.',
    limit: 'Chỉ xét đóng/ngắt, không tính dòng khởi động, quán tính, tốc độ hay mômen. Không cấp nguồn động cơ từ GPIO.',
    source: ['Arduino · Điều khiển động cơ', 'https://docs.arduino.cc/learn/electronics/transistor-motor-control/'],
  },
  {
    ...generic, id: 'encoder', title: 'Encoder vuông pha A/B', domain: 'Cơ điện', evidence: 'kinematic', parts: [],
    controls: [ctrl('angle', 'Góc từ mốc 0', '°', -360, 360, 1, 90), ctrl('ppr', 'Chu kỳ A mỗi vòng', 'PPR', 4, 60, 1, 12)],
    ports: [shaft, output('a', 'Kênh A', 'logic'), output('b', 'Kênh B', 'logic'), output('count','Bộ đếm ×4', 'cạnh')],
    formula: 'N = floor(θ × 4 × PPR / 360°). Chiều dương: 00 → 10 → 11 → 01.',
    prompt: 'Tăng 90° với 12 chu kỳ mỗi vòng. Đổi chiều và quan sát thứ tự A/B.',
    limit: 'Không có nhiễu, mất cạnh hoặc xung Z. Mốc 0 ở đầu ô 00; góc âm nhỏ nằm trong ô −1.',
    source: ['NI · Quadrature encoding', 'https://docs-be.ni.com/bundle/371747f/raw/resource/enus/371747f.pdf#page=55'],
  },
  {
    ...mechanical, id: 'gear', title: 'Cặp bánh răng ngoài', source: gears,
    controls: [turn, z1, ctrl('z2', 'Số răng bị động', 'răng', 18, 60, 1, 40), mod], ports: [shaft, follower],
    formula: 'θ₂ = −θ₁ z₁ / z₂; d = mz; a = (d₁ + d₂) / 2.',
    prompt: 'Quay đầu vào một vòng. Bánh 40 răng quay theo chiều nào so với bánh 20 răng?',
    limit: 'Tỷ số trên vòng chia, ký hiệu răng không phải biên dạng thân khai. Không xét khe hở hay tải.',
  },
  {
    ...mechanical, id: 'belt', title: 'Bộ truyền đai hở',
    source: ['MIT · Bộ truyền đai', 'https://pergatory.mit.edu/resources/FUNdaMENTALs%20Book%20pdf/FUNdaMENTALs%20Topic%205.PDF#page=12'],
    controls: [turn, ctrl('d1','Đường kính dẫn','mm',20,80,5,40), ctrl('d2','Đường kính bị dẫn','mm',20,100,5,80)],
    ports: [shaft, follower], formula: 'Không trượt: θ₂ = θ₁ d₁ / d₂; s = πd₁θ₁/360°.',
    prompt: 'So sánh dấu góc ra của đai hở và bánh răng ngoài có cùng tỷ số.',
    limit: 'Đường kính tính trên vòng làm việc; bỏ qua trượt, độ dày và độ giãn của đai.',
  },
  {
    ...mechanical, id: 'rack', title: 'Bánh răng → thanh răng', source: gears,
    controls: [turn, z1, mod], ports: [shaft, carriage],
    formula: 'x = πmz × θ / 360°; một vòng dịch z bước răng.',
    prompt: 'Giữ số răng không đổi, tăng môđun gấp đôi và so sánh quãng dịch.',
    limit: 'Thanh phía trên, góc dương theo chiều kim đồng hồ. Hình là cửa sổ chuyển động; không xét giới hạn ray.',
  },
  {
    ...mechanical, id: 'screw', title: 'Vít me → đai ốc',
    controls: [turn, ctrl('lead', 'Bước tiến mỗi vòng', 'mm/vòng', 1, 12, 1, 8)], ports: [shaft, carriage],
    formula: 'x = bước tiến × θ / 360°. Bước tiến có thể khác bước ren.',
    prompt: 'Với bước tiến 8 mm/vòng, quay 540° và đọc quãng dịch của đai ốc.',
    limit: 'Đai ốc bị chặn xoay; chọn chiều dương theo trục +x. Không xét độ rơ, lực, hay dạng ren để chế tạo.',
    source: ['Thomson · Lead và pitch', 'https://www.thomsonlinear.com/en/training/ball_screws/lead_vs_pitch'],
  },
  {
    ...mechanical, id: 'crank', title: 'Tay quay → con trượt',
    controls: [turn, radius, rod], ports: [shaft, carriage],
    formula: 'x = r cos θ + √(l² − r² sin²θ); hành trình bằng 2r.',
    prompt: 'So sánh x tại 0° và 180°. Thay chiều dài thanh truyền có làm thay đổi hành trình?',
    limit: 'Nhánh nghiệm bên phải tâm trục, không lệch tâm, l > r. Chỉ vị trí, không tính lực hay va chạm.',
    source: ['CMU · Cơ cấu phẳng', 'https://www.cs.cmu.edu/~rapidproto/mechanisms/chpt5.html'],
  },
  {
    ...mechanical, id: 'lever', title: 'Đòn bẩy cân bằng',
    controls: [ctrl('force', 'Lực vào', 'N', 1, 100, 1, 20), ctrl('arm1','Cánh tay vào','mm',20,120,5,100), ctrl('arm2','Cánh tay ra','mm',20,120,5,50)],
    ports: [input('force','Lực vào','N'), output('load','Tải cân bằng','N')],
    formula: 'F₁a₁ = F₂a₂; mômen mỗi bên M = Fa.',
    prompt: 'Thu ngắn cánh tay đòn phía tải còn một nửa. Lực cân bằng thay đổi thế nào?',
    limit: 'Chỉ cân bằng tĩnh, lực vuông góc với đòn. Bỏ qua tự trọng và ma sát ở điểm tựa.',
  },
]

export function findMotionModel(id: string) {
  return motionModels.find(model => model.id === id)
}
