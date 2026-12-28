# Báo cáo cuối: nâng cấp Mạch Mở (28/12/2026)

## 1. Tổng quan
Hai lỗi P0 làm mất bài của học viên đã được sửa và kiểm trên cả 28 board. Trong 27 mục, 24 mục tự kiểm chứng xong, 2 mục xong một phần (G14, G25), 1 mục bị chặn (G26). Chưa commit, chưa phát hành.

## 2–4. Lỗi nghiêm trọng, nguyên nhân, cách sửa
| Lỗi | Nguyên nhân | Cách sửa |
|---|---|---|
| Sửa code xong không lưu được trên 17/28 board | Sửa code làm mạch rời khỏi mẫu; bộ đọc khi đó từ chối cách gắn chân vẫn đúng | Nhận mọi cách gắn chân đã duyệt của board; không nới điều kiện nguồn và GND |
| Tệp tải về không nhập lại được | Cùng bước kiểm ở trên | Cùng cách sửa; thêm hộp khôi phục nêu rõ trường sai |
| Lỗi code mà vẫn ghi "sẵn sàng" | Mỗi vùng tự tính trạng thái | Một nguồn trạng thái duy nhất |
| Nút gần như không đọc được trong hộp Cách chạy mạch | Màu chữ gần trùng màu nền | Đổi màu, kiểm bằng axe |

## 5–6. Nâng cấp và chức năng mới
- Vùng mạch lớn hơn gấp đôi trên laptop 1366×768 và 1280×720; code, số đo và mạch cùng nằm trên một màn hình.
- 19 nhóm lỗi có Thấy gì, Vì sao, Sửa và nút "Chỉ chỗ sai".
- 3 bài dự đoán, 6 bài "Làm hỏng thử", chấm bằng cách chạy mạch.
- Giáo viên tạo bài từ mạch đang mở và gửi bằng tệp.
- Bảng điểm nối, tô dòng code đang chạy, đồng hồ đo mạng điện trở.
- Kiểm trước khi lắp thật, lọc mẫu theo linh kiện đang có.
- Sửa giúp netlist SPICE, bảng độ chính xác 27 bài.

## 7. Kiến trúc
Logic mới nằm trong các module không phụ thuộc React. Không thêm thư viện hay lõi mô phỏng. `FreestyleBench.tsx` vẫn hơn 2.400 dòng (I05). Chi tiết: [IMPLEMENTATION.md](IMPLEMENTATION.md), [DECISIONS.md](DECISIONS.md).

## 8–9. G01–G27 và Q01–Q27
Xem [PROGRESS.md](PROGRESS.md) và mục Q01–Q27 trong [TEST-REPORT.md](TEST-REPORT.md).

## 10. 28 board
28/28 lưu, tải lại, xuất và nhập lại đúng trên giao diện thật ở 1366×768.

## 11. Bảo toàn dữ liệu
Không đổi khóa lưu hay định dạng tệp. Bản hỏng không ghi đè bản đang có. Khi hai tab xung đột, người dùng chọn và cả hai bản được giữ. Xem [DATA-MIGRATION.md](DATA-MIGRATION.md).

## 12. Mô phỏng
27 bài đối chiếu với công thức đều trong sai số công bố. Cầu chia áp 5 V với hai trở 1 kΩ đọc 2,5 V ngay trên bàn.

## 13–15. Giao diện trước và sau
| Cửa sổ | Trước | Sau |
|---|---|---|
| 1366×768 | 23,6% | 51,4% |
| 1280×720 | 22,3% | 50,2% |
| 1920×1080 | 30,1% | 56,6% |
| 683×384 | cao khoảng 87 px | cao 220 px |

Ảnh trước: `.tmp/up/before/`. Ảnh sau: `.tmp/up/final/`.

## 16. Hiệu năng
Khoảng 60 khung hình/giây ở cả hai bản. Khung dài nhất giảm từ 33 xuống 17 ms. Mở trang và dựng mẫu chậm hơn khoảng 0,2 giây. Chọn lần lượt mọi chân trong 3D trên board nhiều chân chậm hơn (I10).

## 17. Màn hình nhỏ và khả năng tiếp cận
Không tràn ngang, không nút chồng ở các cỡ đã quét. axe không báo lỗi ở 1366 px trên 48 đường dẫn. Chưa thử trình đọc màn hình thật.

## 18. Kiểm thử
Typecheck và `build:local` đạt. Unit 1715/1762 đạt, 38 bỏ qua, 9 không đạt có sẵn. E2E trên bản build: hơn 820 ca đạt. E2E cần Vite dev: 583/584. Dự án không có linter.

## 19. Tệp đã đổi
19 tệp trong `src` và `e2e` được sửa, cộng các tệp mới trong `src`, `tests`, `e2e` và thư mục này. Danh sách: `git status`.

Bốn ca e2e cũ được đổi thao tác vì bố cục mới, không nới điều kiện kiểm (D03).

**Sự cố khi kiểm thử:** ca e2e cũ ghi ảnh vào `docs/`. 24 ảnh vốn sạch bị đổi, trả lại được bằng lệnh trong [RESUME.md](RESUME.md). 9 ảnh đã có thay đổi chưa commit từ trước bị ghi đè; bản đó không còn (I11).

## 20. Chưa kiểm chứng được
Người học thật, giáo viên, trình đọc màn hình, board thật, trình duyệt ngoài Chromium, firmware A2–A12 (thiếu tệp dựng sẵn).

## 21. Cần chủ dự án quyết
- Commit và phát hành.
- G25: hai giáo viên xác nhận bảng ghép chương trình.
- G26: chốt một revision Mơ Bot và SHA-256.

## 22. Cách chạy
`npm.cmd run build:local`, rồi `npm.cmd run preview -- --host 127.0.0.1 --port 5210`. Mở http://127.0.0.1:5210/build/freestyle

## 23. Quay lui
Chưa có gì được phát hành nên trang công khai không bị ảnh hưởng. Bản gốc của các tệp nguồn nằm ở `.tmp/up/backup/`, kèm `manifest.sha256`.

## 24. Mức sẵn sàng
| Mức | Trạng thái |
|---|---|
| Phần mềm xong | Xong, trừ phần còn lại của G14, G25, G26 |
| Tự kiểm chứng nội bộ | Xong, với các giới hạn ở mục 20 |
| Sẵn sàng rà soát độc lập | Có |
| Đủ điều kiện phát hành | Chưa: cần rà soát độc lập và cổng `check:public-release` |
| Xác nhận trên phần cứng | Chưa |
