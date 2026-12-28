import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Navigate, useNavigate, useParams } from 'react-router-dom'
import { cancelWorkout, changeSets, deleteSet, editSet, finishWorkout, logSet, planFor, recentSessions, swapExercise, updateWorkout } from '../actions'
import { HOWTO, exImg } from '../data/howto'
import { ALTS, DAYS, EXERCISES, prescriptionOf, type DayId, type Muscle } from '../data/program'
import { db } from '../db'
import { addDays } from '../engine/calendar'
import { adviseNextSet, crossSwapOptions, e1rm, kgLabel, muscleText, repPlan, stepFor, subStartKg, tiredMain, tiredMuscles, type Advice, type PlannedItem } from '../engine/coach'
import type { SetLog } from '../engine/types'
import { useNow, useStates, useWakeLock } from '../ui/hooks'
import { ExercisePhotos, ExerciseSheet } from '../ui/ExerciseSheet'
import { kgFieldLabel, repsRange, rirText } from '../ui/format'
import { Button, Icon, Ring, Segments, Sheet, Stepper, TrainerSays, cx } from '../ui/kit'
import { SetsBoard } from '../ui/SetHistory'
import { useHeroNav } from '../ui/transition'
import { playRestOver, unlockAudio, useAudioReady } from '../ui/sound'

type Feel = 'easy' | 'ok' | 'hard'
const FEEL_LABEL: Record<Feel, string> = { easy: 'Легко', ok: 'Нормально', hard: 'На пределе' }
const feelToRir = (f: Feel, target: number) => (f === 'easy' ? target + 2 : f === 'hard' ? 0 : target)
/** «40 кг × 8», без веса — «8 раз» */
function setLabel(it: PlannedItem, kg: number, reps: number) {
  const u = it.exercise.unit === 'm' ? ' м' : it.exercise.unit === 's' ? ' с' : ''
  return it.exercise.bodyweight && !kg ? `${reps}${u || ' раз'}` : `${kgLabel(it.exercise, kg)} × ${reps}${u}`
}

function mmss(sec: number) {
  const s = Math.max(0, Math.round(sec))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

export function WorkoutScreen() {
  const { id: idStr } = useParams()
  const id = Number(idStr)
  const nav = useNavigate()
  const heroNav = useHeroNav()
  const workout = useLiveQuery(() => db.workouts.get(id), [id])
  const sets = useLiveQuery(() => db.sets.where('workoutId').equals(id).sortBy('at'), [id]) ?? []
  const states = useStates()
  const plan = useMemo(() => (workout ? planFor(workout, states) : null), [workout, states])
  // план без замен — чтобы показать вес исходного упражнения в списке замен
  const basePlan = useMemo(() => (workout ? planFor({ ...workout, swaps: {} }, states) : null), [workout, states])
  const now = useNow(500)
  useWakeLock(true)
  useAudioReady()

  const [idx, setIdx] = useState<number | null>(null)
  const [advice, setAdvice] = useState<Record<string, Advice>>({})
  const [restEnd, setRestEnd] = useState<number | null>(() => Number(localStorage.getItem(`rest-${id}`)) || null)
  const [restTotal, setRestTotal] = useState(120)
  const [finishOpen, setFinishOpen] = useState(false)
  const [swapOpen, setSwapOpen] = useState(false)
  const [howOpen, setHowOpen] = useState<false | 'how' | 'history'>(false)
  const [listOpen, setListOpen] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [painOpen, setPainOpen] = useState(false)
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
      void playRestOver()
      setTimeout(() => {
        setRestEnd(null)
        localStorage.removeItem(`rest-${id}`)
      }, 1500)
    }
  }, [restEnd, restLeft, id])

  const startRest = (sec: number) => {
    setPainOpen(false)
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
  // одно действие внизу: записать подход → следующее упражнение → завершить
  const complete = !!item && isComplete(item)
  const trainerLines = [record && record.exId === item?.exercise.id ? record.text : null, curAdvice && curAdvice.kind !== 'ok' ? curAdvice.text : null].filter((x): x is string => !!x)
  const mainAction = !complete ? { label: 'Готово', on: recordSet, off: reps <= 0 } : allDone ? { label: 'Завершить тренировку', on: () => setFinishOpen(true), off: false } : { label: 'Следующее упражнение', on: () => setIdx(null), off: false }

  return (
    <div className="min-h-screen pb-28" data-screen-ready>
      {/* фото упражнения на весь верх, поверх — стеклянные кнопки и название */}
      <div
        className="hero relative h-[32vh] max-h-[300px] min-h-[210px] overflow-hidden"
        onTouchStart={(e) => (swipeX.current = e.touches[0].clientX)}
        onTouchEnd={(e) => {
          if (swipeX.current === null) return
          const dx = e.changedTouches[0].clientX - swipeX.current
          swipeX.current = null
          if (Math.abs(dx) > 60) go(dx < 0 ? 1 : -1)
        }}
      >
        {item && HOWTO[item.exercise.id] ? (
          <div className={cx('absolute inset-0', idx !== null && 'fade')} key={item.exercise.id}>
            <ExercisePhotos id={item.exercise.id} fill dots={false} className="h-full w-full !rounded-none" />
          </div>
        ) : (
          <div className="absolute inset-0 bg-gradient-to-b from-card2 to-black" />
        )}
        <div className="photo-fade absolute inset-0" />

        <div className="safe-top absolute inset-x-0 top-0 z-10 px-4">
          <div className="flex items-center justify-between gap-2 pt-1">
            <button onClick={() => heroNav('/')} className="glass press flex h-11 w-11 items-center justify-center rounded-full" aria-label="свернуть">
              <Icon name="back" size={20} />
            </button>
            <button onClick={() => setListOpen(true)} className="glass press flex h-11 items-center gap-2 rounded-full px-4 text-[15px] font-semibold tabular">
              <span className="h-2 w-2 animate-pulse rounded-full bg-accent" />
              {mmss(elapsed)}
              <span className="text-ink/50">·</span>
              {items.length ? `${cur + 1} из ${items.length}` : ''}
              <Icon name="list" size={16} className="text-ink/70" />
            </button>
            <button onClick={() => setFinishOpen(true)} className={"glass press h-11 rounded-full px-4 text-[15px] font-semibold"}>
              Завершить
            </button>
          </div>
          {/* точки упражнений: сделано — зелёная, текущее — длинная белая; переключение — свайпом или списком */}
          <div aria-hidden className="mt-3 flex justify-center gap-1.5">
            {items.map((it, i) => (
              <span key={it.exercise.id} className={cx('h-1.5 rounded-full transition-all', i === cur ? 'w-5 bg-white' : isComplete(it) ? 'w-1.5 bg-accent' : 'w-1.5 bg-white/35')} />
            ))}
          </div>
        </div>

        {item && (
          <div className="rise absolute inset-x-0 bottom-0 px-5 pb-3" key={item.exercise.id}>
            <div className="flex items-end justify-between gap-3">
              <div className="min-w-0">
                {plan.light && <div className="eyebrow text-ink/70">Лёгкая</div>}
                <h1 className="mt-1 text-[28px] font-bold leading-[1.08]">{swapName ?? item.exercise.name}</h1>
                {(swapName || item.swappedFrom) && <div className="mt-0.5 text-[14px] text-ink/60">замена: {(item.swappedFrom ?? item.exercise).name}</div>}
              </div>
              {HOWTO[item.exercise.id] && (
                <button onClick={() => setHowOpen('how')} className="glass press h-11 shrink-0 rounded-full px-4 text-[15px] font-semibold">
                  Как делать
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {item && (
        <div className="space-y-3 px-3 pt-1" key={item.exercise.id}>
          {item.note && <div className="px-2 text-[15px] leading-snug text-ink/80">{item.note}</div>}
          {item.kg === null && !item.exercise.bodyweight && done.length === 0 && (
            <div className="px-2 text-[15px] text-mute">Первый раз: возьми вес, с которым сделаешь все повторы и чувствуешь, что смог бы ещё ~2 раза. Дальше вес подберу сам.</div>
          )}

          {/* разминочные подходы */}
          {item.warmup && done.length === 0 && (
            <div>
              <div className="mb-1.5 px-2 text-[14px] text-mute">Разминка</div>
              <div className="flex gap-1.5">
                {item.warmup.map((w, i) => {
                  const k = `${item.exercise.id}:${i}`
                  const on = wuDone.includes(k)
                  return (
                    <button key={k} onClick={() => toggleWu(k)} className={cx('press flex h-11 flex-1 items-center justify-center gap-1 whitespace-nowrap rounded-full text-[15px] tabular', on ? 'bg-accent/15 text-accent' : 'bg-card text-ink')}>
                      {on && <Icon name="check" size={14} />}
                      {w}
                    </button>
                  )
                })}
              </div>
            </div>
          )}

          {/* прошлый раз и сегодня по подходам, ниже — крупные поля текущего подхода */}
          <div className="rounded-[28px] bg-card p-2.5">
            <SetsBoard
              ex={item.exercise}
              last={prev?.sessions[0]}
              today={done}
              planned={item.sets}
              current={complete ? null : done.length}
              onHistory={() => setHowOpen('history')}
              onEdit={setEditing}
            />
            {!complete && (
              <div className="mt-2.5 space-y-2">
                {!(item.exercise.bodyweight && !item.exercise.stepKg) && <Stepper label={kgFieldLabel(item.exercise, kg)} value={kg} step={stepFor(item.exercise, kg)} onChange={setKg} />}
                <Stepper label={targets ? unit : `${unit}, цель ${repsRange(item)}`} value={reps} step={item.exercise.unit === 'm' || item.exercise.unit === 's' ? 5 : 1} onChange={setReps} />
              </div>
            )}
          </div>

          {trainerLines.length > 0 && <TrainerSays compact lines={trainerLines} />}

        </div>
      )}

      {/* главная кнопка всегда на одном месте под большим пальцем, остальное — в «···» */}
      {item && !resting && (
        <div className="fixed inset-x-0 bottom-0 z-30 bg-gradient-to-t from-black via-black/90 to-transparent px-4 pt-6" style={{ paddingBottom: 'max(env(safe-area-inset-bottom), 14px)' }}>
          <div className="mx-auto flex max-w-md gap-2.5">
            <button onClick={() => setMenuOpen(true)} className="glass press flex h-[58px] w-[58px] shrink-0 items-center justify-center rounded-full" aria-label="Ещё действия">
              <span className="relative">
                <Icon name="dots" size={26} />
                {!!tiredNow && done.length === 0 && <span className="absolute -right-1.5 -top-1 h-2 w-2 rounded-full bg-ember" />}
              </span>
            </button>
            <Button className="!h-[58px] flex-1" onClick={mainAction.on} disabled={mainAction.off}>
              {mainAction.label}
            </Button>
          </div>
        </div>
      )}

      {item && (
        <Sheet open={menuOpen} onClose={() => setMenuOpen(false)} title={exName(item)}>
          <div className="pb-2">
            <div className="flex min-h-[60px] items-center justify-between">
              <span className="text-[17px]">Подходы</span>
              <div className="flex items-center gap-1">
                <button onClick={() => changeSets(workout, item.slot, -1)} disabled={item.sets <= Math.max(1, done.length)} className="press flex h-11 w-11 items-center justify-center rounded-full bg-white/[0.09] disabled:opacity-30" aria-label="Убрать подход">
                  <Icon name="minus" size={20} />
                </button>
                <span className="w-10 text-center text-[20px] font-semibold tabular">{item.sets}</span>
                <button
                  onClick={() => {
                    if (complete && !isSkipped(item)) setIdx(cur)
                    void changeSets(workout, item.slot, 1)
                  }}
                  className="press flex h-11 w-11 items-center justify-center rounded-full bg-white/[0.09]"
                  aria-label="Добавить подход"
                >
                  <Icon name="plus" size={20} />
                </button>
              </div>
            </div>
            {[
              { label: 'Заменить упражнение', sub: tiredNow && done.length === 0 ? 'Эти мышцы работали вчера' : null, icon: 'swap', on: () => setSwapOpen(true), off: false },
              { label: 'Сделать позже', sub: null, icon: 'later', on: postpone, off: !canPostpone },
              { label: 'Пропустить упражнение', sub: null, icon: 'skip', on: skip, off: isSkipped(item) },
            ].map((b) => (
              <button
                key={b.label}
                disabled={b.off}
                onClick={() => {
                  setMenuOpen(false)
                  void b.on()
                }}
                className="press flex min-h-[60px] w-full items-center justify-between border-t border-white/[0.07] text-left disabled:opacity-30"
              >
                <span>
                  <span className="block text-[17px]">{b.label}</span>
                  {b.sub && <span className="block text-[14px] text-ember">{b.sub}</span>}
                </span>
                <Icon name={b.icon} size={22} className="mr-2.5 text-ink/60" />
              </button>
            ))}
          </div>
        </Sheet>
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
                {HOWTO[it.exercise.id] ? <img src={exImg(it.exercise.id, 1)} alt="" className="photo h-12 w-12 shrink-0 rounded-xl object-cover" /> : <span className="h-12 w-12 shrink-0 rounded-xl bg-card2" />}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[17px] font-medium">{exName(it)}</span>
                  <span className="text-[14px] text-mute">
                    {isSkipped(it) ? 'пропущено' : `${n} из ${it.sets} подходов`}
                    {it.superset && ' · суперсет'}
                  </span>
                </span>
                {isComplete(it) && !isSkipped(it) && <Icon name="check" size={18} className="text-accent" />}
              </button>
            )
          })}
        </div>
      </Sheet>

      {/* отдых: таймер, что дальше и оценка подхода — больше ничего */}
      {resting && (
        <div className="fade fixed inset-0 z-40 flex flex-col overflow-y-auto bg-black px-6" style={{ paddingTop: 'max(env(safe-area-inset-top), 16px)', paddingBottom: 'max(env(safe-area-inset-bottom), 14px)' }}>
          {/* размытое фото упражнения за таймером */}
          {item && HOWTO[item.exercise.id] && <img src={exImg(item.exercise.id, 1)} alt="" className="pointer-events-none fixed inset-0 h-full w-full scale-110 object-cover opacity-30 blur-2xl grayscale" />}
          <div className="pointer-events-none fixed inset-0 bg-black/55" />
          <div className="relative flex flex-1 flex-col items-center justify-center py-3">
            {lastLogged && (
              <div className="pop mb-7 flex items-center gap-2 text-[17px] font-semibold tabular text-accent">
                <Icon name="check" size={20} className="draw" />
                {setLabel(lastLogged.item, lastLogged.set.weight, lastLogged.set.reps)}
              </div>
            )}
            <Ring progress={1 - restLeft / restTotal} size={window.innerHeight < 740 ? 190 : 250} stroke={6}>
              <div className={cx(window.innerHeight < 740 ? 'text-[52px]' : 'text-[68px]', 'font-light tabular tracking-tight', restLeft <= 0 && 'text-accent')}>{restLeft <= 0 ? 'Пора' : mmss(restLeft)}</div>
            </Ring>
            {item && !isComplete(item) && (
              <div className="mt-7 text-center">
                <div className="text-[15px] text-ink/60">Дальше</div>
                <div className="mt-0.5 text-[20px] font-semibold">{exName(item)}</div>
                <div className="mt-0.5 text-[17px] text-ink/75 tabular">
                  {setLabel(item, kg, reps)}
                </div>
              </div>
            )}
            {record && <div className="mt-5 text-center text-[15px] font-semibold text-accent">{record.text}</div>}
            {(() => {
              const adv = lastLogged ? advice[lastLogged.item.exercise.id] : curAdvice
              return adv && adv.kind !== 'ok' ? <div className={cx('mt-4 max-w-sm text-center text-[15px] leading-snug', adv.kind === 'up' ? 'text-ink/85' : 'text-ember')}>{adv.text}</div> : null
            })()}
          </div>
          <div className="relative mx-auto w-full max-w-sm">
            {lastLogged && lastLogged.item.rir !== null && (
              <>
                <div className="mb-2 text-center text-[15px] text-ink/60">Как зашёл подход?</div>
                <Segments options={['easy', 'ok', 'hard'] as Feel[]} value={lastLogged.feel} onChange={rateLast} render={(v) => FEEL_LABEL[v]} />
              </>
            )}
            {lastLogged &&
              (painOpen || lastLogged.set.pain > 0 ? (
                <div className="mt-1.5 flex h-11 items-center justify-center gap-2 text-[15px]">
                  <span className="text-ink/60">Болит</span>
                  {([[5, 'немного'], [8, 'сильно']] as const).map(([v, label]) => (
                    <button key={v} onClick={() => ratePain(v)} className={cx('press h-11 rounded-full px-4 font-medium', lastLogged.set.pain === v ? 'bg-ember text-black' : 'bg-white/[0.08]')}>
                      {label}
                    </button>
                  ))}
                </div>
              ) : (
                <button onClick={() => setPainOpen(true)} className="press mx-auto mt-1.5 block h-11 px-5 text-[15px] text-ink/60">
                  Болит?
                </button>
              ))}
            <div className="mt-4 flex gap-2.5">
              <Button kind="soft" className="!h-[58px] flex-1" onClick={() => {
                setRestEnd((e) => {
                  if (!e) return e
                  localStorage.setItem(`rest-${id}`, String(e + 30000))
                  return e + 30000
                })
                setRestTotal((t) => t + 30)
              }}>
                +30 с
              </Button>
              <Button kind="soft" className="!h-[58px] flex-1" onClick={stopRest}>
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
          heroNav(`/summary/${id}`, { replace: true })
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

      {item && <ExerciseSheet id={howOpen ? item.exercise.id : null} startTab={howOpen || 'how'} swapName={swapName} tip={rirText(item.rir)} onClose={() => setHowOpen(false)} />}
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
        className={cx('press flex w-full items-center gap-3 rounded-2xl p-2 pr-4 text-left', on ? 'bg-white/[0.14]' : 'bg-card2')}
      >
        {HOWTO[id] ? <img src={exImg(id, 1)} alt="" className="h-14 w-14 photo shrink-0 rounded-xl object-cover" /> : <span className="h-14 w-14 shrink-0 rounded-xl bg-card" />}
        <span className="min-w-0 flex-1">
          <span className="block text-[17px] font-medium leading-tight">{ex.name}</span>
          <span className={cx('mt-0.5 block text-[14px]', on ? 'text-ink/70' : 'text-mute')}>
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
      <p className="-mt-1 mb-3 text-[15px] leading-snug text-mute">Похожее упражнение на те же мышцы. Подходы и повторы — как по плану, у замены свой вес и своя история.</p>
      {doneCount > 0 && <p className="-mt-1 mb-3 text-[14px] text-ember">Сделанные подходы останутся в истории «{item.exercise.short ?? item.exercise.name}».</p>}
      <div className="space-y-2 pb-4">
        {rows.map(({ id, tag }) => {
          const ex = EXERCISES[id]
          const kg = kgFor(id)
          const on = item.exercise.id === id
          return (
            <button
              key={id}
              onClick={() => onPick(id === origId ? null : id)}
              className={cx('press flex w-full items-center gap-3 rounded-2xl p-2 pr-4 text-left', on ? 'bg-white/[0.14]' : 'bg-card2')}
            >
              {HOWTO[id] ? <img src={exImg(id, 1)} alt="" className="h-14 w-14 photo shrink-0 rounded-xl object-cover" /> : <span className="h-14 w-14 shrink-0 rounded-xl bg-card" />}
              <span className="min-w-0 flex-1">
                <span className="block text-[17px] font-medium leading-tight">{ex.name}</span>
                <span className={cx('mt-0.5 block text-[14px]', on ? 'text-ink/70' : 'text-mute')}>
                  {ex.bodyweight && !kg ? 'свой вес' : kg != null ? kgLabel(ex, kg) : 'вес подберём'}
                  {tag && <> · {tag}</>}
                </span>
              </span>
              {on && <Icon name="check" size={18} />}
            </button>
          )
        })}
        {!alts.length && <p className="px-1 text-[15px] text-mute">Похожих замен нет.</p>}
      </div>
      {cross.length > 0 && (
        <div className="pb-4">
          <div className="mb-1 px-1 eyebrow text-mute">Другая группа мышц</div>
          <p className="mb-3 px-1 text-[14px] leading-snug text-mute">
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
          className="w-full"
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
        <button onClick={onCancel} className="press h-11 w-full text-[15px] text-rose">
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
          <div className="space-y-2">
            {!(ex.bodyweight && !ex.stepKg) && <Stepper label={kgFieldLabel(ex, kg)} value={kg} step={stepFor(ex, kg)} onChange={setKg} />}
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
          <button
            className="press h-11 w-full text-[15px] text-rose"
            onClick={async () => {
              if (!confirm('Удалить подход?')) return
              await deleteSet(set.id!)
              onClose()
            }}
          >
            Удалить подход
          </button>
        </div>
      )}
    </Sheet>
  )
}
