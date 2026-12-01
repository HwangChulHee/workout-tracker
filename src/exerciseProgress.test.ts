import { expect, it } from 'vitest'
import { exerciseTrend, projectExercises, projectSession, trainingTotals } from './statistics'
import type { Session, SetEntry } from './model'

const set = (weightKg: number | null, reps: number, details: Partial<SetEntry> = {}): SetEntry => ({
  id: crypto.randomUUID(), weightKg, reps, completed: true, ...details,
})
const session = (date: string, key: string, sets: SetEntry[]): Session => ({
  id: crypto.randomUUID(), date, revision: 1, deleted: false,
  exercises: [{ id: crypto.randomUUID(), exerciseKey: key, name: key, restSeconds: null, sets }],
})

it('날짜별 최고 중량, 성공 반복, 추정 1RM과 직전 유효 기록 대비 변화량을 구한다', () => {
  const key = 'lat-pulldown'
  const first = session('2026-01-01', key, [set(20, 5), set(50, 0)])
  const latest = session('2026-01-04', key, [set(28, 3, { successful: false }), set(40, 4, { completed: false })])
  latest.exercises.push(...session(latest.date, key, [set(25, 4)]).exercises)
  const rows = exerciseTrend([first, session('2026-01-03', key, [set(null, 5)]), latest].flatMap(projectExercises))
  expect(rows.map(({ date, peak, delta }) => [date, peak, delta])).toEqual([
    ['2026-01-01', 20, null], ['2026-01-03', null, null], ['2026-01-04', 28, 8],
  ])
  expect(rows[2]).toMatchObject({ reps: 7, sets: 2, volume: 184 })
  expect(rows[2].epley).toBeCloseTo(30.8)
  expect(trainingTotals([first, latest].map(projectSession), 'month')).toEqual([
    { period: '2026-01', sessions: 2, sets: 4, volume: 284 },
  ])
})

it('좌우 성공과 시간 운동을 분리하고 자세·추정·휴식 메타데이터를 보존한다', () => {
  const lateral = session('2026-01-01', 'single-arm-cable-lateral-raise', [
    set(8, 0, { leftReps: 4, rightReps: 3, rightWeightKg: 10, leftWeightKg: null, restSeconds: 45, formUnstable: true }),
    set(6, 0, { leftReps: 4, rightReps: 0, leftRepsEstimated: true }),
  ])
  const hang = session('2026-01-01', 'dead-hang', [set(null, 0, { durationSeconds: 30 })])
  expect(projectExercises(lateral)[0]).toMatchObject({
    peak: 10, left: 6, right: 10, reps: 11, volume: 54, estimatedSets: 1, unstableSets: 1,
    rest: [{ seconds: 45, reps: 7, volume: 30, unstable: true }],
  })
  expect(projectExercises(hang)[0]).toMatchObject({ peak: null, duration: 30, volume: null })
})
