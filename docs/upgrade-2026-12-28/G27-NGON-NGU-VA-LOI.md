# G27. Thêm ngôn ngữ và lõi mô phỏng — báo cáo quyết định

**Quyết định: chưa ghép thêm lõi nào trong đợt này.** Mở một thử nghiệm riêng cho MicroPython trên Pico bằng `rp2040js`, vì dự án đã có sẵn lõi này.

## Hiện có (đọc từ mã)
| Lõi | Giấy phép | Dùng cho |
|---|---|---|
| Trình thông dịch C++ rút gọn (tự viết) | của dự án | 28 board trên bàn, thời gian ảo |
| `avr8js` | MIT | HEX cho AVR |
| `rp2040js` | MIT | UF2 cho RP2040 |
| ngspice WASM (`eecircuit-engine`) | xem `THIRD-PARTY-NOTICES.txt` | Netlist SPICE |

## Ứng viên
Cột "Bằng chứng" ghi đúng mức đã kiểm: README là đọc tài liệu, chưa chạy.

| Ứng viên | Board | Trình duyệt | Offline | Giấy phép | Tương thích | Bằng chứng |
|---|---|---|---|---|---|---|
| MicroPython trên `rp2040js` (MM-348) | Pico | Có | Có, nếu tự phục vụ firmware | MIT cho lõi; firmware cần kiểm riêng | Cao, lõi đã có | README; hệ tệp chưa hỗ trợ hết |
| Lõi ESP32 bằng Rust (MM-092) | ESP32 | Có | Chưa rõ | MIT; ROM cần xét riêng | Trung bình | README |
| Lõi ESP32 (MM-142) | ESP32 | Chưa thử | Chưa rõ | MIT; người dùng tự thêm ROM | Trung bình | README |
| Lõi ESP32 xác định (MM-154) | ESP32 | Chưa thử | Chưa rõ | Apache-2.0 | Trung bình, hợp cho kiểm thử | README |

**Chưa đo:** hiệu năng, độ chính xác và kích thước tải của cả bốn ứng viên. Không có số nào được ước đoán ở đây.

## Vì sao chưa ghép
- Người mới đang vướng ở lắp mạch và tìm lỗi, không ở số lượng lõi.
- Bản dựng đã nặng; thêm lõi ESP32 phải kiểm ROM và giấy phép trước.
- Mỗi lõi mới kéo theo bộ kiểm thử cho từng board.

## Điều kiện để mở lại
1. Thử MicroPython trên Pico trong nhánh riêng: nháy LED đúng 1 Hz ±1%, có nút dừng, tải firmware chỉ khi người dùng chọn.
2. Ghi số đo: kích thước tải, thời gian khởi động, khung hình khi chạy.
3. Với ESP32: có văn bản cho phép phân phối ROM, hoặc lõi không cần ROM.
