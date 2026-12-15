import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Navigate, useNavigate, useParams } from 'react-router-dom'
import { cancelWorkout, changeSets, deleteSet, editSet, finishWorkout, logSet, planFor, recentSessions, swapExercise, updateWorkout } from '../actions'
import { HOWTO, exImg } from '../data/howto'
import { ALTS, DAYS, EXERCISES, MUSCLE_NAME, prescriptionOf, type DayId, type Muscle } from '../data/program'
import { db } from '../db'
import { addDays } from '../engine/calendar'
import { adviseNextSet, crossSwapOptions, e1rm, fmtKg, kgLabel, muscleText, repPlan, stepFor, subStartKg, tiredMain, tiredMuscles, type Advice, type PlannedItem } from '../engine/coach'
import type { SetLog } from '../engine/types'
import { beep, unlockAudio, useNow, useStates, useWakeLock } from '../ui/hooks'
import { ExercisePhotos, ExerciseSheet } from '../ui/ExerciseSheet'
import { kgFieldLabel, repsRange, restText, rirText, weightHint, weightText } from '../ui/format'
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
  const [listOpen, setListOpen] = useState(false)
  const swipeX = useRef<number | null>(null)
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
  const allDone = items.length > 0 && firstOpen === -1

  // последние тренировки по этому упражнению (до трёх) — чтобы один слабый день не задавал планку
  const exId = item?.exercise.id
  const prev = useLiveQuery(async () => {
    if (!exId) return null
    const sessions = await recentSessions(exId, id, 3)
    if (!sessions.length) return null
    const rows = (await db.sets.where('exerciseId').equals(exId).toArray()).filter((s) => s.workoutId !== id)
    const allBest = Math.max(0, ...rows.filter((s) => s.weight > 0).map((s) => e1rm(s.weight, s.reps)))
    return { sessions, allBest }
  }, [exId, id])
  // цель на каждый подход: по лучшей из последних тренировок с этим весом
  const rp = item && prev ? repPlan(item, prev.sessions.map((x) => x.sets), plan?.light) : null
  const targets = rp?.targets ?? null
  // мышцы, нагруженные вчера (не восстановились)
  const wDate = workout?.date
  const tired = useLiveQuery(async () => {
    if (!wDate) return new Set<Muscle>()
    const y = addDays(wDate, -1)
    const ws = (await db.workouts.where('date').equals(y).toArray()).filter((x) => x.status === 'done')
    const ys = (await Promise.all(ws.map((x) => db.sets.where('workoutId').equals(x.id!).toArray()))).flat()
    return tiredMuscles(ys)
  }, [wDate]) ?? new Set<Muscle>()
  const tiredNow = item ? tiredMain(item.exercise.id, tired) : null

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

  const go = (d: number) => setIdx(Math.max(0, Math.min(items.length - 1, cur + d)))
  const actions = item
    ? [
        { label: 'Замена', icon: 'swap', on: () => setSwapOpen(true), off: false },
        { label: 'Подход', icon: 'minus', on: () => changeSets(workout, item.slot, -1), off: item.sets <= Math.max(1, done.length) },
        {
          label: 'Подход',
          icon: 'plus',
          on: () => {
            if (isComplete(item) && !isSkipped(item)) setIdx(cur)
            changeSets(workout, item.slot, 1)
          },
          off: false,
        },
        { label: 'Позже', icon: 'later', on: postpone, off: !canPostpone },
        { label: 'Пропуск', icon: 'skip', on: skip, off: false },
      ]
    : []

  return (
    <div className="min-h-screen pb-36">
      {/* фото упражнения на весь верх, поверх — стеклянные кнопки и название */}
      <div
        className="relative h-[33vh] max-h-[310px] min-h-[240px] overflow-hidden"
        onTouchStart={(e) => (swipeX.current = e.touches[0].clientX)}
        onTouchEnd={(e) => {
          if (swipeX.current === null) return
          const dx = e.changedTouches[0].clientX - swipeX.current
          swipeX.current = null
          if (Math.abs(dx) > 60) go(dx < 0 ? 1 : -1)
        }}
      >
        {item && HOWTO[item.exercise.id] ? (
          <div className="fade absolute inset-0" key={item.exercise.id}>
            <ExercisePhotos id={item.exercise.id} fill dots={false} className="h-full w-full !rounded-none !bg-black [&_img]:brightness-[0.9] [&_img]:saturate-[0.75]" />
          </div>
        ) : (
          <div className="absolute inset-0 bg-gradient-to-b from-[#16241d] to-black" />
        )}
        <div className="photo-fade absolute inset-0" />

        <div className="safe-top absolute inset-x-0 top-0 z-10 px-4">
          <div className="flex items-center justify-between gap-2 pt-1">
            <button onClick={() => nav('/')} className="glass press flex h-11 w-11 items-center justify-center rounded-full" aria-label="свернуть">
              <Icon name="back" size={20} />
            </button>
            <button onClick={() => setListOpen(true)} className="glass press flex h-11 items-center gap-2 rounded-full px-4 text-[15px] font-semibold tabular">
              <span className="h-2 w-2 animate-pulse rounded-full bg-lime" />
              {mmss(elapsed)}
              <span className="text-ink/50">·</span>
              {items.length ? `${cur + 1} из ${items.length}` : ''}
              <Icon name="list" size={16} className="text-ink/70" />
            </button>
            <button onClick={() => setFinishOpen(true)} className={cx('press h-11 rounded-full px-4 text-[15px] font-semibold', allDone ? 'bg-lime text-black' : 'glass')}>
              Завершить
            </button>
          </div>
          {/* точки упражнений: сделано — зелёная, текущее — длинная белая */}
          <div className="mt-3 flex justify-center gap-1.5">
            {items.map((it, i) => (
              <button
                key={it.exercise.id}
                onClick={() => setIdx(i)}
                aria-label={exName(it)}
                className={cx('h-1.5 rounded-full transition-all', i === cur ? 'w-5 bg-white' : isComplete(it) ? 'w-1.5 bg-lime' : 'w-1.5 bg-white/35')}
              />
            ))}
          </div>
        </div>

        {item && (
          <div className="rise absolute inset-x-0 bottom-0 px-5 pb-3" key={item.exercise.id}>
            <div className="flex items-end justify-between gap-3">
              <div className="min-w-0">
                <div className="eyebrow text-lime">
                  {plan.light ? 'Лёгкая · ' : ''}
                  {muscleText(item.exercise.id) || 'упражнение'}
                </div>
                <h1 className="mt-1 text-[26px] font-bold leading-[1.08]">{swapName ?? item.exercise.name}</h1>
                {(swapName || item.swappedFrom) && <div className="mt-0.5 text-[13px] text-ink/60">замена: {(item.swappedFrom ?? item.exercise).name}</div>}
              </div>
              {HOWTO[item.exercise.id] && (
                <button onClick={() => setHowOpen(true)} className="glass press mb-1 h-9 shrink-0 rounded-full px-3.5 text-[13px] font-semibold">
                  Как делать
                </button>
              )}
            </div>
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-0.5 text-[15px] text-ink/65 tabular">
              <b className="font-semibold text-ink">{weightText(item)}</b>
              <span>
                {item.sets} × {repsRange(item)}
                {item.exercise.unit === 's' ? ' с' : item.exercise.unit === 'm' ? ' м' : ''}
              </span>
              <span>отдых {restText(item.restSec)}</span>
            </div>
          </div>
        )}
      </div>

      {item && (
        <div className="space-y-3 px-3 pt-1" key={item.exercise.id}>
          {item.note && <div className="px-2 text-[14px] leading-snug text-sky">{item.note}</div>}
          {tiredNow && done.length === 0 && (
            <button onClick={() => setSwapOpen(true)} className="press block px-2 text-left text-[14px] leading-snug text-ember">
              Вчера: {MUSCLE_NAME[tiredNow]}. Заменить на другие мышцы ›
            </button>
          )}
          {item.kg === null && !item.exercise.bodyweight && done.length === 0 && (
            <div className="px-2 text-[14px] text-mute">Первый раз: возьми вес, с которым сделаешь все повторы и чувствуешь, что смог бы ещё ~2 раза. Дальше вес подберу сам.</div>
          )}

          {/* разминочные подходы */}
          {item.warmup && done.length === 0 && (
            <div className="rounded-[24px] bg-card p-3">
              <div className="mb-2 px-1 eyebrow text-mute">Разминка</div>
              <div className="flex gap-1.5">
                {item.warmup.map((w, i) => {
                  const k = `${item.exercise.id}:${i}`
                  const on = wuDone.includes(k)
                  return (
                    <button key={k} onClick={() => toggleWu(k)} className={cx('press flex h-10 flex-1 items-center justify-center gap-1 rounded-full text-[14px] tabular', on ? 'bg-lime/15 text-lime' : 'bg-white/[0.06] text-ink')}>
                      {on && <Icon name="check" size={14} />}
                      {w}
                    </button>
                  )
                })}
              </div>
            </div>
          )}

          {/* подходы: план и факт */}
          <div className="rounded-[28px] bg-card p-2">
            {prev && prev.sessions.length > 0 && <History item={item} sessions={prev.sessions} rp={rp} />}
            <div className="flex gap-1.5 px-2 pb-1 pt-2.5">
              {Array.from({ length: Math.max(item.sets, done.length) }, (_, i) => (
                <span key={i} className={cx('h-[5px] flex-1 rounded-full', i < done.length ? 'bg-lime' : i === done.length && !isComplete(item) ? 'bg-lime/40' : 'bg-white/10')} />
              ))}
            </div>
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
                  <div key={i} className="px-2 pb-2 pt-2">
                    <div className="flex items-baseline justify-between px-1">
                      <span className="text-[17px] font-semibold">
                        Подход {i + 1} из {item.sets}
                      </span>
                      <span className="text-[14px] text-mute">цель {repsGoal}{unitLabel || ''}</span>
                    </div>
                    {item.exercise.barbell && weightHint(item.exercise, kg) && <div className="px-1 text-[13px] text-mute">{weightHint(item.exercise, kg)}</div>}
                    <div className="mt-2.5 flex gap-2.5">
                      {!(item.exercise.bodyweight && !item.exercise.stepKg) && (
                        <Stepper label={kgFieldLabel(item.exercise)} value={kg} step={stepFor(item.exercise, kg)} onChange={setKg} />
                      )}
                      <Stepper label={unit} value={reps} step={item.exercise.unit === 'm' || item.exercise.unit === 's' ? 5 : 1} onChange={setReps} />
                    </div>
                    <Button className="glow mt-3 w-full text-[17px]" onClick={recordSet} disabled={reps <= 0}>
                      Готово
                    </Button>
                    {rirText(item.rir) && <div className="mt-2 text-center text-[13px] text-mute">{rirText(item.rir)}</div>}
                  </div>
                )
              }
              return (
                <div key={i} onClick={() => s && setEditing(s)} className={cx('flex items-center justify-between px-3 py-3', s && 'press', i > 0 && 'border-t border-white/[0.06]')}>
                  <div className="flex items-center gap-3">
                    <span className={cx('flex h-7 w-7 items-center justify-center rounded-full text-[13px] font-bold', s ? 'bg-lime text-black' : 'bg-white/[0.06] text-mute')}>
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

          {record && record.exId === item.exercise.id && <TrainerSays compact lines={[record.text]} />}
          {curAdvice && curAdvice.kind !== 'ok' && <TrainerSays compact lines={[curAdvice.text]} />}

          {isComplete(item) &&
            (allDone ? (
              <Button className="glow w-full" onClick={() => setFinishOpen(true)}>
                Завершить тренировку
              </Button>
            ) : (
              <Button kind="soft" className="w-full" onClick={() => setIdx(null)}>
                Следующее упражнение
              </Button>
            ))}
        </div>
      )}

      {/* нижняя стеклянная панель действий, как таб-бар iOS */}
      {item && !resting && (
        <div className="fixed inset-x-0 bottom-0 z-30 px-4" style={{ paddingBottom: 'max(env(safe-area-inset-bottom), 12px)' }}>
          <div className="glass mx-auto flex h-[62px] max-w-md items-center justify-around rounded-full px-2 shadow-[0_8px_30px_rgba(0,0,0,0.5)]">
            {actions.map((b, i) => (
              <button key={i} onClick={b.on} disabled={b.off} className="press flex h-[50px] flex-1 flex-col items-center justify-center gap-0.5 rounded-full text-[11px] font-semibold text-ink/75 disabled:opacity-30">
                <Icon name={b.icon} size={20} />
                {b.label}
              </button>
            ))}
          </div>
        </div>
      )}

      <Sheet open={listOpen} onClose={() => setListOpen(false)} title={plan.title}>
        <div className="space-y-1.5 pb-2">
          {items.map((it, i) => {
            const n = byEx[it.exercise.id]?.length ?? 0
            return (
              <button
                key={it.exercise.id}
                onClick={() => {
                  setIdx(i)
                  setListOpen(false)
                }}
                className={cx('press flex w-full items-center gap-3 rounded-2xl p-2 pr-3 text-left', i === cur ? 'bg-white/[0.1]' : '')}
              >
                {HOWTO[it.exercise.id] ? <img src={exImg(it.exercise.id, 1)} alt="" className="h-12 w-12 shrink-0 rounded-xl object-cover" /> : <span className="h-12 w-12 shrink-0 rounded-xl bg-card2" />}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[16px] font-medium">{exName(it)}</span>
                  <span className="text-[13px] text-mute">
                    {isSkipped(it) ? 'пропущено' : `${n} из ${it.sets} подходов`}
                    {it.superset && ' · суперсет'}
                  </span>
                </span>
                {isComplete(it) && !isSkipped(it) && <Icon name="check" size={18} className="text-lime" />}
              </button>
            )
          })}
        </div>
      </Sheet>

      {/* отдых */}
      {resting && (
        <div className="fade fixed inset-0 z-40 flex flex-col items-center justify-center overflow-hidden bg-black px-6">
          {/* размытое фото упражнения за таймером */}
          {item && HOWTO[item.exercise.id] && <img src={exImg(item.exercise.id, 1)} alt="" className="absolute inset-0 h-full w-full scale-110 object-cover opacity-40 blur-2xl saturate-50" />}
          <div className="absolute inset-0 bg-black/55" />
          <div className="relative flex w-full flex-col items-center">
          <div className="mb-6 eyebrow text-ink/60">Отдых</div>
          <Ring progress={1 - restLeft / restTotal} size={250} stroke={7} color={restLeft <= 10 ? 'var(--color-ember)' : 'var(--color-lime)'}>
            <div className={cx('text-[68px] font-light tabular tracking-tight', restLeft <= 0 && 'text-lime')}>{restLeft <= 0 ? 'Пора' : mmss(restLeft)}</div>
          </Ring>
          {item && !isComplete(item) && (
            <div className="mt-8 text-center">
              <div className="eyebrow text-mute">Дальше</div>
              <div className="mt-1 text-[20px] font-semibold">{exName(item)}</div>
              <div className="mt-0.5 text-[16px] text-ink/70 tabular">
                {kgLabel(item.exercise, kg)} × {reps}
              </div>
            </div>
          )}
          {record && <div className="mt-6 rounded-2xl bg-lime/15 px-4 py-2.5 text-center text-[15px] font-semibold text-lime">{record.text}</div>}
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
          dayId={workout.dayId}
          inWorkout={items.map((it) => it.exercise.id)}
          tired={tired}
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
  dayId,
  inWorkout,
  tired,
  states,
  origKg,
  doneCount,
  onPick,
}: {
  open: boolean
  onClose: () => void
  item: PlannedItem
  dayIds: string[]
  dayId: DayId
  inWorkout: string[]
  tired: Set<Muscle>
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
  // другая группа мышц: из программы, мышцы отдохнувшие
  const cross = crossSwapOptions(origId, dayId, inWorkout.filter((x) => x !== item.exercise.id), tired).filter((x) => !rows.some((r) => r.id === x))
  if (item.exercise.id !== origId && !rows.some((r) => r.id === item.exercise.id) && !cross.includes(item.exercise.id)) cross.unshift(item.exercise.id)
  const crossKg = (id: string): number | null => states[id]?.weight ?? prescriptionOf(id)?.startKg ?? EXERCISES[id].defaultKg ?? null
  const origMuscle = muscleText(origId, true)
  const row = (id: string, kg: number | null, sub: string | undefined) => {
    const ex = EXERCISES[id]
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
            {sub && <> · {sub}</>}
          </span>
        </span>
        {on && <Icon name="check" size={18} />}
      </button>
    )
  }
  return (
    <Sheet open={open} onClose={onClose} title="Замена">
      <p className="-mt-1 mb-3 text-[14px] leading-snug text-mute">Похожее упражнение на те же мышцы. Подходы и повторы — как по плану, у замены свой вес и своя история.</p>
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
        {!alts.length && <p className="px-1 text-[14px] text-mute">Похожих замен нет.</p>}
      </div>
      {cross.length > 0 && (
        <div className="pb-4">
          <div className="mb-1 px-1 eyebrow text-mute">Другая группа мышц</div>
          <p className="mb-3 px-1 text-[13px] leading-snug text-mute">
            Если мышцы ({origMuscle}) ещё не восстановились. Подходов столько же, повторы и вес — как у этого упражнения в программе.
          </p>
          <div className="space-y-2">{cross.map((id) => row(id, crossKg(id), [muscleText(id), states[id] ? '' : 'вес примерный'].filter(Boolean).join(' · ')))}</div>
        </div>
      )}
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

/** Последние тренировки по упражнению: плитки «дата · повторы», ориентир подсвечен, ниже цель на сегодня. */
function History({ item, sessions, rp }: { item: PlannedItem; sessions: { date: string; sets: SetLog[] }[]; rp: ReturnType<typeof repPlan> }) {
  const reps = (xs: SetLog[]) => {
    const same = xs.every((x) => x.weight === xs[0].weight)
    const w = same && xs[0].weight !== item.kg ? (xs[0].weight ? `${fmtKg(xs[0].weight)} кг × ` : '') : ''
    return same ? `${w}${xs.map((x) => x.reps).join(' · ')}` : xs.map((x) => `${fmtKg(x.weight)}×${x.reps}`).join(' ')
  }
  const dd = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}`
  return (
    <div className="px-1 pt-1">
      <div className="flex gap-1.5">
        {sessions.map((x, i) => {
          const ref = rp && rp.refIdx === i && sessions.length > 1
          return (
            <div key={x.date + i} className={cx('min-w-0 flex-1 rounded-2xl px-3 py-2', ref ? 'bg-lime/[0.12]' : 'bg-white/[0.05]')}>
              <div className={cx('truncate text-[12px]', ref ? 'text-lime' : 'text-mute')}>
                {dd(x.date)}
                {i === 0 ? ' · прошлый' : ref ? ' · ориентир' : ''}
              </div>
              <div className="truncate text-[15px] font-semibold tabular">{reps(x.sets)}</div>
            </div>
          )
        })}
      </div>
      {rp && (
        <div className="mt-2 flex items-baseline justify-between gap-3 px-2 text-[14px] text-mute">
          <span>Цель сегодня</span>
          <b className="shrink-0 font-semibold text-ink tabular">{rp.targets.join(' · ')}</b>
        </div>
      )}
    </div>
  )
}
