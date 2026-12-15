import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { DAYS, EXERCISES } from '../data/program'
import { deleteWorkout } from '../actions'
import { db } from '../db'
import { humanDate } from '../engine/calendar'
import { e1rm, fmtKg } from '../engine/coach'
import type { SetLog } from '../engine/types'
import { HOWTO, exImg } from '../data/howto'
import { Button, Card, Icon, TrainerSays, cx } from '../ui/kit'

export function Summary() {
  const { id: idStr } = useParams()
  const id = Number(idStr)
  const nav = useNavigate()
  const [confirmDel, setConfirmDel] = useState(false)
  const w = useLiveQuery(() => db.workouts.get(id), [id])
  const sets = useLiveQuery(() => db.sets.where('workoutId').equals(id).toArray(), [id]) ?? []
  const events = useLiveQuery(() => db.events.where('workoutId').equals(id).toArray(), [id]) ?? []
  // «было и стало»: по каждому упражнению — прошлый раз против сегодня
  const compare = useLiveQuery(async () => {
    const cur = await db.workouts.get(id)
    if (!cur) return []
    const mine = (await db.sets.where('workoutId').equals(id).sortBy('at')) as SetLog[]
    const exIds = [...new Set(mine.map((x) => x.exerciseId))]
    const earlier = new Set((await db.workouts.where('status').equals('done').toArray()).filter((x) => x.startedAt < cur.startedAt).map((x) => x.id))
    return Promise.all(
      exIds.map(async (ex) => {
        const now = mine.filter((x) => x.exerciseId === ex)
        const all = (await db.sets.where('exerciseId').equals(ex).toArray()).filter((x) => earlier.has(x.workoutId))
        if (!all.length) return { ex, now, before: [] as SetLog[] }
        const lastW = all.reduce((a, b) => (b.at > a.at ? b : a)).workoutId
        return { ex, now, before: all.filter((x) => x.workoutId === lastW).sort((a, b) => a.at - b.at) }
      }),
    )
  }, [id])
  if (!w) return <div className="p-8 text-center text-mute">Загрузка…</div>

  const mins = w.finishedAt ? Math.round((w.finishedAt - w.startedAt) / 60000) : 0
  const tonnage = sets.reduce((a, s) => a + s.weight * s.reps, 0)
  const benchSets = sets.filter((s) => s.exerciseId === 'bench')
  const benchE = benchSets.length ? Math.max(...benchSets.map((s) => e1rm(s.weight, s.reps))) : null

  const firstEx = DAYS[w.dayId].items.map((p) => p.exerciseId).find((x) => HOWTO[x])
  const evBy = new Map(events.map((e) => [e.exerciseId, e]))
  const rows = (compare ?? []).map((c) => ({ ...c, ev: evBy.get(c.ex) }))
  // упражнения без подходов, но с решением (на всякий случай) — в конец
  for (const e of events) if (!rows.some((r) => r.ex === e.exerciseId)) rows.push({ ex: e.exerciseId, now: [], before: [], ev: e })

  return (
    <div className="rise pb-10">
      <div className="relative h-[280px] overflow-hidden">
        {firstEx && <img src={exImg(firstEx, 1)} alt="" className="absolute inset-0 h-full w-full object-cover brightness-90 saturate-[0.7]" />}
        <div className="photo-fade absolute inset-0" />
        <div className="absolute inset-x-0 bottom-0 px-5 pb-2">
          <div className="flex h-9 w-9 items-center justify-center rounded-full bg-lime text-black">
            <Icon name="check" size={20} />
          </div>
          <div className="mt-3 eyebrow text-lime">
            {humanDate(w.date)} · неделя {w.week}
          </div>
          <h1 className="mt-1 text-[30px] font-bold leading-[1.08]">{DAYS[w.dayId].title}</h1>
        </div>
      </div>

      <div className="space-y-3 px-3 pt-3">
        <div className="flex rounded-[22px] bg-card py-3">
          {[
            ['Время', `${mins} мин`],
            ['Подходы', String(sets.length)],
            ['Тоннаж', `${(tonnage / 1000).toFixed(1).replace('.', ',')} т`],
            ...(benchE ? [['Жим 1ПМ', `${fmtKg(Math.round(benchE * 2) / 2)} кг`]] : []),
          ].map(([k, v], i) => (
            <div key={k} className={cx('flex-1 text-center', i > 0 && 'border-l border-white/[0.07]')}>
              <div className="text-[12px] text-mute">{k}</div>
              <div className={cx('mt-0.5 text-[19px] font-semibold tabular', k === 'Жим 1ПМ' && 'text-lime')}>{v}</div>
            </div>
          ))}
        </div>

        {w.verdict && <TrainerSays lines={w.verdict} />}

        {rows.length > 0 && (
          <div>
            <h2 className="mb-2 mt-4 px-2 eyebrow text-mute">Упражнения</h2>
            <div className="overflow-hidden rounded-[22px] bg-card">
              {rows.map((c, i) => {
                const d = diffText(c.before, c.now)
                const e = c.ev
                const changed = e && e.newKg !== null && e.newKg !== e.oldKg
                return (
                  <div key={c.ex} className={cx('px-4 py-3', i > 0 && 'border-t border-white/[0.06]')}>
                    <div className="flex items-center justify-between gap-3">
                      <span className="min-w-0 truncate text-[16px] font-medium">{EXERCISES[c.ex]?.short ?? EXERCISES[c.ex]?.name}</span>
                      {d && <span className={cx('shrink-0 text-[14px] font-semibold tabular', d.tone)}>{d.text}</span>}
                    </div>
                    {c.now.length > 0 && (
                      <div className="mt-0.5 text-[13px] tabular text-mute">
                        {c.before.length ? <>{setsLine(c.before)} → <span className="text-ink">{setsLine(c.now)}</span></> : <>первый раз: <span className="text-ink">{setsLine(c.now)}</span></>}
                      </div>
                    )}
                    {e && (
                      <div className="mt-2 flex items-start gap-2.5 rounded-2xl bg-white/[0.04] px-3 py-2">
                        <span className="shrink-0 text-[13px] tabular">
                          {changed ? (
                            <>
                              <span className="text-mute line-through">{fmtKg(e.oldKg)}</span> <span className={cx('font-semibold', e.action === 'decrease' ? 'text-ember' : 'text-lime')}>{fmtKg(e.newKg)} кг</span>
                            </>
                          ) : (
                            <span className="font-semibold">{fmtKg(e.newKg ?? e.oldKg)} кг</span>
                          )}
                        </span>
                        <span className="min-w-0 text-[13px] leading-snug text-mute">{e.reason}</span>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
            <div className="mt-1.5 px-2 text-[12px] text-mute">В плашке — вес на следующую тренировку и почему.</div>
          </div>
        )}

      <Button className="mt-5 w-full" onClick={() => nav('/', { replace: true })}>
        Готово
      </Button>
      {!confirmDel ? (
        <button onClick={() => setConfirmDel(true)} className="press mt-2 w-full py-2 text-center text-[15px] font-medium text-rose">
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
    </div>
  )
}

/** «40 × 8, 8, 7» или «40×8, 42,5×6», если вес менялся */
function setsLine(sets: SetLog[]): string {
  if (!sets.length) return '—'
  const same = sets.every((x) => x.weight === sets[0].weight)
  if (same) return `${sets[0].weight ? `${fmtKg(sets[0].weight)} кг` : 'свой вес'} × ${sets.map((x) => x.reps).join(', ')}`
  return sets.map((x) => `${fmtKg(x.weight)}×${x.reps}`).join(', ')
}

/** Главное изменение: вес рабочего подхода, иначе сумма повторов. */
function diffText(before: SetLog[], now: SetLog[]): { text: string; tone: string } | null {
  if (!before.length || !now.length) return null
  const top = (xs: SetLog[]) => Math.max(...xs.map((x) => x.weight))
  const dw = Math.round((top(now) - top(before)) * 100) / 100
  if (dw !== 0) return { text: `${dw > 0 ? '+' : '−'}${fmtKg(Math.abs(dw))} кг`, tone: dw > 0 ? 'text-lime' : 'text-ember' }
  // сравниваем одинаковое число подходов, чтобы пропущенный подход не выглядел как откат
  const n0 = Math.min(before.length, now.length)
  const reps = (xs: SetLog[]) => xs.slice(0, n0).reduce((a, x) => a + x.reps, 0)
  const dr = reps(now) - reps(before)
  if (dr === 0) return { text: 'так же', tone: 'text-mute' }
  const n = Math.abs(dr)
  const word = n % 10 === 1 && n % 100 !== 11 ? 'повтор' : [2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100) ? 'повтора' : 'повторов'
  return { text: `${dr > 0 ? '+' : '−'}${n} ${word}`, tone: dr > 0 ? 'text-lime' : 'text-ember' }
}
