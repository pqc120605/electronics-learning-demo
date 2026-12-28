# Giữ chức năng cũ
Quay lui: chép tệp trong `.tmp/up/backup/` về chỗ cũ (đối chiếu `manifest.sha256`); tệp mới thì bỏ. Không có đường dẫn nào bị xóa hoặc đổi.

| Mã | Capability | Route | Tệp chính | Trước | Sau | Kiểm hồi quy | Trạng thái |
|---|---|---|---|---|---|---|---|
| F01 | `freestyle` | `/build/freestyle`, `/app/lab/freestyle` | `FreestyleBench.tsx` | Lắp, code, chạy | Giữ, đổi bố cục | `assembly-workbench*`, `bench-*` e2e | Giữ |
| F02 | `freestyle` | như trên | `freestyleCircuit.ts` | Khóa lưu `machmo-freestyle-v1` | Giữ khóa và phiên bản 1 | `freestyle-save-all-boards` | Giữ |
| F03 | `freestyle` | như trên | `freestyleTransfer.ts` | Xuất, nhập `.machmo.json` | Giữ định dạng, thêm khôi phục | `freestyle-save-recovery` e2e | Giữ |
| F04 | `freestyle` | như trên | `FreestyleAssemblyView.tsx` | 3D, kéo linh kiện, nối dây | Giữ, thêm nhãn linh kiện đang chọn | `assembly-3d-repair` e2e | Giữ |
| F05 | `freestyle` | như trên | `benchMeter.ts` | Que đo mức logic | Giữ, thêm mạng điện trở | `new-capabilities`, `bench-tools` | Giữ |
| F06 | `freestyle` | như trên | Kệ board, linh kiện | Luôn mở | Thu thành nút "Mở kệ" khi đã có mạch | `bench-focus` e2e | Đổi có chủ ý (D03) |
| F07 | `spice` | `/tools/spice`, `/app/tools/spice` | `SpiceWorkbenchPage.tsx` | Chạy netlist | Giữ, thêm sửa giúp và bảng độ chính xác | `accuracy-cases`, `bench-learning` e2e | Giữ |
| F08 | `lab` | `/build`, `/app/lab` | `CircuitBuilderPage.tsx` | Bài theo bước | Không sửa | e2e `lab-journey`, `journeys` | Giữ |
| F09 | `learning`, `lesson` | `/learn/*`, `/app/learn/*` | trang bài học | Bài học | Không sửa | e2e hiện có | Giữ |
| F10 | `boards`, `components` | `/boards`, `/components` | thư viện | Tra cứu | Không sửa | e2e hiện có | Giữ |
| F11 | `firmware`, `sketch`, `calculators` | `/tools/*` | công cụ | Dùng được | Không sửa | quét route | Giữ |
| F12 | `community`, `classroom`, `projects` | tương ứng | trang tương ứng | Dùng được | Không sửa | quét route | Giữ |
| F13 | — | `/` | trang chủ | Vào bàn ngay | Dùng chung bàn đã nâng cấp | `frontend-audit` e2e | Giữ |
