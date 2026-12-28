import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react'
import { benchExercises, parseTeacherLesson, predictionOutcome, startExercise, teacherLessonLimits, type BenchExercise } from '../../lib/freestyle/benchExercises'
import type { ExerciseProgress } from '../../lib/freestyle/exerciseProgress'
import { gradeLesson, type LessonGrade } from '../../lib/freestyle/benchGrader'
import type { FreestyleWorkspace } from '../../lib/freestyle/freestyleCircuit'
import './ExercisePanel.css'

type Props = {
  progress: ExerciseProgress | undefined
  done: ReadonlySet<string>
  workspace: FreestyleWorkspace
  running: boolean
  canRun: boolean
  onStart: (exercise: BenchExercise) => void
  onChange: (progress: ExerciseProgress) => void
  onClose: () => void
  onRun: () => void
  onTeach: () => void
}

const groups = [['predict', 'Đoán trước, chạy sau'], ['repair', 'Làm hỏng thử']] as const

function ExerciseList({ done, onStart, onTeach }: Pick<Props, 'done' | 'onStart' | 'onTeach'>) {
  const [error, setError] = useState('')
  async function openFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0]
    event.currentTarget.value = ''
    if (!file) return
    try {
      if (file.size > teacherLessonLimits.bytes) throw new Error('Tệp bài học quá lớn.')
      const lesson = parseTeacherLesson(await file.text())
      setError('')
      onStart(lesson)
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Chưa đọc được tệp bài học.') }
  }
  return <>
    <h3>Bài tập trên bàn</h3>
    <p>Mở bài sẽ thay mạch trên bàn. Mạch đang mở được cất vào Bản nháp.</p>
    {groups.map(([kind, title]) => <section key={kind} aria-label={title}>
      <h4>{title}</h4>
      <ul>{benchExercises.filter(item => item.kind === kind).map(item => <li key={item.id}>
        <button type="button" className="freestyle-button" onClick={() => onStart(item)}>{item.title}{done.has(item.id) && <span className="exercise-done"> · đã đạt</span>}</button>
      </li>)}</ul>
    </section>)}
    <section aria-label="Bài của giáo viên">
      <h4>Bài của giáo viên</h4>
      <label className="freestyle-button freestyle-import-draft">Mở tệp bài học<input type="file" accept=".json,application/json" aria-label="Mở tệp bài học của giáo viên" onChange={openFile} /></label>
      <button type="button" className="freestyle-button" onClick={onTeach}>Tạo bài từ mạch này</button>
      {error && <p role="alert">{error}</p>}
    </section>
  </>
}

export function ExercisePanel(props: Props) {
  const { progress, workspace, running, canRun, onStart, onChange, onClose, onRun, onTeach, done } = props
  const [choice, setChoice] = useState('')
  const [grade, setGrade] = useState<LessonGrade>()
  const heading = useRef<HTMLHeadingElement>(null)
  const exercise = progress?.exercise
  const outcome = useMemo(() => exercise?.predict && progress ? predictionOutcome(exercise, startExercise(exercise, progress.boardId)) : undefined, [exercise, progress?.boardId]) // eslint-disable-line react-hooks/exhaustive-deps
  // A grade belongs to the circuit it was given for.
  useEffect(() => setGrade(undefined), [workspace.doc, workspace.code, workspace.pinMap, exercise])
  useEffect(() => { setChoice(''); if (exercise) heading.current?.focus() }, [exercise])
  if (!progress || !exercise) return <div className="exercise-panel"><ExerciseList done={done} onStart={onStart} onTeach={onTeach} /></div>

  const { predict } = exercise, decided = !predict || progress.prediction !== undefined
  const picked = predict?.options.find(option => option.id === progress.prediction)
  return <div className="exercise-panel" data-exercise={exercise.id}>
    <h3 ref={heading} tabIndex={-1}>{exercise.title}</h3>
    <p><strong>Mục tiêu.</strong> {exercise.goal}</p>
    {exercise.symptom && <p><strong>Hiện tượng.</strong> {exercise.symptom}</p>}
    {exercise.background && <details><summary>Cần biết trước</summary><p>{exercise.background}</p></details>}

    {predict && !decided && <form onSubmit={event => { event.preventDefault(); if (choice) onChange({ ...progress, prediction: choice }) }}>
      <fieldset><legend>{predict.question}</legend>
        {predict.options.map(option => <label key={option.id}><input type="radio" name="exercise-prediction" value={option.id} checked={choice === option.id} onChange={() => setChoice(option.id)} />{option.label}</label>)}
      </fieldset>
      <div className="exercise-actions">
        <button type="submit" className="freestyle-button" disabled={!choice}>Chốt dự đoán</button>
        <button type="button" className="freestyle-button" onClick={() => onChange({ ...progress, prediction: 'skipped' })}>Bỏ qua</button>
      </div>
    </form>}
    {picked && <p><strong>Bạn đoán.</strong> {picked.label}</p>}
    {decided && !progress.compared && <div className="exercise-actions">
      <button type="button" className="freestyle-button exercise-primary" disabled={!canRun || running} onClick={onRun}>{running ? 'Đang chạy…' : picked ? 'Chạy để so sánh' : 'Chạy mạch'}</button>
    </div>}
    {progress.compared && picked && outcome && <div className="exercise-result" role="status" data-match={picked.id === outcome.id}>
      <strong>{picked.id === outcome.id ? 'Đúng với dự đoán' : 'Khác với dự đoán'}</strong>
      <p>Kết quả mô phỏng mạch ban đầu: {outcome.label}.</p>
    </div>}

    {decided && <>
      {exercise.kind === 'predict' && progress.compared && <div className="exercise-result"><strong>Vì sao</strong><p>{exercise.explanation}</p></div>}
      {exercise.hints.length > 0 && <div>
        {progress.hints > 0 && <ol className="exercise-hints">{exercise.hints.slice(0, progress.hints).map(hint => <li key={hint}>{hint}</li>)}</ol>}
        {progress.hints < exercise.hints.length && <button type="button" className="freestyle-button" onClick={() => onChange({ ...progress, hints: progress.hints + 1 })}>Gợi ý {progress.hints + 1}/{exercise.hints.length}</button>}
      </div>}
      <div className="exercise-actions">
        <button type="button" className="freestyle-button exercise-primary" onClick={() => {
          const next = gradeLesson(workspace, exercise.checks)
          setGrade(next)
          if (next.status === 'pass') onChange({ ...progress, passed: true })
        }}>Kiểm tra bài</button>
      </div>
      {grade && <div className="exercise-result" role="status" data-status={grade.status}>
        <strong>{grade.status === 'pass' ? 'Đạt' : grade.status === 'fail' ? 'Chưa đạt' : 'Chưa đủ căn cứ chấm'}</strong>
        {grade.note && <p>{grade.note}</p>}
        <ul>{grade.results.map(result => <li key={result.label}><b>{result.passed ? 'Đạt' : result.passed === false ? 'Chưa đạt' : 'Chưa rõ'} · {result.group}.</b> {result.label}. <span>Thấy: {result.observed}</span></li>)}</ul>
        <p className="exercise-limit">Chấm bằng mô phỏng, không phải trên mạch thật.</p>
      </div>}
      {progress.passed && exercise.kind !== 'predict' && exercise.explanation && <div className="exercise-result"><strong>Giải thích</strong><p>{exercise.explanation}</p></div>}
      {progress.passed && exercise.extension && <p><strong>Thử thêm.</strong> {exercise.extension}</p>}
    </>}
    <div className="exercise-actions">
      <button type="button" className="freestyle-button" onClick={() => onStart(exercise)}>Làm lại từ đầu</button>
      <button type="button" className="freestyle-button" onClick={onClose}>Đóng bài</button>
    </div>
  </div>
}
