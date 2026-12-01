import type { Session } from '../src/model'
import { ViewerDatabase, ViewerRepository } from '../src/viewerRepository'
import { syncViewer } from '../src/viewerSync'
import { projectExercises, trainingTotals } from '../src/statistics'

const keys = ['lat-pulldown', 'barbell-back-squat', 'machine-chest-press', 'seated-cable-row']

function dataset(totalSets: number) {
  const months = new Map<string, Session[]>()
  const date = new Date('2010-01-04T00:00:00Z')
  for (let remaining = totalSets; remaining > 0;) {
    const key = date.toISOString().slice(0, 10)
    const month = key.slice(0, 7)
    const session: Session = { id: crypto.randomUUID(), date: key, revision: 1, deleted: false, exercises: [] }
    for (const exerciseKey of keys) {
      const sets = Array.from({ length: Math.min(remaining, 5) }, (_, index) => ({
        id: crypto.randomUUID(), weightKg: 20 + index, reps: 8, completed: true,
      }))
      remaining -= sets.length
      if (sets.length) session.exercises.push({ id: crypto.randomUUID(), exerciseKey, name: exerciseKey, restSeconds: null, sets })
    }
    const sessions = months.get(month) ?? []
    sessions.push(session)
    months.set(month, sessions)
    do { date.setUTCDate(date.getUTCDate() + 1) } while ([0, 6].includes(date.getUTCDay()))
  }
  return [...months].map(([month, sessions]) => ({
    path: 'workouts/' + month + '.json', sha: month, text: JSON.stringify({ schemaVersion: 1, month, sessions }),
  }))
}

export async function benchmarkViewer(totalSets: number) {
  const files = dataset(totalSets)
  const changed = files.at(-1)!
  const db = new ViewerDatabase('workout-benchmark-' + crypto.randomUUID())
  const repo = new ViewerRepository(db)
  let requests = 0
  let updated = false
  const remote = {
    async manifest(etag?: string) {
      requests++
      const current = updated ? 'two' : 'one'
      return etag === current ? null : {
        etag: current, files: files.map(({ path, sha }) => ({ path, sha: updated && path === changed.path ? 'changed' : sha })),
      }
    },
    async readBlob(sha: string) {
      requests++
      if (sha === 'changed') {
        const decoded = JSON.parse(changed.text)
        decoded.sessions[0].revision++
        return JSON.stringify(decoded)
      }
      return files.find((file) => file.sha === sha)!.text
    },
  }
  const measure = async (run: () => unknown | Promise<unknown>) => {
    const start = performance.now()
    await run()
    return +(performance.now() - start).toFixed(2)
  }
  try {
    const initialMs = await measure(() => syncViewer(repo, remote))
    const initialRequests = requests
    updated = true
    const incrementalMs = await measure(() => syncViewer(repo, remote))
    const incrementalRequests = requests - initialRequests
    const unchangedMs = await measure(() => syncViewer(repo, remote))
    const unchangedRequests = requests - initialRequests - incrementalRequests
    const rawScanMs = await measure(() => {
      let count = 0
      for (const { text } of files) for (const session of JSON.parse(text).sessions as Session[]) {
        if (session.date.startsWith('2010')) count += projectExercises(session).filter((row) => row.exerciseKey === keys[0]).length
      }
      return count
    })
    const indexedQueryMs = await measure(() => repo.exerciseStatistics(keys[0], '2010-01-01', '2010-12-31'))
    const totalStatsMs = await measure(async () => trainingTotals(await repo.dailyStatistics(), 'month'))
    const cacheBytes = (await navigator.storage.estimate() as StorageEstimate & { usageDetails?: { indexedDB?: number } })
      .usageDetails?.indexedDB ?? null
    return { totalSets, months: files.length, initialMs, incrementalMs, unchangedMs, initialRequests,
      incrementalRequests, unchangedRequests, rawScanMs, indexedQueryMs, totalStatsMs, cacheBytes }
  } finally {
    await db.delete()
  }
}
