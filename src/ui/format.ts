import type { PlannedItem } from '../engine/coach'
import { fmtKg } from '../engine/coach'

export function plural(n: number, one: string, few: string, many: string) {
  const a = Math.abs(n) % 100
  const b = a % 10
  if (a > 10 && a < 20) return many
  if (b === 1) return one
  if (b >= 2 && b <= 4) return few
  return many
}

export function repsRange(it: Pick<PlannedItem, 'repsMin' | 'repsMax'>) {
  return it.repsMin === it.repsMax ? `${it.repsMin}` : `${it.repsMin}–${it.repsMax}`
}

/** «4 подхода по 5 раз» / «3 подхода по 8–12 раз» / «3 подхода по 30 м» */
export function setsText(it: PlannedItem) {
  const unit = it.exercise.unit === 'm' ? 'м' : it.exercise.unit === 's' ? 'с' : 'раз'
  const side = it.exercise.perSide ? ' на сторону' : ''
  return `${it.sets} ${plural(it.sets, 'подход', 'подхода', 'подходов')} по ${repsRange(it)} ${unit}${side}`
}

/** «62,5 кг» / «по 18 кг» (гантели) / «свой вес» / «подбери» */
export function weightText(it: PlannedItem): string {
  if (it.exercise.bodyweight) return it.kg ? `+${fmtKg(it.kg)} кг` : 'свой вес'
  if (it.kg === null) return 'подбери'
  return it.exercise.dumbbellPair ? `2 × ${fmtKg(it.kg)} кг` : `${fmtKg(it.kg)} кг`
}

export function restText(sec: number) {
  if (sec < 60) return `${sec} с`
  const m = Math.floor(sec / 60)
  const r = sec % 60
  return r ? `${m} мин ${r} с` : `${m} мин`
}

/** Запас повторов человеческим языком */
export function rirText(rir: number | null) {
  if (rir === null) return null
  if (rir === 0) return 'до предела'
  if (rir >= 4) return 'легко, с большим запасом'
  return `оставь ${rir} ${plural(rir, 'повтор', 'повтора', 'повторов')} в запасе`
}
