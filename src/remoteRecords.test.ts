import { expect, it } from 'vitest'
import { readRemoteRecords } from './remoteRecords'

it('월별 운동과 연별 인바디를 읽기만 하고 삭제된 운동은 숨긴다', async () => {
  const month = { schemaVersion: 1, month: '2026-01', sessions: [
    { id: crypto.randomUUID(), date: '2026-01-02', deleted: true, exercises: [] },
    { id: crypto.randomUUID(), date: '2026-01-01', exercises: [] },
  ] }
  const body = { schemaVersion: 1, year: 2026, measurements: [
    { id: crypto.randomUUID(), date: '2026-01-04', weightKg: 70, rightArmMuscleKg: 3 },
  ] }
  const paths = ['workouts/2026-01.json', 'body/2026.json']
  const result = await readRemoteRecords({
    list: async () => paths,
    read: async (path) => ({ sha: 'synthetic', text: JSON.stringify(path === paths[0] ? month : body) }),
  })
  expect(result.sessions.map(({ date }) => date)).toEqual(['2026-01-01'])
  expect(result.measurements[0]).toMatchObject({ rightArmMuscleKg: 3 })
})

it('목록에 있던 파일이 사라지면 부분 조회를 성공 처리하지 않는다', async () => {
  await expect(readRemoteRecords({
    list: async () => ['workouts/2026-01.json'],
    read: async () => null,
  })).rejects.toThrow()
})
