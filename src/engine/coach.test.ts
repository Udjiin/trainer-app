import { describe, expect, it } from 'vitest'
import { dayInfo, weekDates } from './calendar'
import { LAG_SESSIONS, adviseNextSet, repTargets, e1rm, estimateMin, lightReason, planWorkout, preWorkoutTriggers, progressExercise, roundDown, subStartKg } from './coach'
import { ALTS, EXERCISES } from '../data/program'
import { HOWTO } from '../data/howto'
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
  it('разгрузки 10 января и 21 февраля', () => {
    expect(dayInfo('2027-01-10')).toMatchObject({ week: 6, isDeload: true })
    expect(dayInfo('2027-02-21')).toMatchObject({ week: 12, isDeload: true })
    expect(dayInfo('2026-12-27').isDeload).toBe(false)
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
  it('неделя 1: жим 55 кг 3 × 6, вкатывание — остальное по 2 подхода', () => {
    const p = planWorkout('upperA', dayInfo('2026-12-06'), {})
    expect(p.items[0]).toMatchObject({ sets: 3, repsMin: 6, repsMax: 6, kg: 55 })
    expect(p.items[1].sets).toBe(2)
    expect(p.items[0].warmup).toEqual(['20 кг × 10', '37,5 кг × 5', '47,5 кг × 3'])
  })
  it('вкатывание: присед 3 подхода, остальное 2', () => {
    const p = planWorkout('lowerA', dayInfo('2026-12-07'), {})
    expect(p.items[0]).toMatchObject({ sets: 3, repsMin: 6, repsMax: 8, kg: 40, rir: 3 })
    expect(p.items[2].sets).toBe(2)
  })
  it('неделя 4: жим 62,5 × 4 по 5–7', () => {
    const p = planWorkout('upperA', dayInfo('2026-12-27'), {})
    expect(p.items[0]).toMatchObject({ sets: 4, repsMin: 5, repsMax: 7, kg: 62.5 })
  })
  it('неделя 5+: жим по прогрессу, пик — запас 1, изоляция 0', () => {
    const p = planWorkout('upperA', dayInfo('2027-01-03'), { bench: { exerciseId: 'bench', weight: 65, failStreak: 0 } })
    expect(p.items[0]).toMatchObject({ sets: 4, kg: 65, rir: 1 })
    expect(p.items[4].rir).toBe(0)
  })
  it('разгрузка: вдвое меньше подходов, вес тот же', () => {
    const p = planWorkout('lowerA', dayInfo('2027-01-11'), { squat: { exerciseId: 'squat', weight: 60, failStreak: 0 } })
    expect(p.light).toBe(true)
    expect(p.items[0]).toMatchObject({ sets: 2, kg: 60, rir: 4 })
    const u = planWorkout('upperA', dayInfo('2027-01-10'), { bench: { exerciseId: 'bench', weight: 67.5, failStreak: 0 } })
    expect(u.items[0]).toMatchObject({ sets: 2, kg: 67.5 })
  })
  it('день теста — один подход жима', () => {
    const p = planWorkout('upperC', dayInfo('2027-02-26'), {})
    expect(p.test).toBe(true)
    expect(p.items).toHaveLength(1)
  })
  it('четверг: без ягодичного моста, пятница: без тяги гантели', () => {
    const th = planWorkout('lowerB', dayInfo('2026-12-10'), {})
    expect(th.title).toBe('Ноги: задняя поверхность')
    expect(th.items.map((i) => i.exercise.id)).not.toContain('hipThrust')
    expect(th.items.map((i) => i.exercise.id)).toContain('legCurl')
    const fr = planWorkout('upperC', dayInfo('2026-12-11'), {})
    expect(fr.items.map((i) => i.exercise.id)).not.toContain('oneArmRow')
    expect(fr.items[0].kg).toBe(42.5)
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
  it('присед: верх диапазона чисто → +2,5', () => {
    const d = progressExercise(squat, [set(40, 8, 3), set(40, 8, 3), set(40, 8, 3)], undefined, ctx)
    expect(d?.newKg).toBe(42.5)
  })
  it('присед недобор → тот же вес, второй подряд → −10%', () => {
    const d1 = progressExercise(squat, [set(50, 8, 3), set(50, 5, 0), set(50, 5, 0)], undefined, ctx)!
    expect(d1.newKg).toBe(50)
    expect(d1.state.memo).toContain('не добрал')
    const d2 = progressExercise(squat, [set(50, 8, 3), set(50, 5, 0), set(50, 5, 0)], d1.state, ctx)!
    expect(d2.newKg).toBe(45)
  })
  it('проседает только последний подход: вес тот же, со второго раза отдых длиннее и тренер это помнит', () => {
    const d1 = progressExercise(squat, [set(50, 8, 3), set(50, 6, 0), set(50, 5, 0)], undefined, ctx)!
    expect(d1.newKg).toBe(50)
    expect(d1.state.restBonus ?? 0).toBe(0)
    const d2 = progressExercise(squat, [set(50, 8, 3), set(50, 6, 0), set(50, 5, 0)], d1.state, ctx)!
    expect(d2.newKg).toBe(50)
    expect(d2.state.restBonus).toBe(30)
    const plan = planWorkout('lowerA', dayInfo('2026-12-28'), { squat: d2.state })
    expect(plan.items[0].restSec).toBe(210)
    expect(plan.items[0].note).toContain('Помню')
    // взял верх — память и добавка к отдыху стираются
    const d3 = progressExercise(squat, [set(50, 8, 3), set(50, 8, 3), set(50, 8, 3)], d2.state, ctx)!
    expect(d3.state.restBonus).toBe(0)
    expect(d3.state.memo).toBeUndefined()
  })
  it('двойная прогрессия: верх диапазона → +шаг', () => {
    const curl = lowerA.items[3]
    const d = progressExercise({ ...curl, rir: 1 }, [set(30, 20, 1), set(30, 20, 1), set(30, 20, 1)], undefined, ctx)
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
    const d = progressExercise(bench, [set(55, 6, 3), set(55, 5, 2), set(55, 4, 0)], undefined, ctx)!
    expect(d.newKg).toBe(55)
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

describe('v4: кг вместо процентов, подходы, ноги', () => {
  it('совет «снимаем» пишет килограммы, без процентов', () => {
    const bench = planWorkout('upperA', dayInfo('2026-12-27'), {}).items[0]
    const a = adviseNextSet({ ...bench, rir: 2 }, set(62.5, 4, 0))
    expect(a.kg).toBe(57.5)
    expect(a.text).toContain('Снимаем 5 кг → 57,5 кг')
    expect(a.text).not.toContain('%')
  })
  it('гантели: шаг на каждую гантель', () => {
    const db = planWorkout('upperA', dayInfo('2026-12-27'), {}).items[2]
    const a = adviseNextSet({ ...db, rir: 2 }, set(16, 5, 0))
    expect(a.text).toContain('по 2 кг с каждой гантели')
  })
  it('добавленный подход не мешает прогрессии', () => {
    const curl = { ...planWorkout('lowerA', dayInfo('2026-12-28'), {}).items.find((i) => i.exercise.id === 'legCurl')!, rir: 1 }
    const more = { ...curl, sets: 4 }
    const d = progressExercise(more, [set(30, 20, 1), set(30, 20, 1), set(30, 20, 1), set(30, 14, 1)], undefined, { week: 3, light: false })
    expect(d?.newKg).toBe(35)
    expect(d?.reason).not.toContain('%')
  })
  it('ноги: присед-день без планки, с разгибанием ног и прессом', () => {
    const ids = planWorkout('lowerA', dayInfo('2026-12-28'), {}).items.map((i) => i.exercise.id)
    expect(ids).not.toContain('plank')
    expect(ids).toContain('legExt')
    expect(ids).toContain('legCurl')
    expect(ids).toContain('cableCrunch')
  })
})

describe('v4.1: суперсеты, разгон, лёгкая тренировка, перерыв', () => {
  const ctx = { week: 3, light: false }
  it('«легко» посреди упражнения не меняет вес', () => {
    const it0 = planWorkout('upperA', dayInfo('2026-12-27'), {}).items[1]
    const a = adviseNextSet({ ...it0, rir: 2 }, set(40, 10, 4))
    expect(a.kg).toBe(40)
    expect(a.text).toContain('Вес добавлю в следующий раз')
  })
  it('присед: все подходы легко → +5 кг', () => {
    const sq = planWorkout('lowerA', dayInfo('2026-12-28'), {}).items[0]
    const d = progressExercise(sq, [set(40, 7, 4), set(40, 7, 4), set(40, 7, 4)], undefined, ctx)
    expect(d?.newKg).toBe(45)
  })
  it('изоляция без разгона: легко, но не верх → держим', () => {
    const ext = planWorkout('lowerA', dayInfo('2026-12-28'), {}).items.find((i) => i.exercise.id === 'legExt')!
    expect(progressExercise(ext, [set(35, 14, 3), set(35, 14, 3), set(35, 14, 3)], undefined, ctx)?.newKg).toBe(35)
  })
  it('суперсеты и раздельные руки', () => {
    const a = planWorkout('lowerA', dayInfo('2026-12-28'), {}).items
    expect(a.filter((i) => i.superset === 'legs').map((i) => i.exercise.id)).toEqual(['legExt', 'legCurl'])
    const c = planWorkout('upperC', dayInfo('2027-01-01'), {}).items.map((i) => i.exercise.id)
    expect(c).toContain('barbellCurl')
    expect(c).toContain('frenchPress')
    expect(c).not.toContain('armsSuperset')
  })
  it('стартовые веса вместо «подбери» с пометкой', () => {
    const ext = planWorkout('lowerA', dayInfo('2026-12-28'), {}).items.find((i) => i.exercise.id === 'legExt')!
    expect(ext.kg).toBe(35)
    expect(ext.note).toContain('Вес примерный')
  })
  it('жим дважды на пределе → лёгкая тренировка; после лёгкой — сброс', () => {
    const b = planWorkout('upperA', dayInfo('2027-01-03'), {}).items[0]
    const d1 = progressExercise(b, [set(65, 4, 0), set(65, 4, 0), set(65, 4, 0), set(65, 4, 0)], undefined, ctx)!
    const d2 = progressExercise(b, [set(65, 4, 0), set(65, 4, 0), set(65, 4, 0), set(65, 4, 0)], d1.state, ctx)!
    expect(lightReason('upperA', { bench: d2.state })).toContain('Сегодня лёгкий')
    const d3 = progressExercise(b, [set(57.5, 4, 3)], d2.state, { week: 3, light: true })!
    expect(lightReason('upperA', { bench: d3.state })).toBeNull()
  })
  it('перерыв 8+ дней → вес ниже в кг', () => {
    const p = planWorkout('lowerA', { ...dayInfo('2027-01-04'), comeback: 10 }, { squat: { exerciseId: 'squat', weight: 60, failStreak: 0 } })
    expect(p.items[0].kg).toBe(52.5)
    expect(p.items[0].note).toContain('После перерыва 10 дн.: 52,5 кг вместо 60')
  })
})

describe('v4.3: плато', () => {
  it('3 тренировки без роста → снимаем вес и разгоняемся', () => {
    const it0 = { ...planWorkout('upperB', dayInfo('2026-12-23'), {}).items[2], rir: 2 }
    const ctx = { week: 3, light: false }
    const s = () => [set(70, 9, 2), set(70, 9, 2), set(70, 8, 2)]
    let st = progressExercise(it0, s(), undefined, ctx)!.state
    for (let i = 0; i < 2; i++) st = progressExercise(it0, s(), st, ctx)!.state
    const d = progressExercise(it0, s(), st, ctx)!
    expect(d.action).toBe('decrease')
    expect(d.newKg).toBe(60)
    expect(d.reason).toContain('Плато')
  })
  it('рост повторов — не плато', () => {
    const it0 = { ...planWorkout('upperB', dayInfo('2026-12-23'), {}).items[2], rir: 2 }
    const ctx = { week: 3, light: false }
    let st = progressExercise(it0, [set(70, 8, 2), set(70, 8, 2), set(70, 8, 2)], undefined, ctx)!.state
    for (let r = 9; r <= 11; r++) st = progressExercise(it0, [set(70, r, 2), set(70, r, 2), set(70, 8, 2)], st, ctx)!.state
    expect(st.stall).toBe(0)
  })
})

describe('замена упражнения', () => {
  it('замена получает своё упражнение, план по программе и вес от исходного', () => {
    const states = { squat: { exerciseId: 'squat', weight: 60, failStreak: 0 } } as never
    const p = planWorkout('lowerA', dayInfo('2026-12-28'), states, false, { squat: 'hackSquat' })
    const it = p.items[0]
    expect(it.exercise.id).toBe('hackSquat')
    expect(it.slot).toBe('squat')
    expect(it.swappedFrom?.id).toBe('squat')
    expect([it.sets, it.repsMin, it.repsMax]).toEqual([3, 6, 8])
    expect(it.kg).toBe(60)
    expect(it.note).toContain('Замена')
  })
  it('если у замены уже есть свой вес — берётся он', () => {
    const states = { squat: { exerciseId: 'squat', weight: 60, failStreak: 0 }, hackSquat: { exerciseId: 'hackSquat', weight: 90, failStreak: 0 } } as never
    const it = planWorkout('lowerA', dayInfo('2026-12-28'), states, false, { squat: 'hackSquat' }).items[0]
    expect(it.kg).toBe(90)
  })
  it('гантели пересчитываются в вес одной гантели', () => {
    expect(subStartKg('bench', EXERCISES.dbBench, 62.5)).toBe(22)
    expect(subStartKg('cableCrunch', EXERCISES.kneeRaise, 30)).toBe(0)
  })
  it('старая текстовая замена не ломает план', () => {
    const it = planWorkout('lowerA', dayInfo('2026-12-28'), {}, false, { squat: 'Гоблет-присед' }).items[0]
    expect(it.exercise.id).toBe('squat')
  })
  it('у каждой замены есть фото-инструкция и нет дублей в дне', () => {
    for (const [orig, alts] of Object.entries(ALTS)) {
      expect(EXERCISES[orig]).toBeTruthy()
      for (const [id] of alts) {
        expect(EXERCISES[id], id).toBeTruthy()
        expect(HOWTO[id], id).toBeTruthy()
      }
    }
  })
})

describe('мало времени и отстающее упражнение', () => {
  it('короткая тренировка: базовые как есть, вспомогательные по 2 подхода суперсетами, ~40–50 мин', () => {
    for (const day of ['upperA', 'lowerA', 'upperB', 'lowerB', 'upperC'] as const) {
      const full = planWorkout(day, dayInfo('2026-12-28'), {})
      const short = planWorkout(day, dayInfo('2026-12-28'), {}, false, {}, { short: true })
      expect(short.short).toBe(true)
      for (const [i, it] of short.items.entries()) {
        if (it.exercise.main) expect(it.sets).toBe(full.items[i].sets)
        else {
          expect(it.sets).toBeLessThanOrEqual(2)
          expect(it.baseSets).toBe(full.items[i].baseSets)
        }
      }
      const m = estimateMin(short.items)
      expect(m, day).toBeLessThanOrEqual(50)
      expect(m).toBeLessThan(estimateMin(full.items))
    }
  })
  it('упражнение без роста веса дольше всех — тренер предлагает замену', () => {
    const states = { rdl: { exerciseId: 'rdl', weight: 50, failStreak: 0, noUp: LAG_SESSIONS + 1 }, squat: { exerciseId: 'squat', weight: 60, failStreak: 0, noUp: LAG_SESSIONS } } as never
    const p = planWorkout('lowerA', dayInfo('2026-12-28'), states)
    expect(p.laggard).toContain('Румынская тяга')
    expect(p.laggard).toContain('замену')
    expect(p.items[1].note).toContain('дольше остальных')
  })
})

describe('жим по таблице учитывает прошлый раз', () => {
  it('не добрал — вес недели не растёт', () => {
    const p = planWorkout('upperA', dayInfo('2026-12-13'), { bench: { exerciseId: 'bench', weight: 55, failStreak: 1 } })
    expect(p.items[0].kg).toBe(55)
    expect(p.items[0].note).toContain('прошлый жим не добран')
  })
  it('взял — идём по таблице', () => {
    const p = planWorkout('upperA', dayInfo('2026-12-13'), { bench: { exerciseId: 'bench', weight: 57.5, failStreak: 0 } })
    expect(p.items[0].kg).toBe(57.5)
  })
})

describe('прогрессия по моим подходам', () => {
  const inc = { ...planWorkout('upperB', dayInfo('2026-12-23'), {}).items[1], rir: 2 }
  it('цель на каждый подход: тот же вес → +1, не выше верха', () => {
    const it0 = { ...inc, kg: 20, sets: 3, repsMin: 8, repsMax: 10 }
    expect(repTargets(it0, [set(20, 10, 2), set(20, 9, 2), set(20, 8, 2)])).toEqual([10, 10, 9])
    expect(repTargets(it0, [set(18, 10, 2)])).toBeNull()
  })
  it('первый подход сильно легче цели → вес сразу вверх', () => {
    const a = adviseNextSet({ ...inc, kg: 20, repsMin: 8, repsMax: 10 }, set(20, 14, 4))
    expect(a.kind).toBe('up')
    expect(a.kg).toBe(22)
  })
  it('во всех подходах на 2+ больше верха → два шага', () => {
    const it0 = { ...inc, kg: 20, sets: 2, baseSets: 2, repsMin: 8, repsMax: 10 }
    const d = progressExercise(it0, [set(20, 12, 3), set(20, 12, 3)], undefined, { week: 3, light: false })!
    expect(d.newKg).toBe(24)
  })
})
