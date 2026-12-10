import { deleteWorkout } from '../actions'
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { BENCH_START, CYCLE_WEEKS, DAYS, PHASE_NAME, cycleGoal, weekPhase, type DayId } from '../data/program'
import { dayInfo, humanDate, isoDate, shortDate, weekDates, weekdayShort } from '../engine/calendar'
import { fmtKg, planWorkout } from '../engine/coach'
import { ExerciseSheet, ExerciseThumb } from '../ui/ExerciseSheet'
import { plural, setsText, weightText } from '../ui/format'
import { useCycleBase, useStates, useWorkouts } from '../ui/hooks'
import { Button, Header, Pill, Sheet, cx } from '../ui/kit'
import { useStart } from '../ui/useStart'

const PHASE_TONE = { runin: 'text-mute', accum: 'text-lime', peak: 'text-ember', deload: 'text-sky' } as const

export function Plan() {
  const today = isoDate()
  const info = dayInfo(today)
  const cycle = Math.max(1, info.cycle)
  const curWeek = info.started ? info.week : 1
  const workouts = useWorkouts()
  const states = useStates()
  const nav = useNavigate()
  const [open, setOpen] = useState<string | null>(null)
  const start = useStart()
  const base = useCycleBase(cycle)
  const [exOpen, setExOpen] = useState<string | null>(null)
  const [confirmDel, setConfirmDel] = useState(false)

  const doneMap = useMemo(() => {
    const m = new Map<string, number>()
    for (const w of workouts) if (w.status === 'done' && w.id) m.set(`${w.cycle}-${w.week}-${w.dayId}`, w.id)
    return m
  }, [workouts])

  const sel = open ? dayInfo(open) : null
  const selPlan = sel && !sel.slot.startsWith('rest') ? planWorkout(sel.slot as DayId, { ...sel, benchBase: base }, states) : null
  const selDoneId = sel ? doneMap.get(`${sel.cycle || 1}-${sel.week || 1}-${sel.slot}`) : undefined

  return (
    <div className="rise">
      <Header sub={`Цикл ${cycle} · цель жима ${fmtKg(cycleGoal(base))} кг`} title="План" />
      <div className="space-y-3 px-5">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-mute">
          <span>Нажми на день, чтобы увидеть упражнения</span>
          <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-ok" /> сделано</span>
          <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-rose" /> пропущено</span>
        </div>
        {Array.from({ length: CYCLE_WEEKS }, (_, i) => i + 1).map((week) => {
          const dates = weekDates(week, cycle)
          const phase = weekPhase(week, cycle)
          const row = cycle === 1 ? BENCH_START[week] : undefined
          const held = row && week >= curWeek && (states.bench?.weight ?? 0) > 0 && states.bench!.weight! < row.kg ? states.bench!.weight! : null
          const benchKg = row ? (held ? `${fmtKg(held)} кг` : `${fmtKg(row.kg)} кг`) : phase === 'deload' ? 'тот же вес' : 'по прогрессу'
          const benchSets = row ? `${row.sets} ${plural(row.sets, 'подход', 'подхода', 'подходов')} по ${row.repsMin === row.repsMax ? row.repsMin : `${row.repsMin}–${row.repsMax}`}` : phase === 'deload' ? '2 подхода' : '4 подхода по 5–7'
          const isCur = week === curWeek
          const past = info.started && week < curWeek
          const doneN = dates.filter((d) => doneMap.has(`${cycle}-${week}-${dayInfo(d).slot}`)).length
          return (
            <div key={week} className={cx('rounded-3xl p-4', isCur ? 'bg-card ring-1 ring-lime/40' : 'bg-card', past && 'opacity-60')}>
              <div className="flex items-start justify-between">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-[19px] font-bold">Неделя {week}</span>
                    {isCur && <Pill tone="lime">сейчас</Pill>}
                  </div>
                  <div className={cx('text-[13px] font-semibold', PHASE_TONE[phase])}>{week === 12 ? 'Разгрузка + тест жима' : PHASE_NAME[phase]}</div>
                </div>
                <div className="text-right">
                  <div className="text-[12px] text-mute">Жим лёжа</div>
                  <div className="text-[17px] font-bold tabular">{week === 12 ? 'тест на максимум' : benchKg}</div>
                  {week !== 12 && <div className="text-[12px] text-mute">{benchSets}</div>}
                </div>
              </div>
              <div className="mt-3 flex gap-1.5">
                {dates.map((d) => {
                  const di = dayInfo(d)
                  const rest = di.slot.startsWith('rest')
                  const done = doneMap.has(`${cycle}-${week}-${di.slot}`)
                  const isToday = d === today
                  const miss = !rest && !done && d < today && info.started
                  return (
                    <button
                      key={d}
                      onClick={() => setOpen(d)}
                      className={cx(
                        'press flex flex-1 flex-col items-center rounded-xl py-2',
                        done ? 'bg-ok text-black' : rest ? 'bg-transparent' : miss ? 'bg-rose text-white' : 'bg-card2',
                        isToday && 'ring-2 ring-ink',
                      )}
                    >
                      <span className={cx('text-[10px] font-semibold uppercase', done ? 'text-black/60' : miss ? 'text-white/80' : 'text-mute')}>{weekdayShort(d)}</span>
                      <span className={cx('mt-0.5 text-[12px] font-semibold', rest ? 'text-mute/60' : done || miss ? '' : 'text-ink')}>{rest ? 'отдых' : done ? '✓' : DAYS[di.slot as DayId].short}</span>
                    </button>
                  )
                })}
              </div>
              <div className="mt-2 flex justify-between text-[12px] text-mute">
                <span>
                  {shortDate(dates[0])} – {shortDate(dates[6])}
                </span>
                <span className="tabular">{doneN}/5</span>
              </div>
            </div>
          )
        })}
      </div>

      <Sheet open={open !== null} onClose={() => (setOpen(null), setConfirmDel(false))} title={selPlan ? selPlan.title : 'Отдых'}>
        {sel && (
          <div className="pb-4">
            <div className="mb-3 text-[14px] text-mute">
              {selPlan && `${selPlan.subtitle} · `}{weekdayShort(sel.date)}, {humanDate(sel.date)} · неделя {sel.week || 1}
              {sel.isDeload && ' · разгрузка'}
            </div>
            {selPlan ? (
              <>
                <div className="space-y-1.5">
                  {selPlan.items.map((it) => (
                    <button key={it.exercise.id} onClick={() => setExOpen(it.exercise.id)} className="press flex w-full items-center gap-3 rounded-2xl bg-card2 p-2 pr-3.5 text-left">
                      <ExerciseThumb id={it.exercise.id} />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[15px] font-semibold">{it.exercise.short ?? it.exercise.name}</div>
                        <div className="text-[13px] leading-snug text-mute">{setsText(it)}{it.superset && <span className="text-sky"> · суперсет</span>}</div>
                      </div>
                      <div className="shrink-0 text-[15px] font-bold tabular">{weightText(it)}</div>
                    </button>
                  ))}
                </div>
                <div className="mt-4">
                  {selDoneId ? (
                    <>
                      <Button kind="soft" className="w-full" onClick={() => nav(`/summary/${selDoneId}`)}>
                        Открыть разбор
                      </Button>
                      {!confirmDel ? (
                        <button onClick={() => setConfirmDel(true)} className="press mt-3 w-full py-2 text-center text-[15px] font-semibold text-rose">
                          Удалить тренировку
                        </button>
                      ) : (
                        <div className="mt-3 rounded-2xl bg-card2 p-3">
                          <div className="text-[14px]">Удалить тренировку и её подходы? Веса пересчитаются, как будто её не было.</div>
                          <div className="mt-3 flex gap-2">
                            <Button kind="soft" className="flex-1" onClick={() => setConfirmDel(false)}>
                              Отмена
                            </Button>
                            <Button
                              className="flex-1 !bg-rose !text-white"
                              onClick={async () => {
                                await deleteWorkout(selDoneId)
                                setConfirmDel(false)
                                setOpen(null)
                              }}
                            >
                              Удалить
                            </Button>
                          </div>
                        </div>
                      )}
                    </>
                  ) : (
                    <Button
                      className="w-full"
                      onClick={() => {
                        start(sel.date, sel.slot as DayId)
                        setOpen(null)
                      }}
                    >
                      Провести сегодня
                    </Button>
                  )}
                </div>
              </>
            ) : (
              <p className="text-[15px] text-mute">Мобильность 15–20 минут или падел. Не играй накануне Низа A.</p>
            )}
          </div>
        )}
      </Sheet>
      <ExerciseSheet id={exOpen} onClose={() => setExOpen(null)} />
    </div>
  )
}
