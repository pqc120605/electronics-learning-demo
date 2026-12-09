// MM-SPICE-RED-LED-REFERENCE-R1, approved SHA-256
// B645961CA255E548C1E385519FAD858AF2510568DF62BF9882438226973332C5.
// A one-point educational calibration, not Kingbright's SPICE parameters.
export const spiceLedReferenceR1 = {
  id: 'red-led-dc-r1',
  name: 'LED đỏ · tham chiếu DC 25 °C',
  description: 'Mô hình giáo dục tại 25 °C, khớp một điểm danh định 1,9 V/10 mA của WP7113ID. N, RS và IS là tham số tự chọn/tính, không phải model hãng; chưa kiểm dung sai, nhiệt, quang hay board thật.',
  sourceUrl: 'https://www.kingbrightusa.com/images/catalog/SPEC/WP7113ID.pdf',
  netlist: `Educational red LED DC reference R1 - not manufacturer SPICE
V1 VIN 0 DC 5
R1 VIN ANODE 330
D1 ANODE 0 MM_RED_LED_R1
.model MM_RED_LED_R1 D(IS=6.121403751e-18 N=2 RS=10 TNOM=25)
.temp 25
.op
.end`,
} as const
