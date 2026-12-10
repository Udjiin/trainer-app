import {
  ALTS,
  BENCH_START,
  DAYS,
  EXERCISES,
  WEEK_RIR,
  weekPhase,
  warmupList,
  type Phase,
  type DayId,
  type Exercise,
  type Prescription,
} from '../data/program'
import { getDbStep } from '../settings'
import type { DayInfo } from './calendar'
import type { Checkin, ExerciseState, SetLog, Workout } from './types'

// ---------- числа ----------

export function roundTo(kg: number, step: number): number {
  const s = step > 0 ? step : 0.5
  return Math.round(kg / s) * s
}

export function roundDown(kg: number, step: number): number {
  const s = step > 0 ? step : 0.5
  return Math.floor(kg / s + 1e-9) * s
}

/** Формула Эпли, для повторов > 10 оценка ненадёжна, ограничиваем. */
export function e1rm(weight: number, reps: number): number {
  if (weight <= 0 || reps <= 0) return 0
  if (reps === 1) return weight
  return weight * (1 + Math.min(reps, 10) / 30)
}

export function fmtKg(kg: number | null | undefined): string {
  if (kg === null || kg === undefined) return '—'
  return Number.isInteger(kg) ? String(kg) : kg.toFixed(1).replace('.', ',')
}

/** Шаг веса снаряда. Гантели: до 10 кг — 1 кг, дальше — как в зале (настройка 2 или 2,5 кг). */
export function stepFor(ex: Exercise, kg?: number | null): number {
  if (ex.dumbbellPair) return kg != null && kg < 10 ? 1 : getDbStep()
  if (ex.stepKg > 0) return ex.stepKg
  return 2.5
}
const weightStep = stepFor

/** Стартовый вес замены в первый раз: от веса исходного упражнения по коэффициенту, иначе по умолчанию. */
export function subStartKg(origId: string, sub: Exercise, origKg: number | null | undefined): number | null {
  if (sub.bodyweight) return 0
  const f = ALTS[origId]?.find(([id]) => id === sub.id)?.[1]
  if (f != null && origKg != null && origKg > 0) return Math.max(stepFor(sub), roundDown(origKg * f, stepFor(sub, origKg * f)))
  return sub.defaultKg ?? null
}

/** «62,5 кг» / «2 × 18 кг» для гантелей */
export function kgLabel(ex: Exercise, kg: number): string {
  return ex.dumbbellPair ? `2 × ${fmtKg(kg)} кг` : `${fmtKg(kg)} кг`
}

/** Снизить вес примерно на долю frac, но минимум на один шаг снаряда. */
export function lowerKg(kg: number, frac: number, step: number): number {
  return Math.max(0, Math.min(roundDown(kg * (1 - frac), step), roundTo(kg - step, step)))
}

/** «Снимаем 5 кг → 57,5 кг» (для гантелей — «по 2 кг с каждой») */
function downText(ex: Exercise, from: number, to: number): string {
  const d = fmtKg(Math.round((from - to) * 100) / 100)
  return ex.dumbbellPair ? `Снимаем по ${d} кг с каждой гантели → ${kgLabel(ex, to)}` : `Снимаем ${d} кг → ${kgLabel(ex, to)}`
}

// ---------- план дня ----------

export interface PlannedItem {
  exercise: Exercise
  sets: number
  repsMin: number
  repsMax: number
  rir: number | null
  restSec: number
  kg: number | null
  note?: string
  /** подходов по программе (до ручного добавления/удаления) */
  baseSets?: number
  /** метка суперсета */
  superset?: string
  /** разминочные подходы (для базовых со штангой) */
  warmup?: string[]
  /** id упражнения по программе (место в плане). При замене exercise — замена, slot — исходное */
  slot: string
  /** исходное упражнение, если сделана замена */
  swappedFrom?: Exercise
}

export interface PlannedWorkout {
  dayId: DayId
  title: string
  subtitle: string
  week: number
  light: boolean
  test: boolean
  items: PlannedItem[]
  /** короткая тренировка («мало времени») */
  short?: boolean
  /** совет по отстающему упражнению */
  laggard?: string
}

function itemRir(pr: Prescription, week: number, phase: Phase): number | null {
  if (pr.rir === null) return null
  if (phase === 'deload') return 4
  const base = WEEK_RIR[week] ?? 2
  // изоляция (в программе запас 1) — на повтор ближе к пределу
  return pr.rir <= 1 ? Math.max(0, base - 1) : base
}

export function planWorkout(
  dayId: DayId,
  info: Pick<DayInfo, 'week' | 'isDeload' | 'isTest'> & { cycle?: number; benchBase?: number; comeback?: number },
  states: Record<string, ExerciseState | undefined>,
  forceLight = false,
  swaps: Record<string, string> = {},
  opts: { short?: boolean } = {},
): PlannedWorkout {
  const day = DAYS[dayId]
  const week = Math.max(1, info.week)
  const cycle = Math.max(1, info.cycle ?? 1)
  const phase: Phase = info.isDeload ? 'deload' : weekPhase(week, cycle) === 'deload' ? 'accum' : weekPhase(week, cycle)
  const light = phase === 'deload' || forceLight

  if (info.isTest && dayId === 'upperC') {
    const best = states.bench?.bestE1rm ?? 77
    return {
      dayId,
      title: 'Тест 1ПМ',
      subtitle: 'Жим лёжа',
      week,
      light: false,
      test: true,
      items: [
        {
          exercise: EXERCISES.bench,
          slot: 'bench',
          sets: 1,
          repsMin: 1,
          repsMax: 1,
          rir: 0,
          restSec: 300,
          kg: roundTo(Math.max(best, 80), 2.5),
          note: testWarmup(roundTo(Math.max(best, 80), 2.5)),
        },
      ],
    }
  }

  const items = day.items.map((pr): PlannedItem => {
    const orig = EXERCISES[pr.exerciseId]
    const sub = swaps[pr.exerciseId] ? EXERCISES[swaps[pr.exerciseId]] : undefined
    const ex = sub ?? orig
    const st = states[ex.id]
    let sets = pr.sets
    let repsMin = pr.repsMin
    let repsMax = pr.repsMax
    const rir = itemRir(pr, week, phase)
    let kg: number | null = st?.weight ?? pr.startKg
    const notes: string[] = []
    if (sub && !st) kg = subStartKg(pr.exerciseId, sub, states[pr.exerciseId]?.weight ?? pr.startKg)

    if (!sub && ex.progression === 'bench_heavy') {
      const row = cycle === 1 ? BENCH_START[week] : undefined
      if (row) {
        ;({ sets, repsMin, repsMax, kg } = row)
        // таблица — потолок: если в прошлый раз не добрал и тренер вес придержал, по таблице не прыгаем
        if (st?.weight != null && st.weight > 0 && st.weight < row.kg) {
          kg = st.weight
          notes.push(`По плану недели ${fmtKg(row.kg)} кг, но прошлый жим не добран — сначала берём ${fmtKg(st.weight)} кг`)
        }
      } else if (st?.weight == null && info.benchBase) {
        kg = roundDown(info.benchBase * 0.78, 2.5)
      }
    }

    if (phase === 'runin') sets = ex.main ? 3 : 2
    if (phase === 'peak' && rir !== null) notes.push('Последний подход — до предела, но с чистой техникой')
    if (phase === 'deload') {
      sets = ex.progression === 'bench_heavy' ? 2 : Math.max(1, Math.ceil(sets / 2))
      notes.push('Разгрузка: вдвое меньше подходов, вес тот же')
    } else if (info.comeback && info.comeback >= 8 && kg !== null && kg > 0 && !forceLight) {
      const was = kg
      kg = lowerKg(kg, 0.1, weightStep(ex, kg))
      notes.push(`После перерыва ${info.comeback} дн.: ${kgLabel(ex, kg)} вместо ${fmtKg(was)}`)
    } else if (forceLight) {
      sets = Math.max(2, Math.round(sets * 0.55))
      if (kg !== null && kg > 0) {
        const was = kg
        kg = lowerKg(kg, 0.125, weightStep(ex))
        notes.push(`Лёгкий вариант: меньше подходов, вес ${kgLabel(ex, kg)} вместо ${fmtKg(was)}`)
      } else notes.push('Лёгкий вариант: меньше подходов')
    }
    if (st?.memo && !light) notes.unshift(`Помню: ${st.memo}`)
    if (sub) notes.unshift(`Замена «${orig.short ?? orig.name}». Подходы и повторы по плану, вес и прогресс — свои`)
    if ((pr.guess || sub) && !st && kg) notes.push('Вес примерный: первый подход пробный, дальше подстрою')
    if (pr.superset) {
      const mate = day.items.find((o) => o.superset === pr.superset && o.exerciseId !== pr.exerciseId)
      const mx = mate && (EXERCISES[swaps[mate.exerciseId]] ?? EXERCISES[mate.exerciseId])
      if (mx) notes.unshift(`Суперсет с «${mx.short ?? mx.name}»: подход здесь, сразу подход там, потом отдых`)
    }
    const warmup = warmupList(kg, !!ex.main) ?? undefined
    const restSec = pr.restSec + (light ? 0 : st?.restBonus ?? 0)
    if (!light && st?.restBonus && !st.memo) notes.push(`Отдых +${st.restBonus} с`)
    return { exercise: ex, sets, baseSets: sets, repsMin, repsMax, rir, restSec, kg, note: notes.join('. ') || undefined, superset: pr.superset, warmup, slot: pr.exerciseId, swappedFrom: sub ? orig : undefined }
  })

  // отстающее упражнение: дольше всех без повышения веса
  let laggard: string | undefined
  if (!light) {
    const lag = items
      .map((it) => ({ it, n: states[it.exercise.id]?.noUp ?? 0 }))
      .filter((x) => x.n >= LAG_SESSIONS && x.it.exercise.progression !== 'pullup' && !x.it.exercise.bodyweight)
      .sort((a, b) => b.n - a.n)[0]
    if (lag) {
      const alt = (ALTS[lag.it.slot] ?? []).map(([id]) => EXERCISES[id]).find((e) => e && e.id !== lag.it.exercise.id && !items.some((o) => o.exercise.id === e.id))
      const name = lag.it.exercise.short ?? lag.it.exercise.name
      laggard = `${name} стоит на одном весе ${lag.n} тренировок — дольше остальных.${alt ? ` Для нового стимула возьми на 3–4 недели замену «${alt.short ?? alt.name}», потом вернёмся.` : ' Добирай повторы, вес не форсируй.'}`
      lag.it.note = [lag.it.note, laggard].filter(Boolean).join('. ')
    }
  }

  const out = opts.short && !light ? shorten(items) : items
  return { dayId, title: day.title, subtitle: day.subtitle, week, light, test: false, items: out, short: !!opts.short && !light, laggard }
}

/** После скольких тренировок без роста веса упражнение считается отстающим. */
export const LAG_SESSIONS = 5

/**
 * Короткая тренировка: базовые — как по плану, вспомогательные — по 2 подхода суперсетами по два.
 * Подходов по программе (baseSets) остаётся прежнее число — поэтому веса вспомогательных не растут и не падают.
 */
export function shorten(items: PlannedItem[]): PlannedItem[] {
  const res = items.map((it) => ({ ...it }))
  const acc = res.filter((it) => !it.exercise.main)
  // пары: существующие суперсеты остаются, остальные складываем по порядку
  const free = acc.filter((it) => !it.superset)
  for (let i = 0; i + 1 < free.length; i += 2) {
    free[i].superset = `short${i}`
    free[i + 1].superset = `short${i}`
  }
  for (const it of acc) {
    it.sets = Math.min(it.sets, 2)
    it.restSec = Math.min(it.restSec, 75)
    const mate = it.superset ? res.find((o) => o !== it && o.superset === it.superset) : undefined
    const keep = (it.note ?? '').split('. ').filter((x) => x && !x.startsWith('Суперсет с'))
    it.note = [mate ? `Мало времени: суперсет с «${mate.exercise.short ?? mate.exercise.name}», 2 подхода` : 'Мало времени: 2 подхода', ...keep].join('. ')
  }
  return res
}

/** Примерная длительность тренировки в минутах (с разминкой 8 мин). */
export function estimateMin(items: PlannedItem[]): number {
  let sec = 8 * 60
  const seen = new Set<string>()
  for (const it of items) {
    const work = it.exercise.perSide ? 90 : 45
    if (it.superset) {
      if (seen.has(it.superset)) continue
      seen.add(it.superset)
      const mates = items.filter((o) => o.superset === it.superset)
      const n = Math.max(...mates.map((m) => m.sets))
      sec += n * (mates.reduce((a, m) => a + (m.exercise.perSide ? 90 : 45) + 15, 0) + it.restSec)
    } else sec += it.sets * (work + it.restSec)
  }
  return Math.round(sec / 60 / 5) * 5
}

// ---------- внутри тренировки ----------

export interface Advice {
  kind: 'ok' | 'up' | 'down' | 'swap' | 'stop'
  kg: number | null
  text: string
}

/** Совет на следующий подход после записи текущего. Все изменения веса — в килограммах. */
export function adviseNextSet(item: PlannedItem, last: SetLog): Advice {
  const ex = item.exercise
  const step = weightStep(ex, last.weight)
  const noWeight = last.weight <= 0
  if (last.pain >= 7) {
    return { kind: 'stop', kg: null, text: 'Боль 7+. Упражнение закончено. Не терпи — к врачу или физиотерапевту.' }
  }
  if (last.pain >= 4) {
    const kg = noWeight ? 0 : lowerKg(last.weight, 0.2, step)
    return {
      kind: 'swap',
      kg,
      text: `Боль ${last.pain}/10. Меняем на замену из той же группы${noWeight ? '' : `, вес ${kgLabel(ex, kg)}`}.`,
    }
  }
  if (item.rir === null || last.rir === null) return { kind: 'ok', kg: last.weight, text: 'Тот же вес.' }
  const diff = last.rir - item.rir
  const tooHeavy = (last.reps < item.repsMin && diff <= 0) || diff <= -2
  if (tooHeavy) {
    const why = last.reps < item.repsMin ? `Недобор: ${last.reps} вместо ${item.repsMin}.` : 'Тяжело пошло.'
    if (noWeight) return { kind: 'down', kg: 0, text: `${why} Следующий подход — сколько получится чисто, без рывков.` }
    const kg = lowerKg(last.weight, 0.05, step)
    return { kind: 'down', kg, text: `${why} ${downText(ex, last.weight, kg)}.` }
  }
  // вес явно лёгкий (повторов сильно больше цели) — поднимаем сразу, не дожидаясь следующей тренировки
  const over = last.reps - item.repsMax
  if (!noWeight && step > 0 && (ex.unit ?? 'reps') === 'reps' && over >= 3) {
    const add = over >= 6 ? 2 * step : step
    const kg = last.weight + add
    const per = ex.dumbbellPair ? `по ${fmtKg(add)} кг на каждую гантель` : `${fmtKg(add)} кг`
    return { kind: 'up', kg, text: `Вес лёгкий: ${last.reps} при цели до ${item.repsMax}. Добавь ${per} → ${kgLabel(ex, kg)}.` }
  }
  if (diff >= 2) {
    // вес посреди упражнения не поднимаем: добираем повторы, вес вырастет в следующий раз
    const unit = ex.unit === 's' ? 'с' : ex.unit === 'm' ? 'м' : 'повторов'
    return { kind: 'up', kg: last.weight, text: `Легко пошло. Вес тот же — сделай больше, до ${item.repsMax} ${unit}. Вес добавлю в следующий раз.` }
  }
  return { kind: 'ok', kg: last.weight, text: 'В цель. Тот же вес.' }
}

/**
 * Цель на каждый подход по прошлому разу: тот же вес → в каждом подходе на 1 повтор больше (в пределах диапазона).
 * Вес сменился или прошлого раза нет → null (работаем по диапазону).
 */
export function repTargets(item: Pick<PlannedItem, 'sets' | 'repsMin' | 'repsMax' | 'kg' | 'exercise'>, prevSets: SetLog[], light = false): number[] | null {
  if (light || !prevSets.length || item.kg === null || item.repsMin === item.repsMax) return null
  if ((item.exercise.unit ?? 'reps') !== 'reps') return null
  const sorted = [...prevSets].sort((a, b) => a.setIndex - b.setIndex || a.at - b.at)
  if (!sorted.every((x) => x.weight === item.kg)) return null
  return Array.from({ length: item.sets }, (_, i) => {
    const p = (sorted[i] ?? sorted[sorted.length - 1]).reps
    return Math.min(item.repsMax, Math.max(item.repsMin, p + 1))
  })
}

/** Разминка к тесту 1ПМ — сразу в килограммах. */
export function testWarmup(target: number): string {
  const r = (x: number) => fmtKg(Math.max(20, roundTo(target * x, 2.5)))
  return `Разминка: ${r(0.5)} кг × 5, ${r(0.7)} кг × 3, ${r(0.8)} кг × 2, ${r(0.9)} кг × 1. Затем 1–3 попытки, шаг 2,5 кг. Со страхующим.`
}

// ---------- после тренировки ----------

export interface ProgressDecision {
  exerciseId: string
  action: 'increase' | 'keep' | 'decrease'
  oldKg: number | null
  newKg: number | null
  reason: string
  state: ExerciseState
  e1rm?: number
  pr?: boolean
}

function workingWeight(sets: SetLog[]): number {
  const counts = new Map<number, number>()
  for (const s of sets) counts.set(s.weight, (counts.get(s.weight) ?? 0) + 1)
  let best = 0
  let n = -1
  for (const [w, c] of counts) if (c > n || (c === n && w > best)) ((best = w), (n = c))
  return best
}

export function progressExercise(
  item: PlannedItem,
  sets: SetLog[],
  prev: ExerciseState | undefined,
  ctx: { week: number; light: boolean },
): ProgressDecision | null {
  const ex = item.exercise
  if (ex.progression === 'none' || sets.length === 0) return null
  const base: ExerciseState = prev ?? { exerciseId: ex.id, weight: item.kg, failStreak: 0 }
  const work = workingWeight(sets)
  const step = weightStep(ex, work)
  // прогрессию считаем по подходам программы: добавленные вручную подходы не мешают росту веса,
  // а если подходов сделано меньше программы — вес держим
  const need = item.baseSets ?? item.sets
  const counted = [...sets].sort((a, b) => a.setIndex - b.setIndex || a.at - b.at).slice(0, need)
  const enough = counted.length >= need
  const rirOk = (s: SetLog) => item.rir === null || s.rir === null || s.rir >= item.rir
  const hit = enough && counted.every((s) => s.reps >= item.repsMin && rirOk(s))
  const top = enough && counted.every((s) => s.reps >= item.repsMax && rirOk(s))
  const best = Math.max(...sets.map((s) => e1rm(s.weight, s.reps)))
  const prevBest = base.bestE1rm ?? 0
  const pr = best > prevBest + 0.01 && prevBest > 0
  const bestE1rm = Math.max(best, prevBest)
  const painStop = sets.some((s) => s.pain >= 4)
  // «на пределе» или недобор в базовом упражнении — копим; два раза подряд → лёгкая тренировка
  const hard = (s: SetLog) => s.reps < item.repsMin || (s.rir === 0 && item.rir !== null && item.rir > 0)
  const struggle = ex.main && sets.some(hard) ? (base.struggle ?? 0) + 1 : 0
  // плато: тот же рабочий вес и не больше повторов, чем в прошлый раз
  const repsNow = counted.reduce((a, s) => a + s.reps, 0)
  const sameAsBefore = base.lastKg !== undefined && base.lastReps !== undefined && work === base.lastKg && repsNow <= base.lastReps
  const stall = sameAsBefore && enough ? (base.stall ?? 0) + 1 : 0
  // срыв только в последнем подходе: все прошлые подходы взяли низ диапазона
  const tail = enough && counted.length >= 2 && counted.slice(0, -1).every((s) => s.reps >= item.repsMin) && counted[counted.length - 1].reps < item.repsMin
  const tailFail = tail ? (base.tailFail ?? 0) + 1 : 0
  const allEasy = enough && item.rir !== null && counted.every((s) => s.rir !== null && s.rir >= item.rir! + 2 && s.reps >= item.repsMin)

  const out = (action: ProgressDecision['action'], newKg: number | null, reason: string, patch: Partial<ExerciseState> = {}) => ({
    exerciseId: ex.id,
    action,
    oldKg: work,
    newKg,
    reason,
    e1rm: best,
    pr,
    state: {
      ...base,
      weight: newKg,
      bestE1rm,
      updatedAt: Date.now(),
      struggle,
      stall,
      lastKg: work,
      lastReps: repsNow,
      tailFail,
      // память тренера: по умолчанию стирается, остаётся только то, что задано явно
      memo: undefined,
      noUp: action === 'increase' || action === 'decrease' ? 0 : (base.noUp ?? 0) + 1,
      restBonus: action === 'increase' ? 0 : base.restBonus,
      ...patch,
    },
  })

  if (ctx.light) return out('keep', base.weight ?? work, 'Лёгкая тренировка — веса не трогаем.', { struggle: 0, stall: base.stall, lastKg: base.lastKg, lastReps: base.lastReps, tailFail: base.tailFail, memo: base.memo, noUp: base.noUp })
  if (painStop) {
    const kg = lowerKg(work, 0.2, step)
    return out('keep', kg, `Была боль 4+. Следующий раз ${kgLabel(ex, kg)}, смотрим на ощущения.`, { failStreak: 0, memo: 'в прошлый раз была боль — вес ниже, следи за ощущениями' })
  }

  switch (ex.progression) {
    case 'pullup': {
      if (enough && counted.every((s) => s.reps >= 10 && rirOk(s)))
        return out('increase', work + 2.5, '10+ во всех подходах. Вешаем +2,5 кг.', { failStreak: 0 })
      return out('keep', work, 'Добираем повторы до 10 во всех подходах.')
    }
    case 'bench_heavy':
    case 'linear':
    case 'double':
    default: {
      // двойная прогрессия: верх диапазона во всех подходах → вес вверх; низ не добран 2 раза подряд → −10%
      // разгон базовых со штангой: все подходы «легко» → сразу +2 шага (5 кг)
      if (ex.main && ex.progression === 'double' && allEasy && step > 0)
        return out('increase', work + 2 * step, `Все подходы легко. Разгоняемся: следующий раз ${kgLabel(ex, work + 2 * step)} (+${fmtKg(2 * step)} кг).`, { failStreak: 0 })
      if (!top && stall >= 3 && work > 0 && step > 0) {
        const kg = lowerKg(work, 0.1, step)
        return out('decrease', kg, `Плато: 3 тренировки без роста. ${downText(ex, work, kg)} и разгоняемся заново — так ломают застой.`, { failStreak: 0, stall: 0, memo: 'вес снижен из-за плато — работай чисто, разгоняемся заново' })
      }
      // явно сильнее: во всех подходах на 2+ повтора больше верха диапазона → сразу два шага
      const strong = top && counted.every((s) => s.reps >= item.repsMax + 2)
      if (strong && step > 0)
        return out('increase', work + 2 * step, `Во всех подходах заметно больше ${item.repsMax}. Прибавляем сразу два шага: следующий раз ${kgLabel(ex, work + 2 * step)} (+${fmtKg(2 * step)} кг${ex.dumbbellPair ? ' на гантель' : ''}).`, { failStreak: 0 })
      if (top && step > 0) return out('increase', work + step, `Верх диапазона взят. Следующий раз ${kgLabel(ex, work + step)} (+${fmtKg(step)} кг), снова с низа.`, { failStreak: 0 })
      if (tail && step > 0) {
        if (tailFail >= 2) {
          const bonus = Math.min(60, (base.restBonus ?? 0) + 30)
          return out('keep', work, `Второй раз подряд проседает только последний подход. Вес тот же, отдых +${bonus} с — сил хватит до конца.`, {
            restBonus: bonus,
            memo: `последний подход проседал два раза подряд. Отдых на ${bonus} с длиннее — добери его`,
          })
        }
        return out('keep', work, 'Не добрал только последний подход. Вес тот же.', { memo: 'в прошлый раз не добрал последний подход — береги силы на него' })
      }
      if (hit || !enough) return out('keep', work, `Держим вес, пока не возьмёшь ${item.repsMax} во всех подходах.`, { failStreak: hit ? 0 : base.failStreak })
      const fs = base.failStreak + 1
      if (fs >= 2) {
        const kg = lowerKg(work, 0.1, step)
        return out('decrease', kg, `Второй раз не добрал низ диапазона. ${downText(ex, work, kg)} и снова вверх.`, { failStreak: 0, memo: 'вес снижен после двух недоборов — работай чисто' })
      }
      return out('keep', work, 'Не добрал. Повторяем вес.', { failStreak: fs, memo: `в прошлый раз не добрал до ${item.repsMin} — сегодня цель добрать во всех подходах` })
    }
  }
}

// ---------- триггеры разгрузки ----------

/** Нужна ли лёгкая тренировка: базовое упражнение дня два раза подряд «на пределе» или с недобором. */
export function lightReason(dayId: DayId, states: Record<string, ExerciseState | undefined>): string | null {
  for (const pr of DAYS[dayId].items) {
    const ex = EXERCISES[pr.exerciseId]
    if (ex.main && (states[pr.exerciseId]?.struggle ?? 0) >= 2)
      return `${ex.short ?? ex.name} два раза подряд на пределе. Сегодня лёгкий вариант — восстановимся и пойдём дальше.`
  }
  return null
}

export interface Trigger {
  level: 'warn' | 'stop'
  text: string
}

export function preWorkoutTriggers(checkin: Checkin, history: Workout[], daysSinceLast: number | null): Trigger[] {
  const t: Trigger[] = []
  if (checkin.pain >= 7) t.push({ level: 'stop', text: 'Боль 7+. Сегодня без тренировки — к врачу или физиотерапевту.' })
  else if (checkin.pain >= 4) t.push({ level: 'warn', text: `Боль ${checkin.pain}/10. Облегчённая тренировка, больные движения — на замену.` })

  const recent = history.filter((w) => w.status === 'done').slice(-2)
  const lowSleep = [...recent.map((w) => w.checkin.sleep), checkin.sleep].filter((s) => s < 6).length
  if (lowSleep >= 3) t.push({ level: 'warn', text: 'Сон меньше 6 часов три раза подряд. Включаю разгрузку.' })

  const tired = history.filter((w) => w.status === 'done').slice(-3)
  if (tired.length === 3 && tired.every((w) => (w.effort ?? 0) >= 8))
    t.push({ level: 'warn', text: 'Тяжесть 8+ три тренировки подряд. Пора разгрузиться.' })

  if (checkin.feel <= 3) t.push({ level: 'warn', text: `Самочувствие ${checkin.feel}/10. Облегчённый вариант будет умнее.` })
  if (daysSinceLast !== null && daysSinceLast >= 8)
    t.push({ level: 'warn', text: `Перерыв ${daysSinceLast} дн. Первая неделя −10% по весам.` })
  return t
}

// ---------- голос тренера ----------

export function setCommand(item: PlannedItem, setNo: number): string {
  const kg = item.kg === null ? 'Подбери вес' : `${fmtKg(item.kg)} кг`
  const reps = item.repsMin === item.repsMax ? `${item.repsMin}` : `${item.repsMin}–${item.repsMax}`
  const rir = item.rir === null ? '' : `, RIR ${item.rir}`
  return `Подход ${setNo}: ${kg} × ${reps}${rir}. Работай.`
}

export function verdict(decisions: ProgressDecision[], sets: SetLog[], planned: PlannedWorkout, effort: number): string[] {
  const lines: string[] = []
  const tonnage = sets.reduce((a, s) => a + s.weight * s.reps, 0)
  const ups = decisions.filter((d) => d.action === 'increase' && d.newKg !== d.oldKg)
  const downs = decisions.filter((d) => d.action === 'decrease')
  const prs = decisions.filter((d) => d.pr)
  const plannedSets = planned.items.reduce((a, i) => a + i.sets, 0)

  if (sets.length < plannedSets * 0.7) lines.push(`Сделано ${sets.length} из ${plannedSets} подходов. Это не тренировка, это разминка. В следующий раз — до конца.`)
  else lines.push(`${sets.length} подходов, ${Math.round(tonnage).toLocaleString('ru-RU')} кг тоннажа. Записано.`)

  for (const d of prs) {
    const name = EXERCISES[d.exerciseId]?.short ?? EXERCISES[d.exerciseId]?.name
    lines.push(`Рекорд: ${name}, оценка 1ПМ ${fmtKg(Math.round((d.e1rm ?? 0) * 2) / 2)} кг. Заслужил.`)
  }
  if (ups.length) lines.push(`Вверх в следующий раз: ${ups.map((d) => EXERCISES[d.exerciseId]?.short ?? EXERCISES[d.exerciseId]?.name).join(', ')}.`)
  if (downs.length) lines.push(`Откат: ${downs.map((d) => EXERCISES[d.exerciseId]?.short ?? EXERCISES[d.exerciseId]?.name).join(', ')}. Без паники, так строится сила.`)
  if (effort >= 9) lines.push('Тяжесть 9+. Сон и еда сегодня — часть тренировки.')
  if (!ups.length && !downs.length && !prs.length && !planned.light) lines.push('Веса держим. Чисто выполни их — и пойдём выше.')
  if (planned.light) lines.push('Разгрузка выполнена. Тело восстанавливается — не геройствуй до следующей недели.')
  return lines
}
