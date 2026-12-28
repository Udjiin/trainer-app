import { DAYS, DELOAD_WEEKS, EXERCISES, START_E1RM, type DayId, type SlotId } from './data/program'
import { db, getMeta, setMeta } from './db'
import { sKey, wKey } from './merge'
import { dayInfo, daysBetween, isoDate } from './engine/calendar'
import { lightReason, planWorkout, progressExercise, verdict, type PlannedWorkout } from './engine/coach'
import type { Checkin, ExerciseState, SetLog, Workout } from './engine/types'

export async function loadStates(): Promise<Record<string, ExerciseState>> {
  const rows = await db.states.toArray()
  return Object.fromEntries(rows.map((r) => [r.exerciseId, r]))
}

export function planFor(w: Workout, states: Record<string, ExerciseState | undefined>): PlannedWorkout {
  const plan = planWorkout(w.dayId, { week: w.week, cycle: w.cycle, isDeload: DELOAD_WEEKS.includes(w.week) && !w.test, isTest: w.test, benchBase: w.benchBase, comeback: w.comeback }, states, w.light, w.swaps ?? {}, { short: w.short })
  const extra = w.extraSets
  if (!extra) return plan
  return { ...plan, items: plan.items.map((it) => (extra[it.slot] ? { ...it, sets: Math.max(1, it.sets + extra[it.slot]) } : it)) }
}

/** Заменить упражнение в тренировке (slot — id по программе). subId = null — вернуть исходное. */
export async function swapExercise(w: Workout, slot: string, subId: string | null) {
  const swaps = { ...(w.swaps ?? {}) }
  if (subId && subId !== slot) swaps[slot] = subId
  else delete swaps[slot]
  await db.workouts.update(w.id!, { swaps, updatedAt: Date.now() })
}

/** Добавить (+1) или убрать (−1) подход у упражнения в текущей тренировке (ключ — slot по программе). */
export async function changeSets(w: Workout, exerciseId: string, delta: number) {
  const extraSets = { ...(w.extraSets ?? {}) }
  extraSets[exerciseId] = (extraSets[exerciseId] ?? 0) + delta
  if (!extraSets[exerciseId]) delete extraSets[exerciseId]
  await db.workouts.update(w.id!, { extraSets, updatedAt: Date.now() })
}

/** Базовый 1ПМ жима для цикла. Цикл 1 — стартовая оценка. Дальше — результат теста, иначе лучший e1RM на момент старта цикла. */
export async function cycleBase(cycle: number): Promise<number> {
  if (cycle <= 1) return START_E1RM
  const saved = await getMeta<number | null>(`cycleBase-${cycle}`, null)
  if (saved) return saved
  const best = (await db.states.get('bench'))?.bestE1rm ?? START_E1RM
  const base = Math.max(START_E1RM, Math.round(best * 2) / 2)
  await setMeta(`cycleBase-${cycle}`, base)
  return base
}

const DEFAULT_CHECKIN: Checkin = { sleep: 8, feel: 7, pain: 0 }

export async function startWorkout(date: string, dayId: DayId, checkin: Checkin = DEFAULT_CHECKIN, light = false, short = false): Promise<number> {
  const active = await db.workouts.where('status').equals('active').first()
  if (active?.id) return active.id
  const info = dayInfo(date)
  const cycle = Math.max(1, info.cycle)
  const benchBase = cycle > 1 ? await cycleBase(cycle) : undefined
  // лёгкая тренировка, если базовое упражнение дня дважды подряд шло на пределе
  if (!light && lightReason(dayId, await loadStates())) light = true
  const gap = await daysSinceLastWorkout()
  const id = await db.workouts.add({
    date: isoDate(),
    week: Math.max(1, info.week),
    cycle,
    benchBase,
    dayId,
    status: 'active',
    light: light && !info.isDeload,
    test: info.isTest && dayId === 'upperC',
    checkin,
    startedAt: Date.now(),
    swaps: {},
    skipped: [],
    comeback: gap !== null && gap >= 8 ? gap : undefined,
    short: short || undefined,
  })
  return id as number
}

export async function logSet(s: Omit<SetLog, 'id' | 'at'>) {
  return db.sets.add({ ...s, at: Date.now() })
}

/** Пометить удалённое, чтобы синк не вернул его с другого устройства. */
async function addTomb(keys: string[]) {
  const cur = await getMeta<string[]>('tomb', [])
  await setMeta('tomb', [...new Set([...cur, ...keys])])
}

export async function deleteSet(id: number) {
  const s = await db.sets.get(id)
  const w = s && (await db.workouts.get(s.workoutId))
  if (s && w) await addTomb([sKey(w.startedAt, s)])
  await db.sets.delete(id)
}

export async function editSet(id: number, patch: Partial<SetLog>) {
  await db.sets.update(id, { ...patch, editedAt: Date.now() })
}

export async function updateWorkout(id: number, patch: Partial<Workout>) {
  await db.workouts.update(id, { ...patch, updatedAt: Date.now() })
}

export async function cancelWorkout(id: number) {
  const w = await db.workouts.get(id)
  if (w) await addTomb([wKey(w)])
  await db.transaction('rw', db.workouts, db.sets, async () => {
    await db.sets.where('workoutId').equals(id).delete()
    await db.workouts.delete(id)
  })
}

function decide(w: Workout, plan: PlannedWorkout, sets: SetLog[], states: Record<string, ExerciseState | undefined>) {
  return plan.items
    .filter((it) => !w.skipped.includes(it.slot) && !w.skipped.includes(it.exercise.id))
    .map((it) =>
      progressExercise(
        it,
        sets.filter((s) => s.exerciseId === it.exercise.id),
        states[it.exercise.id],
        { week: w.week, light: plan.light || w.test },
      ),
    )
    .filter((d): d is NonNullable<typeof d> => d !== null)
}

/**
 * После лёгкой тренировки усталость базовых сбрасываем у всех, даже если упражнение пропустил или заменил.
 * Иначе счётчик не обнуляется и каждая следующая такая тренировка снова «лёгкая».
 */
function rested(w: Workout, states: Record<string, ExerciseState | undefined>): ExerciseState[] {
  if (!w.light) return []
  return DAYS[w.dayId].items
    .filter((pr) => EXERCISES[pr.exerciseId].main)
    .map((pr) => states[pr.exerciseId])
    .filter((s): s is ExerciseState => !!s?.struggle)
    .map((s) => ({ ...s, struggle: 0 }))
}

/** Версия правил тренера. Увеличить, если правила изменились и веса нужно один раз пересчитать по истории. */
const COACH_REV = 2

/** После обновления правил один раз пересчитать веса по всем тренировкам. */
export async function applyCoachRules() {
  if ((await getMeta('coachRev', 1)) >= COACH_REV) return
  if (await db.workouts.where('status').equals('done').count()) await recomputeStates()
  await setMeta('coachRev', COACH_REV)
}

/** Удалить завершённую (или ошибочную) тренировку и пересчитать веса по оставшимся. */
export async function deleteWorkout(id: number) {
  const w0 = await db.workouts.get(id)
  if (w0) await addTomb([wKey(w0)])
  await db.transaction('rw', [db.workouts, db.sets, db.events, db.states], async () => {
    await db.sets.where('workoutId').equals(id).delete()
    await db.events.where('workoutId').equals(id).delete()
    await db.workouts.delete(id)
    await recomputeStatesTx()
  })
}

/** Пересчитать веса по всем сделанным тренировкам (после удаления или слияния синка). */
export async function recomputeStates() {
  await db.transaction('rw', [db.workouts, db.sets, db.states], recomputeStatesTx)
}

async function recomputeStatesTx() {
  {
    // прогоняем тренировки заново, чтобы веса стали такими, как если бы их делали по порядку
    const done = (await db.workouts.where('status').equals('done').toArray()).sort((a, b) => a.startedAt - b.startedAt)
    const states: Record<string, ExerciseState> = {}
    for (const w of done) {
      const sets = await db.sets.where('workoutId').equals(w.id!).toArray()
      for (const d of decide(w, planFor(w, states), sets, states)) states[d.exerciseId] = d.state
      for (const s of rested(w, states)) states[s.exerciseId] = s
      if (w.test && states.bench) {
        const best = Math.max(START_E1RM, states.bench.bestE1rm ?? 0)
        states.bench = { ...states.bench, weight: Math.floor((best * 0.78) / 2.5) * 2.5, holdKg: undefined, failStreak: 0 }
      }
    }
    await db.states.clear()
    await db.states.bulkPut(Object.values(states))
  }
}

export async function finishWorkout(id: number, effort: number, notes: string) {
  const w = await db.workouts.get(id)
  if (!w) return
  const states = await loadStates()
  const plan = planFor(w, states)
  const sets = await db.sets.where('workoutId').equals(id).toArray()
  const decisions = decide(w, plan, sets, states)

  const lines = verdict(decisions, sets, plan, effort, await prevSessions(w, sets))
  await db.transaction('rw', db.workouts, db.states, db.events, async () => {
    for (const d of decisions) {
      await db.states.put(d.state)
      await db.events.add({
        date: w.date,
        workoutId: id,
        exerciseId: d.exerciseId,
        action: d.action,
        oldKg: d.oldKg,
        newKg: d.newKg,
        reason: d.reason,
      })
    }
    const after = { ...states, ...Object.fromEntries(decisions.map((d) => [d.exerciseId, d.state])) }
    for (const s of rested(w, after)) await db.states.put(s)
    await db.workouts.update(id, { status: 'done', finishedAt: Date.now(), updatedAt: Date.now(), effort, notes, verdict: lines })
  })
  if (w.test) {
    // тест закрывает цикл: фиксируем базу следующего цикла и сбрасываем удержания
    const bench = await db.states.get('bench')
    const best = Math.max(START_E1RM, bench?.bestE1rm ?? 0)
    await setMeta(`cycleBase-${w.cycle + 1}`, Math.round(best * 2) / 2)
    // новый цикл жима: рабочий вес ≈78% от нового максимума (5–7 повторов)
    if (bench) await db.states.put({ ...bench, weight: Math.floor((best * 0.78) / 2.5) * 2.5, holdKg: undefined, failStreak: 0 })
  }
}

/** Подходы прошлой (до этой) тренировки по каждому упражнению этой тренировки. */
async function prevSessions(w: Workout, sets: SetLog[]): Promise<Record<string, SetLog[]>> {
  const earlier = new Map((await db.workouts.where('status').equals('done').toArray()).filter((x) => x.startedAt < w.startedAt).map((x) => [x.id!, x.startedAt]))
  const out: Record<string, SetLog[]> = {}
  for (const ex of new Set(sets.map((s) => s.exerciseId))) {
    const rows = (await db.sets.where('exerciseId').equals(ex).toArray()).filter((s) => earlier.has(s.workoutId))
    if (!rows.length) continue
    const lastW = rows.reduce((a, b) => (earlier.get(b.workoutId)! > earlier.get(a.workoutId)! ? b : a)).workoutId
    out[ex] = rows.filter((s) => s.workoutId === lastW)
  }
  return out
}

/** Последние тренировки по упражнению (до limit), от новых к старым; без тренировки exceptWorkoutId. */
export async function recentSessions(exerciseId: string, exceptWorkoutId: number, limit = 3): Promise<{ workoutId: number; date: string; sets: SetLog[] }[]> {
  const rows = (await db.sets.where('exerciseId').equals(exerciseId).toArray()).filter((s) => s.workoutId !== exceptWorkoutId)
  const ids = [...new Set(rows.map((s) => s.workoutId))]
  const ws = (await db.workouts.bulkGet(ids)).filter((x): x is Workout => !!x && x.status === 'done')
  return ws
    .sort((a, b) => b.startedAt - a.startedAt)
    .slice(0, limit)
    .map((x) => ({ workoutId: x.id!, date: x.date, sets: rows.filter((s) => s.workoutId === x.id).sort((a, b) => a.setIndex - b.setIndex || a.at - b.at) }))
}

export async function daysSinceLastWorkout(): Promise<number | null> {
  const last = await db.workouts.where('status').equals('done').reverse().sortBy('startedAt')
  if (!last[0]) return null
  return daysBetween(last[0].date, isoDate())
}

export async function saveBody(date: string, weightKg?: number, waistCm?: number) {
  const prev = await db.body.get(date)
  await db.body.put({ date, weightKg: weightKg ?? prev?.weightKg, waistCm: waistCm ?? prev?.waistCm })
}

export async function markBackup() {
  await setMeta('lastBackup', new Date().toISOString())
}

/** Применить сдвиг недели: новые назначения дней добавляются к уже сохранённым. */
export async function applyShift(assign: Record<string, SlotId>) {
  const cur = await getMeta<Record<string, SlotId>>('schedule', {})
  await setMeta('schedule', { ...cur, ...assign })
}

/** Вернуть обычное расписание для этих дат. */
export async function resetShift(dates: string[]) {
  const cur = { ...(await getMeta<Record<string, SlotId>>('schedule', {})) }
  for (const d of dates) delete cur[d]
  await setMeta('schedule', cur)
}
