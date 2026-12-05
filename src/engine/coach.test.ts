import { describe, expect, it } from 'vitest'
import { dayInfo, weekDates } from './calendar'
import { adviseNextSet, e1rm, planWorkout, preWorkoutTriggers, progressExercise, roundDown } from './coach'
import type { SetLog } from './types'

const set = (weight: number, reps: number, rir: number | null, pain = 0, exerciseId = 'x'): SetLog => ({
  workoutId: 1,
  exerciseId,
  setIndex: 0,
  weight,
  reps,
  rir,
  pain,
  at: 0,
})

describe('calendar', () => {
  it('неделя 1 начинается в воскресенье 6 декабря с Верха A', () => {
    const d = dayInfo('2026-12-06')
    expect(d.week).toBe(1)
    expect(d.slot).toBe('upperA')
  })
  it('понедельник — Низ A, вторник — отдых', () => {
    expect(dayInfo('2026-12-07').slot).toBe('lowerA')
    expect(dayInfo('2026-12-08').slot).toBe('rest')
  })
  it('разгрузки 27 декабря, 24 января, 21 февраля', () => {
    expect(dayInfo('2026-12-27')).toMatchObject({ week: 4, isDeload: true })
    expect(dayInfo('2027-01-24')).toMatchObject({ week: 8, isDeload: true })
    expect(dayInfo('2027-02-21')).toMatchObject({ week: 12, isDeload: true })
  })
  it('тест жима в пятницу 26 февраля 2027', () => {
    expect(dayInfo('2027-02-26')).toMatchObject({ week: 12, slot: 'upperC', isTest: true })
  })
  it('до старта неделя 0', () => {
    expect(dayInfo('2026-12-05').started).toBe(false)
  })
  it('weekDates отдаёт 7 дней', () => {
    expect(weekDates(1)).toHaveLength(7)
    expect(weekDates(2)[0]).toBe('2026-12-13')
  })
})

describe('numbers', () => {
  it('Эпли: 70×3 ≈ 77', () => expect(e1rm(70, 3)).toBeCloseTo(77, 0))
  it('округление вниз до 2,5', () => expect(roundDown(66.4, 2.5)).toBe(65))
})

describe('planWorkout', () => {
  it('неделя 1 тяжёлый жим 4×5 62,5', () => {
    const p = planWorkout('upperA', dayInfo('2026-12-06'), {})
    expect(p.items[0]).toMatchObject({ sets: 4, repsMin: 5, kg: 62.5 })
  })
  it('неделя 5 жим 5×3 70', () => {
    const p = planWorkout('upperA', dayInfo('2027-01-03'), {})
    expect(p.items[0]).toMatchObject({ sets: 5, repsMin: 3, kg: 70 })
  })
  it('разгрузка режет подходы и вес вспомогательных', () => {
    const p = planWorkout('lowerA', dayInfo('2026-12-28'), { squat: { exerciseId: 'squat', weight: 60, failStreak: 0 } })
    expect(p.light).toBe(true)
    expect(p.items[0].sets).toBe(2)
    expect(p.items[0].kg).toBe(52.5)
    expect(p.items[0].rir).toBe(4)
  })
  it('удержанный вес жима ниже таблицы применяется', () => {
    const p = planWorkout('upperA', dayInfo('2026-12-13'), { bench: { exerciseId: 'bench', weight: 62.5, failStreak: 1, holdKg: 62.5 } })
    expect(p.items[0].kg).toBe(62.5)
  })
  it('день теста — один подход жима', () => {
    const p = planWorkout('upperC', dayInfo('2027-02-26'), {})
    expect(p.test).toBe(true)
    expect(p.items).toHaveLength(1)
  })
  it('стартовые веса берутся из программы', () => {
    const p = planWorkout('lowerB', dayInfo('2026-12-10'), {})
    expect(p.items[0].exercise.id).toBe('backExt')
    expect(p.items[0].kg).toBe(0)
    expect(p.items.find((i) => i.exercise.id === 'hipThrust')?.kg).toBe(60)
  })
})

describe('adviseNextSet', () => {
  const item = planWorkout('upperA', dayInfo('2026-12-06'), {}).items[1]
  it('RIR ниже цели на 2 → −5%', () => {
    const a = adviseNextSet({ ...item, rir: 2 }, set(40, 8, 0))
    expect(a.kind).toBe('down')
    expect(a.kg).toBe(37.5)
  })
  it('RIR выше цели на 2 → +шаг', () => {
    expect(adviseNextSet({ ...item, rir: 2 }, set(40, 10, 4)).kind).toBe('up')
  })
  it('боль 4–6 → замена −20%', () => {
    const a = adviseNextSet(item, set(50, 8, 2, 5))
    expect(a.kind).toBe('swap')
    expect(a.kg).toBe(40)
  })
  it('боль 7+ → стоп', () => expect(adviseNextSet(item, set(50, 8, 2, 7)).kind).toBe('stop'))
})

describe('progressExercise', () => {
  const lowerA = planWorkout('lowerA', dayInfo('2026-12-07'), {})
  const squat = lowerA.items[0]
  const ctx = { week: 1, light: false }
  it('присед чисто в первые 6 недель → +5', () => {
    const d = progressExercise(squat, [set(40, 8, 3), set(40, 8, 3), set(40, 8, 3)], undefined, ctx)
    expect(d?.newKg).toBe(45)
  })
  it('присед недобор → тот же вес, второй подряд → −10%', () => {
    const d1 = progressExercise(squat, [set(50, 8, 3), set(50, 6, 0), set(50, 5, 0)], undefined, ctx)!
    expect(d1.newKg).toBe(50)
    const d2 = progressExercise(squat, [set(50, 8, 3), set(50, 6, 0), set(50, 5, 0)], d1.state, ctx)!
    expect(d2.newKg).toBe(45)
  })
  it('двойная прогрессия: верх диапазона → +шаг', () => {
    const curl = lowerA.items[3]
    const d = progressExercise({ ...curl, rir: 1 }, [set(30, 15, 1), set(30, 15, 1), set(30, 15, 1)], undefined, ctx)
    expect(d?.newKg).toBe(35)
  })
  it('двойная прогрессия: не верх → держим', () => {
    const curl = lowerA.items[3]
    expect(progressExercise({ ...curl, rir: 1 }, [set(30, 12, 1), set(30, 11, 1), set(30, 10, 1)], undefined, ctx)?.action).toBe('keep')
  })
  it('разгрузка не меняет вес', () => {
    expect(progressExercise(squat, [set(40, 8, 4)], { exerciseId: 'squat', weight: 50, failStreak: 0 }, { week: 4, light: true })?.newKg).toBe(50)
  })
  it('жим: недобор удерживает вес', () => {
    const bench = planWorkout('upperA', dayInfo('2026-12-06'), {}).items[0]
    const d = progressExercise(bench, [set(62.5, 5, 3), set(62.5, 5, 2), set(62.5, 4, 0), set(62.5, 3, 0)], undefined, ctx)!
    expect(d.state.holdKg).toBe(62.5)
    expect(d.state.failStreak).toBe(1)
  })
  it('рекорд e1RM отмечается', () => {
    const bench = planWorkout('upperA', dayInfo('2026-12-06'), {}).items[0]
    const d = progressExercise(bench, [set(62.5, 5, 3), set(62.5, 5, 3), set(62.5, 5, 3), set(62.5, 5, 3)], { exerciseId: 'bench', weight: 62.5, failStreak: 0, bestE1rm: 70 }, ctx)!
    expect(d.pr).toBe(true)
  })
})

describe('triggers', () => {
  it('боль 7 → стоп', () => expect(preWorkoutTriggers({ sleep: 8, feel: 7, pain: 7 }, [], null)[0].level).toBe('stop'))
  it('всё хорошо → пусто', () => expect(preWorkoutTriggers({ sleep: 8, feel: 8, pain: 0 }, [], 2)).toHaveLength(0))
})
