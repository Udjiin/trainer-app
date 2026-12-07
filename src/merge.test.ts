import { describe, expect, it } from 'vitest'
import { mergeSnapshots, type Snapshot } from './merge'
import type { SetLog, Workout } from './engine/types'

const W = (id: number, startedAt: number, extra: Partial<Workout> = {}): Workout => ({
  id, date: '2026-12-07', week: 1, cycle: 1, dayId: 'lowerA', status: 'done', light: false, test: false,
  checkin: { sleep: 8, feel: 7, pain: 0 }, startedAt, finishedAt: startedAt + 1000, swaps: {}, skipped: [], ...extra,
})
const S = (id: number, workoutId: number, at: number, extra: Partial<SetLog> = {}): SetLog => ({ id, workoutId, exerciseId: 'squat', setIndex: 0, weight: 40, reps: 8, rir: 2, pain: 0, at, ...extra })
const snap = (p: Partial<Snapshot>): Snapshot => ({ workouts: [], sets: [], states: [], body: [], events: [], meta: [], ...p })

describe('слияние синка', () => {
  it('тренировки с двух устройств не теряются, id совпадают по номерам — не конфликт', () => {
    const phone = snap({ workouts: [W(1, 100)], sets: [S(1, 1, 101), S(2, 1, 102)] })
    const cloud = snap({ workouts: [W(1, 200)], sets: [S(1, 1, 201)] })
    const r = mergeSnapshots(phone, cloud)
    expect(r.data.workouts.map((w) => w.startedAt).sort()).toEqual([100, 200])
    expect(r.data.sets).toHaveLength(3)
    const w200 = r.data.workouts.find((w) => w.startedAt === 200)!
    expect(w200.id).toBe(2)
    expect(r.data.sets.find((s) => s.at === 201)!.workoutId).toBe(2)
    expect(r.pushNeeded).toBe(true)
    expect(r.localChanged).toBe(true)
  })
  it('удалённое на одном устройстве не возвращается с другого', () => {
    const phone = snap({ workouts: [], meta: [{ key: 'tomb', value: ['w:100'] }] })
    const cloud = snap({ workouts: [W(1, 100)], sets: [S(1, 1, 101)] })
    const r = mergeSnapshots(phone, cloud)
    expect(r.data.workouts).toHaveLength(0)
    expect(r.data.sets).toHaveLength(0)
    expect(r.pushNeeded).toBe(true)
  })
  it('удалённый подход не воскресает', () => {
    const phone = snap({ workouts: [W(1, 100)], sets: [S(1, 1, 101)], meta: [{ key: 'tomb', value: ['s:100:102:squat'] }] })
    const cloud = snap({ workouts: [W(5, 100)], sets: [S(9, 5, 101), S(10, 5, 102)] })
    expect(mergeSnapshots(phone, cloud).data.sets.map((s) => s.at)).toEqual([101])
  })
  it('незаконченная тренировка уступает законченной; исправленный подход побеждает', () => {
    const phone = snap({ workouts: [W(3, 100, { status: 'active', finishedAt: undefined })], sets: [S(1, 3, 101)] })
    const cloud = snap({ workouts: [W(7, 100)], sets: [S(4, 7, 101, { reps: 10, editedAt: 500 })] })
    const r = mergeSnapshots(phone, cloud)
    expect(r.data.workouts[0]).toMatchObject({ id: 3, status: 'done' })
    expect(r.data.sets[0]).toMatchObject({ id: 1, workoutId: 3, reps: 10 })
  })
  it('одинаковые данные — ничего не отправляем и не меняем', () => {
    const a = snap({ workouts: [W(1, 100)], sets: [S(1, 1, 101)], meta: [{ key: 'tomb', value: [] }] })
    const r = mergeSnapshots(a, structuredClone(a))
    expect(r.pushNeeded).toBe(false)
    expect(r.localChanged).toBe(false)
  })
})
