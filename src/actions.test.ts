import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { db } from './db'
import { deleteWorkout, finishWorkout, logSet, startWorkout } from './actions'

async function doSquat(date: string, reps: number) {
  const id = await startWorkout(date, 'lowerA')
  const w = await db.workouts.get(id)
  await db.workouts.update(id, { date })
  for (let i = 0; i < 3; i++) await logSet({ workoutId: id, exerciseId: 'squat', setIndex: i, weight: (await db.states.get('squat'))?.weight ?? 40, reps, rir: 3, pain: 0 })
  await finishWorkout(id, 6, '')
  return { id, w }
}

describe('удаление тренировки', () => {
  it('удаляет тренировку и откатывает веса', async () => {
    const a = await doSquat('2026-12-07', 8)
    expect((await db.states.get('squat'))?.weight).toBe(42.5)
    const b = await doSquat('2026-12-14', 8)
    expect((await db.states.get('squat'))?.weight).toBe(45)
    await deleteWorkout(b.id)
    expect(await db.workouts.get(b.id)).toBeUndefined()
    expect(await db.sets.where('workoutId').equals(b.id).count()).toBe(0)
    expect((await db.states.get('squat'))?.weight).toBe(42.5)
    await deleteWorkout(a.id)
    expect(await db.states.get('squat')).toBeUndefined()
  })
})
