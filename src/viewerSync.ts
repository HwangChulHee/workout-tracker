import type { GitHubReader } from './github'
import { readBucket, workoutBucket } from './syncModel'
import { sessionRecordIds, type Measurement, type Session } from './model'
import { projectExercises, projectSession } from './statistics'
import type { FileChanges, ViewerRepository } from './viewerRepository'

export function prepareFile(path: string, sha: string, text: string): FileChanges {
  const { records, metadata } = readBucket(path, text)
  const change: FileChanges = { file: { path, sha, metadata }, ids: [], sessions: [], measurements: [], daily: [], exercises: [] }
  const deleted = new Set(Array.isArray(metadata.tombstones) ? metadata.tombstones.flatMap((item) =>
    item && typeof item === 'object' && 'id' in item && typeof item.id === 'string' ? [item.id.toLowerCase()] : []) : [])
  if (workoutBucket(path)) {
    for (const record of records as Session[]) {
      change.ids.push(...sessionRecordIds(record).map((id) => ({ id, path })))
      change.sessions.push({ path, date: record.date, record })
      if (record.deleted || deleted.has(record.id.toLowerCase())) continue
      change.daily.push({ ...projectSession(record), path })
      change.exercises.push(...projectExercises(record).map((day) => ({ ...day, path })))
    }
  } else {
    for (const record of records as Measurement[]) {
      change.ids.push({ id: record.id.toLowerCase(), path })
      if (!deleted.has(record.id.toLowerCase())) change.measurements.push({ path, id: record.id, date: record.date, record })
    }
  }
  return change
}

export async function syncViewer(repo: ViewerRepository, remote: Pick<GitHubReader, 'manifest' | 'readBlob'>, signal?: AbortSignal) {
  for (let attempt = 0; attempt < 3; attempt++) {
    signal?.throwIfAborted()
    const { state, files } = await repo.versions()
    const result = await remote.manifest(state?.etag)
    const version = state?.version ?? 0
    if (result === null) {
      if (!state) throw new Error('Missing local manifest')
      if (await repo.apply(version, state.etag, [], [], signal)) return { downloaded: 0, removed: 0 }
      continue
    }
    const current = new Map(result.files.map(({ path, sha }) => [path, sha]))
    if (current.size !== result.files.length) throw new Error('Duplicate file path')
    const removed = [...files.keys()].filter((path) => !current.has(path))
    const changed: FileChanges[] = []
    for (const [path, sha] of current) {
      if (files.get(path) !== sha) changed.push(prepareFile(path, sha, await remote.readBlob(sha)))
    }
    if (await repo.apply(version, result.etag, changed, removed, signal)) {
      return { downloaded: changed.length, removed: removed.length }
    }
  }
  throw new Error('Concurrent refresh')
}
