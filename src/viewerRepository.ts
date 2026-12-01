import Dexie, { type EntityTable } from 'dexie'
import type { Measurement, Session } from './model'
import type { Bucket } from './syncModel'
import type { DailyStatistics, ExerciseStatistics } from './statistics'

type Filed<T> = { path: string; record: T }
export interface ViewerFile { path: string; sha: string; metadata: Bucket['metadata'] }
export interface ViewerState { id: 'manifest'; version: number; checkedAt: number; etag?: string }
export interface FileChanges {
  file: ViewerFile
  ids: { id: string; path: string }[]
  sessions: (Filed<Session> & { date: string })[]
  measurements: (Filed<Measurement> & { id: string; date: string })[]
  daily: (DailyStatistics & { path: string })[]
  exercises: (ExerciseStatistics & { path: string })[]
}

export class ViewerDatabase extends Dexie {
  sessions!: EntityTable<FileChanges['sessions'][number], 'date'>
  measurements!: EntityTable<FileChanges['measurements'][number], 'id'>
  daily!: EntityTable<FileChanges['daily'][number], 'date'>
  exercises!: Dexie.Table<FileChanges['exercises'][number], [string, string]>
  ids!: EntityTable<FileChanges['ids'][number], 'id'>
  files!: EntityTable<ViewerFile, 'path'>
  state!: EntityTable<ViewerState, 'id'>

  constructor(name = 'workout-tracker-viewer') {
    super(name)
    this.version(1).stores({
      sessions: 'date,path', measurements: 'id,date,path', daily: 'date,path',
      exercises: '[exerciseKey+date],exerciseKey,date,path', ids: 'id,path', files: 'path', state: 'id',
    })
  }
}

const minDate = '0000-00-00'
const maxDate = '9999-12-31'

export class ViewerRepository {
  constructor(private readonly db: ViewerDatabase) {}

  status = () => this.db.state.get('manifest')

  versions() {
    return this.db.transaction('r', this.db.state, this.db.files, async () => ({
      state: await this.status(),
      files: new Map((await this.db.files.toArray()).map((file) => [file.path, file.sha])),
    }))
  }

  async apply(expected: number, etag: string | undefined, changed: FileChanges[], removed: string[], signal?: AbortSignal) {
    return this.db.transaction('rw', [this.db.sessions, this.db.measurements, this.db.daily, this.db.exercises,
      this.db.ids, this.db.files, this.db.state], async () => {
      signal?.throwIfAborted()
      if (((await this.status())?.version ?? 0) !== expected) return false
      const replace = [...removed, ...changed.map(({ file }) => file.path)]
      if (replace.length) {
        await this.db.sessions.where('path').anyOf(replace).delete()
        await this.db.measurements.where('path').anyOf(replace).delete()
        await this.db.daily.where('path').anyOf(replace).delete()
        await this.db.exercises.where('path').anyOf(replace).delete()
        await this.db.ids.where('path').anyOf(replace).delete()
        await this.db.files.bulkDelete(replace)
        for (const item of changed) {
          await this.db.ids.bulkAdd(item.ids)
          await this.db.sessions.bulkAdd(item.sessions)
          await this.db.measurements.bulkAdd(item.measurements)
          await this.db.daily.bulkAdd(item.daily)
          await this.db.exercises.bulkAdd(item.exercises)
          await this.db.files.add(item.file)
        }
      }
      signal?.throwIfAborted()
      await this.db.state.put({ id: 'manifest', version: expected + 1, checkedAt: Date.now(), etag })
      return true
    })
  }

  dates = () => this.db.daily.orderBy('date').reverse().primaryKeys()
  async session(date: string) {
    const row = await this.db.sessions.get(date)
    return row?.record.deleted ? undefined : row?.record
  }

  async measurements(from = minDate, through = maxDate, limit = Infinity) {
    return (await this.db.measurements.where('date').between(from, through, true, true).reverse().limit(limit).toArray())
      .map(({ record }) => record)
  }

  dailyStatistics(from = minDate, through = maxDate) {
    return this.db.daily.where('date').between(from, through, true, true).toArray()
  }

  muscleStatistics(from = minDate, through = maxDate) {
    return this.db.exercises.where('date').between(from, through, true, true).toArray()
  }

  exerciseStatistics(key: string, from = minDate, through = maxDate) {
    return this.db.exercises.where('[exerciseKey+date]').between([key, from], [key, through], true, true).toArray()
  }

  exerciseList = async () => {
    const keys: string[] = []
    await this.db.exercises.orderBy('exerciseKey').eachUniqueKey((key) => { keys.push(String(key)) })
    const entries = await Promise.all(keys.map(async (key) => {
      const range = () => this.db.exercises.where('[exerciseKey+date]').between([key, minDate], [key, maxDate], true, true)
      const [latest, count] = await Promise.all([range().last(), range().count()])
      return latest && { key, name: latest.name, count }
    }))
    return entries.filter((entry) => entry !== undefined).sort((a, b) => a.name.localeCompare(b.name, 'ko'))
  }
}

export const viewerRepository = new ViewerRepository(new ViewerDatabase())
