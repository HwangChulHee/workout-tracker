import { exerciseMeasurementType, officialExercise, primaryMuscles } from './catalog'
import { sessionVolumeSummary, sideWeight, type Session } from './model'

export function estimatedOneRepMax(weight: number, successfulReps: number) {
  if (successfulReps < 1 || successfulReps > 10) return null
  return successfulReps === 1 ? weight : weight * (1 + successfulReps / 30)
}

export function projectSession(session: Session) {
  const volume = sessionVolumeSummary(session)
  return {
    date: session.date,
    volume: volume.known ? volume.total : null,
    estimated: volume.estimated, partial: volume.partial,
    hasExercises: session.exercises.length > 0,
    sets: session.exercises.reduce((total, exercise) => total + exercise.sets.filter((set) => set.completed).length, 0),
  }
}

type RestSample = { seconds: number; reps: number; volume: number | null; estimated: boolean; unstable: boolean }

export function projectExercises(session: Session) {
  const result = new Map<string, {
    exerciseKey: string; date: string; name: string; peak: number | null; left: number | null; right: number | null
    epley: number | null; reps: number; duration: number; sets: number; volume: number | null
    estimatedSets: number; unstableSets: number; muscles: string[]; rest: RestSample[]
  }>()
  for (const exercise of session.exercises) {
    const exerciseKey = exercise.exerciseKey
    const row = result.get(exerciseKey) ?? {
      exerciseKey, date: session.date, name: officialExercise(exerciseKey)?.name ?? exercise.name,
      peak: null, left: null, right: null, epley: null, reps: 0, duration: 0, sets: 0,
      volume: null, estimatedSets: 0, unstableSets: 0, muscles: primaryMuscles(exerciseKey), rest: [],
    }
    const type = exerciseMeasurementType(exercise)
    for (const set of exercise.sets) {
      if (!set.completed) continue
      row.sets++
      const estimate = Boolean(set.repsEstimated || set.leftRepsEstimated || set.rightRepsEstimated
        || set.durationEstimated || set.restSecondsEstimated)
      if (estimate) row.estimatedSets++
      if (set.formUnstable) row.unstableSets++
      let reps = 0
      let volume: number | null = null
      if (type === 'duration') {
        row.duration += set.durationSeconds ?? 0
      } else if (type === 'unilateral-weight-reps') {
        for (const side of ['left', 'right'] as const) {
          const count = (side === 'left' ? set.leftReps : set.rightReps) ?? 0
          const weight = sideWeight(set, side)
          reps += count
          if (weight == null) continue
          if (count > 0) {
            row[side] = Math.max(row[side] ?? weight, weight)
            row.peak = Math.max(row.peak ?? weight, weight)
          }
          if ((side === 'left' ? set.leftReps : set.rightReps) != null) volume = (volume ?? 0) + weight * count
        }
      } else {
        reps = set.reps ?? 0
        if (type === 'weight-reps' && set.weightKg !== null && set.reps !== null) {
          volume = set.weightKg * reps
          if (reps > 0) row.peak = Math.max(row.peak ?? set.weightKg, set.weightKg)
          const estimate = estimatedOneRepMax(set.weightKg, reps)
          if (estimate !== null) row.epley = Math.max(row.epley ?? estimate, estimate)
        }
      }
      row.reps += reps
      if (volume !== null) row.volume = (row.volume ?? 0) + volume
      if (set.restSeconds != null) row.rest.push({ seconds: set.restSeconds, reps, volume, estimated: estimate, unstable: Boolean(set.formUnstable) })
    }
    result.set(exerciseKey, row)
  }
  return [...result.values()]
}

export type DailyStatistics = ReturnType<typeof projectSession>
export type ExerciseStatistics = ReturnType<typeof projectExercises>[number]

export function exerciseTrend(rows: ExerciseStatistics[]) {
  let previous: number | null = null
  return rows.map((row) => {
    const delta = previous !== null && row.peak !== null ? row.peak - previous : null
    if (row.peak !== null) previous = row.peak
    return { ...row, delta }
  })
}

export function trainingTotals(rows: DailyStatistics[], unit: 'week' | 'month' | 'year') {
  const totals = new Map<string, { period: string; sessions: number; sets: number; volume: number | null }>()
  for (const row of rows) {
    let period = row.date.slice(0, unit === 'year' ? 4 : 7)
    if (unit === 'week') {
      const date = new Date(row.date + 'T00:00:00Z')
      date.setUTCDate(date.getUTCDate() - (date.getUTCDay() + 6) % 7)
      period = date.toISOString().slice(0, 10)
    }
    const total = totals.get(period) ?? { period, sessions: 0, sets: 0, volume: null }
    total.sessions += Number(row.hasExercises)
    total.sets += row.sets
    if (row.volume !== null) total.volume = (total.volume ?? 0) + row.volume
    totals.set(period, total)
  }
  return [...totals.values()]
}

export function muscleTotals(rows: ExerciseStatistics[]) {
  const totals = new Map<string, number>()
  for (const row of rows) {
    if (row.volume === null) continue
    for (const muscle of row.muscles) totals.set(muscle, (totals.get(muscle) ?? 0) + row.volume)
  }
  return totals
}

export function restPerformance(rows: ExerciseStatistics[]) {
  const groups = new Map<number, { seconds: number; sets: number; reps: number }>()
  for (const row of rows) {
    for (const sample of row.rest) {
      if (sample.estimated || sample.unstable) continue
      const seconds = Math.floor(sample.seconds / 30) * 30
      const group = groups.get(seconds) ?? { seconds, sets: 0, reps: 0 }
      group.sets++
      group.reps += sample.reps
      groups.set(seconds, group)
    }
  }
  return [...groups.values()].sort((a, b) => a.seconds - b.seconds)
}
