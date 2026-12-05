import { describe, expect, it } from 'vitest'
import { benchRow, cycleGoal } from '../data/program'
import { dayInfo } from './calendar'
import { planWorkout } from './coach'

describe('цикл 2', () => {
  it('цикл 1 — таблица как есть', () => {
    expect(benchRow(1).kg).toBe(62.5)
    expect(cycleGoal()).toBe(82.5)
  })
  it('новая база масштабирует веса жима', () => {
    expect(benchRow(1, 82.5).kg).toBe(67.5)
    expect(benchRow(11, 82.5).kg).toBe(85)
    expect(cycleGoal(82.5)).toBe(87.5)
  })
  it('после 12 недель начинается цикл 2, неделя 1', () => {
    const d = dayInfo('2027-02-28')
    expect(d.cycle).toBe(2)
    expect(d.week).toBe(1)
    expect(d.slot).toBe('upperA')
  })
  it('план Верха A в цикле 2 берёт вес от базы', () => {
    const p = planWorkout('upperA', { week: 1, isDeload: false, isTest: false, benchBase: 82.5 }, {})
    expect(p.items[0].kg).toBe(67.5)
  })
})
