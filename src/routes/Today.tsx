import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo, useState, useSyncExternalStore } from 'react'
import { getSyncStatus, onSyncStatus } from '../sync'
import { useNavigate } from 'react-router-dom'
import { MUSCLE_NAME, BENCH_GOAL, COOLDOWN, DAYS, MOBILITY, NUTRITION, PHASE_NAME, START_DATE, WARMUP, cycleGoal, weekPhase, type DayId } from '../data/program'
import { db } from '../db'
import { addDays, dayInfo, daysBetween, getOverrides, humanDate, isoDate, parseIso, planShift, weekDates, weekdayShort } from '../engine/calendar'
import { applyShift, resetShift } from '../actions'
import { estimateMin, fmtKg, lightReason, planWorkout, tiredMain, tiredMuscles } from '../engine/coach'
import { useCycleBase, useStates, useWorkouts } from '../ui/hooks'
import { ExerciseSheet, ExerciseThumb } from '../ui/ExerciseSheet'
import { HOWTO, exImg } from '../data/howto'
import { setsText, weightText } from '../ui/format'
import { Button, Card, Icon, Pill, TrainerSays, cx } from '../ui/kit'
import { BodySheet } from '../ui/BodySheet'
import { NutritionSheet } from '../ui/NutritionSheet'
import { useStart } from '../ui/useStart'

const WEEKDAY_FULL = ['Воскресенье', 'Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница', 'Суббота']
/** «на среду» */
const WEEKDAY_ACC = ['воскресенье', 'понедельник', 'вторник', 'среду', 'четверг', 'пятницу', 'субботу']

export function Today() {
  const nav = useNavigate()
  const today = isoDate()
  const info0 = dayInfo(today)
  const beforeStart = !info0.started
  const target = beforeStart ? dayInfo(START_DATE) : info0
  const workouts = useWorkouts()
  const states = useStates()
  const active = workouts.find((w) => w.status === 'active')
  const start = useStart()
  const [bodyOpen, setBodyOpen] = useState(false)
  const [exOpen, setExOpen] = useState<string | null>(null)
  const [foodOpen, setFoodOpen] = useState(false)
  const lastBody = useLiveQuery(() => db.body.orderBy('date').reverse().first())
  // мышцы, нагруженные вчера: подсветим упражнения на них в сегодняшнем плане
  const tired = useLiveQuery(async () => {
    const ws = (await db.workouts.where('date').equals(addDays(today, -1)).toArray()).filter((x) => x.status === 'done')
    return tiredMuscles((await Promise.all(ws.map((x) => db.sets.where('workoutId').equals(x.id!).toArray()))).flat())
  }, [today])

  const done = useMemo(() => new Set(workouts.filter((w) => w.status === 'done').map((w) => `${w.cycle}-${w.week}-${w.dayId}`)), [workouts])
  const isDone = (iso: string) => {
    const d = dayInfo(iso)
    return d.slot.startsWith('rest') ? false : done.has(`${d.cycle}-${d.week}-${d.slot}`)
  }

  const dates = weekDates(target.week || 1, target.cycle || 1)
  const missed = beforeStart
    ? []
    : dates.filter((iso) => iso < today && !dayInfo(iso).slot.startsWith('rest') && !isDone(iso))

  const sync = useSyncExternalStore(onSyncStatus, getSyncStatus)
  const shift = beforeStart || active ? null : planShift(today, dates, isDone)
  const shifted = dates.some((d) => getOverrides()[d])

  // выбранный в полоске недели день (по умолчанию — сегодня)
  const [selIso, setSelIso] = useState<string | null>(null)
  const sel = selIso && dates.includes(selIso) ? dayInfo(selIso) : target
  const isSelToday = sel.date === target.date
  const isFuture = sel.date > (beforeStart ? START_DATE : today)

  const isTraining = !sel.slot.startsWith('rest')
  // поменять сегодняшнюю тренировку с завтрашним днём (в пределах недели)
  const tomorrow = addDays(sel.date, 1)
  const canSwap = !beforeStart && !active && dates.includes(tomorrow) && sel.date >= today && !isFuture && !isDone(sel.date) && !isDone(tomorrow)
  const tomorrowSlot = dayInfo(tomorrow).slot
  const swapDays = () => applyShift({ [sel.date]: tomorrowSlot, [tomorrow]: sel.slot })
  // поменять выбранный будущий день с сегодняшним (в пределах недели)
  const todaySlot = dayInfo(today).slot
  const canPull = !beforeStart && !active && isFuture && dates.includes(today) && !isDone(sel.date) && !isDone(today) && sel.slot !== todaySlot
  const pullToToday = async () => {
    await applyShift({ [today]: sel.slot, [sel.date]: todaySlot })
    setSelIso(null)
  }
  const selDayName = WEEKDAY_ACC[parseIso(sel.date).getDay()]

  const todayDone = isTraining && isDone(sel.date)
  const base = useCycleBase(Math.max(1, sel.cycle))
  const lastDone = workouts.filter((w) => w.status === 'done').map((w) => w.date).sort().at(-1)
  const gap = lastDone ? daysBetween(lastDone, today) : null
  const comeback = gap !== null && gap >= 8 ? gap : undefined
  const lightWhy = isTraining && !sel.isDeload ? lightReason(sel.slot as DayId, states) : null
  const [short, setShort] = useState(false)
  const plan = isTraining ? planWorkout(sel.slot as DayId, { ...sel, benchBase: base, comeback }, states, !!lightWhy, {}, { short }) : null
  const canShort = !!plan && !plan.light && !todayDone
  const heroEx = plan?.items.map((i) => i.exercise.id).find((x) => HOWTO[x])
  const newCycle = target.cycle > 1 && target.week === 1
  const bench = states.bench?.bestE1rm ?? 77
  const doneThisWeek = dates.filter(isDone).length

  const trainerLines: string[] = beforeStart
    ? ['Старт завтра: верх тела. Жим 55 кг, 3 подхода по 6 раз — вкатываемся.', 'Сегодня: еда, вода, сон 8 часов. Креатин 5 г.']
    : active
      ? ['Тренировка не закончена. Возвращайся и добивай.']
      : !target.slot.startsWith('rest') && isDone(target.date)
        ? ['Сегодня отработал. Теперь белок и сон.']
        : !target.slot.startsWith('rest')
          ? [lightWhy ?? (comeback ? `Перерыв ${comeback} дн. Сегодня веса чуть ниже, чтобы втянуться.` : null), newCycle ? `Цикл ${target.cycle}. База жима ${fmtKg(base)} кг, цель цикла ${fmtKg(cycleGoal(base))}. Веса пересчитаны.` : `${DAYS[target.slot as DayId].title}. ${target.isDeload ? 'Разгрузка — вдвое меньше подходов, вес тот же.' : 'Без отговорок.'}`, sel.date === target.date ? plan?.laggard : null, missed.length ? `Пропущено на этой неделе: ${missed.length}. Компенсируем.` : 'Неделя идёт по плану.'].filter((x): x is string => !!x)
          : [target.slot === 'restPadel' ? 'Отдых или падел. Мобильность 15 минут — обязательно.' : 'День восстановления. 15 минут мобильности, белок 150+ г.']

  return (
    <div className="rise">
      <div className="safe-top px-5 pb-2">
        <div className="pt-3 eyebrow text-mute">
          {WEEKDAY_FULL[new Date().getDay()]}, {humanDate(today)}
        </div>
        {sync.state === 'error' && (
          <button onClick={() => nav('/more')} className="press mt-0.5 flex items-center gap-1.5 text-[13px] text-rose">
            <span className="h-1.5 w-1.5 rounded-full bg-rose" /> Облако не синхронизируется ›
          </button>
        )}
        <div className="flex items-end justify-between">
          <h1 className="text-[34px] font-bold leading-tight tracking-tight">{beforeStart ? 'Завтра старт' : 'Сегодня'}</h1>
          {!beforeStart && (
            <Pill tone={target.isDeload ? 'sky' : 'lime'}>
              Неделя {target.week} · {PHASE_NAME[weekPhase(target.week, target.cycle)]}
            </Pill>
          )}
        </div>
      </div>

      <div className="space-y-4 px-5">
        {/* полоска недели */}
        <div className="flex justify-between gap-1.5">
          {dates.map((iso) => {
            const d = dayInfo(iso)
            const rest = d.slot.startsWith('rest')
            const isToday = iso === today
            const ok = isDone(iso)
            const miss = !rest && !ok && iso < today
            const picked = iso === sel.date
            return (
              <button
                key={iso}
                onClick={() => setSelIso(iso)}
                className={cx('press flex flex-1 flex-col items-center gap-1 rounded-full py-2.5 transition', picked ? 'bg-white text-black' : 'bg-card')}
              >
                <span className={cx('text-[11px] font-semibold uppercase', picked ? 'text-black/55' : isToday ? 'text-lime' : 'text-mute')}>{weekdayShort(iso)}</span>
                <span className={cx('text-[17px] font-semibold tabular', !picked && isToday && 'text-lime')}>{Number(iso.slice(8))}</span>
                <span className={cx('h-1.5 w-1.5 rounded-full', ok ? 'bg-lime' : miss ? 'bg-rose' : rest ? 'bg-transparent' : picked ? 'bg-black/25' : 'bg-white/20')} />
              </button>
            )
          })}
        </div>

        <TrainerSays lines={trainerLines} />

        {active && (
          <Card className="glow border border-lime/30" onClick={() => nav(`/workout/${active.id}`)}>
            <div className="flex items-center justify-between">
              <div>
                <Pill tone="lime">
                  <span className="h-2 w-2 animate-pulse rounded-full bg-lime" /> Идёт
                </Pill>
                <div className="mt-2 text-[22px] font-bold">{DAYS[active.dayId].title}</div>
              </div>
              <div className="flex h-14 w-14 items-center justify-center rounded-full bg-lime text-black">
                <Icon name="play" />
              </div>
            </div>
          </Card>
        )}

        {/* основная карточка дня */}
        {isTraining && plan && !active && (
          <div className="overflow-hidden rounded-[28px] bg-card">
            <div className="relative -mb-2 h-[200px]">
              {heroEx && <img src={exImg(heroEx, 1)} alt="" className="absolute inset-0 h-full w-full object-cover brightness-90 saturate-[0.7]" />}
              <div className="absolute inset-0 bg-gradient-to-b from-transparent via-transparent to-card" />
            </div>
            <div className="relative px-5 pb-5">
            <div className="eyebrow text-lime">
              {beforeStart ? `Вс, ${humanDate(START_DATE)}` : !isSelToday ? `${WEEKDAY_FULL[new Date(sel.date + 'T12:00').getDay()]}, ${humanDate(sel.date)}${plan.light ? ' · разгрузка' : ''}` : plan.light ? 'Лёгкая тренировка' : 'Тренировка дня'}
            </div>
            <div className="mt-1 text-[30px] font-bold leading-[1.05]">{plan.title}</div>
            <div className="mt-1.5 text-[15px] text-mute">
              {plan.subtitle} · {plan.items.reduce((a, i) => a + i.sets, 0)} подх. · {plan.short ? `≈ ${estimateMin(plan.items)} мин` : '60–75 мин'}
            </div>

            {canShort && !isFuture && (
              <div className="mt-4 flex rounded-[10px] bg-[#767680]/25 p-0.5">
                {[false, true].map((v) => (
                  <button key={String(v)} onClick={() => setShort(v)} className={cx('press h-8 flex-1 rounded-[8px] text-[14px] font-semibold', short === v ? 'bg-[#636366] text-white' : 'text-mute')}>
                    {v ? 'Мало времени' : 'Полная'}
                  </button>
                ))}
              </div>
            )}
            {/* главное действие — сразу под заголовком, без прокрутки */}
            {todayDone ? (
              <div className="mt-4 flex items-center justify-center gap-2 rounded-full bg-lime/15 py-4 font-semibold text-lime">
                <Icon name="check" /> Сделано
              </div>
            ) : isFuture && canPull ? (
              <>
                <Button kind="soft" className="mt-4 w-full" onClick={pullToToday}>
                  <Icon name="swap" size={18} /> Сделать сегодня
                </Button>
                <div className="mt-2 text-center text-[13px] leading-snug text-mute">
                  {todaySlot.startsWith('rest') ? `Поменяю местами: отдых переедет на ${selDayName}` : `Поменяю местами: «${DAYS[todaySlot as DayId].title}» переедет на ${selDayName}`}
                </div>
              </>
            ) : isFuture ? (
              <div className="mt-4 rounded-full bg-white/[0.05] py-4 text-center text-[15px] text-mute">Запланировано на {humanDate(sel.date)}</div>
            ) : (
              <Button className="glow mt-4 w-full" onClick={() => start(sel.date, sel.slot as DayId, plan.short)}>
                <Icon name="play" size={18} /> {beforeStart ? 'Начать сейчас' : plan.short ? 'Начать короткую' : isSelToday ? 'Начать тренировку' : 'Сделать сегодня'}
              </Button>
            )}
            {canSwap && (
              <button onClick={swapDays} className="press mt-2 flex w-full items-center justify-center gap-1.5 py-1.5 text-[14px] text-mute">
                <Icon name="swap" size={15} className="shrink-0" />
                <span className="truncate">{tomorrowSlot.startsWith('rest') ? 'Перенести на завтра' : `Поменять с завтра · ${DAYS[tomorrowSlot as DayId].title}`}</span>
              </button>
            )}

            <div className="mt-4">
              {plan.items.map((it, i) => (
                <button
                  key={it.exercise.id}
                  onClick={() => setExOpen(it.exercise.id)}
                  className={cx('press flex w-full items-center gap-3 py-2.5 text-left', i > 0 && 'border-t border-white/[0.06]')}
                >
                  <ExerciseThumb id={it.exercise.id} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[15px] font-semibold">{it.exercise.short ?? it.exercise.name}</div>
                    <div className="text-[13px] leading-snug text-mute">
                      {setsText(it)}
                      {it.superset && <span className="text-sky"> · суперсет</span>}
                      {sel.date === today && tired && tiredMain(it.exercise.id, tired) && <span className="text-ember"> · {MUSCLE_NAME[tiredMain(it.exercise.id, tired)!]} — вчера</span>}
                    </div>
                  </div>
                  <div className="shrink-0 text-right text-[15px] font-bold tabular">{weightText(it)}</div>
                </button>
              ))}
            </div>

            <details className="mt-3 text-[14px] text-mute">
              <summary className="cursor-pointer list-none text-center">Разминка 8 минут ▾</summary>
              <ul className="mt-2 space-y-1">
                {WARMUP[plan.dayId.startsWith('upper') ? 'upper' : 'lower'].map((w) => (
                  <li key={w}>• {w}</li>
                ))}
              </ul>
            </details>
            <details className="mt-2 text-[14px] text-mute">
              <summary className="cursor-pointer list-none text-center">Заминка 5 минут ▾</summary>
              <ul className="mt-2 space-y-1">
                {COOLDOWN.map((w) => (
                  <li key={w}>• {w}</li>
                ))}
              </ul>
            </details>
            </div>
          </div>
        )}

        {!isTraining && !beforeStart && (
          <Card>
            <div className="flex items-center gap-2 eyebrow text-sky">
              <Icon name="leaf" size={16} /> {!isSelToday && `${weekdayShort(sel.date)}, ${humanDate(sel.date)} · `}{sel.slot === 'restPadel' ? 'Отдых / падел' : 'Отдых'}
            </div>
            <div className="mt-1 text-[22px] font-bold">Мобильность и осанка</div>
            <div className="text-[14px] text-mute">15–20 минут дома</div>
            {canPull && !todaySlot.startsWith('rest') && (
              <Button kind="soft" className="mt-3 w-full text-[15px]" onClick={pullToToday}>
                <Icon name="swap" size={17} /> Перенести сюда сегодняшнюю
              </Button>
            )}
            <MobilityList />
          </Card>
        )}

        {missed.length > 0 && !active && (
          <Card>
            <div className="eyebrow text-ember">Пропущено</div>
            <div className="mt-2 space-y-2">
              {missed.map((iso) => {
                const d = dayInfo(iso)
                return (
                  <div key={iso} className="flex items-center justify-between">
                    <div>
                      <div className="font-semibold">{DAYS[d.slot as DayId].title}</div>
                      <div className="text-[13px] text-mute">
                        {weekdayShort(iso)}, {humanDate(iso)}
                      </div>
                    </div>
                    <Button kind="soft" className="h-11 text-[15px]" onClick={() => start(iso, d.slot as DayId)}>
                      Сделать сегодня
                    </Button>
                  </div>
                )
              })}
            </div>
            {shift && (
              <div className="mt-4 border-t border-line pt-3">
                <div className="text-[14px] text-mute">Или сдвинуть неделю, чтобы ничего не потерять:</div>
                <div className="mt-2 space-y-1 text-[14px]">
                  {Object.entries(shift.assign)
                    .filter(([d]) => d >= today)
                    .sort()
                    .map(([d, sl]) => (
                      <div key={d} className="flex justify-between">
                        <span className="text-mute">{weekdayShort(d)}, {humanDate(d)}</span>
                        <span className={sl.startsWith('rest') ? 'text-mute' : 'font-semibold'}>{sl.startsWith('rest') ? 'отдых' : DAYS[sl as DayId].title}</span>
                      </div>
                    ))}
                </div>
                {shift.dropped.length > 0 && (
                  <div className="mt-2 text-[13px] text-ember">Не влезает в неделю: {shift.dropped.map((x) => DAYS[x as DayId].title).join(', ')}.</div>
                )}
                <Button className="mt-3 w-full" onClick={() => applyShift(shift.assign)}>
                  Сдвинуть неделю
                </Button>
              </div>
            )}
          </Card>
        )}
        {shifted && !missed.length && (
          <button onClick={() => resetShift(dates)} className="press w-full py-1 text-center text-[13px] text-mute">
            Неделя сдвинута · вернуть как было
          </button>
        )}

        <Card onClick={() => setFoodOpen(true)}>
          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-1.5 text-[13px] text-mute">
                <Icon name="leaf" size={16} /> Питание на день
              </div>
              <div className="mt-1 text-[19px] font-bold">{NUTRITION.kcal}</div>
              <div className="text-[13px] text-mute">белок {NUTRITION.protein} · меню и замены</div>
            </div>
            <span className="text-[24px] text-mute">›</span>
          </div>
        </Card>

        <div className="grid grid-cols-2 gap-3">
          <Card onClick={() => setBodyOpen(true)}>
            <div className="flex items-center gap-1.5 text-[13px] text-mute">
              <Icon name="scale" size={16} /> Вес тела
            </div>
            <div className="mt-2 text-[28px] font-bold tabular">
              {lastBody?.weightKg ? fmtKg(lastBody.weightKg) : '—'}
              <span className="ml-1 text-[15px] font-medium text-mute">кг</span>
            </div>
            <div className="text-[12px] text-lime">+ записать</div>
          </Card>
          <Card onClick={() => nav('/progress')}>
            <div className="flex items-center gap-1.5 text-[13px] text-mute">
              <Icon name="bolt" size={16} /> Жим 1ПМ
            </div>
            <div className="mt-2 text-[28px] font-bold tabular">
              {fmtKg(Math.round(bench * 2) / 2)}
              <span className="ml-1 text-[15px] font-medium text-mute">/ {BENCH_GOAL}</span>
            </div>
            <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-line">
              <div className="h-full rounded-full bg-lime" style={{ width: `${Math.min(100, (bench / BENCH_GOAL) * 100)}%` }} />
            </div>
          </Card>
        </div>

        {!beforeStart && (
          <div className="text-center text-[13px] text-mute">
            На этой неделе: {doneThisWeek} из 5 тренировок
          </div>
        )}
      </div>
      <NutritionSheet open={foodOpen} onClose={() => setFoodOpen(false)} />
      <BodySheet open={bodyOpen} onClose={() => setBodyOpen(false)} />
      <ExerciseSheet id={exOpen} onClose={() => setExOpen(null)} />
    </div>
  )
}

function MobilityList() {
  const key = `mob-${isoDate()}`
  const [done, setDone] = useState<number[]>(() => JSON.parse(localStorage.getItem(key) ?? '[]'))
  const toggle = (i: number) => {
    const next = done.includes(i) ? done.filter((x) => x !== i) : [...done, i]
    setDone(next)
    localStorage.setItem(key, JSON.stringify(next))
  }
  return (
    <div className="mt-3 space-y-1.5">
      {MOBILITY.map((m, i) => (
        <button key={m} onClick={() => toggle(i)} className="press flex w-full items-center gap-3 rounded-2xl bg-card2 px-3.5 py-3 text-left">
          <span className={cx('flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2', done.includes(i) ? 'border-sky bg-sky text-black' : 'border-line')}>
            {done.includes(i) && <Icon name="check" size={14} />}
          </span>
          <span className={cx('text-[15px]', done.includes(i) && 'text-mute line-through')}>{m}</span>
        </button>
      ))}
    </div>
  )
}
