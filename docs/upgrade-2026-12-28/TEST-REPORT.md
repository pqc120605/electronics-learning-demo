# Báo cáo kiểm thử (28/12/2026)

Mã nguồn: worktree `.tmp/mr`, nhánh `codex/mach-mo-web-dec23`, HEAD `fbdc911` cộng các thay đổi chưa commit. "Bản gốc" là HEAD chưa sửa, dựng riêng để so sánh. Đây là tự kiểm, không phải rà soát độc lập.

## Tổng hợp
| Kiểm tra | Kết quả |
|---|---|
| Typecheck (`tsc`) | Đạt |
| `npm.cmd run build:local` | Đạt |
| Lint | Không có: dự án không cài linter |
| Unit và tích hợp | 1762 ca: 1715 đạt, 9 không đạt (có sẵn), 38 bỏ qua |
| E2E trên bản build | Hơn 820 ca khác nhau đã đạt; các ca không đạt nêu bên dưới |
| E2E cần Vite dev | 584 ca: 583 đạt, 1 không đạt giống hệt trên bản gốc. Không tính `j5-top-view-r21` |
| `check:public-release` | Không chạy, không đụng tới |

## Unit không đạt: 9 ca, đều có trong lần chạy trước khi sửa
Pico R15, R19.1, R35, R5, R6 (2 ca), R14.1, R2C, Uno A1. Ca Uno A1 so SHA của tệp trên đĩa dùng CRLF; nội dung trong Git khớp hash. Trước khi sửa: 1705 ca, 1646 đạt, 21 không đạt. 12 ca còn lại của `new-capabilities` nay đạt; chúng từng hỏng dây chuyền vì Vite nạp quá lâu.

## E2E không đạt và lý do
| Ca | Kết luận |
|---|---|
| `board-inspection-presentation` 300, 345 (2 ca), 470 | Không đạt giống hệt trên bản gốc |
| `board-inspection` "reusing the inspector" | Không đạt giống hệt trên bản gốc: không nạp được `react-dom.js` của Vite |
| `a2`–`a12` | Thiếu tệp firmware dựng sẵn trên máy này; chưa kiểm chứng được |
| `j5-top-view-r21` | Trên bản build không chạy được vì cần Vite dev |
| `j5-top-view-r21` trên Vite dev | Chưa chạy đủ 16 ca, chưa kết luận |
| `bench-full-pins` Mega 2560, NUCLEO-F401RE | Hết 180 giây khi chạy đông; đạt khi chạy riêng (51,5 và 54,7 giây; bản gốc 43,9 và 38,8 giây) |
| `frontend-audit` 109 | Trượt một lần khi chạy đông; chạy lặp 6/6 đạt trên cả hai bản |

Các ca trượt khi chạy đông (3D nạp chậm, máy từng cạn RAM) đều được chạy lại riêng.

### Hồi quy do bản nâng cấp gây ra, đã sửa
- Nano Every: nút "Mặt dưới" bị đẩy khỏi màn hình nên kéo dây từ mặt dưới hỏng. Nút giờ nằm trên góc khung mạch.
- Kệ và thanh dạng sóng làm hỏng một số ca `assembly-*`. Đã sửa bố cục.

### Ca kiểm cũ đã đổi
`bench-focus`, `sample-compatibility`, `freestyle-views`: thêm một lần bấm "Mở kệ". `assembly-3d-repair`: đổi tọa độ chạm. Không bỏ hay nới điều kiện nào (DECISIONS D03).

## 28 board
Chạy trên giao diện thật ở 1366×768: dựng mẫu, thêm dòng code, tải lại, xuất tệp, xóa bàn, nhập lại, so mạch và code. **28/28 đạt**, mỗi board 4 dây. Trước khi sửa: 11/28 lưu được trên trang công khai.

## 15 hành trình
| Mã | Kết quả | Ca kiểm |
|---|---|---|
| J01 Trang chủ, LED, bài học | Đạt | `bench-journeys` |
| J02 ESP32: mẫu, sửa, chạy, lưu, tải lại | Đạt | `freestyle-save-recovery` |
| J03 Xuất, nhập | Đạt | `freestyle-save-recovery` |
| J04 Bỏ GND, xem lý do, chỉ chỗ sai | Đạt | `bench-diagnosis` |
| J05 Lỗi cú pháp | Đạt | `bench-diagnosis` |
| J06 Chọn cùng linh kiện ở 2D, sơ đồ, 3D | Đạt | `bench-diagnosis` |
| J07 Cầu chia áp | Đạt, 2,5 V trên bàn Uno | `bench-journeys`, `bench-tools` |
| J08 Mạch RC | Đạt | `accuracy-cases` |
| J09 Hoàn tác, làm lại, tải lại | Đạt | `bench-journeys` |
| J10 Tệp hỏng | Đạt | `freestyle-save-recovery` |
| J11 Bài dự đoán | Đạt | `bench-learning` |
| J12 Bài làm hỏng thử | Đạt | `bench-learning` |
| J13 Bài của giáo viên | Đạt | `bench-learning` |
| J14 Điện thoại | Đạt | `bench-diagnosis` |
| J15 Bộ nhớ đầy, hai tab | Đạt | `bench-journeys`, `freestyle-save-recovery` |

## Q01–Q27
| Mã | Kết quả |
|---|---|
| Q01, Q02 | Đạt 28/28 ở 1366×768. Chưa lặp cả 28 board ở 1280×720 và 390×844 |
| Q03–Q13 | Đạt trên ESP32 DevKit V1. Uno được phủ bởi các ca e2e cũ, không lặp đủ từng câu |
| Q14 | Đạt một phần: cầu chia áp đọc 2,5 V; mạng có LED, tụ báo "Chưa đo được" |
| Q15–Q24 | Đạt |
| Q25 | Chưa đạt: cần hai giáo viên |
| Q26 | Bị chặn: chưa có cấu hình được duyệt |
| Q27 | Đạt: có báo cáo quyết định, chưa ghép lõi |

## Mô phỏng
27 bài đối chiếu với công thức, tất cả trong sai số đã công bố (`accuracy-cases`).

## Bố cục (vùng mạch trên toàn cửa sổ)
| Cửa sổ | Trước | Sau |
|---|---|---|
| 1920×1080 | 30,1% | 56,6% |
| 1440×900 | chưa đo | 53,7% |
| 1366×768 | 23,6% | 51,4% |
| 1280×720 | 22,3% | 50,2% |
| 1024×768 | 21,4% | 47,7% |
| 683×384 | cao khoảng 87 px | cao 220 px |
| 390×844 | 48,7% | 48,7%, bắt đầu ở 27% chiều cao |

Không có nút chồng nhau hay tràn ngang ở các cỡ đã quét, gồm 1536×864, 768×1024, 430×932, 360×800.

## Hiệu năng
Cùng máy, ESP32 nháy LED, đo 10 giây, mỗi bản hai lượt.

| | Trước | Sau |
|---|---|---|
| Khung hình/giây | 60,0; 59,7 | 60,0; 60,1 |
| Khung dài nhất | 33 ms; 33 ms | 17 ms; 17 ms |
| Từ lúc mở trang tới khi dựng xong mẫu | 1129; 1002 ms | 1276; 1295 ms |

Mở trang chậm hơn khoảng 0,2 giây. Hai lượt đo chưa đủ để kết luận về bộ nhớ.

## Toàn bộ trang
Quét 48 đường dẫn ở 1366 và 390 px (96 lượt): không tràn ngang, không nút thiếu tên, không liên kết rỗng. axe chạy ở 1366 px, không báo lỗi. Đi theo 330 địa chỉ nội bộ, không gặp liên kết hỏng.

## Chưa kiểm
Trình đọc màn hình thật, người học thật, giáo viên, board và phần cứng thật, trình duyệt ngoài Chromium, firmware A2–A12.
