import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { DAYS, EXERCISES } from '../data/program'
import { deleteWorkout } from '../actions'
import { db } from '../db'
import { humanDate } from '../engine/calendar'
import { e1rm, fmtKg } from '../engine/coach'
import { Button, Card, Icon, Pill, TrainerSays, cx } from '../ui/kit'

export function Summary() {
  const { id: idStr } = useParams()
  const id = Number(idStr)
  const nav = useNavigate()
  const [confirmDel, setConfirmDel] = useState(false)
  const w = useLiveQuery(() => db.workouts.get(id), [id])
  const sets = useLiveQuery(() => db.sets.where('workoutId').equals(id).toArray(), [id]) ?? []
  const events = useLiveQuery(() => db.events.where('workoutId').equals(id).toArray(), [id]) ?? []
  if (!w) return <div className="p-8 text-center text-mute">Загрузка…</div>

  const mins = w.finishedAt ? Math.round((w.finishedAt - w.startedAt) / 60000) : 0
  const tonnage = sets.reduce((a, s) => a + s.weight * s.reps, 0)
  const benchSets = sets.filter((s) => s.exerciseId === 'bench')
  const benchE = benchSets.length ? Math.max(...benchSets.map((s) => e1rm(s.weight, s.reps))) : null

  return (
    <div className="rise safe-top px-5 pb-10">
      <div className="pt-6 text-center">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-lime text-black">
          <Icon name="check" size={32} />
        </div>
        <div className="mt-3 text-[13px] font-semibold uppercase tracking-wider text-mute">
          {humanDate(w.date)} · неделя {w.week}
        </div>
        <h1 className="text-[30px] font-bold">{DAYS[w.dayId].title} — готово</h1>
      </div>

      <div className="mt-5 grid grid-cols-3 gap-2">
        {[
          ['Время', `${mins} мин`],
          ['Подходы', String(sets.length)],
          ['Тоннаж', `${(tonnage / 1000).toFixed(1).replace('.', ',')} т`],
        ].map(([k, v]) => (
          <Card key={k} className="text-center">
            <div className="text-[12px] text-mute">{k}</div>
            <div className="mt-1 text-[22px] font-bold tabular">{v}</div>
          </Card>
        ))}
      </div>

      {benchE && (
        <Card className="mt-3 flex items-center justify-between">
          <span className="text-mute">Жим, оценка 1ПМ</span>
          <span className="text-[22px] font-bold tabular text-lime">{fmtKg(Math.round(benchE * 2) / 2)} кг</span>
        </Card>
      )}

      <div className="mt-5">{w.verdict && <TrainerSays lines={w.verdict} />}</div>

      {events.length > 0 && (
        <div className="mt-5">
          <h2 className="mb-2 px-1 text-[13px] font-semibold uppercase tracking-wider text-mute">В следующий раз</h2>
          <div className="space-y-1.5">
            {events.map((e) => (
              <Card key={e.id} className="py-3">
                <div className="flex items-center justify-between gap-3">
                  <span className="min-w-0 truncate font-medium">{EXERCISES[e.exerciseId]?.short ?? EXERCISES[e.exerciseId]?.name}</span>
                  <span className="flex shrink-0 items-center gap-2 tabular">
                    {e.newKg !== null && e.newKg !== e.oldKg ? (
                      <>
                        <span className="text-mute line-through">{fmtKg(e.oldKg)}</span>
                        <span className={cx('font-bold', e.action === 'decrease' ? 'text-ember' : 'text-lime')}>{fmtKg(e.newKg)} кг</span>
                      </>
                    ) : (
                      <Pill>{fmtKg(e.newKg ?? e.oldKg)} кг</Pill>
                    )}
                  </span>
                </div>
                <div className="mt-1 text-[13px] text-mute">{e.reason}</div>
              </Card>
            ))}
          </div>
        </div>
      )}

      <Button className="mt-6 w-full" onClick={() => nav('/', { replace: true })}>
        Готово
      </Button>
      {!confirmDel ? (
        <button onClick={() => setConfirmDel(true)} className="press mt-4 w-full py-2 text-center text-[15px] font-semibold text-rose">
          Удалить тренировку
        </button>
      ) : (
        <Card className="mt-4">
          <div className="text-[15px]">Удалить эту тренировку и все её подходы? Веса следующих тренировок пересчитаются, как будто её не было.</div>
          <div className="mt-3 flex gap-2">
            <Button kind="soft" className="flex-1" onClick={() => setConfirmDel(false)}>
              Отмена
            </Button>
            <Button
              className="flex-1 !bg-rose !text-white"
              onClick={async () => {
                await deleteWorkout(id)
                nav('/plan', { replace: true })
              }}
            >
              Удалить
            </Button>
          </div>
        </Card>
      )}
    </div>
  )
}
