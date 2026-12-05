import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo, useState } from 'react'
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { BENCH_GOAL, BENCH_CYCLE_GOAL, BODY_GOAL, EXERCISES, START_DATE, START_E1RM, TEST_DATE } from '../data/program'
import { db } from '../db'
import { daysBetween, parseIso, shortDate } from '../engine/calendar'
import { e1rm, fmtKg } from '../engine/coach'
import { BodySheet } from '../ui/BodySheet'
import { ExerciseSheet, ExerciseThumb } from '../ui/ExerciseSheet'
import { useStates, useWorkouts } from '../ui/hooks'
import { Card, Header, Icon } from '../ui/kit'

const ts = (iso: string) => parseIso(iso).getTime()
const axis = { stroke: '#8b919c', fontSize: 11, tickLine: false, axisLine: false }

export function Progress() {
  const workouts = useWorkouts()
  const states = useStates()
  const sets = useLiveQuery(() => db.sets.toArray()) ?? []
  const body = useLiveQuery(() => db.body.orderBy('date').toArray()) ?? []
  const [bodyOpen, setBodyOpen] = useState(false)
  const [exOpen, setExOpen] = useState<string | null>(null)

  const done = workouts.filter((w) => w.status === 'done')
  const dateOf = useMemo(() => new Map(workouts.map((w) => [w.id, w.date])), [workouts])

  const benchSeries = useMemo(() => {
    const best = new Map<string, number>()
    for (const s of sets) {
      if (s.exerciseId !== 'bench') continue
      const d = dateOf.get(s.workoutId)
      if (!d) continue
      best.set(d, Math.max(best.get(d) ?? 0, e1rm(s.weight, s.reps)))
    }
    return [...best.entries()].sort().map(([d, v]) => ({ t: ts(d), e: Math.round(v * 10) / 10 }))
  }, [sets, dateOf])

  const benchPlan = [
    { t: ts(START_DATE), plan: START_E1RM },
    { t: ts(TEST_DATE), plan: BENCH_CYCLE_GOAL },
  ]
  const benchData = [...benchPlan, ...benchSeries].sort((a, b) => a.t - b.t)

  const bodyData = useMemo(() => {
    return body
      .filter((b) => b.weightKg)
      .map((b, i, arr) => {
        const win = arr.filter((x) => {
          const dd = daysBetween(x.date, b.date)
          return dd >= 0 && dd < 7
        })
        const avg = win.reduce((a, x) => a + (x.weightKg ?? 0), 0) / win.length
        return { t: ts(b.date), w: b.weightKg, avg: Math.round(avg * 10) / 10, i }
      })
  }, [body])

  const bestBench = Math.max(START_E1RM, states.bench?.bestE1rm ?? 0)
  const lastBody = bodyData.at(-1)
  const firstBody = bodyData[0]
  const weeksSpan = lastBody && firstBody ? Math.max(1, (lastBody.t - firstBody.t) / (7 * 86_400_000)) : 1
  const rate = lastBody && firstBody && bodyData.length > 3 ? (lastBody.avg - firstBody.avg) / weeksSpan : null

  const mainLifts = ['bench', 'pauseBench', 'closeGrip', 'squat', 'rdl', 'hipThrust']
  const withData = new Set(sets.map((s) => s.exerciseId))
  const liftList = [...mainLifts, ...Object.keys(EXERCISES).filter((id) => !mainLifts.includes(id) && withData.has(id))]

  return (
    <div className="rise">
      <Header sub="Цифры не врут" title="Прогресс" />
      <div className="space-y-4 px-5">
        <div className="grid grid-cols-3 gap-2">
          <Card className="text-center">
            <div className="text-[12px] text-mute">Тренировок</div>
            <div className="mt-1 text-[24px] font-bold tabular">{done.length}</div>
          </Card>
          <Card className="text-center">
            <div className="text-[12px] text-mute">Подходов</div>
            <div className="mt-1 text-[24px] font-bold tabular">{sets.length}</div>
          </Card>
          <Card className="text-center">
            <div className="text-[12px] text-mute">Тоннаж</div>
            <div className="mt-1 text-[24px] font-bold tabular">{Math.round(sets.reduce((a, s) => a + s.weight * s.reps, 0) / 1000)} т</div>
          </Card>
        </div>

        <Card>
          <div className="flex items-end justify-between">
            <div>
              <div className="text-[13px] font-semibold uppercase tracking-wider text-lime">Жим лёжа · 1ПМ</div>
              <div className="mt-1 text-[34px] font-bold leading-none tabular">
                {fmtKg(Math.round(bestBench * 2) / 2)} <span className="text-[16px] text-mute">кг</span>
              </div>
            </div>
            <div className="text-right text-[13px] text-mute">
              цель цикла <b className="text-ink">{fmtKg(BENCH_CYCLE_GOAL)}</b>
              <br />
              главная цель <b className="text-ink">{BENCH_GOAL}</b>
            </div>
          </div>
          <div className="-mx-2 mt-3 h-48">
            <ResponsiveContainer>
              <LineChart data={benchData} margin={{ top: 8, right: 12, left: -18, bottom: 0 }}>
                <CartesianGrid stroke="#2a2e36" vertical={false} />
                <XAxis dataKey="t" type="number" scale="time" domain={[ts(START_DATE), Math.max(ts(TEST_DATE), benchSeries.at(-1)?.t ?? 0)]} tickFormatter={(t) => shortDate(new Date(t).toISOString().slice(0, 10))} {...axis} />
                <YAxis domain={[60, 105]} {...axis} />
                <ReferenceLine y={BENCH_GOAL} stroke="#ff7a45" strokeDasharray="4 4" label={{ value: '100', fill: '#ff7a45', fontSize: 11, position: 'insideTopRight' }} />
                <Tooltip
                  contentStyle={{ background: '#1d2026', border: 'none', borderRadius: 12 }}
                  labelFormatter={(t) => shortDate(new Date(Number(t)).toISOString().slice(0, 10))}
                  formatter={(v, n) => [`${v} кг`, n === 'plan' ? 'план' : '1ПМ']}
                />
                <Line dataKey="plan" stroke="#8b919c" strokeDasharray="5 5" dot={false} connectNulls isAnimationActive={false} />
                <Line dataKey="e" stroke="#c8f25a" strokeWidth={3} dot={{ r: 4, fill: '#c8f25a' }} connectNulls isAnimationActive={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
          {benchSeries.length === 0 && <div className="text-center text-[13px] text-mute">Точки появятся после первой тренировки «Верх: тяжёлый жим»</div>}
        </Card>

        <Card>
          <div className="flex items-end justify-between">
            <div>
              <div className="text-[13px] font-semibold uppercase tracking-wider text-sky">Вес тела · среднее 7 дн.</div>
              <div className="mt-1 text-[34px] font-bold leading-none tabular">
                {lastBody ? fmtKg(lastBody.avg) : '—'} <span className="text-[16px] text-mute">кг</span>
              </div>
            </div>
            <button onClick={() => setBodyOpen(true)} className="press flex h-10 items-center gap-1 rounded-full bg-sky/15 px-3.5 text-[14px] font-semibold text-sky">
              <Icon name="plus" size={16} /> Замер
            </button>
          </div>
          {rate !== null && (
            <div className="mt-2 text-[13px] text-mute">
              Темп: <b className={rate < 0.2 ? 'text-ember' : rate > 0.6 ? 'text-ember' : 'text-lime'}>{rate >= 0 ? '+' : ''}{rate.toFixed(2).replace('.', ',')} кг/нед</b> · цель +0,25–0,5
            </div>
          )}
          <div className="-mx-2 mt-3 h-44">
            {bodyData.length > 0 ? (
              <ResponsiveContainer>
                <LineChart data={bodyData} margin={{ top: 8, right: 12, left: -18, bottom: 0 }}>
                  <CartesianGrid stroke="#2a2e36" vertical={false} />
                  <XAxis dataKey="t" type="number" scale="time" domain={['dataMin', 'dataMax']} tickFormatter={(t) => shortDate(new Date(t).toISOString().slice(0, 10))} {...axis} />
                  <YAxis domain={[(min: number) => Math.floor(min - 1), (max: number) => Math.max(BODY_GOAL[0], Math.ceil(max + 1))]} {...axis} />
                  <ReferenceLine y={BODY_GOAL[0]} stroke="#6cc6ff" strokeDasharray="4 4" />
                  <Tooltip contentStyle={{ background: '#1d2026', border: 'none', borderRadius: 12 }} labelFormatter={(t) => shortDate(new Date(Number(t)).toISOString().slice(0, 10))} />
                  <Line dataKey="w" stroke="#6cc6ff55" dot={{ r: 2.5, fill: '#6cc6ff' }} strokeWidth={0} isAnimationActive={false} name="замер" />
                  <Line dataKey="avg" stroke="#6cc6ff" strokeWidth={3} dot={false} isAnimationActive={false} name="среднее" />
                </LineChart>
              </ResponsiveContainer>
            ) : (
              <div className="flex h-full items-center justify-center text-[14px] text-mute">Нет замеров. Взвешивайся утром 3–4 раза в неделю.</div>
            )}
          </div>
        </Card>

        <Card>
          <div className="mb-1 text-[13px] font-semibold uppercase tracking-wider text-mute">Упражнения</div>
          <div className="mb-2 text-[13px] text-mute">Нажми — техника, история и график</div>
          <div className="divide-y divide-line">
            {liftList.map((id) => {
              const st = states[id]
              return (
                <button key={id} onClick={() => setExOpen(id)} className="press flex w-full items-center gap-3 py-2 text-left">
                  <ExerciseThumb id={id} size={40} />
                  <span className="min-w-0 flex-1 truncate">{EXERCISES[id].short ?? EXERCISES[id].name}</span>
                  <span className="shrink-0 tabular">
                    <b>{st?.weight ? `${fmtKg(st.weight)} кг` : '—'}</b>
                  </span>
                  <span className="text-mute">›</span>
                </button>
              )
            })}
          </div>
        </Card>
      </div>
      <ExerciseSheet id={exOpen} onClose={() => setExOpen(null)} />
      <BodySheet open={bodyOpen} onClose={() => setBodyOpen(false)} />
    </div>
  )
}
