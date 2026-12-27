import { BEGINNER_ACTIVITIES } from '../data/beginnerCourse'
import { digitalLabLessons } from '../data/digitalLabLessons'
import { motionModels } from '../data/motionSignalModels'
import { LearningProgressReportDownload } from '../components/learning/LearningProgressReport'
import { Link } from 'react-router-dom'
import { LearningPath } from '../components/LearningPath'
import { getLearningResume, learningPathOrder } from '../data/learningPath'
import { useLearningProgress } from '../lib/useLearningProgress'
import { useProductRoute } from '../lib/useProductRoute'
import { LessonNavigation } from '../components/lesson/LessonBoardChooser'

const topics = [
  {
    number: '01', category: 'NỀN TẢNG', title: 'Điện tử cơ bản',
    description: 'Điện áp, dòng điện, cực tính, điện trở hạn dòng và cách đọc các khối trên board.',
    outcome: 'Nhận biết nguồn, GND, LED và điện trở trước khi lắp mạch.',
    links: [{ label: 'Tra linh kiện cơ bản', to: '/components' }, { label: 'Thử bàn lắp mạch', to: '/build' }],
  },
  {
    number: '02', category: 'LẬP TRÌNH NHÚNG', title: 'GPIO và chương trình đầu tiên',
    description: 'Cấu hình chân, bật/tắt đầu ra và theo dõi trình tự setup() → loop() → thiết bị.',
    outcome: 'Thấy rõ code tác động lên chân và LED như thế nào.',
    links: [{ label: 'Học bài LED với ESP32', to: '/learn/esp32-led' }, { label: 'Mở bàn lắp mạch', to: '/build' }],
  },
  {
    number: '03', category: 'CẢM BIẾN VÀ IOT', title: 'Đầu vào và tín hiệu',
    description: 'Phân biệt tín hiệu số và analog; tìm hiểu nút nhấn, biến trở, LDR và cảm biến phổ biến.',
    outcome: 'Biết cần kiểm tra pinout, điện áp và kiểu tín hiệu của từng module.',
    links: [{ label: 'Duyệt thư viện cảm biến', to: '/components' }, { label: 'Chọn board phù hợp', to: '/boards' }],
  },
  {
    number: '04', category: 'PHẦN CỨNG', title: 'Board, MCU và chân kết nối',
    description: 'So sánh ESP32, Arduino, Raspberry Pi Pico và STM32 theo mức logic, I/O và kết nối.',
    outcome: 'Chọn đúng board tham chiếu và không suy luận pinout giữa các phiên bản.',
    links: [{ label: 'So sánh board', to: '/boards' }, { label: 'Xem linh kiện trên board', to: '/learn/esp32-led' }],
  },
]

const learningMap = [
  { title: 'Nền tảng', count: `${BEGINNER_ACTIVITIES.length} thử nghiệm`, goal: 'Giải thích vì sao đèn sáng hay tắt.', to: '/learn/basics', action: 'Mở nền tảng' },
  { title: 'Lắp mạch theo bài', count: `${learningPathOrder.length} bài`, goal: 'Nối dây, viết code và đối chiếu kết quả.', to: '#lo-trinh', action: 'Xem các bài' },
  { title: 'IC và giao tiếp số', count: `${digitalLabLessons.length} bài`, goal: 'Đọc bảng chân lý, điều khiển màn hình và IC.', to: '/learn/digital-lab', action: 'Mở phòng số' },
  { title: 'Mô hình & tín hiệu', count: `${motionModels.length} mô hình`, goal: 'Thấy tín hiệu biến thành chuyển động.', to: '/components?lab=motion', action: 'Xem mô hình' },
  { title: 'Dự án nhỏ', count: 'Đèn cảnh báo', goal: 'Tự ghép cảm biến, code và đầu ra.', to: '/learn/mini-project', action: 'Mở dự án' },
]

export function TopicsPage() {
  const productRoute = useProductRoute()
  const progress = useLearningProgress()
  const resume = getLearningResume(progress.lastLessonId, progress.selfReportedCompletedLessonIds)
  return <div className="catalog-page">
    <section className="catalog-page-heading">
      <p className="eyebrow">LỘ TRÌNH · CHỦ ĐỀ</p>
      <h1>Chủ đề học</h1>
      <p>Chưa từng lắp mạch? Bắt đầu bằng một LED.</p>
      <div className="catalog-actions">
        <Link className="button-primary" to={productRoute('/learn/basics')}>Thử mạch đầu tiên →</Link>
        {resume.state !== 'all-complete' && <Link to={productRoute(resume.route)}>{resume.label} ↗</Link>}
        <Link to={productRoute('/projects')}>Xem dự án thực hành →</Link>
      </div>
    </section>
    <section className="content-section topic-page-section learning-map" aria-labelledby="learning-map-title">
      <h2 id="learning-map-title" className="topic-path-title">Đi từ dễ đến khó</h2>
      <ol>{learningMap.map(step => <li key={step.title}>
        <div><strong>{step.title}</strong> <span>{step.count}</span><p>{step.goal}</p></div>
        {step.to.startsWith('#') ? <a href={step.to}>{step.action}</a> : <Link to={productRoute(step.to)}>{step.action}</Link>}
      </li>)}</ol>
    </section>
    <div className="topic-lesson-picker"><LessonNavigation /></div>
    <section id="lo-trinh" className="content-section topic-page-section" aria-labelledby="topic-path-title">
      <h2 id="topic-path-title" className="topic-path-title">Lộ trình bài thực hành</h2>
      <LearningPath lastLessonId={progress.lastLessonId} startedLessonIds={progress.startedLessonIds} completedLessonIds={progress.selfReportedCompletedLessonIds} ranLessonIds={progress.simulationAttempts.map(attempt => attempt.lessonId)} headingLevel="h3" />
      <p className="topic-scope-note">{`Đã bắt đầu ${progress.startedLessonIds.length}/${learningPathOrder.length} bài; tự đánh dấu hoàn thành ${progress.selfReportedCompletedLessonIds.length}/${learningPathOrder.length} bài. Tiến độ chỉ lưu trên trình duyệt này và không xác minh đã chạy phần cứng.`}</p>
      <details className="topic-report"><summary className="topic-path-title">Chia sẻ tiến độ với giáo viên</summary><LearningProgressReportDownload /></details>
      <details><summary className="topic-path-title">Khám phá chủ đề kiến thức</summary>
      <h2 className="topic-path-title">Chủ đề kiến thức</h2>
      <div className="topic-grid">{topics.map(topic => <article className="topic-tile" key={topic.number}>
        <span className="topic-number">{topic.number}</span><p className="card-kicker">{topic.category}</p><h2>{topic.title}</h2>
        <p>{topic.description}</p><div className="topic-outcome"><strong>Bạn sẽ hiểu</strong><span>{topic.outcome}</span></div>
        <div className="topic-links">{topic.links.map(link => <Link key={link.to} to={productRoute(link.to)}>{link.label} ↗</Link>)}</div>
      </article>)}</div>
      <p className="topic-scope-note">Một số chủ đề hiện là bản đồ học tập dẫn tới thư viện và workspace; chưa phải khóa học hoàn chỉnh. Các trang có bài học chạy được sẽ được ghi rõ trạng thái.</p>
      </details>
    </section>
  </div>
}
