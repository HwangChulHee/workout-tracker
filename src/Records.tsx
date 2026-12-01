import { memo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { localDate, type Measurement } from './model'
import { bodyTrends, coreBodyMetrics, detailedBodyMetrics, segmentMetrics, segments } from './bodyMetrics'
import { officialExercise } from './catalog'
import { exerciseTrend, muscleTotals, restPerformance, trainingTotals } from './statistics'
import type { ViewerRepository } from './viewerRepository'

export function BodyRecords({ repo }: { repo: ViewerRepository }) {
  const [limit, setLimit] = useState(50)
  const entries = useLiveQuery(() => repo.measurements(undefined, undefined, limit + 1), [repo, limit])
  if (!entries) return <p className="empty">측정 기록을 불러오는 중이에요.</p>
  return <>
    {!entries.length && <p className="empty">저장된 신체 기록이 없어요.</p>}
    {entries.slice(0, limit).map((entry, index) => <article className="panel stack" key={entry.id}>
      <h2>{entry.date}</h2>
      <div className="form-grid">
        {[...coreBodyMetrics, ...detailedBodyMetrics].map(({ key, label, unit }) => entry[key] == null ? null
          : <div key={key}><span className="muted">{label}</span> {entry[key]} {unit}</div>)}
      </div>
      {segments.some(({ muscle, fat }) => entry[muscle] != null || entry[fat] != null) && <details>
        <summary>부위별 근육량 및 체지방량</summary>
        <table className="segment-table">
          <thead><tr><th scope="col">부위</th><th scope="col">근육량(kg)</th><th scope="col">체지방량(kg)</th></tr></thead>
          <tbody>{segments.map(({ label, muscle, fat }) => <tr key={label}><th scope="row">{label}</th>
            <td>{entry[muscle] ?? '미측정'}</td><td>{entry[fat] ?? '미측정'}</td></tr>)}</tbody>
        </table>
      </details>}
      {entry.device && <p><span className="muted">측정 장비</span> {entry.device}</p>}
      {entry.measurementConditions && <p className="whitespace-pre-wrap break-words">{entry.measurementConditions}</p>}
      {entry.missingFields?.length ? <p className="muted">미측정 항목 {entry.missingFields.length}개</p> : null}
      {entries[index + 1] && <MeasurementComparison current={entry} previous={entries[index + 1]} />}
      {entry.notes && <p className="whitespace-pre-wrap break-words">{entry.notes}</p>}
    </article>)}
    {entries.length > limit && <button className="secondary" onClick={() => setLimit(limit + 50)}>측정 기록 더 보기</button>}
    <BodyTrends repo={repo} />
  </>
}

function MeasurementComparison({ current, previous }: { current: Measurement; previous: Measurement }) {
  const comparisons = bodyTrends.flatMap(({ key, label, unit }) => {
    const now = current[key]
    const before = previous[key]
    if (now == null || before == null) return []
    return [{ label, value: (now - before).toLocaleString('ko-KR', { maximumFractionDigits: 2, signDisplay: 'exceptZero' }),
      unit: key === 'bodyFatPercent' ? '%p' : unit }]
  })
  return <details>
    <summary>이전 측정과 비교 · {previous.date}</summary>
    {comparisons.length ? <dl className="form-grid">{comparisons.map(({ label, value, unit }) => <div key={label}>
      <dt className="muted">{label}</dt><dd>{value} {unit}</dd>
    </div>)}</dl> : <p className="muted">두 기록에 공통으로 측정된 지표가 없어요.</p>}
    <p className="muted mt-2">수치는 측정 시각이나 조건에 따라 달라질 수 있어요.</p>
  </details>
}

type Point = { date: string; value: number }

function Chart({ name, unit, points }: { name: string; unit: string; points: Point[] }) {
  return <section className="panel chart-panel">
    <h2>{name}</h2>
    {points.length ? <div className="chart">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={points} margin={{ top: 12, right: 14, bottom: 0, left: 0 }} accessibilityLayer>
          <CartesianGrid vertical={false} stroke="var(--line)" strokeDasharray="3 5" />
          <XAxis dataKey="date" tickFormatter={(date: string) => date.length === 10 ? date.slice(5) : date} tick={{ fill: 'var(--muted)', fontSize: 12 }} minTickGap={18} />
          <YAxis width={48} tick={{ fill: 'var(--muted)', fontSize: 12 }} />
          <Tooltip labelStyle={{ color: 'var(--text)' }} formatter={(value) => [`${value} ${unit}`, name]}
            contentStyle={{ background: 'var(--surface)', borderColor: 'var(--control-line)', borderRadius: 10 }} itemStyle={{ color: 'var(--accent)' }} />
          <Area dataKey="value" type="linear" stroke="var(--accent)" fill="var(--accent)" fillOpacity={0.12} strokeWidth={2} dot={points.length <= 120 ? { r: 3 } : false} isAnimationActive={false} />
        </AreaChart>
      </ResponsiveContainer>
    </div> : <p className="empty">아직 그래프로 표시할 기록이 없어요.</p>}
  </section>
}

function BodyTrends({ repo }: { repo: ViewerRepository }) {
  const [days, setDays] = useState('all')
  const [segmentsVisible, setSegmentsVisible] = useState(false)
  const cutoff = new Date()
  cutoff.setDate(cutoff.getDate() - (days === 'all' ? 0 : Number(days) - 1))
  const earliest = localDate(cutoff)
  const entries = useLiveQuery(() => repo.measurements(days === 'all' ? undefined : earliest), [repo, days, earliest])
  const chronological = [...(entries ?? [])].reverse()
  return <>
    <label className="panel">신체 지표 추세 기간
      <select value={days} onChange={(event) => setDays(event.target.value)}>
        <option value="all">전체</option><option value="30">최근 30일</option><option value="90">최근 90일</option>
        <option value="365">최근 1년</option>
      </select>
    </label>
    <button className="secondary" aria-pressed={segmentsVisible} onClick={() => setSegmentsVisible(!segmentsVisible)}>부위별 추세</button>
    {(segmentsVisible ? [...bodyTrends, ...segmentMetrics] : bodyTrends).map(({ key, label, unit }) => <Chart key={key} name={label + ' 추세'} unit={unit}
    points={chronological.flatMap((entry) => {
      const value = entry[key]
      return value == null ? [] : [{ date: entry.date, value }]
    })} />)}
  </>
}

function weight(value: number | null, signed = false) {
  return value === null ? '—' : value.toLocaleString('ko-KR', {
    maximumFractionDigits: 2,
    signDisplay: signed ? 'exceptZero' : 'auto',
  }) + ' kg'
}

export function ExerciseProgress({ repo }: { repo: ViewerRepository }) {
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState('')
  const [year, setYear] = useState('')
  const [metric, setMetric] = useState<'peak' | 'reps' | 'sets' | 'volume' | 'epley' | 'duration'>('peak')
  const entries = useLiveQuery(repo.exerciseList, [repo])
  const result = useLiveQuery(async () => selected ? {
    key: selected, year,
    days: exerciseTrend(await repo.exerciseStatistics(selected, year ? year + '-01-01' : undefined,
      year ? year + '-12-31' : undefined)),
  } : undefined, [repo, selected, year])
  const dates = useLiveQuery(repo.dates, [repo])
  const years = [...new Set(dates?.map((date) => date.slice(0, 4)))]
  const metrics = {
    peak: ['날짜별 최고 중량', 'kg'], reps: ['성공 반복 횟수', '회'], sets: ['완료 세트 수', '세트'],
    volume: ['운동 볼륨', 'kg'], epley: ['추정 1RM (Epley)', 'kg'], duration: ['유지 시간', '초'],
  }
  const search = query.trim().toLowerCase()
  const visible = entries?.filter(({ key, name }) => {
    const official = officialExercise(key)
    return [name, official?.nameEn, ...(official?.aliases ?? [])].some((term) => term?.toLowerCase().includes(search))
  }) ?? []
  if (!entries) return <p className="empty">종목을 불러오는 중이에요.</p>
  if (!entries.length) return <p className="empty">기록된 운동 종목이 없어요.</p>
  return <>
    <label className="panel">운동 검색<input type="search" value={query}
      onChange={(event) => setQuery(event.target.value)} placeholder="종목 이름 또는 별칭" /></label>
    {!visible.length && <p className="empty">검색 결과가 없어요.</p>}
    {visible.map(({ key, name, count }) => {
      const open = selected === key
      const ready = result?.key === key && result.year === year
      const days = ready ? result.days : []
      const points = days.flatMap((day) => day[metric] === null ? [] : [{ date: day.date, value: day[metric] }])
      const ranked = days.flatMap(({ peak }) => peak === null ? [] : [peak])
      const first = ranked[0]
      const latest = ranked.at(-1)
      const rests = restPerformance(days)
      return <article className="panel stack" key={key}>
        <button className="secondary exercise-progress-toggle" aria-expanded={open}
          onClick={() => setSelected(open ? '' : key)}>
          <span>{name}</span><small>{count}일 기록</small>
        </button>
        {open && <>
          <div className="form-grid">
            <label>조회 연도<select value={year} onChange={(event) => setYear(event.target.value)}>
              <option value="">전체</option>{years.map((item) => <option key={item}>{item}</option>)}
            </select></label>
            <label>그래프 지표<select value={metric} onChange={(event) => setMetric(event.target.value as typeof metric)}>
              {Object.entries(metrics).map(([value, [label]]) => <option key={value} value={value}>{label}</option>)}
            </select></label>
          </div>
          {!ready && <p className="muted">수행 기록을 불러오는 중이에요.</p>}
          {first !== undefined && latest !== undefined && ranked.length > 1 && <p>{weight(first)} → {weight(latest)}
            <strong> ({weight(latest - first, true)})</strong></p>}
          {ranked.length > 0 && <p className="muted">선택 기간 최고 {weight(ranked.reduce((a, b) => Math.max(a, b)))}</p>}
          {ready && <Chart name={metrics[metric][0]} unit={metrics[metric][1]} points={points} />}
          {ready && days.length > 0 && <>
          <p className="muted">최고 중량은 성공 반복이 있는 완료 세트 기준이에요. 좌우 운동은 더 높은 쪽을 사용해요.</p>
          <table className="segment-table">
            <thead><tr><th scope="col">날짜</th><th scope="col">최고 중량</th><th scope="col">이전 대비</th></tr></thead>
            <tbody>{[...days].reverse().map((day) => <tr key={day.date}>
              <th scope="row">{day.date}</th>
              <td>{weight(day.peak)}{(day.left !== null || day.right !== null) && <small className="block">
                좌 {weight(day.left)} · 우 {weight(day.right)}
              </small>}</td>
              <td>{weight(day.delta, true)}</td>
            </tr>)}</tbody>
          </table>
          {rests.length > 0 && <details>
            <summary>휴식 시간별 성공 횟수</summary>
            <p className="muted">추정값과 자세 불안정 세트를 제외한 관측 평균이에요.</p>
            <ul>{rests.map(({ seconds, sets, reps }) => <li key={seconds}>
              {seconds}–{seconds + 29}초 · 평균 {(reps / sets).toFixed(1)}회 ({sets}세트)
            </li>)}</ul>
          </details>}
          </>}
        </>}
      </article>
    })}
  </>
}

export const Stats = memo(function Stats({ repo }: { repo: ViewerRepository }) {
  const [selected, setSelected] = useState('')
  const [unit, setUnit] = useState<'day' | 'week' | 'month' | 'year'>('day')
  const [showMuscles, setShowMuscles] = useState(false)
  const exercises = useLiveQuery(repo.exerciseList, [repo]) ?? []
  const active = exercises.find(({ key }) => key === selected) ?? exercises[0]
  const trend = useLiveQuery(async () => active ? {
    key: active.key, rows: await repo.exerciseStatistics(active.key),
  } : undefined, [repo, active?.key])
  const days = useLiveQuery(() => repo.dailyStatistics(), [repo]) ?? []
  const today = localDate()
  const muscles = useLiveQuery(async () => showMuscles
    ? [...muscleTotals(await repo.muscleStatistics(today.slice(0, 7) + '-01', today))].sort((a, b) => b[1] - a[1])
    : undefined, [repo, showMuscles, today])
  const current = days.filter(({ date }) => date <= today)
  const week = trainingTotals([...current, { date: today, hasExercises: false, sets: 0, volume: null, partial: false, estimated: false }], 'week').at(-1)
  const month = current.filter(({ date, hasExercises }) => hasExercises && date.startsWith(today.slice(0, 7))).length
  const volume = unit === 'day' ? days : trainingTotals(days, unit).map(({ period, volume }) => ({ date: period, volume }))
  return <>
    {days.some(({ hasExercises }) => hasExercises) ? <div className="form-grid">
      <div className="panel stat"><span className="muted">이번 주 운동</span><strong>{week?.sessions ?? 0}<small> 회</small></strong></div>
      <div className="panel stat"><span className="muted">이번 달 운동</span><strong>{month}<small> 회</small></strong></div>
    </div> : <p className="empty">아직 집계할 운동 기록이 없어요.</p>}
    {active && <label className="panel">운동 종목<select value={active.key} onChange={(event) => setSelected(event.target.value)}>
      {exercises.map(({ key, name }) => <option key={key} value={key}>{name}</option>)}
    </select></label>}
    <Chart name="종목별 최고 중량" unit="kg" points={trend?.key === active?.key ? trend?.rows.flatMap(({ date, peak }) =>
      peak === null ? [] : [{ date, value: peak }]) ?? [] : []} />
    <label className="panel">운동량 집계 단위<select value={unit} onChange={(event) => setUnit(event.target.value as typeof unit)}>
      <option value="day">일간</option><option value="week">주간</option><option value="month">월간</option><option value="year">연간</option>
    </select></label>
    <Chart name="운동 볼륨" unit="kg" points={volume.flatMap(({ date, volume }) => volume === null ? [] : [{ date, value: volume }])} />
    <details className="panel" onToggle={(event) => setShowMuscles(event.currentTarget.open)}>
      <summary>이번 달 근육군별 운동량</summary>
      <p className="muted">한 종목의 볼륨은 카탈로그에 지정된 주요 근육군마다 집계돼요.</p>
      {muscles?.length ? <ul>{muscles.map(([name, total]) => <li key={name}>{name} · {weight(total)}</li>)}</ul>
        : <p className="muted">표시할 운동량이 없어요.</p>}
    </details>
    <BodyTrends repo={repo} />
  </>
})
