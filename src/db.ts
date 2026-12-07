import Dexie, { type EntityTable } from 'dexie'
import type { BodyMetric, CoachEvent, ExerciseState, SetLog, Workout } from './engine/types'

export interface Meta {
  key: string
  value: unknown
}

export const db = new Dexie('trainer') as Dexie & {
  workouts: EntityTable<Workout, 'id'>
  sets: EntityTable<SetLog, 'id'>
  states: EntityTable<ExerciseState, 'exerciseId'>
  body: EntityTable<BodyMetric, 'date'>
  events: EntityTable<CoachEvent, 'id'>
  meta: EntityTable<Meta, 'key'>
}


db.version(1).stores({
  workouts: '++id, date, status, dayId, startedAt',
  sets: '++id, workoutId, exerciseId, at',
  states: 'exerciseId',
  body: 'date',
  events: '++id, date, workoutId, exerciseId',
  meta: 'key',
})
db.version(2).stores({ videos: '++id, exerciseId, at' })
// v3: съёмка видео убрана, таблица удаляется
db.version(3).stores({ videos: null })

export async function getMeta<T>(key: string, fallback: T): Promise<T> {
  const row = await db.meta.get(key)
  return (row?.value as T) ?? fallback
}

export async function setMeta(key: string, value: unknown) {
  await db.meta.put({ key, value })
}

export async function requestPersist(): Promise<boolean> {
  if (!navigator.storage?.persist) return false
  if (await navigator.storage.persisted()) return true
  return navigator.storage.persist()
}

const TABLES = ['workouts', 'sets', 'states', 'body', 'events', 'meta'] as const

export async function exportAll() {
  const data: Record<string, unknown[]> = {}
  for (const t of TABLES) data[t] = await db.table(t).toArray()
  return { app: 'trainer', version: 1, exportedAt: new Date().toISOString(), data }
}

export async function importAll(json: unknown) {
  const obj = json as { app?: string; data?: Record<string, unknown[]> }
  if (obj?.app !== 'trainer' || !obj.data) throw new Error('Это не файл бэкапа Trainer')
  await db.transaction('rw', TABLES.map((t) => db.table(t)), async () => {
    for (const t of TABLES) {
      await db.table(t).clear()
      const rows = obj.data![t]
      if (rows?.length) await db.table(t).bulkAdd(rows)
    }
  })
}

/** Записать снимок в базу как есть (с сохранением id). */
export async function writeAll(data: Record<string, unknown[]>) {
  await db.transaction('rw', TABLES.map((t) => db.table(t)), async () => {
    for (const t of TABLES) {
      await db.table(t).clear()
      const rows = data[t]
      if (rows?.length) await db.table(t).bulkAdd(rows)
    }
  })
}

export async function wipeAll() {
  await db.transaction('rw', TABLES.map((t) => db.table(t)), async () => {
    for (const t of TABLES) await db.table(t).clear()
  })
}
