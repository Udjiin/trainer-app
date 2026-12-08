import type { DayId } from '../data/program'

export interface Checkin {
  sleep: number
  feel: number
  pain: number
  painWhere?: string
}

export interface Workout {
  id?: number
  date: string
  week: number
  cycle: number
  dayId: DayId
  status: 'active' | 'done'
  light: boolean
  test: boolean
  checkin: Checkin
  startedAt: number
  finishedAt?: number
  effort?: number
  notes?: string
  /** exerciseId -> название замены */
  swaps: Record<string, string>
  skipped: string[]
  verdict?: string[]
  /** базовый 1ПМ жима в этом цикле (для цикла 2+) */
  benchBase?: number
  /** порядок упражнений, если менялся на ходу */
  order?: string[]
  /** exerciseId -> сколько подходов добавлено (+) или убрано (−) вручную */
  extraSets?: Record<string, number>
  /** когда тренировку меняли в последний раз (для слияния синка) */
  updatedAt?: number
  /** дней с прошлой тренировки, если перерыв 8+ (веса на первую тренировку ниже) */
  comeback?: number
  /** короткая тренировка («мало времени») */
  short?: boolean
}

export interface SetLog {
  id?: number
  workoutId: number
  exerciseId: string
  setIndex: number
  weight: number
  reps: number
  rir: number | null
  pain: number
  at: number
  /** когда подход исправляли (для слияния синка) */
  editedAt?: number
}

export interface ExerciseState {
  exerciseId: string
  weight: number | null
  failStreak: number
  holdKg?: number | null
  bestE1rm?: number
  updatedAt?: number
  /** сколько тренировок подряд базовое упражнение шло на пределе / с недобором */
  struggle?: number
  /** плато: тренировок подряд без роста веса и повторов; и последний результат для сравнения */
  stall?: number
  lastKg?: number
  lastReps?: number
  /** что тренер запомнил с прошлого раза — показывается в следующем плане */
  memo?: string
  /** сколько тренировок подряд проседает только последний подход */
  tailFail?: number
  /** добавка к отдыху, сек (после повторных срывов последнего подхода) */
  restBonus?: number
  /** тренировок подряд без повышения веса */
  noUp?: number
}

export interface BodyMetric {
  date: string
  weightKg?: number
  waistCm?: number
}

export interface CoachEvent {
  id?: number
  date: string
  workoutId: number
  exerciseId: string
  action: 'increase' | 'keep' | 'decrease'
  oldKg: number | null
  newKg: number | null
  reason: string
}
