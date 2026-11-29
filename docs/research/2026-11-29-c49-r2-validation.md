# Cắm board lên Adafruit #239 · R2

Ngày kiểm chứng 29/11/2026. Cấu hình được người dùng duyệt là `MM-C49-DIRECT-BOARD-MOUNT-R2`, SHA-256 `845120E99D0A922625B9C2AD0DCBDF4B8FE4AB3181906EF2073C90A2C7191234`. Tệp [cấu hình](2026-11-29-c49-direct-board-mount-r2-proposal.json) được lưu nguyên byte trong Git.

## Phạm vi

19 board có 602 tiếp xúc theo revision đã duyệt, gồm hai XIAO, QT Py C3, hai Feather S3, ba Nano, bốn Pico, sáu ESP32 DevKit và Blue Pill. Tọa độ 2D, pose 3D, lỗ đang cắm và lỗ nối jumper cùng lấy từ cấu hình. Kiểm số pad và độ lệch tại cột mặc định cùng hai biên cho từng board.

Luồng sử dụng đi từ bàn trống, chọn board và Adafruit #239, xem trước vị trí, xác nhận cắm, thêm điện trở và LED, nối ba dây, nhập code rồi quan sát LED. Dời/tháo board, hoàn tác và mở lại bản nháp giữ định danh linh kiện và endpoint. Lỗ bị che và vị trí vượt phạm vi bị từ chối.

Mạch LED tự lắp dùng trình thông dịch Arduino C++ rút gọn. Các fixture A1–A12 giữ runner và firmware biên dịch riêng. Kiểm cơ khí dựa trên dữ liệu model nguồn và cấu hình header đã duyệt. Chưa thử lắp hoặc đo trên board thật.

## Kiểm chứng local

Snapshot triển khai được phát triển từ commit `606fbe4ea91978138be3b57c9ce9b01df31c2aea`.

| Phép kiểm | Kết quả |
| --- | --- |
| SHA-256 cấu hình R2 | Khớp giá trị đã duyệt |
| `npm.cmd test` theo cấu hình chuẩn tuần tự | 1.120 đạt, 0 lỗi, 0 bỏ qua |
| `npm.cmd run typecheck` | Đạt |
| `npm.cmd run build:local -- --outDir .tmp/c49-r2-tested-dist` | Đạt |
| `npm.cmd run check:public-release` | Đạt với artifact ngspice đã ghim |
| Chrome, R2 tại 1440 px và 375 px | 38 ca đạt sau kiểm lại hai ca chờ tải cảnh |
| Chrome, hồi quy R1 cùng bàn ESP32 trống | 3 ca đạt |
| Chrome, lặp hai ca từng chờ tải 3D, hai worker | 4/4 đạt |

Lượt ma trận Chrome đầu có 39/41 ca đạt. Hai ca ESP32-C3-DevKitM-1 1440 px và Nano ESP32 375 px còn ở màn hình chờ mở cảnh khi chạm thời hạn assertion 4 giây. Giới hạn chờ canvas được điều chỉnh lên 15 giây, các assertion về model, tọa độ dây và LED được giữ. Hai ca kiểm lại đạt, bốn lượt lặp cũng đạt. Trace đo từ bấm mở 3D đến trạng thái tải xong khoảng 844–1.260 ms trên laptop kiểm thử.

Lượt hồi quy mở rộng chạy đồng thời từng có một ca A9 hết thời gian khởi động 30 giây. Chạy riêng đạt. Lượt `npm.cmd test` chuẩn tuần tự sau đó đạt cả 1.120 ca, bao gồm mở/đóng phiên A9 và hai máy Renode đồng thời. Môi trường cách ly Windows chặn thư mục AppData của các runner nên lượt chuẩn cuối được chạy với quyền người dùng Windows. Giới hạn runtime theo cấu hình đã duyệt được giữ.

Log local nằm trong `.tmp/c49-r2-standard-host-regression.log`, `.tmp/c49-r2-verified-browser.log`, `.tmp/c49-r2-3d-recheck.log` và `.tmp/c49-r2-3d-repeat.log`. Các log này là artifact của laptop kiểm thử.

Review QA độc lập trên source R2 kết luận pass trong phạm vi đã duyệt. Reviewer tự chạy lại 20/20 ca cấu hình R2 và 5/5 ca R1/lịch sử chỉnh sửa, xác nhận hash cấu hình và kiểm các đường khôi phục bản nháp, tiếp xúc chân, giới hạn trình thông dịch. Reviewer đọc log toàn bộ bộ test và ma trận Chrome, không tự chạy lại hai bộ đó.

## Phạm vi đối chiếu review web

Đã thực hiện các ca nối dây bằng chuột/kéo, thao tác cắm bằng bàn phím, nhập/xuất bản nháp Pico, mở lại bản nháp từng board và khổ 375 px mà bản review web 28/11 còn ghi chưa kiểm. Khổ 375 px là giả lập trình duyệt. Các ca này chưa xác nhận thao tác trên thiết bị cảm ứng thật.

Kiểm tải A9 ở trên dùng runner local. Giới hạn số phiên STM32 và độ trễ qua mạng trên Mini PC cần được đánh giá bằng phép kiểm tải riêng trước khi kết luận về một lớp học nhiều người. Các kiểm local này chưa đánh dấu mọi mục trong workbook review là đã hoàn thành.

## Phát hành

Phần thay đổi nằm ở frontend và dữ liệu cấu hình cắm board. Không có migration PostgreSQL hoặc thay đổi endpoint backend trong R2. Bản public cần kiểm `/release.json` trùng commit phát hành, các asset model tải được và luồng cắm–nối–chạy LED đi qua Vercel. Mốc quay lại là commit `606fbe4ea91978138be3b57c9ce9b01df31c2aea`.
