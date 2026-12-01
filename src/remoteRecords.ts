import type { RemoteStorage } from './github'
import { readBucket, workoutBucket } from './syncModel'
import { sessionRecordIds, type Measurement, type Session } from './model'

export async function readRemoteRecords(remote: Pick<RemoteStorage, 'list' | 'read'>) {
  const sessions: Session[] = []
  const measurements: Measurement[] = []
  for (const path of new Set(await remote.list())) {
    const file = await remote.read(path)
    if (!file) throw new Error('Remote file changed during refresh')
    const bucket = readBucket(path, file.text)
    if (workoutBucket(path)) sessions.push(...bucket.records as Session[])
    else measurements.push(...bucket.records as Measurement[])
  }
  const ids = [...sessions.flatMap(sessionRecordIds), ...measurements.map(({ id }) => id.toLowerCase())]
  if (new Set(ids).size !== ids.length) throw new Error('Duplicate remote record ID')
  return {
    sessions: sessions.filter((session) => !session.deleted).sort((a, b) => b.date.localeCompare(a.date)),
    measurements: measurements.sort((a, b) => b.date.localeCompare(a.date)),
  }
}
