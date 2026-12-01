import { useEffect, useState } from 'react'
import { Activity, ChartNoAxesCombined, Dumbbell, Settings } from 'lucide-react'
import { useRegisterSW } from 'virtual:pwa-register/react'
import { BodyRecords, Stats } from './Records'
import { GitHubError, GitHubReader, tokenStorageKey } from './github'
import { readRemoteRecords } from './remoteRecords'
import { WorkoutRecords } from './WorkoutRecords'

const tabs = [
  { id: 'workout', label: '운동', title: '운동 기록', icon: Dumbbell },
  { id: 'stats', label: '통계', title: '통계', icon: ChartNoAxesCombined },
  { id: 'body', label: '인바디', title: '인바디 기록', icon: Activity },
] as const
type Tab = typeof tabs[number]['id'] | 'settings'

function savedToken() {
  try { return localStorage.getItem(tokenStorageKey) ?? '' } catch { return '' }
}
function storeToken(token: string) {
  try {
    if (token) localStorage.setItem(tokenStorageKey, token)
    else localStorage.removeItem(tokenStorageKey)
  } catch { /* Browsers can block persistent storage. */ }
}

export default function App() {
  const [tab, setTab] = useState<Tab>('workout')
  const [connection, setConnection] = useState(() => ({ token: savedToken() }))
  const [draft, setDraft] = useState('')
  const [remember, setRemember] = useState(false)
  const [records, setRecords] = useState<Awaited<ReturnType<typeof readRemoteRecords>>>()
  const [loading, setLoading] = useState(!!connection.token)
  const [message, setMessage] = useState('')
  const [refresh, setRefresh] = useState(0)
  const { needRefresh: [updateReady, setUpdateReady], updateServiceWorker } = useRegisterSW()

  useEffect(() => {
    if (!connection.token) return
    const controller = new AbortController()
    const api = new GitHubReader(connection.token, fetch, controller.signal)
    const online = () => setRefresh((value) => value + 1)
    window.addEventListener('online', online)
    async function load() {
      setLoading(true)
      setMessage('')
      try {
        await api.connect()
        const result = await readRemoteRecords(api)
        if (!controller.signal.aborted) setRecords(result)
      } catch (error) {
        if (controller.signal.aborted) return
        if (error instanceof GitHubError && error.kind === 'auth') storeToken('')
        setMessage(error instanceof GitHubError ? error.message : '기록 파일을 읽지 못했어요. 잠시 후 다시 불러와 주세요.')
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }
    void load()
    return () => {
      controller.abort()
      window.removeEventListener('online', online)
    }
  }, [connection, refresh])

  return <div className="app">
    <header className="topbar"><div className="top-inner">
      <div className="brand"><span className="brand-icon"><Dumbbell size={22} /></span> Workout Tracker</div>
      <button className="icon" aria-label="설정" aria-pressed={tab === 'settings'} onClick={() => setTab('settings')}><Settings size={22} /></button>
    </div></header>
    <main className="content stack">
      <div className="page-heading">
        <h1>{tabs.find((item) => item.id === tab)?.title ?? '설정'}</h1>
        <span className="status" role="status">{loading ? '불러오는 중' : message && connection.token ? '조회 오류' : records ? 'GitHub에서 불러옴' : '연결 필요'}</span>
      </div>
      {updateReady && <section className="panel actions" aria-label="앱 업데이트">
        <span>새 버전을 설치할 수 있어요.</span>
        <button className="primary" onClick={() => void updateServiceWorker(true)}>업데이트</button>
        <button className="secondary" onClick={() => setUpdateReady(false)}>나중에</button>
      </section>}
      {message && <p className="panel danger" role="alert">{message}{records && ' 마지막으로 불러온 기록을 표시해요.'}</p>}
      {tab === 'settings' ? <section className="panel stack">
        <h2>GitHub 연결</h2>
        <p>비공개 workout-data 기록을 읽기 전용으로 불러와요.</p>
        <p className="muted">GitHub에서 workout-data만 선택하고 Contents 읽기 권한을 준 fine-grained PAT를 발급해 주세요.</p>
        <form className="stack" onSubmit={(event) => {
          event.preventDefault()
          const token = draft.trim()
          if (!token.startsWith('github_pat_')) {
            setMessage('GitHub에서 발급한 fine-grained PAT를 입력해 주세요.')
            return
          }
          storeToken(remember ? token : '')
          setRecords(undefined)
          setLoading(true)
          setConnection({ token })
          setDraft('')
        }}>
          <label>GitHub fine-grained PAT<input type="password" value={draft} autoComplete="off" required
            onChange={(event) => setDraft(event.target.value)} /></label>
          <label className="toggle justify-start"><input type="checkbox" checked={remember}
            onChange={(event) => setRemember(event.target.checked)} /> 이 브라우저에 토큰 기억하기</label>
          <p className="muted">기본값은 현재 실행 중에만 보관해요. 기억하기를 선택하면 기기나 브라우저가 침해될 경우 토큰이 노출될 수 있어요.</p>
          <button className="primary self-start" disabled={loading || !draft.trim()}>{connection.token ? '토큰 교체' : '연결'}</button>
        </form>
        {connection.token && <div className="actions">
          <button className="secondary" disabled={loading} onClick={() => setRefresh((value) => value + 1)}>다시 불러오기</button>
          <button className="secondary" onClick={() => {
            storeToken('')
            setConnection({ token: '' })
            setRecords(undefined)
            setLoading(false)
            setMessage('')
          }}>연결 해제</button>
        </div>}
      </section> : records ? <>
        {tab === 'workout' && <WorkoutRecords sessions={records.sessions} />}
        {tab === 'stats' && <Stats sessions={records.sessions} measurements={records.measurements} />}
        {tab === 'body' && <BodyRecords entries={records.measurements} />}
      </> : <section className="empty">
        <p>{loading ? 'GitHub에서 기록을 불러오고 있어요.' : 'workout-data를 연결하면 여기에 기록이 표시돼요.'}</p>
        {!loading && <button className="primary" onClick={() => setTab('settings')}>GitHub 연결 설정</button>}
      </section>}
    </main>
    <nav className="tabbar" aria-label="주 메뉴">
      <div className="tabs">{tabs.map(({ id, label, icon: Icon }) => <button key={id}
        aria-current={tab === id ? 'page' : undefined} onClick={() => setTab(id)}><Icon size={22} /><span>{label}</span></button>)}</div>
    </nav>
  </div>
}
