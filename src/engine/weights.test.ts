import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { applyCoachRules, finishWorkout, logSet, startWorkout } from '../actions'
import { db } from '../db'
import { dayInfo } from './calendar'
import { lightReason, lowerKg, planWorkout, progressExercise, repPlan, stepFor } from './coach'
import type { ExerciseState, SetLog } from './types'

const info = dayInfo('2026-12-21')
const item = (id: string) => planWorkout('lowerA', info, {}).items.find((i) => i.exercise.id === id)!
const logs = (exerciseId: string, xs: [number, number][], rir: number | null = 2): SetLog[] =>
  xs.map(([weight, reps], i) => ({ workoutId: 1, exerciseId, setIndex: i, weight, reps, rir, pain: 0, at: i }))
const st = (exerciseId: string, weight: number, p: Partial<ExerciseState> = {}): ExerciseState => ({ exerciseId, weight, failStreak: 0, ...p })
const go = { week: 3, light: false }

describe('веса не откатываются без причины', () => {
  const ext = item('legExt')
  const bulg = { ...item('bulgarian'), kg: 10 }

  it('повторы взяты, но «на пределе» — не недобор, вес не снижаем', () => {
    const d = progressExercise(bulg, logs('bulgarian', [[10, 12], [10, 9], [10, 8]], 0), st('bulgarian', 10, { failStreak: 1, bestE1rm: 20 }), go)!
    expect(d.newKg).toBe(10)
    expect(d.state.failStreak).toBe(0)
    expect(d.state.memo).toBeUndefined()
  })
  it('лёгкая тренировка: взял 60×20 и 65×13 при плане 35 → рабочий вес 65', () => {
    const d = progressExercise(ext, logs('legExt', [[60, 20], [65, 13]]), st('legExt', 40, { memo: 'вес снижен' }), { week: 3, light: true })!
    expect(d.newKg).toBe(65)
    expect(d.state.memo).toBeUndefined()
  })
  it('лёгкая тренировка: больше вес, но не справился или по плану → вес прежний', () => {
    expect(progressExercise(ext, logs('legExt', [[65, 8], [65, 7]]), st('legExt', 40), { week: 3, light: true })!.newKg).toBe(40)
    expect(progressExercise(ext, logs('legExt', [[35, 15], [35, 15]]), st('legExt', 40), { week: 3, light: true })!.newKg).toBe(40)
  })
  it('лёгкий вариант снижает вес только у базовых', () => {
    const p = planWorkout('lowerA', info, { squat: st('squat', 60), legExt: st('legExt', 65) }, true)
    expect(p.items.find((i) => i.exercise.id === 'squat')!.kg).toBeLessThan(60)
    expect(p.items.find((i) => i.exercise.id === 'legExt')!.kg).toBe(65)
  })
  it('шаг вниз больше 20% — только после трёх недоборов', () => {
    const cable = { ...ext, exercise: { ...ext.exercise, stepKg: 2.5 }, kg: 10 }
    const sets = logs('legExt', [[10, 10], [10, 9], [10, 8]])
    const second = progressExercise(cable, sets, st('legExt', 10, { failStreak: 1, bestE1rm: 20 }), go)!
    expect(second.newKg).toBe(10)
    expect(progressExercise(cable, sets, second.state, go)!.newKg).toBe(7.5)
  })
  it('гантели с 10 кг идут на 9', () => {
    expect(lowerKg(10, 0.1, stepFor(bulg.exercise, 9.99))).toBe(9)
  })
  it('цель по повторам не ниже того, что уже делал с этим весом', () => {
    expect(repPlan({ ...ext, kg: 65 }, [logs('legExt', [[60, 20], [65, 13]])])!.targets).toEqual([13, 13, 13])
  })
})

describe('лёгкая тренировка не повторяется бесконечно, веса пересчитываются', () => {
  beforeEach(async () => {
    await Promise.all([db.workouts.clear(), db.sets.clear(), db.states.clear(), db.meta.clear(), db.events.clear()])
  })
  it('базовое пропущено в лёгкой → усталость всё равно сброшена', async () => {
    await db.states.put(st('rdl', 60, { struggle: 2 }))
    const id = await startWorkout('2026-12-21', 'lowerA')
    expect((await db.workouts.get(id))!.light).toBe(true)
    await logSet({ workoutId: id, exerciseId: 'legExt', setIndex: 0, weight: 35, reps: 15, rir: 2, pain: 0 })
    await finishWorkout(id, 7, '')
    expect(lightReason('lowerA', { rdl: await db.states.get('rdl') })).toBeNull()
  })
  it('после обновления сохранённый заниженный вес исправляется один раз', async () => {
    const id = await startWorkout('2026-12-21', 'lowerA', undefined, true)
    for (const [i, [weight, reps]] of ([[60, 20], [65, 13]] as const).entries()) await logSet({ workoutId: id, exerciseId: 'legExt', setIndex: i, weight, reps, rir: 2, pain: 0 })
    await finishWorkout(id, 7, '')
    await db.states.put(st('legExt', 40))
    await applyCoachRules()
    expect((await db.states.get('legExt'))!.weight).toBe(65)
    await db.states.put(st('legExt', 50))
    await applyCoachRules()
    expect((await db.states.get('legExt'))!.weight).toBe(50)
  })
})
