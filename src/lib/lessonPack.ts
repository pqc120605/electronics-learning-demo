import { curriculumLessons } from '../data/curriculumSchema'
import type { BuilderLessonId } from '../data/builderLessons'

/** A teacher's own version of one lesson. It adds to the lesson and never changes it. */
export type LessonPack = {
  format: 'mach-mo-lesson-pack'
  version: 1
  lessonId: BuilderLessonId
  title: string
  goal: string
  questions: string
  criteria: string
  evidence: string
}
export type LessonPackText = 'title' | 'goal' | 'questions' | 'criteria' | 'evidence'

export const LESSON_PACK_STORAGE_KEY = 'machmo-lesson-pack-v1'
export const LESSON_PACK_MAX_BYTES = 64 * 1024
const limits: Record<LessonPackText, number> = { title: 160, goal: 2000, questions: 3000, criteria: 3000, evidence: 2000 }
export const lessonPackLimits = limits

export function createLessonPack(lessonId: BuilderLessonId): LessonPack {
  const lesson = curriculumLessons.find(item => item.id === lessonId) ?? curriculumLessons[0]
  return {
    format: 'mach-mo-lesson-pack', version: 1, lessonId: lesson.id, title: lesson.title,
    goal: lesson.objectives.join('\n'),
    questions: ['Trước khi chạy, em dự đoán mạch sẽ làm gì? Vì sao?', lesson.debugChallenge, 'Kết quả có giống dự đoán không? Nguyên nhân là gì?'].join('\n'),
    criteria: ['Nối đủ dây theo sơ đồ và không còn lỗi mạch.', 'Chạy được mô phỏng và ghi lại kết quả.', 'Giải thích được đường tín hiệu bằng lời của mình.'].join('\n'),
    evidence: 'Phiếu minh chứng tải từ bài học: dự đoán, thay đổi, kết quả đã ghi và phần tự giải thích.',
  }
}

/** Throws a message meant for the teacher. Unknown lessons and other formats are refused, not repaired. */
export function parseLessonPack(raw: string): LessonPack {
  let value: Record<string, unknown>
  try { value = JSON.parse(raw) } catch { throw new Error('Tệp không phải JSON hợp lệ.') }
  if (value?.format !== 'mach-mo-lesson-pack') throw new Error('Đây không phải gói bài học Mạch Mở.')
  if (value.version !== 1) throw new Error('Gói bài học thuộc phiên bản mới hơn. Cập nhật trang rồi thử lại.')
  const lesson = curriculumLessons.find(item => item.id === value.lessonId)
  if (!lesson) throw new Error('Gói dùng một bài học không có trong phiên bản này.')
  const read = (field: LessonPackText) => {
    const text = value[field]
    if (typeof text !== 'string' || text.length > limits[field]) throw new Error('Nội dung gói bài học bị thiếu hoặc quá dài.')
    return text
  }
  return { format: 'mach-mo-lesson-pack', version: 1, lessonId: lesson.id, title: read('title'), goal: read('goal'), questions: read('questions'), criteria: read('criteria'), evidence: read('evidence') }
}

export const serializeLessonPack = (pack: LessonPack) => JSON.stringify(pack, null, 2)

/** Plain text to print or paste into a class message. */
export function lessonPackHandout(pack: LessonPack, link: string): string {
  const list = (text: string) => text.split('\n').map(line => line.trim()).filter(Boolean).map((line, index) => `${index + 1}. ${line}`).join('\n') || '(chưa ghi)'
  return [
    `BÀI THỰC HÀNH: ${pack.title}`, `Mở bài: ${link}`, '',
    'MỤC TIÊU', list(pack.goal), '', 'CÂU HỎI', list(pack.questions), '',
    'TIÊU CHÍ', list(pack.criteria), '', 'NỘP LẠI', pack.evidence.trim() || '(chưa ghi)', '',
    'Bài chạy trên mô phỏng của trình duyệt. Giáo viên tự chấm theo tiêu chí; trang web không chấm điểm.', '',
  ].join('\n')
}
