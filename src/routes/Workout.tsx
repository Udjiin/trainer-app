import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Navigate, useNavigate, useParams } from 'react-router-dom'
import { cancelWorkout, changeSets, deleteSet, editSet, finishWorkout, logSet, planFor, swapExercise, updateWorkout } from '../actions'
import { HOWTO, exImg } from '../data/howto'
import { ALTS, DAYS, EXERCISES } from '../data/program'
import { db } from '../db'
import { adviseNextSet, e1rm, fmtKg, kgLabel, repTargets, stepFor, subStartKg, type Advice, type PlannedItem } from '../engine/coach'
import type { SetLog } from '../engine/types'
import { beep, unlockAudio, useNow, useStates, useWakeLock } from '../ui/hooks'
import { ExercisePhotos, ExerciseSheet } from '../ui/ExerciseSheet'
import { kgFieldLabel, repsRange, restText, rirText, setsText, weightHint, weightText } from '../ui/format'
import { Button, Chips, Icon, Ring, Sheet, Stepper, TrainerSays, cx } from '../ui/kit'

type Feel = 'easy' | 'ok' | 'hard'
const FEEL_LABEL: Record<Feel, string> = { easy: 'Легко', ok: 'Нормально', hard: 'На пределе' }
const feelToRir = (f: Feel, target: number) => (f === 'easy' ? target + 2 : f === 'hard' ? 0 : target)
const rirToFeel = (rir: number | null, target: number | null): Feel | null =>
  rir === null || target === null ? null : rir >= target + 2 ? 'easy' : rir <= Math.max(0, target - 2) || rir === 0 ? 'hard' : 'ok'

function mmss(sec: number) {
  const s = Math.max(0, Math.round(sec))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

export function WorkoutScreen() {
  const { id: idStr } = useParams()
  const id = Number(idStr)
  const nav = useNavigate()
  const workout = useLiveQuery(() => db.workouts.get(id), [id])
  const sets = useLiveQuery(() => db.sets.where('workoutId').equals(id).sortBy('at'), [id]) ?? []
  const states = useStates()
  const plan = useMemo(() => (workout ? planFor(workout, states) : null), [workout, states])
  // план без замен — чтобы показать вес исходного упражнения в списке замен
  const basePlan = useMemo(() => (workout ? planFor({ ...workout, swaps: {} }, states) : null), [workout, states])
  const now = useNow(500)
  useWakeLock(true)

  const [idx, setIdx] = useState<number | null>(null)
  const [advice, setAdvice] = useState<Record<string, Advice>>({})
  const [restEnd, setRestEnd] = useState<number | null>(() => Number(localStorage.getItem(`rest-${id}`)) || null)
  const [restTotal, setRestTotal] = useState(120)
  const [finishOpen, setFinishOpen] = useState(false)
  const [swapOpen, setSwapOpen] = useState(false)
  const [howOpen, setHowOpen] = useState(false)
  const [editing, setEditing] = useState<SetLog | null>(null)
  const [record, setRecord] = useState<{ exId: string; text: string } | null>(null)
  // отметки разминочных подходов: «exId:index»
  const [wuDone, setWuDone] = useState<string[]>(() => JSON.parse(localStorage.getItem(`wu-${id}`) ?? '[]'))
  const toggleWu = (k: string) =>
    setWuDone((cur) => {
      const next = cur.includes(k) ? cur.filter((x) => x !== k) : [...cur, k]
      localStorage.setItem(`wu-${id}`, JSON.stringify(next))
      return next
    })
  const beeped = useRef(false)

  const byEx = useMemo(() => {
    const m: Record<string, SetLog[]> = {}
    for (const s of sets) (m[s.exerciseId] ??= []).push(s)
    return m
  }, [sets])

  const items = useMemo(() => {
    const base = plan?.items ?? []
    const ord = workout?.order
    if (!ord?.length) return base
    const pos = (it: PlannedItem) => (ord.includes(it.slot) ? ord.indexOf(it.slot) : ord.includes(it.exercise.id) ? ord.indexOf(it.exercise.id) : 999)
    return [...base].sort((a, b) => pos(a) - pos(b))
  }, [plan, workout?.order])
  const skipped = workout?.skipped ?? []
  const isSkipped = (it: PlannedItem) => skipped.includes(it.slot) || skipped.includes(it.exercise.id)
  const isComplete = (it: PlannedItem) => (byEx[it.exercise.id]?.length ?? 0) >= it.sets || isSkipped(it)
  const firstOpen = items.findIndex((it) => !isComplete(it))
  const cur = idx ?? (firstOpen === -1 ? Math.max(0, items.length - 1) : firstOpen)
  const item = items[cur]
  const done = item ? byEx[item.exercise.id] ?? [] : []
  const totalSets = items.reduce((a, i) => a + (isSkipped(i) ? 0 : i.sets), 0)
  const allDone = items.length > 0 && firstOpen === -1

  // прошлый раз по этому упражнению
  const exId = item?.exercise.id
  const prev = useLiveQuery(async () => {
    if (!exId) return null
    const rows = (await db.sets.where('exerciseId').equals(exId).toArray()).filter((s) => s.workoutId !== id)
    if (!rows.length) return null
    const lastW = rows.reduce((a, b) => (b.at > a.at ? b : a)).workoutId
    const w = await db.workouts.get(lastW)
    const allBest = Math.max(0, ...rows.filter((s) => s.weight > 0).map((s) => e1rm(s.weight, s.reps)))
    return { date: w?.date, sets: rows.filter((s) => s.workoutId === lastW).sort((a, b) => a.at - b.at), allBest }
  }, [exId, id])
  // цель на каждый подход по прошлому разу (тот же вес → +1 повтор в подходе)
  const targets = item && prev ? repTargets(item, prev.sets, plan?.light) : null

  // поля ввода
  const [kg, setKg] = useState(0)
  const [reps, setReps] = useState(0)
  const [lastLogged, setLastLogged] = useState<{ id: number; item: PlannedItem; set: SetLog; feel: Feel } | null>(null)

  useEffect(() => {
    if (!item) return
    const last = done[done.length - 1]
    const adv = advice[item.exercise.id]
    const nextKg = adv?.kg ?? last?.weight ?? item.kg ?? (item.exercise.bodyweight ? 0 : 20)
    setKg(nextKg)
    // цель по прошлому разу — только пока вес тот же; поменяли вес → снова от низа диапазона
    const t = nextKg === item.kg ? targets?.[done.length] : item.repsMin
    setReps(t ?? last?.reps ?? (item.repsMin === item.repsMax ? item.repsMax : item.repsMin))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item?.exercise.id, done.length, targets?.join()])

  // таймер отдыха
  const restLeft = restEnd ? (restEnd - now) / 1000 : 0
  useEffect(() => {
    if (restEnd && restLeft <= 0 && !beeped.current) {
      beeped.current = true
      beep()
      setTimeout(() => {
        setRestEnd(null)
        localStorage.removeItem(`rest-${id}`)
      }, 1500)
    }
  }, [restEnd, restLeft, id])

  const startRest = (sec: number) => {
    beeped.current = false
    const end = Date.now() + sec * 1000
    setRestTotal(sec)
    setRestEnd(end)
    localStorage.setItem(`rest-${id}`, String(end))
  }
  const stopRest = () => {
    setRestEnd(null)
    localStorage.removeItem(`rest-${id}`)
  }

  if (!workout || !plan) return <div className="p-8 text-center text-mute">Загрузка…</div>
  if (workout.status === 'done') return <Navigate to={`/summary/${id}`} replace />

  const elapsed = Math.floor((now - workout.startedAt) / 1000)
  // старые замены (до v4.5) хранились текстом: только название, без своего плана
  const legacyName = (it: PlannedItem) => {
    const v = workout.swaps?.[it.slot]
    return v && !EXERCISES[v] ? v : undefined
  }
  const swapName = item ? legacyName(item) : undefined
  const exName = (it: PlannedItem) => legacyName(it) ?? it.exercise.short ?? it.exercise.name
  const unit = item?.exercise.unit === 'm' ? 'метры' : item?.exercise.unit === 's' ? 'секунды' : 'повторы'

  const recordSet = async () => {
    if (!item) return
    unlockAudio()
    const s: Omit<SetLog, 'id' | 'at'> = {
      workoutId: id,
      exerciseId: item.exercise.id,
      setIndex: done.length,
      weight: kg,
      reps,
      rir: item.rir,
      pain: 0,
    }
    // рекорд: лучший подход за всё время по оценке силы (сравниваем с прошлыми тренировками и этой)
    const pastBest = Math.max(states[item.exercise.id]?.bestE1rm ?? 0, ...(prev?.allBest !== undefined ? [prev.allBest] : []), ...done.map((d) => e1rm(d.weight, d.reps)))
    const now1 = e1rm(kg, reps)
    const setId = (await logSet(s)) as number
    navigator.vibrate?.(30)
    if (pastBest > 0 && now1 > pastBest + 0.01)
      setRecord({ exId: item.exercise.id, text: `Рекорд! ${kgLabel(item.exercise, kg)} × ${reps} — лучший подход в «${exName(item)}» за всё время.` })
    else setRecord(null)
    setLastLogged({ id: setId, item, set: { ...s, id: setId, at: Date.now() }, feel: 'ok' })
    const adv = adviseNextSet(item, { ...s, at: Date.now() })
    setAdvice((a) => ({ ...a, [item.exercise.id]: adv }))
    if (adv.kind === 'stop') {
      await updateWorkout(id, { skipped: [...skipped, item.slot] })
      return
    }
    // суперсет: подход одного, сразу подход другого, потом отдых
    if (item.superset) {
      const count = (it: PlannedItem) => (byEx[it.exercise.id]?.length ?? 0) + (it === item ? 1 : 0)
      const open = items.filter((it) => it.superset === item.superset && !isSkipped(it) && count(it) < it.sets)
      if (open.length) {
        const next = open.reduce((a, b) => (count(b) < count(a) ? b : a))
        setIdx(items.indexOf(next))
        if (count(next) >= count(item)) startRest(item.restSec)
        return
      }
    }
    const last = done.length + 1 >= item.sets
    if (last) {
      setIdx(null)
      const more = items.some((it) => it !== item && !isComplete(it))
      if (more) startRest(Math.min(item.restSec, 120))
    } else startRest(item.restSec)
  }

  /** «Болит» во время отдыха: немного (5) — замена и вес ниже, сильно (8) — упражнение закончено. */
  const ratePain = async (pain: number) => {
    if (!lastLogged) return
    await editSet(lastLogged.id, { pain })
    const set = { ...lastLogged.set, pain }
    const adv = adviseNextSet(lastLogged.item, set)
    setAdvice((a) => ({ ...a, [lastLogged.item.exercise.id]: adv }))
    setLastLogged({ ...lastLogged, set })
    if (adv.kind === 'stop') {
      await updateWorkout(id, { skipped: [...skipped, lastLogged.item.slot] })
      setIdx(null)
    } else if (adv.kind === 'swap') {
      // замена — для того упражнения, которое болит (в суперсете это может быть не текущее)
      if (lastLogged.item !== item) setIdx(items.indexOf(lastLogged.item))
      else if (adv.kg !== null) setKg(adv.kg)
      setSwapOpen(true)
    }
  }

  /** Оценка подхода во время отдыха — необязательна, по умолчанию «нормально». */
  const rateLast = async (f: Feel) => {
    if (!lastLogged || lastLogged.item.rir === null) return
    const rir = feelToRir(f, lastLogged.item.rir)
    await editSet(lastLogged.id, { rir })
    const adv = adviseNextSet(lastLogged.item, { ...lastLogged.set, rir })
    setAdvice((a) => ({ ...a, [lastLogged.item.exercise.id]: adv }))
    setLastLogged({ ...lastLogged, feel: f })
    if (lastLogged.item === item && adv.kg !== null) setKg(adv.kg)
  }

  const postpone = async () => {
    if (!item) return
    const order = items.map((i) => i.slot).filter((x) => x !== item.slot)
    order.push(item.slot)
    await updateWorkout(id, { order })
    setIdx(null)
  }
  const canPostpone = !!item && done.length === 0 && items.some((it) => it !== item && !isComplete(it))

  const skip = async () => {
    if (!item) return
    await updateWorkout(id, { skipped: [...skipped, item.slot] })
    setIdx(null)
  }

  const curAdvice = item ? advice[item.exercise.id] : undefined
  const resting = restEnd !== null

  return (
    <div className="min-h-screen">
      {/* верхняя панель */}
      <div className="safe-top sticky top-0 z-20 bg-bg/90 px-4 pb-2 backdrop-blur-xl">
        <div className="flex items-center justify-between pt-1">
          <button onClick={() => nav('/')} className="press flex h-10 w-10 items-center justify-center rounded-full bg-card text-mute" aria-label="свернуть">
            <Icon name="back" size={20} />
          </button>
          <div className="text-center">
            <div className="text-[15px] font-semibold">
              {plan.title}
              {plan.light && <span className="ml-1.5 text-sky">· лёгкая</span>}
            </div>
            <div className="text-[13px] text-mute tabular">{mmss(elapsed)}</div>
          </div>
          <button onClick={() => setFinishOpen(true)} className={cx('press h-10 rounded-full px-4 text-[15px] font-semibold', allDone ? 'bg-lime text-black' : 'bg-card text-ink')}>
            Завершить
          </button>
        </div>
        <div className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-card">
          <div className="h-full rounded-full bg-lime transition-all" style={{ width: `${totalSets ? (sets.length / totalSets) * 100 : 0}%` }} />
        </div>
        {/* упражнения */}
        <div className="no-scrollbar -mx-4 mt-2.5 flex gap-2 overflow-x-auto px-4">
          {items.map((it, i) => {
            const c = isComplete(it)
            const sk = isSkipped(it)
            return (
              <button
                key={it.exercise.id}
                onClick={() => setIdx(i)}
                className={cx(
                  'press flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-[14px] font-medium',
                  i === cur ? 'bg-ink text-black' : c ? 'bg-lime/15 text-lime' : 'bg-card text-mute',
                )}
              >
                {c && !sk && <Icon name="check" size={14} />}
                {sk && <Icon name="skip" size={14} />}
                {i + 1}. {exName(it)}
              </button>
            )
          })}
        </div>
      </div>

      {item && (
        <div className="space-y-4 px-4 pb-10 pt-3">
          <div className="rise" key={item.exercise.id}>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-[26px] font-bold leading-tight">{swapName ?? item.exercise.name}</h2>
                {(swapName || item.swappedFrom) && <div className="text-[13px] text-mute">замена: {(item.swappedFrom ?? item.exercise).name}</div>}
              </div>
            </div>
            <div className="mt-3 flex items-stretch gap-3">
              {HOWTO[item.exercise.id] && (
                <button onClick={() => setHowOpen(true)} className="press relative w-[38%] shrink-0">
                  <ExercisePhotos id={item.exercise.id} fill className="h-full min-h-[120px] !rounded-2xl" />
                  <span className="absolute left-1.5 top-1.5 rounded-full bg-black/60 px-2 py-0.5 text-[11px] font-semibold text-white">Как делать</span>
                </button>
              )}
              <div className="flex min-w-0 flex-1 flex-col justify-center rounded-2xl bg-card px-4 py-3.5">
                <div className="text-[30px] font-bold leading-none tabular">{weightText(item)}</div>
                {weightHint(item.exercise, item.kg) && <div className="mt-1.5 text-[13px] leading-[18px] text-mute">{weightHint(item.exercise, item.kg)}</div>}
                <div className="my-3 h-px bg-line/70" />
                <div className="text-[16px] font-semibold leading-snug">{setsText(item)}</div>
                <div className="mt-1 text-[13px] leading-[18px] text-mute">Отдых {restText(item.restSec)}</div>
                {rirText(item.rir) && <div className="mt-1 text-[13px] leading-[18px] text-mute">{rirText(item.rir)}</div>}
              </div>
            </div>
            {item.note && <div className="mt-2 text-[14px] text-sky">{item.note}</div>}
            {prev && prev.sets.length > 0 && (
              <div className="mt-2 text-[14px] text-mute">
                Прошлый раз{prev.date ? ` (${prev.date.slice(8, 10)}.${prev.date.slice(5, 7)})` : ''}:{' '}
                <span className="font-semibold text-ink">
                  {prev.sets.every((x) => x.weight === prev.sets[0].weight)
                    ? `${prev.sets[0].weight ? kgLabel(item.exercise, prev.sets[0].weight) : 'свой вес'} × ${prev.sets.map((x) => x.reps).join(', ')}`
                    : prev.sets.map((x) => `${fmtKg(x.weight)}×${x.reps}`).join(', ')}
                </span>
                {targets && (
                  <div className="mt-0.5">
                    Сегодня цель: <span className="font-semibold text-lime">{targets.join(', ')}</span>
                  </div>
                )}
              </div>
            )}
            {item.kg === null && !item.exercise.bodyweight && done.length === 0 && (
              <div className="mt-2 text-[14px] text-mute">Первый раз: возьми вес, с которым сделаешь все повторы и чувствуешь, что смог бы ещё ~2 раза. Дальше вес подберу сам.</div>
            )}
          </div>

          {/* разминочные подходы */}
          {item.warmup && done.length === 0 && (
            <div>
              <div className="mb-1.5 px-1 eyebrow text-mute">Разминка</div>
              <div className="flex gap-1.5">
                {item.warmup.map((w, i) => {
                  const k = `${item.exercise.id}:${i}`
                  const on = wuDone.includes(k)
                  return (
                    <button key={k} onClick={() => toggleWu(k)} className={cx('press flex h-11 flex-1 items-center justify-center gap-1 rounded-xl text-[14px] tabular', on ? 'bg-lime/15 text-lime' : 'bg-card text-ink')}>
                      {on && <Icon name="check" size={14} />}
                      {w}
                    </button>
                  )
                })}
              </div>
            </div>
          )}

          {/* подходы: план и факт */}
          <div className="space-y-1.5">
            {Array.from({ length: Math.max(item.sets, done.length) }, (_, i) => {
              const s = done[i]
              const isNext = i === done.length && !isComplete(item)
              const unitLabel = item.exercise.unit === 'm' ? ' м' : item.exercise.unit === 's' ? ' с' : ''
              const targetKg = isNext ? kg : curAdvice?.kg ?? done.at(-1)?.weight ?? item.kg
              const pureBw = item.exercise.bodyweight && !item.exercise.stepKg
              const repsGoal = targets?.[i] !== undefined && targetKg === item.kg ? String(targets[i]) : repsRange(item)
              const target = pureBw ? `${repsGoal}${unitLabel || ' раз'}` : `${targetKg === null ? 'подбери' : targetKg === 0 && item.exercise.bodyweight ? 'свой вес' : `${fmtKg(targetKg)} кг`} × ${repsGoal}${unitLabel}`
              if (isNext) {
                return (
                  <div key={i} className="rounded-3xl border border-lime/40 bg-lime/[0.06] p-3">
                    <div className="flex items-baseline justify-between px-1">
                      <span className="eyebrow text-lime">
                        Подход {i + 1} из {item.sets}
                      </span>
                      <span className="text-[13px] text-mute">цель: {repsGoal}{unitLabel || ' раз'}</span>
                    </div>
                    <div className="mt-2 flex gap-2">
                      {!(item.exercise.bodyweight && !item.exercise.stepKg) && (
                        <Stepper
                          label={kgFieldLabel(item.exercise)}
                          value={kg}
                          step={stepFor(item.exercise, kg)}
                          onChange={setKg}
                        />
                      )}
                      <Stepper label={unit} value={reps} step={item.exercise.unit === 'm' || item.exercise.unit === 's' ? 5 : 1} onChange={setReps} />
                    </div>
                    <Button className="glow mt-2.5 w-full text-[18px]" onClick={recordSet} disabled={reps <= 0}>
                      <Icon name="check" size={20} /> Готово
                    </Button>
                  </div>
                )
              }
              return (
                <div
                  key={i}
                  onClick={() => s && setEditing(s)}
                  className={cx('flex items-center justify-between rounded-2xl px-4 py-3', s ? 'press bg-card' : 'bg-card/50')}
                >
                  <div className="flex items-center gap-3">
                    <span className={cx('flex h-7 w-7 items-center justify-center rounded-full text-[13px] font-bold', s ? 'bg-lime text-black' : 'bg-card2 text-mute')}>
                      {s ? <Icon name="check" size={14} /> : i + 1}
                    </span>
                    <span className={cx('text-[16px] tabular', s ? 'font-semibold' : 'text-mute')}>
                      {s ? `${s.weight || item.exercise.bodyweight ? (s.weight ? `${fmtKg(s.weight)} кг` : 'свой вес') : '0 кг'} × ${s.reps}${unitLabel}` : target}
                    </span>
                  </div>
                  {s && (
                    <div className="flex items-center gap-2">
                      {(() => {
                        const f = rirToFeel(s.rir, item.rir)
                        return f && f !== 'ok' ? <span className={cx('text-[13px]', f === 'hard' ? 'text-ember' : 'text-sky')}>{FEEL_LABEL[f].toLowerCase()}</span> : null
                      })()}
                      <button
                        onClick={(e) => {
                          e.stopPropagation()
                          if (s.id && confirm('Удалить подход?')) deleteSet(s.id)
                        }}
                        className="press -mr-2 flex h-8 w-8 items-center justify-center text-mute"
                        aria-label="удалить"
                      >
                        <Icon name="close" size={16} />
                      </button>
                    </div>
                  )}
                </div>
              )
            })}
          </div>

          {/* второстепенные действия — под подходами, чтобы не отодвигать ввод */}
          <div className="grid grid-cols-5 gap-1.5">
            {[
              { label: '−\u2009подход', icon: null, on: () => changeSets(workout, item.slot, -1), off: item.sets <= Math.max(1, done.length) },
              {
                label: '+\u2009подход',
                icon: null,
                on: () => {
                  if (isComplete(item) && !isSkipped(item)) setIdx(cur)
                  changeSets(workout, item.slot, 1)
                },
                off: false,
              },
              { label: 'Замена', icon: 'swap', on: () => setSwapOpen(true), off: false },
              { label: 'Позже', icon: 'timer', on: postpone, off: !canPostpone },
              { label: 'Пропуск', icon: 'skip', on: skip, off: false },
            ].map((b) => (
              <button
                key={b.label}
                onClick={b.on}
                disabled={b.off}
                className="press flex h-14 flex-col items-center justify-center gap-0.5 rounded-xl bg-card text-[12px] text-mute disabled:opacity-30"
              >
                {b.icon ? <Icon name={b.icon} size={17} /> : <span className="text-[17px] leading-none text-ink">{b.label[0]}</span>}
                {b.icon ? b.label : 'подход'}
              </button>
            ))}
          </div>

          {record && record.exId === item.exercise.id && <TrainerSays compact lines={[record.text]} />}
          {curAdvice && curAdvice.kind !== 'ok' && <TrainerSays compact lines={[curAdvice.text]} />}

          {isComplete(item) && (
            <div className="space-y-2">
              {allDone ? (
                <Button className="glow w-full" onClick={() => setFinishOpen(true)}>
                  <Icon name="flame" size={20} /> Завершить тренировку
                </Button>
              ) : (
                <Button className="w-full" onClick={() => setIdx(null)}>
                  Следующее упражнение →
                </Button>
              )}
            </div>
          )}
        </div>
      )}

      {/* отдых */}
      {resting && (
        <div className="fade fixed inset-0 z-40 flex flex-col items-center justify-center bg-bg/95 px-6 backdrop-blur-xl">
          <div className="mb-6 text-[15px] font-semibold uppercase tracking-widest text-mute">Отдых</div>
          <Ring progress={1 - restLeft / restTotal} size={260} color={restLeft <= 10 ? 'var(--color-ember)' : 'var(--color-lime)'}>
            <div className={cx('text-[64px] font-bold tabular', restLeft <= 0 && 'text-lime')}>{restLeft <= 0 ? 'Пора' : mmss(restLeft)}</div>
          </Ring>
          {item && !isComplete(item) && (
            <div className="mt-8 text-center">
              <div className="eyebrow text-mute">Дальше</div>
              <div className="mt-1 text-[20px] font-semibold">
                {exName(item)} · {kgLabel(item.exercise, kg)} × {reps}
              </div>
            </div>
          )}
          {record && <div className="mt-6 rounded-2xl bg-lime/15 px-4 py-2.5 text-center text-[15px] font-semibold text-lime">🏆 {record.text}</div>}
          {lastLogged && lastLogged.item.rir !== null && (
            <div className="mt-8 w-full max-w-sm">
              <div className="mb-2 text-center eyebrow text-mute">Как зашёл подход?</div>
              <Chips options={['easy', 'ok', 'hard'] as Feel[]} value={lastLogged.feel} onChange={rateLast} render={(v) => FEEL_LABEL[v]} />
            </div>
          )}
          {lastLogged && (
            <div className="mt-3 flex items-center justify-center gap-2 text-[14px]">
              <span className="text-mute">Болит?</span>
              <button onClick={() => ratePain(5)} className={cx('press h-9 rounded-full px-3.5', lastLogged.set.pain === 5 ? 'bg-ember text-black' : 'bg-card text-mute')}>
                Немного
              </button>
              <button onClick={() => ratePain(8)} className={cx('press h-9 rounded-full px-3.5', lastLogged.set.pain >= 7 ? 'bg-rose text-black' : 'bg-card text-mute')}>
                Сильно
              </button>
            </div>
          )}
          {(() => {
            const adv = lastLogged ? advice[lastLogged.item.exercise.id] : curAdvice
            return adv && adv.kind !== 'ok' ? <div className={cx('mt-3 text-center text-[15px]', adv.kind === 'up' ? 'text-sky' : 'text-ember')}>{adv.text}</div> : null
          })()}
          <div className="mt-8 flex w-full max-w-sm gap-2">
            <Button kind="soft" className="flex-1" onClick={() => setRestEnd((e) => (e ? e - 15000 : e))}>
              −15
            </Button>
            <Button kind="soft" className="flex-1" onClick={() => setRestEnd((e) => (e ? e + 30000 : e))}>
              +30
            </Button>
            <Button className="flex-[1.4]" onClick={stopRest}>
              Пропустить
            </Button>
          </div>
        </div>
      )}

      <FinishSheet
        open={finishOpen}
        onClose={() => setFinishOpen(false)}
        incomplete={!allDone}
        onCancel={async () => {
          if (!confirm('Удалить тренировку и все подходы?')) return
          stopRest()
          await cancelWorkout(id)
          nav('/', { replace: true })
        }}
        onFinish={async (effort, notes) => {
          stopRest()
          await finishWorkout(id, effort, notes)
          nav(`/summary/${id}`, { replace: true })
        }}
      />


      {item && (
        <SwapSheet
          open={swapOpen}
          onClose={() => setSwapOpen(false)}
          item={item}
          dayIds={DAYS[workout.dayId].items.map((p) => p.exerciseId)}
          states={states}
          origKg={basePlan?.items.find((it) => it.slot === item.slot)?.kg ?? null}
          doneCount={done.length}
          onPick={async (subId) => {
            await swapExercise(workout, item.slot, subId)
            setSwapOpen(false)
          }}
        />
      )}

      <EditSetSheet set={editing} item={items.find((it) => it.exercise.id === editing?.exerciseId)} onClose={() => setEditing(null)} />

      {item && <ExerciseSheet id={howOpen ? item.exercise.id : null} swapName={swapName} onClose={() => setHowOpen(false)} />}
    </div>
  )
}

/** Замена: своё фото, инструкция и вес у каждого варианта. Подходы и повторы — как по плану. */
function SwapSheet({
  open,
  onClose,
  item,
  dayIds,
  states,
  origKg,
  doneCount,
  onPick,
}: {
  open: boolean
  onClose: () => void
  item: PlannedItem
  dayIds: string[]
  states: Record<string, { weight: number | null } | undefined>
  origKg: number | null
  doneCount: number
  onPick: (subId: string | null) => void
}) {
  const origId = item.slot
  // не предлагаем то, что уже есть в этой тренировке
  const alts = (ALTS[origId] ?? []).filter(([id]) => !dayIds.includes(id) && EXERCISES[id])
  const kgFor = (id: string): number | null => {
    if (id === origId) return origKg
    const st = states[id]?.weight
    if (st != null) return st
    return subStartKg(origId, EXERCISES[id], origKg)
  }
  const rows: { id: string; tag?: string }[] = [{ id: origId, tag: 'по плану' }, ...alts.map(([id]) => ({ id, tag: states[id] ? undefined : 'вес примерный' }))]
  return (
    <Sheet open={open} onClose={onClose} title="Замена">
      <p className="-mt-1 mb-3 text-[14px] leading-snug text-mute">Подходы и повторы — как по плану. У замены свой вес и своя история.</p>
      {doneCount > 0 && <p className="-mt-1 mb-3 text-[13px] text-ember">Сделанные подходы останутся в истории «{item.exercise.short ?? item.exercise.name}».</p>}
      <div className="space-y-2 pb-4">
        {rows.map(({ id, tag }) => {
          const ex = EXERCISES[id]
          const kg = kgFor(id)
          const on = item.exercise.id === id
          return (
            <button
              key={id}
              onClick={() => onPick(id === origId ? null : id)}
              className={cx('press flex w-full items-center gap-3 rounded-2xl p-2 pr-4 text-left', on ? 'bg-lime text-black' : 'bg-card2')}
            >
              {HOWTO[id] ? <img src={exImg(id, 1)} alt="" className="h-14 w-14 shrink-0 rounded-xl bg-white object-cover" /> : <span className="h-14 w-14 shrink-0 rounded-xl bg-card" />}
              <span className="min-w-0 flex-1">
                <span className="block text-[16px] font-medium leading-tight">{ex.name}</span>
                <span className={cx('mt-0.5 block text-[13px]', on ? 'text-black/60' : 'text-mute')}>
                  {ex.bodyweight && !kg ? 'свой вес' : kg != null ? kgLabel(ex, kg) : 'вес подберём'}
                  {tag && <> · {tag}</>}
                </span>
              </span>
              {on && <Icon name="check" size={18} />}
            </button>
          )
        })}
        {!alts.length && <p className="px-1 text-[14px] text-mute">Для этого упражнения замен нет. Можно пропустить его.</p>}
      </div>
    </Sheet>
  )
}

function FinishSheet({ open, onClose, onFinish, onCancel, incomplete }: { open: boolean; onClose: () => void; onFinish: (effort: number, notes: string) => void; onCancel: () => void; incomplete: boolean }) {
  const [busy, setBusy] = useState(false)
  return (
    <Sheet open={open} onClose={onClose} title="Завершить тренировку?">
      <div className="space-y-4 pb-2">
        {incomplete && <TrainerSays compact lines={['Не всё сделано. Недобор пойдёт в отчёт.']} />}
        <Button
          className="glow w-full"
          disabled={busy}
          onClick={async () => {
            setBusy(true)
            await onFinish(7, '')
          }}
        >
          Завершить и получить разбор
        </Button>
        <Button kind="soft" className="w-full" onClick={onClose}>
          Продолжить тренировку
        </Button>
        <button onClick={onCancel} className="press w-full py-2 text-[14px] text-rose">
          Удалить тренировку без сохранения
        </button>
      </div>
    </Sheet>
  )
}

function EditSetSheet({ set, item, onClose }: { set: SetLog | null; item?: PlannedItem; onClose: () => void }) {
  const [kg, setKg] = useState(0)
  const [reps, setReps] = useState(0)
  useEffect(() => {
    if (set) {
      setKg(set.weight)
      setReps(set.reps)
    }
  }, [set])
  const ex = item?.exercise
  return (
    <Sheet open={!!set} onClose={onClose} title={set ? `Исправить подход ${set.setIndex + 1}` : ''}>
      {set && ex && (
        <div className="space-y-3 pb-2">
          <div className="flex gap-2">
            {!(ex.bodyweight && !ex.stepKg) && <Stepper label={kgFieldLabel(ex)} value={kg} step={stepFor(ex, kg)} onChange={setKg} />}
            <Stepper label={ex.unit === 's' ? 'секунды' : ex.unit === 'm' ? 'метры' : 'повторы'} value={reps} step={1} onChange={setReps} />
          </div>
          <Button
            className="w-full"
            disabled={reps <= 0}
            onClick={async () => {
              await editSet(set.id!, { weight: kg, reps })
              onClose()
            }}
          >
            Сохранить
          </Button>
        </div>
      )}
    </Sheet>
  )
}
