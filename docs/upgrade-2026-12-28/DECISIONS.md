# Quyết định kỹ thuật
- **D01. Mã board không gắn với mẫu nữa khi kiểm bản nháp.** Sửa code làm mất `sampleId`, nhưng chân đã gắn vẫn đúng. Bộ đọc giờ thử mọi cách gắn đã duyệt cho đúng bộ chân đó, không nới điều kiện chân nguồn hay GND.
- **D02. Bản nháp hỏng không bao giờ ghi đè bản đang có.** Tệp sửa được mở qua hộp xem trước, liệt kê từng thay đổi.
- **D03. Kệ linh kiện thu lại sau khi có mạch.** Còn nút "Mở kệ" và các tab Board, Linh kiện. Nhờ vậy vùng mạch qua 50%. Cái giá: đổi board sau khi đã dựng mạch cần thêm một lần bấm. Vì vậy ba ca `bench-focus`, `sample-compatibility`, `freestyle-views` thêm một lần bấm "Mở kệ"; mọi điều kiện kiểm cũ giữ nguyên. Ca `assembly-3d-repair` đổi tọa độ chạm (0,717 thành 0,66 chiều rộng) vì khung 3D rộng hơn.
- **D04. Một trạng thái duy nhất** (`benchRunState.ts`) cho nhãn, câu hướng dẫn và số đo. Số của lượt trước ghi rõ "Lượt trước".
- **D05. Chấm bài bằng cách chạy mạch**, không so dây. Chấm trong trình duyệt nên không chống gian lận; đủ cho tự học, không dùng để cho điểm thi.
- **D06. Que đo tính mạng chỉ gồm điện trở.** Gặp LED, tụ, cảm biến thì trả "Chưa đo được". Chân board nối vào mạng được coi là không kéo dòng và câu này hiện cạnh số đo.
- **D07. Bộ sửa netlist không tự đổi nghĩa.** Đổi có thể làm khác nghĩa (UIC, `1M`) thì chỉ gợi ý.
- **D08. Không thêm thư viện, không thêm lõi mô phỏng.** Xem G27.
- **D09. G25 không hiện trên giao diện** cho tới khi giáo viên xác nhận.
