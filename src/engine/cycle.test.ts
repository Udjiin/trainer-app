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

import { planShift, setOverrides, weekDates as wd, dayInfo as di } from './calendar'
describe('сдвиг недели после пропуска', () => {
  it('пропущено вс → с пн: жим, ноги, отдых, объём, ноги, руки', () => {
    setOverrides({})
    const r = planShift('2026-12-07', wd(1), () => false)!
    expect(r.dropped).toEqual([])
    expect(['2026-12-06', '2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12'].map((d) => r.assign[d])).toEqual(['rest', 'upperA', 'lowerA', 'rest', 'upperB', 'lowerB', 'upperC'])
    setOverrides(r.assign)
    expect(di('2026-12-08').slot).toBe('lowerA')
    setOverrides({})
  })
  it('не влезает → выпадают «руки»', () => {
    const r = planShift('2026-12-10', wd(1), () => false)!
    expect(r.dropped).toContain('upperC')
    const slots = Object.values(r.assign)
    for (let i = 1; i < slots.length; i++) expect(slots[i - 1].startsWith('lower') && slots[i].startsWith('lower')).toBe(false)
  })
})
