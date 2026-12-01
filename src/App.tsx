import { useCallback, useEffect, useState } from 'react'
import { Activity, ChartNoAxesCombined, Dumbbell, List, Settings } from 'lucide-react'
import { useRegisterSW } from 'virtual:pwa-register/react'
import { useLiveQuery } from 'dexie-react-hooks'
import { BodyRecords, ExerciseProgress, Stats } from './Records'
import { GitHubError, GitHubReader, tokenStorageKey } from './github'
import { viewerRepository } from './viewerRepository'
import { syncViewer } from './viewerSync'
import { WorkoutRecords } from './WorkoutRecords'

const tabs = [
  { id: 'workout', label: '운동', title: '운동 기록', icon: Dumbbell },
  { id: 'exercises', label: '종목', title: '운동 종목', icon: List },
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
  const [trusted, setTrusted] = useState(() => !!connection.token)
  const cacheState = useLiveQuery(() => trusted && connection.token ? viewerRepository.status() : undefined, [trusted, connection.token])
  const records = trusted && connection.token ? cacheState : undefined
  const [loading, setLoading] = useState(!!connection.token)
  const [message, setMessage] = useState('')
  const [summary, setSummary] = useState('')
  const [refresh, setRefresh] = useState(0)
  const [retryAt, setRetryAt] = useState(0)
  const { needRefresh: [updateReady, setUpdateReady], updateServiceWorker } = useRegisterSW()

  useEffect(() => {
    if (!connection.token) return
    const controller = new AbortController()
    const api = new GitHubReader(connection.token, fetch, controller.signal)
    const online = () => {
      setRefresh((value) => value + 1)
    }
    window.addEventListener('online', online)
    async function load() {
      setLoading(true)
      setMessage('')
      try {
        const cached = await viewerRepository.status()
        if (!navigator.onLine) {
          setMessage('오프라인이에요.')
          return
        }
        if (retryAt > Date.now()) {
          setMessage('GitHub 요청 한도에 도달했어요. 잠시 후 다시 시도해 주세요.')
          return
        }
        if (!trusted) await api.connect()
        if (!trusted || !cached || refresh > 0 || Date.now() - cached.checkedAt > 300_000) {
          const result = await syncViewer(viewerRepository, api, controller.signal)
          if (!controller.signal.aborted) setSummary(result.downloaded || result.removed
            ? `갱신 ${result.downloaded}파일 · 삭제 반영 ${result.removed}파일` : '원격 변경 사항 없음')
        }
        if (!controller.signal.aborted) {
          storeToken(connection.token)
          setTrusted(true)
        }
      } catch (error) {
        if (controller.signal.aborted) return
        if (error instanceof GitHubError && (error.kind === 'auth' || error.kind === 'permission')) {
          storeToken('')
          setTrusted(false)
          setConnection({ token: '' })
          setTab('workout')
          setLoading(false)
        }
        if (error instanceof GitHubError && error.retryAt) setRetryAt(error.retryAt)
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
  }, [connection, refresh, retryAt, trusted])

  const logout = useCallback(() => {
    storeToken('')
    setConnection({ token: '' })
    setTrusted(false)
    setDraft('')
    setLoading(false)
    setMessage('')
    setSummary('')
    setRefresh(0)
    setRetryAt(0)
    setTab('workout')
  }, [])

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if ((event.key === tokenStorageKey || event.key === null) && event.newValue === null) logout()
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [logout])

  return <div className="app">
    <header className="topbar"><div className="top-inner">
      <div className="brand"><span className="brand-icon"><Dumbbell size={22} /></span> Workout Tracker</div>
      {records && <button className="icon" aria-label="설정" aria-pressed={tab === 'settings'} onClick={() => setTab('settings')}><Settings size={22} /></button>}
    </div></header>
    <main className="content stack">
      <div className="page-heading">
        <h1>{records ? tabs.find((item) => item.id === tab)?.title ?? '설정' : '로그인'}</h1>
        <span className="status" role="status">{loading ? '동기화 중' : records ? '기기 저장본' : '로그인 필요'}</span>
      </div>
      {updateReady && <section className="panel actions" aria-label="앱 업데이트">
        <span>새 버전을 설치할 수 있어요.</span>
        <button className="primary" onClick={() => void updateServiceWorker(true)}>업데이트</button>
        <button className="secondary" onClick={() => setUpdateReady(false)}>나중에</button>
      </section>}
      {message && <p className="panel danger" role="alert">{message}{records && ' 마지막으로 불러온 기록을 표시해요.'}</p>}
      {!records ? <section className="panel stack">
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
          setLoading(true)
          setRetryAt(0)
          setRefresh(0)
          setConnection({ token })
          setDraft('')
        }}>
          <label>GitHub fine-grained PAT<input type="password" value={draft} autoComplete="off" required
            onChange={(event) => setDraft(event.target.value)} /></label>
          <p className="muted">로그인하면 이 브라우저에 토큰을 저장해요. 공유 기기에서는 사용 후 로그아웃해 주세요.</p>
          <button className="primary self-start" disabled={loading || !draft.trim()}>PAT로 로그인</button>
        </form>
        {connection.token && <div className="actions">
          {!loading && <button className="secondary" onClick={() => setRefresh((value) => value + 1)}>다시 시도</button>}
          <button className="secondary" onClick={logout}>로그아웃</button>
        </div>}
      </section> : tab === 'settings' ? <section className="panel stack">
        <h2>GitHub 연결</h2>
        <p>workout-data에 읽기 전용으로 연결되어 있어요.</p>
        <p className="muted">마지막 확인 {new Date(records.checkedAt).toLocaleString('ko-KR')}</p>
        {summary && <p className="muted" role="status">{summary}</p>}
        <div className="actions">
          <button className="secondary" disabled={loading} onClick={() => setRefresh((value) => value + 1)}>다시 불러오기</button>
          <button className="secondary" onClick={logout}>로그아웃</button>
        </div>
      </section> : <>
        {tab === 'workout' && <WorkoutRecords repo={viewerRepository} />}
        {tab === 'exercises' && <ExerciseProgress repo={viewerRepository} />}
        {tab === 'stats' && <Stats repo={viewerRepository} />}
        {tab === 'body' && <BodyRecords repo={viewerRepository} />}
      </>}
    </main>
    {records && <nav className="tabbar" aria-label="주 메뉴">
      <div className="tabs">{tabs.map(({ id, label, icon: Icon }) => <button key={id}
        aria-current={tab === id ? 'page' : undefined} onClick={() => setTab(id)}><Icon size={22} /><span>{label}</span></button>)}</div>
    </nav>}
  </div>
}
