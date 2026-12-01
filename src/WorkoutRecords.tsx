import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { exerciseMeasurementType } from './catalog'
import { sessionVolumeSummary, sideWeight, type SetEntry, type MeasurementType } from './model'
import type { ViewerRepository } from './viewerRepository'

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

export function WorkoutRecords({ repo }: { repo: ViewerRepository }) {
  const [date, setDate] = useState('')
  const [month, setMonth] = useState('')
  const dates = useLiveQuery(repo.dates, [repo])
  const months = [...new Set(dates?.map((day) => day.slice(0, 7)))]
  const activeMonth = months.includes(month) ? month : months[0]
  const visible = dates?.filter((day) => day.startsWith(activeMonth)) ?? []
  const activeDate = visible.includes(date) ? date : visible[0]
  const selected = useLiveQuery(() => activeDate ? repo.session(activeDate) : undefined, [repo, activeDate])
  if (!dates) return <p className="empty">기록을 불러오는 중이에요.</p>
  if (!dates.length) return <p className="empty">저장된 운동 기록이 없어요.</p>
  if (!selected || selected.date !== activeDate) return <p className="empty">기록을 불러오는 중이에요.</p>
  const volume = sessionVolumeSummary(selected)
  return <>
    <section className="panel stack">
      {months.length > 1 && <label>운동 월<select value={activeMonth} onChange={(event) => setMonth(event.target.value)}>
        {months.map((item) => <option key={item} value={item}>{item}</option>)}
      </select></label>}
      <label>운동 날짜<select value={selected.date} onChange={(event) => setDate(event.target.value)}>
        {visible.map((day) => <option key={day} value={day}>{day}{day === dates[0] ? ' · 최신' : ''}</option>)}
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
