# G26. Mô phỏng 2D Mơ Bot — đặc tả phần mềm

**Trạng thái: BLOCKED ở phần phụ thuộc phần cứng. Tài liệu này không chọn chân, kích thước hay linh kiện.**

## Blocker
Tài liệu phần cứng trong kho có nhiều revision (r6 đã duyệt nhưng ghi `pending_technical_review`, sau đó H3 và R1 đổi mục tiêu số và đòi revision mới). Phiên này không có xác nhận của chủ dự án về **đúng một** revision và SHA-256 để dùng cho mô phỏng. Chủ dự án cần ghi: mã revision, SHA-256, người duyệt, ngày.

## Phạm vi
- Sân phẳng 2D, robot hai bánh vi sai, vật cản hình chữ nhật.
- Code trên bàn sinh tín hiệu; mô hình đổi tín hiệu thành vận tốc bánh rồi thành chuyển động.
- Luôn ghi "Mô phỏng chưa hiệu chuẩn" khi thiếu dữ liệu đo.

Ngoài phạm vi: va chạm vật lý chính xác, trượt bánh, pin tụt áp, điều khiển robot thật.

## Interface đề xuất
```ts
/** Mọi số đều đến từ cấu hình đã duyệt; thiếu một số thì mô phỏng không chạy. */
type MoBotConfig = {
  revision: string; sha256: string; approvedBy: string; approvedOn: string
  wheelRadiusMm: number; trackWidthMm: number; bodyMm: { length: number; width: number }
  motor: { maxRpm: number; deadbandDuty: number }
  pins: { left: { pwm: string; in1: string; in2: string }; right: { pwm: string; in1: string; in2: string }; distance?: { trig: string; echo: string } }
}
type WheelCommand = { left: number; right: number }          // -1…1
type Pose = { xMm: number; yMm: number; headingRad: number }
interface MoBotSimulation {
  step(command: WheelCommand, elapsedMs: number): Pose
  distanceMm(): number | null                                 // null khi ngoài tầm
  reset(pose: Pose): void
}
```
Tín hiệu vào lấy từ `RuntimeFrame.pins` có sẵn; tín hiệu siêu âm trả về qua cơ chế ngoại vi có sẵn. Không cần lõi mới.

## Dữ liệu đầu vào còn thiếu
| Dữ liệu | Nguồn | Người chốt |
|---|---|---|
| Revision và hash | Hồ sơ cấu hình | Chủ dự án |
| Bán kính bánh, khoảng cách hai bánh | Đo robot thật | Phần cứng |
| Tốc độ theo duty, vùng chết | Phép đo trên robot | Phần cứng |
| Gán chân | Cấu hình đã duyệt | Chủ dự án |
| Ngưỡng lệch cho "đi thẳng 1 m" | Quyết định sản phẩm | Chủ dự án |

## Kế hoạch kiểm thử
| Mã | Bài thử | Kỳ vọng |
|---|---|---|
| M1 | Hai bánh bằng nhau | Đường thẳng, góc không đổi |
| M2 | Hai bánh ngược dấu bằng nhau | Quay tại chỗ, tâm đứng yên |
| M3 | Một bánh đứng | Tâm quay cách bánh đứng nửa khoảng cách hai bánh |
| M4 | Chia bước 1 ms và 10 ms | Cùng kết quả trong ngưỡng |
| M5 | Thiếu một trường cấu hình | Không chạy, nêu đúng trường thiếu |
| M6 | Hash không khớp | Không chạy |
| M7 | Đi thẳng 1 m so với robot thật | Theo ngưỡng chủ dự án chốt; cần robot thật |

M1–M6 làm được bằng cấu hình giả trong tệp kiểm thử. M7 cần thiết bị thật.
