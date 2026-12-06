import { describe, expect, it } from 'vitest'
import { cycleGoal, weekPhase } from '../data/program'
import { dayInfo } from './calendar'
import { planWorkout } from './coach'

describe('мезоциклы', () => {
  it('фазы недель', () => {
    expect([1, 2, 3, 4, 5, 6].map((w) => weekPhase(w))).toEqual(['runin', 'runin', 'accum', 'accum', 'peak', 'deload'])
    expect([7, 11, 12].map((w) => weekPhase(w))).toEqual(['accum', 'peak', 'deload'])
    expect(weekPhase(1, 2)).toBe('accum')
  })
  it('цель цикла', () => {
    expect(cycleGoal()).toBe(82.5)
    expect(cycleGoal(82.5)).toBe(87.5)
  })
  it('после 12 недель начинается цикл 2, неделя 1', () => {
    const d = dayInfo('2027-02-28')
    expect(d.cycle).toBe(2)
    expect(d.week).toBe(1)
    expect(d.slot).toBe('upperA')
  })
  it('цикл 2: жим без таблицы, от веса из прогресса, полные подходы', () => {
    const p = planWorkout('upperA', { ...dayInfo('2027-02-28') }, { bench: { exerciseId: 'bench', weight: 67.5, failStreak: 0 } })
    expect(p.items[0]).toMatchObject({ sets: 4, repsMin: 5, repsMax: 7, kg: 67.5 })
    expect(p.items[1].sets).toBe(3)
  })
})
