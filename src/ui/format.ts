import type { PlannedItem } from '../engine/coach'
import type { Exercise } from '../data/program'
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
  const ex = it.exercise
  const side = ex.perSide
    ? ex.group === 'single' ? ' на каждую ногу' : ' на каждую руку'
    : ex.dumbbellPair ? ' (обе руки вместе)' : ''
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

/** Когда заканчивать подход — простыми словами */
export function rirText(rir: number | null) {
  if (rir === null) return null
  if (rir === 0) return 'Каждый подход — до предела, но чисто'
  if (rir >= 4) return 'Подходы лёгкие, с большим запасом сил'
  return `Заканчивай подход, когда можешь ещё ~${rir} ${plural(rir, 'раз', 'раза', 'раз')}`
}

/** Пояснение к весу: штанга — вместе с грифом, гантели — вес одной */
export function weightHint(ex: Exercise, kg: number | null): string | null {
  if (kg === null || kg <= 0) return null
  if (ex.barbell === 'olympic') {
    if (kg <= 20) return 'пустой гриф 20 кг'
    const side = String(Math.round(((kg - 20) / 2) * 100) / 100).replace('.', ',')
    return `гриф 20 + по ${side} кг на сторону`
  }
  if (ex.barbell === 'ez') return 'вместе с грифом'
  if (ex.dumbbellPair) return `каждая гантель ${fmtKg(kg)} кг`
  return null
}

/** Подпись поля веса при записи подхода */
export function kgFieldLabel(ex: Exercise): string {
  if (ex.bodyweight) return 'доп. кг'
  if (ex.barbell) return 'кг с грифом'
  if (ex.dumbbellPair) return 'кг 1 гантели'
  return 'кг'
}

/** Коротко для списков: «3 подхода · 8–12 раз» */
export function setsShort(it: PlannedItem) {
  const unit = it.exercise.unit === 'm' ? 'м' : it.exercise.unit === 's' ? 'с' : 'раз'
  return `${it.sets} ${plural(it.sets, 'подход', 'подхода', 'подходов')} · ${repsRange(it)} ${unit}`
}
