import type { Exercise } from '../data/program'
import { shortDate } from '../engine/calendar'
import { fmtKg } from '../engine/coach'
import type { SetLog } from '../engine/types'
import { cx } from './kit'

export interface HistorySession {
  workoutId: number
  date: string
  sets: SetLog[]
}

const MONTHS = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь']
const WD = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб']
const unitOf = (ex: Exercise) => (ex.unit === 'm' ? ' м' : ex.unit === 's' ? ' с' : '')
/** Больше колонок на iPhone не помещается — остальные подходы переносятся на вторую строку. */
const MAX_COLS = 5
const cols = (n: number) => ({ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` })

/** Один подход: сверху вес, под ним повторы. Если веса нет нигде (подтягивания без отягощения) — только повторы. */
function SetCell({ ex, set, weighted, best, quiet }: { ex: Exercise; set: SetLog; weighted: boolean; best?: boolean; quiet?: boolean }) {
  const kg = !weighted ? null : ex.bodyweight ? (set.weight > 0 ? `+${fmtKg(set.weight)}` : 'свой') : fmtKg(set.weight)
  return (
    <div className="min-w-0 text-center leading-tight tabular">
      <div className={cx('text-[17px] font-semibold', best ? 'text-accent' : quiet && 'font-medium text-ink/75')}>{kg ?? `${set.reps}${unitOf(ex)}`}</div>
      {kg && <div className={cx('mt-0.5 text-[14px]', best ? 'text-accent' : 'text-mute')}>× {set.reps}{unitOf(ex)}</div>}
    </div>
  )
}

/**
 * Прошлый раз и сегодня друг под другом: колонка — номер подхода.
 * Прошлый раз открывает всю историю, сегодняшний подход — исправление. Высота не меняется по ходу упражнения.
 */
export function SetsBoard({ ex, last, today, planned, current, onHistory, onEdit }: { ex: Exercise; last?: HistorySession; today: SetLog[]; planned: number; current: number | null; onHistory: () => void; onEdit: (s: SetLog) => void }) {
  const total = Math.max(planned, today.length)
  const n = Math.min(MAX_COLS, Math.max(total, last?.sets.length ?? 0))
  const weightedToday = today.some((x) => x.weight > 0)
  return (
    <div>
      {last && (
        <button onClick={onHistory} className="press block w-full px-1 pb-3 text-left">
          <span className="flex min-h-8 items-center justify-between px-2 text-[14px] text-mute">
            <span>Прошлый раз, {shortDate(last.date)}</span>
            <span className="text-ink/70">История ›</span>
          </span>
          <div className="grid gap-y-2" style={cols(n)}>
            {last.sets.map((s) => (
              <SetCell key={s.id} ex={ex} set={s} weighted={last.sets.some((x) => x.weight > 0)} quiet />
            ))}
          </div>
        </button>
      )}
      <div className={cx('grid gap-y-2 px-1', last && 'border-t border-white/[0.07] pt-2')} style={cols(n)}>
        {Array.from({ length: total }, (_, i) => {
          const s = today[i]
          if (s)
            return (
              <button key={i} onClick={() => onEdit(s)} aria-label={`Исправить подход ${i + 1}`} className="press flex h-[52px] items-center justify-center rounded-2xl">
                <SetCell ex={ex} set={s} weighted={weightedToday} best />
              </button>
            )
          return (
            <div key={i} className="flex h-[52px] items-center justify-center" aria-label={i === current ? `Сейчас подход ${i + 1}` : `Подход ${i + 1}`}>
              <span className={cx('flex h-9 w-9 items-center justify-center rounded-full text-[15px] font-semibold tabular', i === current ? 'bg-white text-black' : 'bg-white/[0.06] text-mute')}>{i + 1}</span>
            </div>
          )
        })}
      </div>
    </div>
  )
}

/** Вся история таблицей: строка — тренировка (новые сверху), колонка — номер подхода. Листается вниз. */
export function HistoryTable({ ex, sessions, bestId }: { ex: Exercise; sessions: HistorySession[]; bestId?: number }) {
  const n = Math.min(MAX_COLS, Math.max(...sessions.map((s) => s.sets.length)))
  const weighted = sessions.some((s) => s.sets.some((x) => x.weight > 0))
  const unit = ex.unit === 'm' ? 'метры' : ex.unit === 's' ? 'секунды' : 'повторы'
  const kg = ex.dumbbellPair ? 'кг одной гантели' : 'кг'
  const thisYear = String(new Date().getFullYear())
  return (
    <div>
      <div className="flex items-end gap-2 px-1 pb-1.5 text-[13px] text-mute">
        <span className="w-12 shrink-0">Подход</span>
        <div className="grid flex-1" style={cols(n)}>
          {Array.from({ length: n }, (_, i) => (
            <span key={i} className="text-center tabular">
              {i + 1}
            </span>
          ))}
        </div>
      </div>
      {sessions.map((s, i) => {
        const month = s.date.slice(0, 7)
        const d = new Date(`${s.date}T12:00`)
        return (
          <div key={s.workoutId}>
            {sessions[i - 1]?.date.slice(0, 7) !== month && (
              <div className={cx('eyebrow px-1 pb-1.5 text-mute', i > 0 && 'pt-4')}>
                {MONTHS[d.getMonth()]}
                {s.date.slice(0, 4) !== thisYear && ` ${s.date.slice(0, 4)}`}
              </div>
            )}
            <div className="flex gap-2 border-t border-white/[0.06] px-1 py-2.5">
              <div className="w-12 shrink-0 leading-tight">
                <div className="text-[17px] tabular">{d.getDate()}</div>
                <div className="mt-0.5 text-[14px] text-mute">{WD[d.getDay()]}</div>
              </div>
              <div className="grid flex-1 gap-y-2" style={cols(n)}>
                {s.sets.map((x) => (
                  <SetCell key={x.id} ex={ex} set={x} weighted={weighted} best={x.id === bestId} />
                ))}
              </div>
            </div>
          </div>
        )
      })}
      <div className="border-t border-white/[0.06] px-1 pt-2.5 text-[13px] text-mute">
        {weighted ? `Сверху ${kg}, снизу ${unit}.` : `В ячейках ${unit}.`} Зелёный — лучший подход.
      </div>
    </div>
  )
}
