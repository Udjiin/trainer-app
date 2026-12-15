import { describe, expect, it } from 'vitest'
import { dayInfo } from './calendar'
import { crossSwapOptions, planWorkout, progressExercise, repPlan, tiredMuscles, verdict, type ProgressDecision } from './coach'
import type { ExerciseState, SetLog } from './types'

const s = (weight: number, reps: number, i: number, exerciseId = 'seatedDbPress', rir: number | null = 2): SetLog => ({ workoutId: 1, exerciseId, setIndex: i, weight, reps, rir, pain: 0, at: i })
const sess = (w: number, reps: number[], ex = 'seatedDbPress') => reps.map((r, i) => s(w, r, i, ex))

const plan = planWorkout('upperA', dayInfo('2026-12-20'), {})
const press = { ...plan.items.find((i) => i.exercise.id === 'seatedDbPress')!, kg: 14, sets: 3, baseSets: 3, repsMin: 8, repsMax: 12, rir: 2 }

describe('разбор тренера без противоречий', () => {
  it('рекорд в первом подходе + проседание → вес тот же, отдых длиннее, не «откат»', () => {
    const prev: ExerciseState = { exerciseId: 'seatedDbPress', weight: 14, failStreak: 1, bestE1rm: 18, lastKg: 14, lastReps: 22 }
    const d = progressExercise(press, sess(14, [10, 7, 6]), prev, { week: 3, light: false })!
    expect(d.pr).toBe(true)
    expect(d.action).toBe('keep')
    expect(d.tag).toBe('dropoff')
    const lines = verdict([d], sess(14, [10, 7, 6]), plan, 7)
    expect(lines.join(' ')).not.toMatch(/Откат|Вес вниз/)
    expect(lines.join(' ')).toMatch(/Рекорд в первом подходе/)
  })
  it('два недобора подряд без рекорда → вес вниз с причиной и цифрами', () => {
    const prev: ExerciseState = { exerciseId: 'seatedDbPress', weight: 14, failStreak: 1, bestE1rm: 20, lastKg: 14, lastReps: 22 }
    const d = progressExercise(press, sess(14, [8, 7, 6]), prev, { week: 3, light: false })!
    expect(d.action).toBe('decrease')
    const lines = verdict([d], sess(14, [8, 7, 6]), plan, 7)
    expect(lines.some((l) => l.startsWith('Вес вниз: Жим гантелей сидя 14 → 2 × 12 кг'))).toBe(true)
    expect(lines.join(' ')).not.toMatch(/Рекорд/)
  })
  it('рекорд с облегчённым весом не считается', () => {
    const prev: ExerciseState = { exerciseId: 'seatedDbPress', weight: 16, failStreak: 0, bestE1rm: 20 }
    const sets = [s(16, 6, 0), s(14, 12, 1), s(14, 11, 2)]
    const d = progressExercise({ ...press, kg: 16 }, sets, prev, { week: 3, light: false })!
    // рабочий вес 14 (снизил по ходу) — второй раз не снижаем
    expect(d.newKg).toBe(14)
    expect(d.action).toBe('keep')
  })
  it('вес вверх — с цифрами; ничего не меняется — что ближе к прибавке', () => {
    const row = { ...plan.items.find((i) => i.exercise.id === 'chestRow')!, kg: 30, sets: 3, baseSets: 3, repsMin: 8, repsMax: 12, rir: 2 }
    const up = progressExercise(row, sess(30, [12, 12, 12], 'chestRow'), { exerciseId: 'chestRow', weight: 30, failStreak: 0, bestE1rm: 50 }, { week: 3, light: false })!
    expect(verdict([up], sess(30, [12, 12, 12], 'chestRow'), plan, 7).join(' ')).toMatch(/Вес вверх: Тяга с упором 30 → 32,5 кг/)
    const hold = progressExercise(row, sess(30, [12, 11, 10], 'chestRow'), { exerciseId: 'chestRow', weight: 30, failStreak: 0, bestE1rm: 50 }, { week: 3, light: false })!
    const l = verdict([hold], sess(30, [12, 11, 10], 'chestRow'), plan, 7)
    expect(l.join(' ')).toMatch(/Ближе всего к прибавке: Тяга с упором — не хватает 3 повторов до 12/)
  })
  it('сравнение с прошлым разом', () => {
    const d = { exerciseId: 'chestRow', action: 'keep', oldKg: 30, newKg: 30, reason: '', state: {} as ExerciseState, tag: 'hold' } as ProgressDecision
    const one = { ...plan, items: plan.items.filter((i) => i.exercise.id === 'chestRow') }
    const l = verdict([d], sess(30, [12, 11, 10], 'chestRow'), one, 7, { chestRow: sess(30, [11, 10, 10], 'chestRow') })
    expect(l[0]).toMatch(/лучше в 1 упражнении/)
  })
})

describe('цель по нескольким прошлым тренировкам', () => {
  const it0 = { ...press, kg: 14 }
  it('прошлый раз лучший → +1', () => {
    expect(repPlan(it0, [sess(14, [10, 9, 8]), sess(14, [9, 9, 8])])).toEqual({ targets: [11, 10, 9], refIdx: 0, dip: false })
  })
  it('прошлый раз просел → цель по лучшему из последних, без +1', () => {
    const r = repPlan(it0, [sess(14, [8, 7, 6]), sess(14, [11, 10, 9]), sess(14, [10, 9, 9])])!
    expect(r.dip).toBe(true)
    expect(r.refIdx).toBe(1)
    expect(r.targets).toEqual([11, 10, 9])
  })
  it('четвёртая с конца тренировка не учитывается', () => {
    const r = repPlan(it0, [sess(14, [8, 8, 8]), sess(12, [12, 12, 12]), sess(12, [12, 12, 12]), sess(14, [12, 12, 12])])!
    expect(r.refIdx).toBe(0)
    expect(r.targets).toEqual([9, 9, 9])
  })
})

describe('замена на другую группу мышц', () => {
  it('вчерашние мышцы — не восстановились', () => {
    const t = tiredMuscles([...sess(14, [10, 10, 10]), ...sess(30, [10], 'cableRow')])
    expect(t.has('shoulders')).toBe(true)
    expect(t.has('back')).toBe(false)
  })
  it('варианты без мышц исходного и без уставших', () => {
    const opts = crossSwapOptions('seatedDbPress', 'upperA', plan.items.map((i) => i.exercise.id), new Set(['biceps']))
    expect(opts.length).toBeGreaterThan(0)
    expect(opts).not.toContain('lateralRaise')
    expect(opts).not.toContain('inclineCurl')
    expect(opts).not.toContain('chestRow')
  })
  it('план замены: повторы и вес — как у упражнения в программе', () => {
    const p = planWorkout('upperA', dayInfo('2026-12-20'), {}, false, { seatedDbPress: 'latPulldown' })
    const it = p.items.find((i) => i.slot === 'seatedDbPress')!
    expect(it.exercise.id).toBe('latPulldown')
    expect(it.sets).toBe(3)
    expect([it.repsMin, it.repsMax]).toEqual([8, 12])
    expect(it.kg).toBe(70)
    expect(it.note).toMatch(/другая группа мышц/)
  })
})
