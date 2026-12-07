import type { BodyMetric, CoachEvent, SetLog, Workout } from './engine/types'
import type { Meta } from './db'

/**
 * Слияние двух снимков базы (этот телефон + облако) без потерь.
 * Раньше побеждал «более свежий» снимок целиком, и тренировки, сделанные на другом устройстве,
 * пока синк не работал, затирались. Теперь объединяем по естественным ключам:
 *  - тренировка: время начала (startedAt) — уникально на практике;
 *  - подход: тренировка + время записи + упражнение;
 *  - вес тела: дата; настройки (meta): ключ.
 * Удаления не воскресают: удалённые ключи хранятся в meta «tomb» и объединяются с обеих сторон.
 * Номера (id) локальных записей не меняются — открытая тренировка не «теряется».
 */

export interface Snapshot {
  workouts: Workout[]
  sets: SetLog[]
  states: unknown[]
  body: BodyMetric[]
  events: CoachEvent[]
  meta: Meta[]
}

export const wKey = (w: Pick<Workout, 'startedAt'>) => `w:${w.startedAt}`
export const sKey = (wStartedAt: number, s: Pick<SetLog, 'at' | 'exerciseId'>) => `s:${wStartedAt}:${s.at}:${s.exerciseId}`

const ver = (w: Workout) => w.updatedAt ?? w.finishedAt ?? w.startedAt
const statusRank = (w: Workout) => (w.status === 'done' ? 1 : 0)

export function tombOf(meta: Meta[]): string[] {
  return ((meta.find((m) => m.key === 'tomb')?.value as string[] | undefined) ?? []).slice()
}

export interface MergeResult {
  data: Snapshot
  /** в облаке не хватает чего-то, что есть здесь — нужно отправить */
  pushNeeded: boolean
  /** из облака пришло что-то новое — локальная база изменилась */
  localChanged: boolean
}

export function mergeSnapshots(local: Snapshot, remote: Snapshot | null): MergeResult {
  if (!remote) return { data: local, pushNeeded: true, localChanged: false }
  const tomb = new Set([...tombOf(local.meta), ...tombOf(remote.meta)])
  let pushNeeded = tombOf(local.meta).some((t) => !tombOf(remote.meta).includes(t))
  let localChanged = tombOf(remote.meta).some((t) => !tombOf(local.meta).includes(t))

  // ---- тренировки ----
  const remoteByKey = new Map(remote.workouts.map((w) => [wKey(w), w]))
  const localByKey = new Map(local.workouts.map((w) => [wKey(w), w]))
  let nextW = Math.max(0, ...local.workouts.map((w) => w.id ?? 0)) + 1
  const workouts: Workout[] = []
  const startedById = new Map<number, number>() // merged id → startedAt
  const remoteIdToMerged = new Map<number, number>()

  for (const lw of local.workouts) {
    const k = wKey(lw)
    if (tomb.has(k)) {
      localChanged = true
      continue
    }
    const rw = remoteByKey.get(k)
    let w = lw
    if (!rw) pushNeeded = true
    else {
      const remoteBetter = statusRank(rw) > statusRank(lw) || (statusRank(rw) === statusRank(lw) && ver(rw) > ver(lw))
      const localBetter = statusRank(lw) > statusRank(rw) || (statusRank(rw) === statusRank(lw) && ver(lw) > ver(rw))
      if (remoteBetter) {
        w = { ...rw, id: lw.id }
        localChanged = true
      } else if (localBetter) pushNeeded = true
      if (rw.id !== undefined) remoteIdToMerged.set(rw.id, lw.id!)
    }
    workouts.push(w)
    startedById.set(w.id!, w.startedAt)
  }
  for (const rw of remote.workouts) {
    const k = wKey(rw)
    if (localByKey.has(k) || tomb.has(k)) continue
    const id = nextW++
    workouts.push({ ...rw, id })
    startedById.set(id, rw.startedAt)
    if (rw.id !== undefined) remoteIdToMerged.set(rw.id, id)
    localChanged = true
  }

  // ---- подходы ----
  const remoteStarted = new Map(remote.workouts.map((w) => [w.id!, w.startedAt]))
  const localStarted = new Map(local.workouts.map((w) => [w.id!, w.startedAt]))
  const setsVer = (s: SetLog) => s.editedAt ?? s.at
  const remoteSets = new Map<string, SetLog>()
  for (const s of remote.sets) {
    const st = remoteStarted.get(s.workoutId)
    if (st !== undefined) remoteSets.set(sKey(st, s), s)
  }
  let nextS = Math.max(0, ...local.sets.map((s) => s.id ?? 0)) + 1
  const sets: SetLog[] = []
  const seen = new Set<string>()
  for (const ls of local.sets) {
    const st = localStarted.get(ls.workoutId)
    if (st === undefined) continue
    const k = sKey(st, ls)
    if (tomb.has(k) || tomb.has(`w:${st}`) || !startedById.has(ls.workoutId)) {
      localChanged = true
      continue
    }
    seen.add(k)
    const rs = remoteSets.get(k)
    if (!rs) pushNeeded = true
    if (rs && setsVer(rs) > setsVer(ls)) {
      sets.push({ ...rs, id: ls.id, workoutId: ls.workoutId })
      localChanged = true
    } else {
      if (rs && setsVer(ls) > setsVer(rs)) pushNeeded = true
      sets.push(ls)
    }
  }
  for (const [k, rs] of remoteSets) {
    if (seen.has(k) || tomb.has(k)) continue
    const wid = remoteIdToMerged.get(rs.workoutId)
    if (wid === undefined) continue
    sets.push({ ...rs, id: nextS++, workoutId: wid })
    localChanged = true
  }

  // ---- журнал тренера: для пришедших из облака тренировок ----
  const localWorkoutIds = new Set(local.workouts.map((w) => w.id))
  let nextE = Math.max(0, ...local.events.map((e) => e.id ?? 0)) + 1
  const events: CoachEvent[] = local.events.filter((e) => startedById.has(e.workoutId))
  for (const e of remote.events) {
    const wid = remoteIdToMerged.get(e.workoutId)
    if (wid === undefined || localWorkoutIds.has(wid)) continue
    events.push({ ...e, id: nextE++, workoutId: wid })
  }

  // ---- вес тела: по дате, заполняем пропуски ----
  const body = new Map(local.body.map((b) => [b.date, b]))
  for (const rb of remote.body) {
    const lb = body.get(rb.date)
    if (!lb) {
      body.set(rb.date, rb)
      localChanged = true
    } else body.set(rb.date, { date: rb.date, weightKg: lb.weightKg ?? rb.weightKg, waistCm: lb.waistCm ?? rb.waistCm })
  }
  if (local.body.some((b) => !remote.body.find((r) => r.date === b.date))) pushNeeded = true

  // ---- настройки ----
  const meta = new Map(local.meta.map((m) => [m.key, m]))
  for (const rm of remote.meta) {
    if (rm.key === 'tomb') continue
    if (rm.key === 'schedule') {
      const merged = { ...((rm.value as object) ?? {}), ...((meta.get('schedule')?.value as object) ?? {}) }
      meta.set('schedule', { key: 'schedule', value: merged })
      continue
    }
    if (!meta.has(rm.key)) {
      meta.set(rm.key, rm)
      localChanged = true
    }
  }
  if (local.meta.some((m) => m.key !== 'tomb' && !remote.meta.find((r) => r.key === m.key))) pushNeeded = true
  meta.set('tomb', { key: 'tomb', value: [...tomb] })

  return {
    data: { workouts, sets, states: local.states, body: [...body.values()], events, meta: [...meta.values()] },
    pushNeeded,
    localChanged,
  }
}
