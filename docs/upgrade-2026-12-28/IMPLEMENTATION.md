# Thay đổi theo module
## Thư viện (không phụ thuộc React)
| Tệp | Việc |
|---|---|
| `src/lib/freestyle/freestyleCircuit.ts` | Nêu trường sai, nhận mọi cách gắn chân đã duyệt |
| `src/lib/freestyle/freestyleRecovery.ts` (mới) | Phân loại bản nháp: dùng được, sửa được, một phần, hỏng |
| `src/lib/freestyle/benchRunState.ts` (mới) | Trạng thái duy nhất của bàn |
| `src/lib/freestyle/circuitIssues.ts` | Lỗi có Thấy gì, Vì sao, Sửa, điểm cần chỉ |
| `src/lib/freestyle/benchNets.ts` (mới) | Bảng điểm nối, tìm kiếm, mô tả điểm |
| `src/lib/freestyle/benchMeter.ts` | Thêm tính mạng điện trở |
| `src/lib/freestyle/benchExercises.ts`, `benchGrader.ts`, `exerciseProgress.ts` (mới) | Bài tập, chấm theo hành vi, tiến độ |
| `src/lib/freestyle/buildCheck.ts`, `ownedParts.ts` (mới) | Kiểm trước khi lắp thật, đồ đang có |
| `src/lib/sketchInterpreter.ts`, `freestyleRuntime.ts` | Kiểm cú pháp trước khi chạy, dòng đang chạy |
| `src/simulation/spiceFixes.ts` (mới) | Gợi ý sửa netlist |
| `src/data/accuracyCases.ts`, `accuracyResults.json` (mới) | 27 bài đối chiếu |

## Giao diện
| Tệp | Việc |
|---|---|
| `FreestyleBench.tsx` | Nối các module trên |
| `FreestyleAssemblyView.tsx` | Nhãn linh kiện đang chọn trong 3D |
| `DraftRecoveryDialog`, `BuildCheckDialog`, `ExercisePanel`, `TeacherLessonDialog`, `NetListPanel` (mới) | Hộp thoại và bảng mới |
| `FreestyleSampleExplorer` | Lọc theo đồ đang có |
| `SpiceWorkbenchPage`, `NetlistFixes`, `AccuracyTable` | Sửa giúp, hoàn tác, bảng độ chính xác |
| `src/styles/bench-layout.css` (mới) | Bố cục một màn hình |

`FreestyleBench.tsx` vẫn rất lớn. Phần logic mới nằm ngoài nó; tách tiếp là việc riêng (ISSUES I05).
