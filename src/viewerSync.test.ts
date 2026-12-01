import 'fake-indexeddb/auto'
import { afterEach, expect, it, vi } from 'vitest'
import { GitHubReader } from './github'
import { WorkoutDatabase } from './repository'
import { ViewerDatabase, ViewerRepository } from './viewerRepository'
import { syncViewer } from './viewerSync'

const dbs: { delete(): Promise<unknown> }[] = []
afterEach(async () => { for (const db of dbs.splice(0)) await db.delete() })

const path = 'workouts/2026-01.json'
const body = 'body/2026.json'
const id = () => crypto.randomUUID()
const workout = (weight: number) => ({
  id: id(), date: '2026-01-02', revision: 1, deleted: false,
  exercises: [{ id: id(), exerciseKey: 'lat-pulldown', name: '랫풀다운', restSeconds: null,
    sets: [{ id: id(), weightKg: weight, reps: 5, completed: true, extension: 'preserved' }] }],
})
const month = (sessions: unknown[]) => JSON.stringify({ schemaVersion: 1, month: '2026-01', sessions })
const bodyText = JSON.stringify({ schemaVersion: 1, year: 2026, measurements: [{ id: id(), date: '2026-01-04', weightKg: 70 }] })

function setup() {
  const db = new ViewerDatabase(id())
  dbs.push(db)
  const repo = new ViewerRepository(db)
  const remote = { manifest: vi.fn<GitHubReader['manifest']>(), readBlob: vi.fn<GitHubReader['readBlob']>() }
  return { db, repo, remote }
}

it('최초 적재, ETag/동일 SHA, 과거 기록 수정, 월 추가와 삭제를 원자적으로 반영한다', async () => {
  const { db, repo, remote } = setup()
  const original = workout(20)
  remote.manifest.mockResolvedValue({ etag: 'e1', files: [{ path, sha: 'a' }, { path: body, sha: 'b' }] })
  remote.readBlob.mockImplementation(async (sha) => sha === 'a' ? month([original]) : bodyText)
  expect(await syncViewer(repo, remote)).toEqual({ downloaded: 2, removed: 0 })
  remote.manifest.mockResolvedValueOnce(null)
  expect(await syncViewer(repo, remote)).toEqual({ downloaded: 0, removed: 0 })
  expect(remote.manifest).toHaveBeenLastCalledWith('e1')
  expect(await syncViewer(repo, remote)).toEqual({ downloaded: 0, removed: 0 })
  expect(remote.readBlob).toHaveBeenCalledTimes(2)

  const modified = structuredClone(original)
  modified.revision++
  modified.exercises[0].sets[0].weightKg = 25
  const nextPath = 'workouts/2026-02.json'
  const next = { ...workout(32), date: '2026-02-02' }
  remote.manifest.mockResolvedValue({ etag: 'e2', files: [{ path, sha: 'c' }, { path: nextPath, sha: 'd' }] })
  remote.readBlob.mockImplementation(async (sha) => sha === 'c' ? month([modified])
    : JSON.stringify({ schemaVersion: 1, month: '2026-02', sessions: [next] }))
  expect(await syncViewer(repo, remote)).toEqual({ downloaded: 2, removed: 1 })
  expect(await repo.measurements()).toEqual([])
  expect(await repo.exerciseStatistics('lat-pulldown', '2026-01-01', '2026-01-31')).toMatchObject([{ peak: 25 }])
  expect(await repo.session(original.date)).toMatchObject(modified)

  remote.manifest.mockResolvedValue({ files: [{ path, sha: 'e' }, { path: nextPath, sha: 'd' }] })
  remote.readBlob.mockResolvedValue(month([{ ...modified, deleted: true }]))
  await syncViewer(repo, remote)
  db.close()
  await db.open()
  const offline = new ViewerRepository(db)
  expect(await offline.dates()).toEqual([next.date])
  expect((await offline.exerciseStatistics('lat-pulldown')).map(({ peak }) => peak)).toEqual([32])
})

it('손상된 JSON, 중복 ID와 네트워크 중단 시 기존 레코드와 버전을 보존하며 재시도할 수 있다', async () => {
  const { repo, remote } = setup()
  const original = workout(20)
  remote.manifest.mockResolvedValue({ etag: 'e1', files: [{ path, sha: 'a' }] })
  remote.readBlob.mockResolvedValue(month([original]))
  await syncViewer(repo, remote)
  const state = await repo.status()

  remote.manifest.mockResolvedValue({ etag: 'e2', files: [{ path, sha: 'b' }, { path: body, sha: 'c' }] })
  remote.readBlob.mockImplementation(async (sha) => sha === 'b' ? month([]) : '{bad')
  await expect(syncViewer(repo, remote)).rejects.toThrow()
  expect(await repo.status()).toEqual(state)
  expect(await repo.dates()).toEqual([original.date])

  remote.readBlob.mockImplementation(async (sha) => sha === 'b' ? month([original]) :
    JSON.stringify({ schemaVersion: 1, year: 2026, measurements: [{ id: original.id, date: original.date }] }))
  await expect(syncViewer(repo, remote)).rejects.toThrow()
  expect(await repo.status()).toEqual(state)

  remote.readBlob.mockRejectedValueOnce(new Error('offline'))
  await expect(syncViewer(repo, remote)).rejects.toThrow('offline')
  expect(await repo.session(original.date)).toMatchObject(original)
  remote.readBlob.mockImplementation(async (sha) => sha === 'b' ? month([original]) : bodyText)
  await syncViewer(repo, remote)
  expect(await repo.measurements()).toHaveLength(1)
})

it('동시 조회의 오래된 트리 적용을 거부하고 새 버전을 기준으로 재시도한다', async () => {
  const { repo, remote } = setup()
  const older = workout(20)
  const newer = { ...older, revision: 2, exercises: workout(32).exercises }
  let unblock!: (text: string) => void
  const slowResponse = new Promise<string>((resolve) => { unblock = resolve })
  remote.manifest.mockResolvedValueOnce({ files: [{ path, sha: 'old' }] })
  remote.readBlob.mockReturnValueOnce(slowResponse)
  const first = syncViewer(repo, remote)
  await vi.waitFor(() => expect(remote.readBlob).toHaveBeenCalledTimes(1))
  remote.manifest.mockResolvedValue({ files: [{ path, sha: 'new' }] })
  remote.readBlob.mockResolvedValue(month([newer]))
  await syncViewer(repo, remote)
  unblock(month([older]))
  await first
  expect(await repo.session(older.date)).toMatchObject(newer)
})

it('기존 편집 앱 IndexedDB의 미동기화 데이터는 조회 캐시와 분리된다', async () => {
  const legacy = new WorkoutDatabase(id())
  dbs.push(legacy)
  const local = workout(99)
  await legacy.sessions.add(local)
  const { repo, remote } = setup()
  remote.manifest.mockResolvedValue({ files: [{ path, sha: 'remote' }] })
  remote.readBlob.mockResolvedValue(month([workout(20)]))
  await syncViewer(repo, remote)
  expect(await legacy.sessions.get(local.id)).toEqual(local)
})

it('트리 ETag와 불변 blob을 GET으로 요청한다', async () => {
  const sha = 'a'.repeat(40)
  const fetcher = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json({ truncated: false, tree: [{ path, sha, type: 'blob' }] }, { headers: { etag: 'tree' } }))
    .mockResolvedValueOnce(new Response(null, { status: 304 }))
    .mockResolvedValueOnce(Response.json({ sha, encoding: 'base64', content: 'e30=' }))
  const api = new GitHubReader('synthetic-token', fetcher)
  expect(await api.manifest()).toEqual({ files: [{ path, sha }], etag: 'tree' })
  expect(await api.manifest('tree')).toBeNull()
  expect(await api.readBlob(sha)).toBe('{}')
  expect(new Headers(fetcher.mock.calls[1][1]?.headers).get('If-None-Match')).toBe('tree')
  expect(fetcher.mock.calls.every(([, options]) => options?.method === 'GET')).toBe(true)
})
