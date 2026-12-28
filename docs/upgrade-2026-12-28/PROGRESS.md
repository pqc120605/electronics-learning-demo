# Tiến độ G01–G27

VERIFIED nghĩa là tự kiểm chứng nội bộ, chưa có người rà soát độc lập. Số liệu đầy đủ ở [TEST-REPORT.md](TEST-REPORT.md), việc còn mở ở [ISSUES.md](ISSUES.md).

| Mã | Ưu tiên | Trạng thái | Đã làm | Tệp chính | Bằng chứng | Còn lại |
|---|---|---|---|---|---|---|
| G01 Lưu bản nháp | P0 | VERIFIED | Lưu được sau khi sửa code mẫu trên mọi board | `freestyleCircuit.ts`, `FreestyleBench.tsx` | 28/28 board qua giao diện và qua `freestyle-save-all-boards` | — |
| G02 Nhập bản nháp | P0 | VERIFIED | Tệp cũ từng bị từ chối mở lại được; tệp hỏng nêu trường sai và cứu code | `freestyleRecovery.ts`, `freestyleTransfer.ts`, `DraftRecoveryDialog.tsx` | 28/28 board; `freestyle-save-recovery` | — |
| G03 Trạng thái sau lỗi code | P1 | VERIFIED | Một trạng thái duy nhất; số đo cũ ghi "Lượt trước" | `benchRunState.ts`, `sketchInterpreter.ts` | `bench-diagnosis`, `bench-run-state` | — |
| G04 Chẩn đoán khi chạy | P1 | VERIFIED | Giữ nguyên nhân lỗi khi mạch đang chạy | `circuitIssues.ts` | `bench-diagnosis` (thiếu GND) | — |
| G05 Bố cục một màn hình | P1 | VERIFIED | Vùng mạch từ 50% ở 1366×768 và 1280×720, lỗ cắm từ 14 px | `bench-layout.css` | `bench-diagnosis` | 1024×768 đạt 47,7% (I04) |
| G06 Tương phản nút | P1 | VERIFIED | Sửa nút trong hộp Cách chạy mạch | `FreestyleBench.css` | axe trên các hộp thoại | — |
| G07 Thanh công cụ bàn trống | P1 | VERIFIED | Không còn phần tử chồng nhau | `bench-layout.css` | quét 9 cỡ cửa sổ | — |
| G08 Chỉ chỗ sai | P1 | VERIFIED | Một lần bấm tới điểm sai | `CircuitIssuesPanel.tsx` | `bench-diagnosis` | — |
| G09 Thấy gì, Vì sao, Sửa | P1 | VERIFIED | 19 nhóm lỗi (yêu cầu 12) | `circuitIssues.ts` | `bench-run-state`, `circuit-issues` | — |
| G10 Phóng to 200% | P1 | VERIFIED | 683×384: vùng mạch cao 220 px | `bench-layout.css` | đo trực tiếp | — |
| G11 Điện thoại | P2 | VERIFIED | Mạch bắt đầu ở 27% màn hình 390×844 | `bench-layout.css` | `bench-diagnosis` (điện thoại) | — |
| G12 Mở lại việc dở | P2 | VERIFIED | Nêu lúc lưu, board, số linh kiện; mở trong một lần bấm | `FreestyleBench.tsx` | `bench-learning` | — |
| G13 Đồng bộ vùng chọn | P2 | VERIFIED | 2D, sơ đồ, 3D cùng chọn; nhãn tên trong 3D | `FreestyleAssemblyView.tsx` | `bench-diagnosis` | — |
| G14 Đo trên mạch | P2 | PARTIAL | Đọc đúng mạng chỉ có điện trở: 2,5 V | `benchMeter.ts` | `bench-tools` | Mạng có LED, tụ, cảm biến báo "Chưa đo được" |
| G15 Dòng code đang chạy | P2 | VERIFIED | Tô dòng khi delay từ 100 ms | `sketchInterpreter.ts` | `bench-learning` | — |
| G16 Dự đoán trước khi chạy | P2 | VERIFIED | 3 bài, bỏ qua được | `benchExercises.ts`, `ExercisePanel.tsx` | `bench-exercises`, `bench-learning` | — |
| G17 Chấm theo hành vi | P2 | VERIFIED | Chấm bằng cách chạy mạch; cách nối tương đương cũng đạt | `benchGrader.ts` | `bench-exercises` | — |
| G18 Làm hỏng thử | P2 | VERIFIED | 6 bài, gợi ý mở dần | `benchExercises.ts` | `bench-exercises`, `bench-learning` | — |
| G19 Kiểm trước khi lắp thật | P2 | VERIFIED | Tách lỗi chắc chắn, rủi ro, thiếu dữ liệu; không bao giờ ghi "an toàn" | `buildCheck.ts` | `bench-tools` | — |
| G20 Lỗi SPICE có đường sửa | P2 | VERIFIED | Xem trước, áp dụng, hoàn tác | `spiceFixes.ts`, `NetlistFixes.tsx` | `bench-tools`, `bench-learning` | — |
| G21 Bảng nối điện | P2 | VERIFIED | Bấm một điểm thì sáng trên mạch | `benchNets.ts`, `NetListPanel.tsx` | `bench-tools`, `bench-learning` | — |
| G22 Lọc theo đồ đang có | P2 | VERIFIED | Lưu trên máy, lọc mẫu lắp được | `ownedParts.ts` | `bench-tools`, `bench-learning` | — |
| G23 Giáo viên tạo bài | P2 | VERIFIED | Tạo, xem thử, xuất, học sinh mở | `TeacherLessonDialog.tsx` | `bench-exercises`, `bench-learning` | Đáp án vẫn đọc được nếu mở tệp bằng trình soạn văn bản; trang có báo |
| G24 Bảng độ chính xác | P2 | VERIFIED | 27 bài (yêu cầu 20), số vừa đo | `accuracyCases.ts`, `AccuracyTable.tsx` | `accuracy-cases` | — |
| G25 Chương trình phổ thông | P3 | PARTIAL | Bản dự thảo, chưa lên giao diện | tài liệu G25 | — | Cần hai giáo viên xác nhận (I07) |
| G26 Mô phỏng 2D Mơ Bot | P3 | BLOCKED | Đặc tả | tài liệu G26 | — | Cần chủ dự án chốt revision và SHA-256 (I08) |
| G27 Ngôn ngữ và lõi mới | P3 | VERIFIED | Báo cáo quyết định: chưa thêm lõi | tài liệu G27 | — | — |
