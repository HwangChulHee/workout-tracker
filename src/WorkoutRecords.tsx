import { useState } from 'react'
import { exerciseMeasurementType } from './catalog'
import { sessionVolumeSummary, sideWeight, type Session, type SetEntry, type MeasurementType } from './model'

function amount(value: number | null | undefined, unit: string, estimated = false) {
  return value == null ? '미기록' : (estimated ? '약 ' : '') + value + unit
}

function setSummary(set: SetEntry, type: MeasurementType) {
  if (type === 'duration') return amount(set.durationSeconds, '초', set.durationEstimated)
  if (type === 'unilateral-weight-reps') {
    return '왼쪽 ' + amount(sideWeight(set, 'left'), 'kg') + ' × ' + amount(set.leftReps, '회', set.leftRepsEstimated)
      + ' · 오른쪽 ' + amount(sideWeight(set, 'right'), 'kg') + ' × ' + amount(set.rightReps, '회', set.rightRepsEstimated)
  }
  return (type === 'weight-reps' ? amount(set.weightKg, 'kg') + ' × ' : '') + amount(set.reps, '회', set.repsEstimated)
}

export function WorkoutRecords({ sessions }: { sessions: Session[] }) {
  const [date, setDate] = useState('')
  const latest = sessions[0]?.date ?? ''
  const selected = sessions.find((session) => session.date === date) ?? sessions[0]
  if (!selected) return <p className="empty">저장된 운동 기록이 없어요.</p>
  const volume = sessionVolumeSummary(selected)
  return <>
    <section className="panel stack">
      <label>운동 날짜<select value={selected.date} onChange={(event) => setDate(event.target.value)}>
        {sessions.map((session) => <option key={session.id} value={session.date}>{session.date}{session.date === latest ? ' · 최신' : ''}</option>)}
      </select></label>
      <p className="muted">운동 {selected.exercises.length}종목 · 세트 {selected.exercises.reduce((total, exercise) => total + exercise.sets.length, 0)}개
        {volume.known && ' · 볼륨 ' + (volume.estimated ? '약 ' : '') + volume.total.toLocaleString('ko-KR', { maximumFractionDigits: 2 }) + 'kg' + (volume.partial ? ' (일부)' : '')}</p>
    </section>
    {selected.exercises.map((exercise) => <article key={exercise.id} className="panel">
      <h2>{exercise.name}</h2>
      <ul className="mt-2">
        {exercise.sets.map((set, index) => <li key={set.id} className="set-editor">
          <div><strong>{index + 1}세트</strong> · {setSummary(set, exerciseMeasurementType(exercise))}</div>
          <p className="muted">{[
            set.successful === false ? '실패' : set.successful === true ? '성공' : !set.completed ? '미완료' : null,
            set.failedAttemptRep != null && set.failedAttemptRep + '회차 실패',
            set.leftFailedAttemptRep != null && '왼쪽 ' + set.leftFailedAttemptRep + '회차 실패',
            set.rightFailedAttemptRep != null && '오른쪽 ' + set.rightFailedAttemptRep + '회차 실패',
            set.restSeconds != null && '휴식 ' + amount(set.restSeconds, '초', set.restSecondsEstimated),
            set.formUnstable && '자세 불안정',
          ].filter(Boolean).join(' · ')}</p>
          {set.notes && <p className="whitespace-pre-wrap break-words">{set.notes}</p>}
        </li>)}
      </ul>
    </article>)}
  </>
}
