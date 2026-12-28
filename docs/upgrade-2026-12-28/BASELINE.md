# Baseline trước nâng cấp (28/12/2026)

- Nơi làm việc: worktree `.tmp/mr`, nhánh `codex/mach-mo-web-dec23`, HEAD `fbdc911` (bằng `origin/main`, là bản đang công khai).
- Không commit, push hay deploy. Checkout gốc (nhánh `hardware/mobot-a04-fit-gamepad`) có việc dở của người khác nên không đụng tới.
- Tệp đã thay đổi sẵn trước phiên này: `.tmp/up/base/status-before.txt`. Chúng được giữ nguyên.
- Bản sao để quay lui: `.tmp/up/backup/` (SHA-256 trong `manifest.sha256`).

## Kiểm thử nền
| Kiểm tra | Kết quả |
|---|---|
| Typecheck | Đạt |
| `tests/*.test.mjs` (chạy 5 phần song song) | 1705 test: 1646 đạt, 21 không đạt, 38 bỏ qua |

Các test không đạt có sẵn trước khi sửa mã:
- Thiếu tệp nguồn hoặc lệch SHA nguồn: R2C, R5, R6 (2), R14.1, R15, R19.1, R35.
- Uno A1: tệp trên đĩa dùng CRLF nên lệch hash; nội dung trong Git khớp.
- `tests/new-capabilities.test.mjs`: phần còn lại. Vite quét quá lâu ở bước nạp nên cả tệp hỏng dây chuyền; xem TEST-REPORT.

## Đo giao diện trước nâng cấp
ESP32 DevKit V1, mẫu Nháy LED, đang chạy, bản build cục bộ. Vùng mạch là khung vẽ nhìn thấy chia cho toàn cửa sổ.

| Cửa sổ | Khung mạch (px) | Tỷ lệ |
|---|---|---|
| 1920×1080 | 1114×561 | 30,1% |
| 1366×768 | 782×317 | 23,6% |
| 1280×720 | 730×281 | 22,3% |
| 1024×768 | 530×317 | 21,4% |
| 683×384 | vùng nhìn thấy cao khoảng 87 px | bị cắt |
| 390×844 | 335×479 | 48,7% |
