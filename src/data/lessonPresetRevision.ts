/** Exact user-approved educational configuration; not a recovered physical BOM. */
export const LESSON_PRESET_REVISION = 'mm-lesson-resistor-presets-r1'
export const LESSON_PRESET_CONFIGURATION_SHA256 = 'c4a2aefd7e8c39641606edde13be9166a678ce1399d8ebc9e34f89028997151d'
export const LESSON_PRESET_LIMITS = 'Trị số danh định giáo dục mới; chưa khôi phục BOM gốc. Package, dung sai, công suất, nhà sản xuất, SKU, footprint và xác minh vật lý: chưa rõ. Ví dụ nguồn/bộ chuyển đổi là khái niệm. 220 Ω không phải khuyến nghị cho mọi nguồn hoặc bộ chuyển đổi; cần kiểm tra datasheet và nguồn thực tế.'
export const approvedResistorPlacements: Readonly<Record<string, readonly string[]>> = {
  blink: ['res-1'], 'button-led': ['res-1'], 'ir-alert': ['res-1'], 'ultrasonic-distance': ['res-1'],
  'analog-potentiometer': ['res-1'], 'analog-ldr': ['res-1'], 'source-led': ['res-1'], 'buck-boost-concept': ['res-1'],
  'seven-segment-counter': ['seg-res-0', 'seg-res-1', 'seg-res-2', 'seg-res-3', 'seg-res-4', 'seg-res-5', 'seg-res-6'],
  'mosfet-switch': ['resistor-1'],
}
export function assertLessonPresetRevision(revision: unknown, hash: unknown = LESSON_PRESET_CONFIGURATION_SHA256): void {
  if (revision !== LESSON_PRESET_REVISION || hash !== LESSON_PRESET_CONFIGURATION_SHA256) throw new Error('Revision hoặc hash cấu hình bài học chưa được hỗ trợ. Giữ nguyên dữ liệu gốc để khôi phục.')
}
