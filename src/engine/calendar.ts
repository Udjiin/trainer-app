import { CYCLE_WEEKS, DELOAD_WEEKS, START_DATE, TEST_DATE, WEEK_SLOTS, type SlotId } from '../data/program'

const DAY_MS = 86_400_000

/** Локальная дата в формате YYYY-MM-DD. */
export function isoDate(d: Date = new Date()): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export function parseIso(s: string): Date {
  const [y, m, d] = s.split('-').map(Number)
  return new Date(y, m - 1, d)
}

export function addDays(iso: string, n: number): string {
  const d = parseIso(iso)
  d.setDate(d.getDate() + n)
  return isoDate(d)
}

export function daysBetween(a: string, b: string): number {
  return Math.round((parseIso(b).getTime() - parseIso(a).getTime()) / DAY_MS)
}

export interface DayInfo {
  date: string
  /** дней с начала программы, может быть отрицательным */
  offset: number
  /** неделя внутри цикла 1–12, 0 до старта */
  week: number
  cycle: number
  slot: SlotId
  isDeload: boolean
  isTest: boolean
  started: boolean
}

export function dayInfo(date: string, start: string = START_DATE): DayInfo {
  const offset = daysBetween(start, date)
  const started = offset >= 0
  const absWeek = Math.floor(offset / 7)
  const week = started ? (absWeek % CYCLE_WEEKS) + 1 : 0
  const cycle = started ? Math.floor(absWeek / CYCLE_WEEKS) + 1 : 0
  const slot = WEEK_SLOTS[((offset % 7) + 7) % 7]
  return {
    date,
    offset,
    week,
    cycle,
    slot,
    isDeload: DELOAD_WEEKS.includes(week),
    isTest: date === TEST_DATE || (week === 12 && slot === 'upperC'),
    started,
  }
}

export function weekDates(week: number, cycle = 1, start: string = START_DATE): string[] {
  const first = addDays(start, ((cycle - 1) * CYCLE_WEEKS + (week - 1)) * 7)
  return Array.from({ length: 7 }, (_, i) => addDays(first, i))
}

const WD = ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб']
const MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря']
const MONTHS_SHORT = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек']

export function weekdayShort(iso: string): string {
  return WD[parseIso(iso).getDay()]
}

export function humanDate(iso: string): string {
  const d = parseIso(iso)
  return `${d.getDate()} ${MONTHS[d.getMonth()]}`
}

export function shortDate(iso: string): string {
  const d = parseIso(iso)
  return `${d.getDate()} ${MONTHS_SHORT[d.getMonth()]}`
}
