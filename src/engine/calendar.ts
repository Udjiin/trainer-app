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

// ---------- перенос дней (сдвиг недели после пропуска) ----------

/** Дата → что в этот день вместо обычного расписания. Загружается из meta 'schedule' при старте. */
let overrides: Record<string, SlotId> = {}
export function setOverrides(o: Record<string, SlotId> | null | undefined) {
  overrides = o ?? {}
}
export function getOverrides() {
  return overrides
}

export function baseSlot(date: string, start: string = START_DATE): SlotId {
  const offset = daysBetween(start, date)
  return WEEK_SLOTS[((offset % 7) + 7) % 7]
}

const PRIORITY: SlotId[] = ['upperA', 'lowerA', 'upperB', 'lowerB', 'upperC']
const isLegs = (s: SlotId) => s === 'lowerA' || s === 'lowerB'

/**
 * Сдвиг недели: пропущенные тренировки (до сегодня, не сделаны) и оставшиеся (с сегодня до конца недели)
 * раскладываются заново с сегодняшнего дня. Без двух дней ног подряд и без трёх тренировок подряд, если есть запас.
 * Если не влезает — выпадают наименее важные (сначала «руки и осанка»).
 * Возвращает новые назначения по датам и список выпавших.
 */
export function planShift(today: string, weekDays: string[], isDone: (iso: string) => boolean): { assign: Record<string, SlotId>; dropped: SlotId[] } | null {
  const slotOf = (iso: string) => overrides[iso] ?? baseSlot(iso)
  const isTrain = (s: SlotId) => !s.startsWith('rest')
  const missedDays = weekDays.filter((d) => d < today && isTrain(slotOf(d)) && !isDone(d))
  if (!missedDays.length) return null
  const ahead = weekDays.filter((d) => d >= today && !isDone(d))
  let work: SlotId[] = [...missedDays, ...ahead.filter((d) => isTrain(slotOf(d)))].map(slotOf)
  // порядок по программе
  work.sort((a, b) => PRIORITY.indexOf(a) - PRIORITY.indexOf(b))
  const dropped: SlotId[] = []
  while (work.length > ahead.length) {
    const worst = [...work].sort((a, b) => PRIORITY.indexOf(b) - PRIORITY.indexOf(a))[0]
    work = work.filter((w) => w !== worst)
    dropped.push(worst)
  }
  const assign: Record<string, SlotId> = {}
  for (const d of missedDays) assign[d] = 'rest'
  if (!ahead.length) return null
  const prevDay = addDays(ahead[0], -1)
  let prev: SlotId | null = weekDays.includes(prevDay) && isDone(prevDay) ? slotOf(prevDay) : null
  let streak = prev && isTrain(prev) ? 1 : 0
  const queue = [...work]
  ahead.forEach((d, i) => {
    const daysLeft = ahead.length - i
    let pick: SlotId | null = null
    if (queue.length) {
      const slack = daysLeft > queue.length
      // не ставим ноги после ног: берём следующую тренировку верха, если есть
      let idx = 0
      if (prev && isLegs(prev) && isLegs(queue[0])) {
        const up = queue.findIndex((q) => !isLegs(q))
        if (up >= 0) idx = up
        else if (slack) idx = -1
      }
      if (idx >= 0 && !(slack && streak >= 2)) pick = queue.splice(idx, 1)[0]
    }
    assign[d] = pick ?? (i === ahead.length - 1 ? 'restPadel' : 'rest')
    streak = pick ? streak + 1 : 0
    prev = pick
  })
  return { assign, dropped }
}

export function dayInfo(date: string, start: string = START_DATE): DayInfo {
  const offset = daysBetween(start, date)
  const started = offset >= 0
  const absWeek = Math.floor(offset / 7)
  const week = started ? (absWeek % CYCLE_WEEKS) + 1 : 0
  const cycle = started ? Math.floor(absWeek / CYCLE_WEEKS) + 1 : 0
  const slot = overrides[date] ?? WEEK_SLOTS[((offset % 7) + 7) % 7]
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
