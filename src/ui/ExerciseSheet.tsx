import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useMemo, useState } from 'react'
import { Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { HOWTO, exImg } from '../data/howto'
import { EXERCISES, TECHNIQUE } from '../data/program'
import { db } from '../db'
import { shortDate } from '../engine/calendar'
import { e1rm, fmtKg } from '../engine/coach'
import { Icon, Sheet, cx } from './kit'

/** Две фазы упражнения, сменяют друг друга — получается «анимация» движения. */
export function ExercisePhotos({ id, className, fill, dots = true }: { id: string; className?: string; fill?: boolean; dots?: boolean }) {
  const [phase, setPhase] = useState<0 | 1>(0)
  useEffect(() => {
    const t = setInterval(() => setPhase((p) => (p ? 0 : 1)), 1300)
    return () => clearInterval(t)
  }, [])
  if (!HOWTO[id]) return null
  return (
    <div className={cx('relative overflow-hidden rounded-3xl bg-white', className)}>
      <img src={exImg(id, 0)} alt="" className={cx('block w-full object-cover', fill ? 'absolute inset-0 h-full' : 'aspect-[4/3]')} />
      <img src={exImg(id, 1)} alt="" className={cx('absolute inset-0 h-full w-full object-cover transition-opacity duration-500', phase ? 'opacity-100' : 'opacity-0')} />
      {dots && <div className="absolute bottom-2.5 left-1/2 flex -translate-x-1/2 gap-1.5 rounded-full bg-black/50 px-2.5 py-1.5 backdrop-blur">
        <span className={cx('h-1.5 w-4 rounded-full transition', phase === 0 ? 'bg-lime' : 'bg-white/40')} />
        <span className={cx('h-1.5 w-4 rounded-full transition', phase === 1 ? 'bg-lime' : 'bg-white/40')} />
      </div>}
    </div>
  )
}

export function ExerciseThumb({ id, size = 44 }: { id: string; size?: number }) {
  if (!HOWTO[id]) return null
  return <img src={exImg(id, 1)} alt="" style={{ width: size, height: size }} className="shrink-0 rounded-xl bg-white object-cover" loading="lazy" />
}

type Tab = 'how' | 'history'

export function ExerciseSheet({ id, onClose, swapName, tip }: { id: string | null; onClose: () => void; swapName?: string; tip?: string | null }) {
  const [tab, setTab] = useState<Tab>('how')
  useEffect(() => {
    setTab('how')
  }, [id])
  const ex = id ? EXERCISES[id] : null
  const h = id ? HOWTO[id] : null
  const tech = id ? TECHNIQUE.find((t) => t.id === id) : undefined

  return (
    <Sheet open={!!id} onClose={onClose} title={swapName ?? ex?.name}>
      {id && ex && (
        <div className="space-y-4">
          {swapName && <div className="-mt-3 text-[13px] text-mute">замена для: {ex.name}. Картинки и советы — для исходного упражнения.</div>}
          <div className="flex rounded-full bg-white/[0.06] p-1">
            {(['how', 'history'] as Tab[]).map((t) => (
              <button key={t} onClick={() => setTab(t)} className={cx('press h-8 flex-1 rounded-full text-[14px] font-semibold', tab === t ? 'glass-drop text-white' : 'text-mute')}>
                {t === 'how' ? 'Как делать' : 'Моя история'}
              </button>
            ))}
          </div>

          {tab === 'how' && h && (
            <>
              <ExercisePhotos id={id} />
              <div className="flex flex-wrap gap-1.5 text-[13px]">
                <span className="rounded-full bg-lime/15 px-3 py-1.5 font-medium text-lime">{h.muscles}</span>
              </div>
              <div className="flex gap-2.5 text-[14px] text-mute">
                <Icon name="dumbbell" size={18} className="mt-0.5 shrink-0" />
                {h.where}
              </div>
              {tip && (
                <div className="flex gap-2.5 text-[14px] text-mute">
                  <Icon name="check" size={18} className="mt-0.5 shrink-0" />
                  {tip}
                </div>
              )}
              <ol className="space-y-2.5">
                {h.steps.map((s, i) => (
                  <li key={s} className="flex gap-3 text-[15px] leading-snug">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-card2 text-[13px] font-bold text-lime">{i + 1}</span>
                    <span className="pt-0.5">{s}</span>
                  </li>
                ))}
              </ol>
              <div className="flex gap-2.5 rounded-2xl bg-ember/10 px-4 py-3 text-[14px]">
                <span className="font-semibold text-ember">Ошибка:</span>
                <span>{h.mistake}</span>
              </div>
              {tech && (
                <div className="rounded-2xl bg-card2 p-4">
                  <div className="mb-2 eyebrow text-mute">Проверь себя</div>
                  <ul className="space-y-1.5 text-[14px]">
                    {tech.points.map((p) => (
                      <li key={p} className="flex gap-2">
                        <Icon name="check" size={16} className="mt-0.5 shrink-0 text-lime" /> {p}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              <a
                href={`https://www.youtube.com/results?search_query=${encodeURIComponent(h.video)}`}
                target="_blank"
                rel="noreferrer"
                className="press flex h-12 items-center justify-center gap-2 rounded-2xl bg-card2 text-[15px] font-semibold"
              >
                <Icon name="play" size={18} className="text-rose" /> Видео на YouTube
              </a>
            </>
          )}

          {tab === 'history' && <History id={id} />}
        </div>
      )}
    </Sheet>
  )
}

function History({ id }: { id: string }) {
  const ex = EXERCISES[id]
  const sets = useLiveQuery(() => db.sets.where('exerciseId').equals(id).toArray(), [id]) ?? []
  const workouts = useLiveQuery(() => db.workouts.toArray()) ?? []
  const dateOf = useMemo(() => new Map(workouts.map((w) => [w.id, w.date])), [workouts])

  const sessions = useMemo(() => {
    const m = new Map<number, typeof sets>()
    for (const s of sets) (m.get(s.workoutId) ?? m.set(s.workoutId, []).get(s.workoutId)!).push(s)
    return [...m.entries()]
      .map(([wid, ss]) => ({
        date: dateOf.get(wid) ?? '',
        sets: ss.sort((a, b) => a.at - b.at),
        top: Math.max(...ss.map((s) => s.weight)),
        best: Math.max(...ss.map((s) => e1rm(s.weight, s.reps))),
      }))
      .filter((s) => s.date)
      .sort((a, b) => a.date.localeCompare(b.date))
  }, [sets, dateOf])

  const usesWeight = !ex.bodyweight || sets.some((s) => s.weight > 0)
  const bestSet = sets.reduce<(typeof sets)[number] | null>((b, s) => (!b || e1rm(s.weight, s.reps) > e1rm(b.weight, b.reps) ? s : b), null)

  return (
    <div className="space-y-4">
      {sessions.length === 0 ? (
        <div className="rounded-2xl bg-card2 px-4 py-6 text-center text-[15px] text-mute">Ещё нет подходов. После первой тренировки здесь будет график.</div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-2xl bg-card2 p-3">
              <div className="text-[12px] text-mute">Лучший подход</div>
              <div className="mt-0.5 text-[20px] font-bold tabular">{bestSet ? `${fmtKg(bestSet.weight)} × ${bestSet.reps}` : '—'}</div>
            </div>
            <div className="rounded-2xl bg-card2 p-3">
              <div className="text-[12px] text-mute">{usesWeight ? 'Оценка 1ПМ' : 'Тренировок'}</div>
              <div className="mt-0.5 text-[20px] font-bold tabular text-lime">
                {usesWeight ? `${fmtKg(Math.round(Math.max(...sessions.map((s) => s.best)) * 2) / 2)} кг` : sessions.length}
              </div>
            </div>
          </div>
          {sessions.length > 1 && usesWeight && (
            <div className="-mx-2 h-36">
              <ResponsiveContainer>
                <LineChart data={sessions.map((s) => ({ d: shortDate(s.date), top: s.top }))} margin={{ top: 8, right: 12, left: -22, bottom: 0 }}>
                  <XAxis dataKey="d" stroke="#8b919c" fontSize={11} tickLine={false} axisLine={false} />
                  <YAxis domain={['dataMin - 5', 'dataMax + 5']} stroke="#8b919c" fontSize={11} tickLine={false} axisLine={false} />
                  <Tooltip contentStyle={{ background: '#1d2026', border: 'none', borderRadius: 12 }} formatter={(v) => [`${v} кг`, 'рабочий вес']} />
                  <Line dataKey="top" stroke="#3ecf8e" strokeWidth={3} dot={{ r: 3.5, fill: '#3ecf8e' }} isAnimationActive={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
          <div className="space-y-1.5">
            {sessions
              .slice(-6)
              .reverse()
              .map((s) => (
                <div key={s.date + s.sets[0].id} className="rounded-2xl bg-card2 px-4 py-2.5">
                  <div className="text-[13px] text-mute">{shortDate(s.date)}</div>
                  <div className="text-[15px] tabular">{s.sets.map((x) => (x.weight ? `${fmtKg(x.weight)}×${x.reps}` : `${x.reps}`)).join('  ·  ')}</div>
                </div>
              ))}
          </div>
        </>
      )}
    </div>
  )
}
