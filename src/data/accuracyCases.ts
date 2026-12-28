/** Circuits whose answer is known by hand. The same list feeds the automated check and the public page. */
export type AccuracyCase = {
  id: string
  group: 'Định luật Ohm' | 'Nối tiếp, song song' | 'Chia áp' | 'RC' | 'RL' | 'Xoay chiều' | 'Giới hạn mô hình'
  title: string
  netlist: string
  /** Node voltage v(x) or source current i(v1), read at `at`: seconds for .tran, hertz for .ac. */
  read: string
  at?: number
  formula: string
  expected: number
  unit: 'V' | 'A'
  /** Relative tolerance. */
  tolerance: number
  limit: string
}

const ideal = 'Linh kiện lý tưởng, nguồn không có nội trở.'
const op = (title: string, ...lines: string[]) => [title, ...lines, '.op', '.end'].join('\n')
const step = (title: string, stop: string, ...lines: string[]) => [title, 'V1 in 0 PULSE(0 5 0 1n 1n 10 20)', ...lines, `.tran ${stop}`, '.end'].join('\n')
const ac = (title: string, frequency: number, ...lines: string[]) => [title, 'V1 in 0 DC 0 AC 1', ...lines, `.ac lin 1 ${frequency} ${frequency * 1.0001}`, '.end'].join('\n')
const tau = Math.E

export const accuracyCases: readonly AccuracyCase[] = [
  { id: 'ohm-1k', group: 'Định luật Ohm', title: '5 V qua 1 kΩ', netlist: op('ohm 1k', 'V1 a 0 DC 5', 'R1 a 0 1k'), read: 'i(v1)', formula: 'I = 5 / 1000', expected: 0.005, unit: 'A', tolerance: 0.001, limit: ideal },
  { id: 'ohm-220', group: 'Định luật Ohm', title: '3,3 V qua 220 Ω', netlist: op('ohm 220', 'V1 a 0 DC 3.3', 'R1 a 0 220'), read: 'i(v1)', formula: 'I = 3,3 / 220', expected: 0.015, unit: 'A', tolerance: 0.001, limit: ideal },
  { id: 'ohm-current-source', group: 'Định luật Ohm', title: '2 mA qua 1,5 kΩ', netlist: op('current source', 'I1 0 a DC 2m', 'R1 a 0 1.5k'), read: 'v(a)', formula: 'U = 0,002 × 1500', expected: 3, unit: 'V', tolerance: 0.001, limit: ideal },
  { id: 'series-3', group: 'Nối tiếp, song song', title: 'Ba điện trở nối tiếp', netlist: op('series', 'V1 a 0 DC 12', 'R1 a b 1k', 'R2 b c 2k', 'R3 c 0 3k'), read: 'i(v1)', formula: 'I = 12 / (1000 + 2000 + 3000)', expected: 0.002, unit: 'A', tolerance: 0.001, limit: ideal },
  { id: 'series-drop', group: 'Nối tiếp, song song', title: 'Điện áp trên điện trở cuối', netlist: op('series drop', 'V1 a 0 DC 12', 'R1 a b 1k', 'R2 b c 2k', 'R3 c 0 3k'), read: 'v(c)', formula: 'U = 0,002 × 3000', expected: 6, unit: 'V', tolerance: 0.001, limit: ideal },
  { id: 'parallel-2', group: 'Nối tiếp, song song', title: 'Hai điện trở 1 kΩ song song', netlist: op('parallel', 'V1 a 0 DC 5', 'R1 a 0 1k', 'R2 a 0 1k'), read: 'i(v1)', formula: 'I = 5 / 500', expected: 0.01, unit: 'A', tolerance: 0.001, limit: ideal },
  { id: 'series-parallel', group: 'Nối tiếp, song song', title: 'Mạch hỗn hợp', netlist: op('mixed', 'V1 a 0 DC 9', 'R1 a b 1k', 'R2 b 0 3k', 'R3 b 0 1.5k'), read: 'v(b)', formula: '3k // 1,5k = 1k; U = 9 / 2', expected: 4.5, unit: 'V', tolerance: 0.001, limit: ideal },
  { id: 'divider-equal', group: 'Chia áp', title: '5 V, hai điện trở 1 kΩ', netlist: op('divider', 'V1 in 0 DC 5', 'R1 in out 1k', 'R2 out 0 1k'), read: 'v(out)', formula: 'U = 5 × 1 / 2', expected: 2.5, unit: 'V', tolerance: 0.01, limit: ideal },
  { id: 'divider-echo', group: 'Chia áp', title: 'Hạ 5 V còn mức 3,3 V', netlist: op('divider echo', 'V1 in 0 DC 5', 'R1 in out 1k', 'R2 out 0 2k'), read: 'v(out)', formula: 'U = 5 × 2 / 3', expected: 10 / 3, unit: 'V', tolerance: 0.001, limit: ideal },
  { id: 'divider-loaded', group: 'Chia áp', title: 'Cầu chia áp có tải 1 kΩ', netlist: op('divider load', 'V1 in 0 DC 5', 'R1 in out 1k', 'R2 out 0 1k', 'R3 out 0 1k'), read: 'v(out)', formula: 'U = 5 × 500 / 1500', expected: 5 / 3, unit: 'V', tolerance: 0.001, limit: ideal },
  { id: 'rc-1tau', group: 'RC', title: 'Tụ nạp sau 1τ', netlist: step('rc 1tau', '1u 5m 0 1u', 'R1 in out 1k', 'C1 out 0 1u'), read: 'v(out)', at: 0.001, formula: 'U = 5 (1 − e⁻¹)', expected: 5 * (1 - 1 / tau), unit: 'V', tolerance: 0.005, limit: 'Sườn nguồn 1 ns, tụ không rò.' },
  { id: 'rc-3tau', group: 'RC', title: 'Tụ nạp sau 3τ', netlist: step('rc 3tau', '1u 5m 0 1u', 'R1 in out 1k', 'C1 out 0 1u'), read: 'v(out)', at: 0.003, formula: 'U = 5 (1 − e⁻³)', expected: 5 * (1 - tau ** -3), unit: 'V', tolerance: 0.005, limit: 'Sườn nguồn 1 ns, tụ không rò.' },
  { id: 'rc-10k-100u', group: 'RC', title: '10 kΩ và 100 µF sau 1 s', netlist: step('rc slow', '1m 3 0 1m', 'R1 in out 10k', 'C1 out 0 100u'), read: 'v(out)', at: 1, formula: 'τ = 1 s; U = 5 (1 − e⁻¹)', expected: 5 * (1 - 1 / tau), unit: 'V', tolerance: 0.005, limit: 'Tụ hóa thật lệch trị số tới 20% và có dòng rò.' },
  { id: 'rc-discharge', group: 'RC', title: 'Tụ xả sau 1τ', netlist: 'rc discharge\nV1 in 0 PULSE(5 0 0 1n 1n 10 20)\nR1 in out 1k\nC1 out 0 1u\n.tran 1u 5m 0 1u\n.end', read: 'v(out)', at: 0.001, formula: 'U = 5 e⁻¹', expected: 5 / tau, unit: 'V', tolerance: 0.005, limit: 'Sườn nguồn 1 ns, tụ không rò.' },
  { id: 'rl-1tau', group: 'RL', title: 'Dòng qua cuộn cảm sau 1τ', netlist: step('rl 1tau', '10n 50u 0 10n', 'R1 in a 100', 'L1 a 0 1m'), read: 'i(v1)', at: 1e-5, formula: 'τ = L/R = 10 µs; I = 0,05 (1 − e⁻¹)', expected: 0.05 * (1 - 1 / tau), unit: 'A', tolerance: 0.005, limit: 'Cuộn cảm không có điện trở dây.' },
  { id: 'rl-voltage', group: 'RL', title: 'Điện áp cuộn cảm sau 2τ', netlist: step('rl 2tau', '10n 50u 0 10n', 'R1 in a 100', 'L1 a 0 1m'), read: 'v(a)', at: 2e-5, formula: 'U = 5 e⁻²', expected: 5 * tau ** -2, unit: 'V', tolerance: 0.005, limit: 'Cuộn cảm không có điện trở dây.' },
  { id: 'rl-steady', group: 'RL', title: 'Cuộn cảm ở trạng thái ổn định', netlist: op('rl steady', 'V1 in 0 DC 5', 'R1 in a 100', 'L1 a 0 1m'), read: 'i(v1)', formula: 'I = 5 / 100', expected: 0.05, unit: 'A', tolerance: 0.001, limit: 'Cuộn cảm không có điện trở dây.' },
  { id: 'sine-quarter', group: 'Xoay chiều', title: 'Sóng sin 50 Hz tại 5 ms', netlist: 'sine\nV1 in 0 SIN(0 5 50)\nR1 in 0 1k\n.tran 10u 40m 0 10u\n.end', read: 'v(in)', at: 0.005, formula: 'U = 5 sin(2π × 50 × 0,005)', expected: 5, unit: 'V', tolerance: 0.001, limit: ideal },
  { id: 'sine-period', group: 'Xoay chiều', title: 'Sóng sin 50 Hz tại 21 ms', netlist: 'sine period\nV1 in 0 SIN(0 5 50)\nR1 in 0 1k\n.tran 10u 40m 0 10u\n.end', read: 'v(in)', at: 0.021, formula: 'Chu kỳ 20 ms; U = 5 sin(18°)', expected: 5 * Math.sin(Math.PI / 10), unit: 'V', tolerance: 0.002, limit: ideal },
  { id: 'rc-cutoff', group: 'Xoay chiều', title: 'Lọc thông thấp tại tần số cắt', netlist: ac('lowpass', 159.1549, 'R1 in out 1k', 'C1 out 0 1u'), read: 'v(out)', at: 159.1549, formula: '|U| = 1 / √2 tại f = 1 / (2πRC)', expected: Math.SQRT1_2, unit: 'V', tolerance: 0.002, limit: 'Biên độ tín hiệu nhỏ, nguồn 1 V.' },
  { id: 'rc-decade', group: 'Xoay chiều', title: 'Lọc thông thấp tại 10 lần tần số cắt', netlist: ac('lowpass 10x', 1591.549, 'R1 in out 1k', 'C1 out 0 1u'), read: 'v(out)', at: 1591.549, formula: '|U| = 1 / √(1 + 10²)', expected: 1 / Math.sqrt(101), unit: 'V', tolerance: 0.002, limit: 'Biên độ tín hiệu nhỏ, nguồn 1 V.' },
  { id: 'open-node', group: 'Giới hạn mô hình', title: 'Đầu hở qua 1 MΩ', netlist: op('open', 'V1 in 0 DC 5', 'R1 in out 1Meg', 'R2 out 0 1000Meg'), read: 'v(out)', formula: 'U = 5 × 1000 / 1001', expected: 5 * 1000 / 1001, unit: 'V', tolerance: 0.002, limit: 'Solver thêm điện dẫn rất nhỏ ở mỗi nút. Đồng hồ thật 10 MΩ sẽ kéo điểm này xuống.' },
]

/** Timing of the sketch interpreter and the logic rules, checked without the analog solver. */
export type LogicCase = { id: string; title: string; formula: string; expected: number; unit: 'ms' | '%' | 'mức'; tolerance: number; limit: string }
const virtual = 'Đồng hồ ảo: lệnh tốn 0 thời gian, chỉ delay() cộng thời gian. Board thật sẽ dài hơn một chút.'
export const logicCases: readonly LogicCase[] = [
  { id: 'blink-period', title: 'Chu kỳ nháy với delay(500) hai lần', formula: 'T = 500 + 500', expected: 1000, unit: 'ms', tolerance: 0.01, limit: virtual },
  { id: 'blink-duty', title: 'Tỉ lệ sáng với delay(200), delay(800)', formula: '200 / 1000', expected: 20, unit: '%', tolerance: 0.01, limit: virtual },
  { id: 'pwm-duty', title: 'analogWrite(9, 64)', formula: '64 / 255', expected: 64 / 255 * 100, unit: '%', tolerance: 0.01, limit: 'Tỉ lệ do code đặt, không phải sóng PWM thật.' },
  { id: 'pullup-released', title: 'INPUT_PULLUP khi thả nút', formula: 'HIGH = 1', expected: 1, unit: 'mức', tolerance: 0, limit: 'Không mô phỏng dội phím.' },
  { id: 'pullup-pressed', title: 'INPUT_PULLUP khi nhấn nút về GND', formula: 'LOW = 0', expected: 0, unit: 'mức', tolerance: 0, limit: 'Không mô phỏng dội phím.' },
]
