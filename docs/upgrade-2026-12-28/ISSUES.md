# Việc còn mở
| Mã | Mức | Nội dung | Bằng chứng | Hướng xử lý |
|---|---|---|---|---|
| I01 | P2 | 9 ca unit không đạt có sẵn: tệp nguồn thiếu hoặc lệch SHA. Riêng ca `unoA1Spice.ts` do tệp trên đĩa dùng CRLF, nội dung trong Git khớp hash | TEST-REPORT | Lấy lại tệp với xuống dòng LF; bổ sung tệp nguồn thiếu |
| I02 | P2 | 4 ca `board-inspection-presentation` (300, 345 ×2, 470) không đạt trên cả bản gốc lẫn bản mới | TEST-REPORT | Xem lại cách bản build nạp hình học board; ca kiểm có thể lệch với bản build |
| I03 | P2 | Ca firmware A2–A12 không chạy được vì máy này thiếu tệp firmware dựng sẵn | TEST-REPORT | Dựng firmware theo hướng dẫn của dự án rồi chạy lại |
| I04 | P3 | 1024×768: vùng mạch 47,7%, dưới 50% | BASELINE, TEST-REPORT | Không thuộc ngưỡng yêu cầu; cân nhắc thu bảng code |
| I05 | P3 | `FreestyleBench.tsx` hơn 2.400 dòng | mã nguồn | Tách theo vùng sau khi các ca e2e ổn định |
| I06 | P3 | Dự án không có linter | `package.json` | Cần chủ dự án quyết có thêm công cụ hay không |
| I07 | — | G25 cần giáo viên xác nhận | `G25-…-DU-THAO.md` | Hai giáo viên |
| I08 | — | G26 cần chủ dự án chốt một revision và SHA-256 | `G26-MO-BOT-2D-DAC-TA.md` | Chủ dự án |
| I09 | — | Chưa thử trình đọc màn hình thật, người học thật, board thật | — | Cần người và thiết bị |
| I10 | P3 | Chọn lần lượt mọi chân trong 3D trên board nhiều chân chậm hơn bản gốc 17% (Mega) và 41% (NUCLEO), mỗi bản đo một lượt | TEST-REPORT | Đo lại trên máy có GPU; khung 3D lớn hơn là khả năng cần xét trước |
| I11 | P2 | Ca e2e cũ ghi ảnh chụp thẳng vào `docs/`. Lượt chạy này đã đổi 24 ảnh vốn sạch (danh sách: `anh-e2e-ghi-de.txt`) và ghi đè 9 ảnh đã có thay đổi chưa commit từ trước; bản cũ của 9 ảnh đó không còn | `git status` | Trả 24 ảnh bằng lệnh trong RESUME. Sửa các ca để ghi vào `.tmp/` |
| I12 | P3 | Câu "Thử nút hoặc thanh trượt" vẫn hiện khi mạch không có nút hay thanh trượt | ảnh 1366×768 | Đổi câu theo linh kiện có trong mạch |
| I13 | P3 | `j5-top-view-r21` chưa chạy trên Vite dev | TEST-REPORT | Chạy lại với máy chủ dev |
