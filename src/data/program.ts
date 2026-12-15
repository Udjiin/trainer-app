// Программа v1 (сплит «верх/низ»: каждая мышца 2 раза в неделю): 12 недель, 5 тренировок в неделю. Источник: документ «Персональный тренер: программа v1».

export type Progression = 'bench_heavy' | 'linear' | 'double' | 'pullup' | 'none'
export type DayId = 'upperA' | 'lowerA' | 'upperB' | 'lowerB' | 'upperC'
export type SlotId = DayId | 'rest' | 'restPadel'

export type MovementGroup =
  | 'hpress'
  | 'incline'
  | 'vpress'
  | 'vpull'
  | 'hpull'
  | 'squat'
  | 'hinge'
  | 'single'
  | 'hams'
  | 'reardelt'
  | 'core'
  | 'arms'
  | 'other'

export interface Exercise {
  id: string
  name: string
  short?: string
  group: MovementGroup
  progression: Progression
  stepKg: number
  /** единица «повторов»: повторы, метры или секунды */
  unit?: 'reps' | 'm' | 's'
  perSide?: boolean
  dumbbellPair?: boolean
  /** штанга: olympic — гриф 20 кг, ez — изогнутый/прямой лёгкий гриф (вес грифа разный) */
  barbell?: 'olympic' | 'ez'
  bodyweight?: boolean
  /** базовое упражнение со штангой: во вкатывание остаётся 3 подхода */
  main?: boolean
  /** стартовый вес для замены, если пересчитать от исходного нельзя */
  defaultKg?: number
}

export interface Prescription {
  exerciseId: string
  sets: number
  repsMin: number
  repsMax: number
  rir: number | null
  restSec: number
  startKg: number | null
  /** стартовый вес — примерная оценка, первый подход пробный */
  guess?: boolean
  /** упражнения с одинаковой меткой идут суперсетом: подход одного, сразу подход другого, потом отдых */
  superset?: string
}

export interface DayPlan {
  id: DayId
  title: string
  /** короткая подпись для клеток календаря */
  short: string
  subtitle: string
  focus: string
  items: Prescription[]
}

export const EXERCISES: Record<string, Exercise> = {
  bench: { id: 'bench', name: 'Жим штанги лёжа', short: 'Жим лёжа', group: 'hpress', progression: 'bench_heavy', stepKg: 2.5, main: true, barbell: 'olympic' },
  chestRow: { id: 'chestRow', name: 'Тяга Т-грифа / гантелей с упором грудью', short: 'Тяга с упором', group: 'hpull', progression: 'double', stepKg: 2.5 },
  seatedDbPress: { id: 'seatedDbPress', name: 'Жим гантелей сидя', group: 'vpress', progression: 'double', stepKg: 2, dumbbellPair: true },
  pullup: { id: 'pullup', name: 'Подтягивания', group: 'vpull', progression: 'pullup', stepKg: 2.5, bodyweight: true },
  triPushdown: { id: 'triPushdown', name: 'Разгибания рук на блоке (канат)', short: 'Разгибания на блоке', group: 'arms', progression: 'double', stepKg: 2.5 },
  facePull: { id: 'facePull', name: 'Тяга каната к лицу (face pull)', short: 'Face pull', group: 'reardelt', progression: 'double', stepKg: 2.5 },

  squat: { id: 'squat', name: 'Приседания со штангой', short: 'Присед', group: 'squat', progression: 'double', main: true, stepKg: 2.5, barbell: 'olympic' },
  rdl: { id: 'rdl', name: 'Румынская тяга со штангой', short: 'Румынская тяга', group: 'hinge', progression: 'double', main: true, stepKg: 2.5, barbell: 'olympic' },
  bulgarian: { id: 'bulgarian', name: 'Болгарские выпады с гантелями', short: 'Болгарские выпады', group: 'single', progression: 'double', stepKg: 2, perSide: true, dumbbellPair: true },
  legCurl: { id: 'legCurl', name: 'Сгибание ног в тренажёре', short: 'Сгибание ног', group: 'hams', progression: 'double', stepKg: 5 },
  calfRaise: { id: 'calfRaise', name: 'Подъём на носки стоя', short: 'Икры', group: 'other', progression: 'double', stepKg: 5 },
  plank: { id: 'plank', name: 'Планка', group: 'core', progression: 'double', stepKg: 0, unit: 's', bodyweight: true },

  pauseBench: { id: 'pauseBench', name: 'Жим лёжа с паузой 1 с', short: 'Жим с паузой', group: 'hpress', progression: 'double', main: true, stepKg: 2.5, barbell: 'olympic' },
  inclineDb: { id: 'inclineDb', name: 'Жим гантелей на наклонной (30°)', short: 'Наклонный жим гантелей', group: 'incline', progression: 'double', stepKg: 2, dumbbellPair: true },
  latPulldown: { id: 'latPulldown', name: 'Тяга верхнего блока широким хватом', short: 'Верхний блок', group: 'vpull', progression: 'double', stepKg: 5 },
  cableRow: { id: 'cableRow', name: 'Тяга горизонтального блока к поясу', short: 'Горизонтальный блок', group: 'hpull', progression: 'double', stepKg: 5 },
  lateralRaise: { id: 'lateralRaise', name: 'Махи гантелями в стороны', short: 'Махи в стороны', group: 'other', progression: 'double', stepKg: 1, dumbbellPair: true },
  inclineCurl: { id: 'inclineCurl', name: 'Сгибания с гантелями на наклонной', short: 'Бицепс на наклонной', group: 'arms', progression: 'double', stepKg: 1, dumbbellPair: true },

  backExt: { id: 'backExt', name: 'Гиперэкстензия', group: 'hinge', progression: 'double', stepKg: 2.5, bodyweight: true },
  legPress: { id: 'legPress', name: 'Жим ногами', group: 'squat', progression: 'double', stepKg: 10 },
  hipThrust: { id: 'hipThrust', name: 'Ягодичный мост со штангой', short: 'Ягодичный мост', group: 'hinge', progression: 'double', stepKg: 5, barbell: 'olympic' },
  legExt: { id: 'legExt', name: 'Разгибание ног в тренажёре', short: 'Разгибание ног', group: 'other', progression: 'double', stepKg: 5 },
  hangingLeg: { id: 'hangingLeg', name: 'Подъём ног в висе', group: 'core', progression: 'double', stepKg: 0, bodyweight: true },
  cableCrunch: { id: 'cableCrunch', name: 'Скручивания на верхнем блоке', short: 'Скручивания на блоке', group: 'core', progression: 'double', stepKg: 5 },

  closeGrip: { id: 'closeGrip', name: 'Жим лёжа узким хватом', short: 'Узкий жим', group: 'hpress', progression: 'double', main: true, stepKg: 2.5, barbell: 'olympic' },
  neutralPullup: { id: 'neutralPullup', name: 'Подтягивания нейтральным хватом', short: 'Подтягивания нейтр.', group: 'vpull', progression: 'pullup', stepKg: 2.5, bodyweight: true },
  dips: { id: 'dips', name: 'Отжимания на брусьях', short: 'Брусья', group: 'hpress', progression: 'pullup', stepKg: 2.5, bodyweight: true },
  oneArmRow: { id: 'oneArmRow', name: 'Тяга гантели одной рукой', short: 'Тяга гантели', group: 'hpull', progression: 'double', stepKg: 2, perSide: true },
  reverseFly: { id: 'reverseFly', name: 'Обратная разводка в тренажёре', short: 'Задняя дельта', group: 'reardelt', progression: 'double', stepKg: 2.5 },
  barbellCurl: { id: 'barbellCurl', name: 'Сгибания штанги стоя', short: 'Бицепс со штангой', group: 'arms', progression: 'double', stepKg: 2.5, barbell: 'ez' },
  frenchPress: { id: 'frenchPress', name: 'Французский жим лёжа (EZ-гриф)', short: 'Французский жим', group: 'arms', progression: 'double', stepKg: 2.5, barbell: 'ez' },

  // ---- замены (своё фото, инструкция, вес и прогрессия) ----
  smithBench: { id: 'smithBench', name: 'Жим лёжа в Смите', short: 'Жим в Смите', group: 'hpress', progression: 'double', stepKg: 2.5, defaultKg: 50 },
  dbBench: { id: 'dbBench', name: 'Жим гантелей лёжа', short: 'Жим гантелей', group: 'hpress', progression: 'double', stepKg: 2, dumbbellPair: true, defaultKg: 22 },
  machineChest: { id: 'machineChest', name: 'Жим от груди в тренажёре', short: 'Жим в тренажёре', group: 'hpress', progression: 'double', stepKg: 5, defaultKg: 50 },
  inclineBarbell: { id: 'inclineBarbell', name: 'Жим штанги на наклонной', short: 'Наклонный жим штанги', group: 'incline', progression: 'double', stepKg: 2.5, defaultKg: 40, barbell: 'olympic' },
  smithIncline: { id: 'smithIncline', name: 'Жим на наклонной в Смите', short: 'Наклонный в Смите', group: 'incline', progression: 'double', stepKg: 2.5, defaultKg: 40 },
  militaryPress: { id: 'militaryPress', name: 'Армейский жим стоя', short: 'Армейский жим', group: 'vpress', progression: 'double', stepKg: 2.5, defaultKg: 35, barbell: 'olympic' },
  machineShoulder: { id: 'machineShoulder', name: 'Жим вверх в тренажёре', short: 'Жим вверх в тренажёре', group: 'vpress', progression: 'double', stepKg: 5, defaultKg: 40 },
  closeLatPulldown: { id: 'closeLatPulldown', name: 'Тяга верхнего блока узким хватом', short: 'Верхний блок узко', group: 'vpull', progression: 'double', stepKg: 5, defaultKg: 60 },
  machineRow: { id: 'machineRow', name: 'Тяга в рычажном тренажёре', short: 'Тяга в тренажёре', group: 'hpull', progression: 'double', stepKg: 5, defaultKg: 40 },
  overheadTri: { id: 'overheadTri', name: 'Разгибания из-за головы на блоке', short: 'Трицепс из-за головы', group: 'arms', progression: 'double', stepKg: 2.5, defaultKg: 15 },
  dbCurl: { id: 'dbCurl', name: 'Сгибания с гантелями стоя', short: 'Бицепс с гантелями', group: 'arms', progression: 'double', stepKg: 1, dumbbellPair: true, defaultKg: 10 },
  hammerCurl: { id: 'hammerCurl', name: 'Молотки с гантелями', short: 'Молотки', group: 'arms', progression: 'double', stepKg: 1, dumbbellPair: true, defaultKg: 12 },
  cableCurl: { id: 'cableCurl', name: 'Сгибания на нижнем блоке', short: 'Бицепс на блоке', group: 'arms', progression: 'double', stepKg: 2.5, defaultKg: 20 },
  rearDeltDb: { id: 'rearDeltDb', name: 'Махи гантелями в наклоне', short: 'Махи в наклоне', group: 'reardelt', progression: 'double', stepKg: 1, dumbbellPair: true, defaultKg: 6 },
  cableLateral: { id: 'cableLateral', name: 'Отведение руки на нижнем блоке', short: 'Махи на блоке', group: 'other', progression: 'double', stepKg: 2.5, perSide: true, defaultKg: 5 },
  smithSquat: { id: 'smithSquat', name: 'Приседания в Смите', short: 'Присед в Смите', group: 'squat', progression: 'double', stepKg: 2.5, defaultKg: 40 },
  hackSquat: { id: 'hackSquat', name: 'Гакк-приседания в тренажёре', short: 'Гакк-присед', group: 'squat', progression: 'double', stepKg: 5, defaultKg: 40 },
  gobletSquat: { id: 'gobletSquat', name: 'Гоблет-присед с гантелью', short: 'Гоблет-присед', group: 'squat', progression: 'double', stepKg: 2, defaultKg: 20 },
  dbRdl: { id: 'dbRdl', name: 'Румынская тяга с гантелями', short: 'Румынская с гантелями', group: 'hinge', progression: 'double', stepKg: 2, dumbbellPair: true, defaultKg: 16 },
  dbLunge: { id: 'dbLunge', name: 'Выпады с гантелями', short: 'Выпады', group: 'single', progression: 'double', stepKg: 2, perSide: true, dumbbellPair: true, defaultKg: 10 },
  stepUp: { id: 'stepUp', name: 'Зашагивания на тумбу с гантелями', short: 'Зашагивания', group: 'single', progression: 'double', stepKg: 2, perSide: true, dumbbellPair: true, defaultKg: 8 },
  seatedLegCurl: { id: 'seatedLegCurl', name: 'Сгибание ног сидя', short: 'Сгибание сидя', group: 'hams', progression: 'double', stepKg: 5, defaultKg: 30 },
  seatedCalf: { id: 'seatedCalf', name: 'Подъём на носки сидя', short: 'Икры сидя', group: 'other', progression: 'double', stepKg: 5, defaultKg: 30 },
  legPressCalf: { id: 'legPressCalf', name: 'Икры в тренажёре для жима ногами', short: 'Икры в жиме ногами', group: 'other', progression: 'double', stepKg: 10, defaultKg: 80 },
  machineCrunch: { id: 'machineCrunch', name: 'Скручивания в тренажёре', short: 'Пресс в тренажёре', group: 'core', progression: 'double', stepKg: 5, defaultKg: 30 },
  kneeRaise: { id: 'kneeRaise', name: 'Подъём коленей в упоре на локтях', short: 'Колени в упоре', group: 'core', progression: 'double', stepKg: 0, bodyweight: true, defaultKg: 0 },

  /** старое объединённое упражнение — осталось для истории */
  armsSuperset: { id: 'armsSuperset', name: 'Суперсет: сгибания штанги + французский жим', short: 'Суперсет на руки', group: 'arms', progression: 'double', stepKg: 2.5 },
}

const p = (
  exerciseId: string,
  sets: number,
  repsMin: number,
  repsMax: number,
  rir: number | null,
  restSec: number,
  startKg: number | null = null,
): Prescription => ({ exerciseId, sets, repsMin, repsMax, rir, restSec, startKg })

/** Стартовый вес-оценка (по силовым Eugene: жим 70×3, верхний блок 100×5). */
const g = (pr: Prescription, kg: number): Prescription => ({ ...pr, startKg: kg, guess: true })
/** Пометить упражнение как часть суперсета. */
const ss = (pr: Prescription, tag: string): Prescription => ({ ...pr, superset: tag })

export const DAYS: Record<DayId, DayPlan> = {
  upperA: {
    id: 'upperA',
    title: 'Верх: тяжёлый жим',
    short: 'Верх',
    subtitle: 'Грудь, спина, плечи, трицепс',
    focus: 'тяжёлый жим лёжа, спина, плечи',
    items: [
      p('bench', 4, 5, 7, 2, 180, 62.5),
      g(p('chestRow', 3, 8, 12, 2, 120), 30),
      p('seatedDbPress', 3, 8, 12, 2, 120, 16),
      p('pullup', 3, 6, 10, 2, 120),
      g(p('triPushdown', 3, 12, 20, 1, 75), 20),
      g(p('facePull', 3, 12, 20, 1, 60), 20),
    ],
  },
  lowerA: {
    id: 'lowerA',
    title: 'Ноги: присед',
    short: 'Ноги',
    subtitle: 'Квадрицепс, ягодицы, задняя поверхность, пресс',
    focus: 'присед, ягодицы, кор',
    items: [
      p('squat', 3, 6, 8, 2, 180, 40),
      p('rdl', 3, 8, 10, 2, 120, 40),
      p('bulgarian', 3, 8, 12, 2, 90, 10),
      ss(g(p('legExt', 3, 12, 20, 1, 75), 35), 'legs'),
      ss(g(p('legCurl', 3, 12, 20, 1, 75), 30), 'legs'),
      g(p('calfRaise', 3, 12, 20, 1, 60), 40),
      g(p('cableCrunch', 3, 12, 20, 1, 60), 30),
    ],
  },
  upperB: {
    id: 'upperB',
    title: 'Верх: объём',
    short: 'Верх',
    subtitle: 'Грудь, спина, средняя дельта, бицепс',
    focus: 'жим с паузой, широчайшие, плечи',
    items: [
      p('pauseBench', 3, 8, 10, 2, 150, 45),
      p('inclineDb', 3, 8, 12, 2, 120, 20),
      p('latPulldown', 3, 8, 12, 2, 120, 70),
      g(p('cableRow', 3, 10, 15, 2, 90), 50),
      g(p('lateralRaise', 4, 12, 20, 1, 60), 8),
      g(p('inclineCurl', 3, 12, 20, 1, 60), 10),
    ],
  },
  lowerB: {
    id: 'lowerB',
    title: 'Ноги: задняя поверхность',
    short: 'Ноги',
    subtitle: 'Задняя поверхность, ягодицы, квадрицепс, пресс',
    focus: 'задняя поверхность бедра, ягодицы, пресс',
    items: [
      g(p('legPress', 3, 10, 15, 2, 120), 80),
      p('backExt', 3, 10, 15, 2, 90, 0),
      g(p('legCurl', 3, 12, 20, 1, 75), 30),
      g(p('legExt', 3, 12, 20, 1, 60), 35),
      p('hangingLeg', 3, 8, 15, 1, 60),
      g(p('cableCrunch', 3, 12, 20, 1, 60), 30),
    ],
  },
  upperC: {
    id: 'upperC',
    title: 'Верх: руки и осанка',
    short: 'Верх',
    subtitle: 'Трицепс, бицепс, спина, плечи',
    focus: 'узкий жим, руки, средняя и задняя дельта',
    items: [
      p('closeGrip', 3, 8, 10, 2, 150, 42.5),
      p('neutralPullup', 3, 6, 10, 2, 120),
      g(p('lateralRaise', 3, 12, 20, 1, 60), 8),
      g(p('reverseFly', 3, 15, 20, 1, 60), 30),
      ss(g(p('barbellCurl', 3, 10, 15, 1, 75), 25), 'arms'),
      ss(g(p('frenchPress', 3, 10, 15, 1, 75), 20), 'arms'),
    ],
  },
}

/** Неделя начинается с воскресенья 2026-12-06. Индекс = день недели от старта (0 = Вс). */
export const WEEK_SLOTS: SlotId[] = ['upperA', 'lowerA', 'rest', 'upperB', 'lowerB', 'upperC', 'restPadel']
export const START_DATE = '2026-12-06'
export const CYCLE_WEEKS = 12

// ---------- мезоцикл 6 недель (цикл 12 недель = 2 мезоцикла) ----------

export type Phase = 'runin' | 'accum' | 'peak' | 'deload'
export const PHASE_NAME: Record<Phase, string> = { runin: 'Вкатывание', accum: 'Накопление', peak: 'Пик', deload: 'Разгрузка' }

/** Фаза недели. Вкатывание — только в первые 2 недели самого первого цикла. */
export function weekPhase(week: number, cycle = 1): Phase {
  if (week === 6 || week === 12) return 'deload'
  if (week === 5 || week === 11) return 'peak'
  if (cycle <= 1 && week <= 2) return 'runin'
  return 'accum'
}

/** Запас повторов для базовых упражнений по неделям; изоляция — на 1 меньше. */
export const WEEK_RIR: Record<number, number> = { 1: 3, 2: 3, 3: 2, 4: 2, 5: 1, 6: 4, 7: 3, 8: 3, 9: 2, 10: 2, 11: 1, 12: 4 }

export interface BenchWeek {
  sets: number
  repsMin: number
  repsMax: number
  kg: number
}

/** Тяжёлый жим: первые 4 недели первого цикла по таблице, дальше двойная прогрессия 4 × 5–7. */
export const BENCH_START: Record<number, BenchWeek> = {
  1: { sets: 3, repsMin: 6, repsMax: 6, kg: 55 },
  2: { sets: 3, repsMin: 6, repsMax: 6, kg: 57.5 },
  3: { sets: 4, repsMin: 5, repsMax: 6, kg: 60 },
  4: { sets: 4, repsMin: 5, repsMax: 7, kg: 62.5 },
}

/** Цель цикла: +7% к базе (для цикла 1 — 82,5). */
export function cycleGoal(base: number = START_E1RM): number {
  return Math.abs(base - START_E1RM) < 0.01 ? BENCH_CYCLE_GOAL : Math.round((base * 1.07) / 2.5) * 2.5
}

export const DELOAD_WEEKS = [6, 12]
export const TEST_DATE = '2027-02-26'
export const BENCH_GOAL = 100
export const BENCH_CYCLE_GOAL = 82.5
export const START_E1RM = 77
export const BODY_START = 81
export const BODY_GOAL: [number, number] = [85, 90]

/**
 * Замены для каждого упражнения: [id замены, коэффициент веса от исходного].
 * Коэффициент нужен для первого раза: дальше у замены свой вес и своя прогрессия.
 * null — вес не пересчитывается (берётся defaultKg замены).
 */
export const ALTS: Record<string, [string, number | null][]> = {
  bench: [['smithBench', 0.9], ['dbBench', 0.36], ['machineChest', 0.9]],
  pauseBench: [['smithBench', 1], ['dbBench', 0.4], ['machineChest', 1]],
  closeGrip: [['smithBench', 1], ['dbBench', 0.4], ['machineChest', 1]],
  inclineDb: [['inclineBarbell', 2], ['smithIncline', 2]],
  seatedDbPress: [['militaryPress', 2.2], ['machineShoulder', 2.5]],
  pullup: [['latPulldown', null], ['closeLatPulldown', null]],
  neutralPullup: [['closeLatPulldown', null], ['latPulldown', null]],
  latPulldown: [['closeLatPulldown', 0.9], ['pullup', null]],
  chestRow: [['cableRow', 1.5], ['machineRow', 1.3], ['oneArmRow', 0.8]],
  cableRow: [['machineRow', 0.8], ['chestRow', 0.6], ['oneArmRow', 0.5]],
  triPushdown: [['overheadTri', 0.75], ['frenchPress', 1]],
  frenchPress: [['overheadTri', 1], ['triPushdown', 1]],
  barbellCurl: [['dbCurl', 0.4], ['cableCurl', 1], ['hammerCurl', 0.45]],
  inclineCurl: [['dbCurl', 1.1], ['hammerCurl', 1.2], ['cableCurl', 2]],
  facePull: [['reverseFly', 1], ['rearDeltDb', 0.3]],
  reverseFly: [['facePull', 1], ['rearDeltDb', 0.25]],
  lateralRaise: [['cableLateral', 0.6]],
  squat: [['smithSquat', 1], ['hackSquat', 1], ['gobletSquat', 0.5], ['legPress', 2.5]],
  legPress: [['hackSquat', 0.5], ['smithSquat', 0.5]],
  rdl: [['dbRdl', 0.4], ['backExt', null]],
  backExt: [['dbRdl', null], ['rdl', null]],
  bulgarian: [['dbLunge', 1], ['stepUp', 1]],
  legCurl: [['seatedLegCurl', 1]],
  legExt: [['legPress', null], ['gobletSquat', null]],
  calfRaise: [['seatedCalf', 0.75], ['legPressCalf', 2]],
  cableCrunch: [['machineCrunch', 1], ['hangingLeg', null], ['kneeRaise', null]],
  hangingLeg: [['kneeRaise', null], ['cableCrunch', null], ['machineCrunch', null]],
}

export const TECHNIQUE: { id: string; title: string; points: string[] }[] = [
  {
    id: 'squat',
    title: 'Присед',
    points: [
      'Стопы на ширине плеч, носки чуть наружу',
      'Колени идут по линии носков',
      'Таз ниже коленей или на уровне',
      'Спина нейтральная, без «подкрута» таза внизу',
      'Вес на середине стопы, пятки не отрываются',
      'Гриф движется вертикально над серединой стопы',
    ],
  },
  {
    id: 'rdl',
    title: 'Румынская тяга',
    points: [
      'Колени чуть согнуты и не меняют угол',
      'Движение — отведение таза назад',
      'Спина нейтральная',
      'Гриф скользит по бёдрам',
      'Опускание до середины голени или пока спина ровная',
      'Растяжение в задней поверхности бедра',
    ],
  },
]

export const MOBILITY: string[] = [
  'Кошка-корова — 10 повторов',
  'Раскрытие грудного отдела на валике — 10 повторов',
  '«Ангел» у стены — 2 × 10',
  'Растяжка 90/90 для таза — 5 переходов на сторону',
  'Couch stretch — 2 × 45 с на сторону',
  'Глубокий присед с удержанием — 2 × 45 с',
  'Вис на турнике — 2 × 30 с',
  'Мёртвый жук — 2 × 8 на сторону',
]

const WARMUP_BASE = ['3 мин велотренажёр или гребля', 'Кошка-корова × 10', 'Вращения в грудном отделе × 8 на сторону', '«Ангел» у стены × 10']
export const WARMUP: Record<'upper' | 'lower', string[]> = {
  upper: [...WARMUP_BASE, 'Разминочные подходы перед первым упражнением'],
  lower: [
    ...WARMUP_BASE,
    'Растяжка 90/90 × 5 на сторону',
    'Колено к стене (голеностоп) × 10 на ногу',
    'Глубокий присед с удержанием 30 с',
    'Разминочные подходы перед первым упражнением',
  ],
}

export const COOLDOWN: string[] = ['Вис на турнике 30 с', 'Растяжка бедра у стены (couch stretch) 45 с на сторону', 'Растяжка груди у стены 30 с на сторону', 'Спокойное дыхание лёжа 1 мин']

/** Разминочные подходы для штанги: 3 до ~85% рабочего. Строки вида «27,5 кг × 5». */
export function warmupList(kg: number | null, main: boolean): string[] | null {
  if (!main || !kg || kg < 30) return null
  const r = (x: number) => String(Math.max(20, Math.round(x / 2.5) * 2.5)).replace('.', ',')
  return [`20 кг × 10`, `${r(kg * 0.7)} кг × 5`, `${r(kg * 0.85)} кг × 3`]
}

/** Разминочные подходы одной строкой. */
export function warmupSets(kg: number | null, main: boolean): string | null {
  const w = warmupList(kg, main)
  return w ? `Разминка: ${w.join(', ')}, затем рабочие` : null
}

export const NUTRITION = {
  kcal: '2900–3000 ккал',
  protein: '≈165 г',
  gainPerWeek: '+0,25–0,5 кг в неделю',
}

export interface Meal {
  title: string
  when?: string
  main: { text: string; kcal: number; protein: number }
  alts: { text: string; kcal: number; protein: number }[]
}

const m = (text: string, kcal: number, protein: number) => ({ text, kcal, protein })

/** Рацион на день (тренировка вечером) с равноценными заменами. */
export const MEALS: Meal[] = [
  {
    title: 'Завтрак',
    main: m('Овсянка 80 г на молоке 250 мл + банан + 2 яйца', 670, 30),
    alts: [
      m('Яичница из 3 яиц + 2 тоста с сыром + яблоко', 650, 35),
      m('Сырники из 250 г творога + 2 ст. л. сметаны + банан', 650, 45),
      m('3 бутерброда с ветчиной и сыром + кефир 250 мл', 700, 40),
    ],
  },
  {
    title: 'Обед',
    main: m('Гречка или рис 100 г (сухими) + куриное филе 150 г + овощи + 1 ст. л. масла + хлеб', 735, 46),
    alts: [
      m('Картошка 400 г + куриные бёдра 200 г + салат из свежих овощей', 750, 40),
      m('Плов с курицей: рис 100 г + курица 150 г + морковь, лук', 750, 45),
      m('Макароны 100 г + банка тунца + 30 г сыра', 700, 50),
    ],
  },
  {
    title: 'Перекус',
    when: 'за 1–2 часа до зала',
    main: m('Творог 5% 200 г + 1 ст. л. мёда + банан', 400, 35),
    alts: [
      m('Греческий йогурт 300 г + 20 г орехов', 400, 30),
      m('2 бутерброда с сыром или ветчиной + молоко 250 мл', 450, 30),
      m('Протеиновый коктейль на молоке + банан', 400, 35),
    ],
  },
  {
    title: 'Ужин',
    when: 'после зала',
    main: m('Макароны 100 г (сухими) + говяжий фарш 150 г + томатный соус', 820, 40),
    alts: [
      m('Рис 100 г + запечённая рыба (хек, минтай) 200 г + овощи + 1 ст. л. масла', 650, 45),
      m('Гречка 100 г + говяжий гуляш 150 г', 750, 45),
      m('Омлет из 4 яиц с 30 г сыра + 2 куска хлеба + овощи', 650, 40),
    ],
  },
  {
    title: 'Перед сном',
    main: m('Кефир 500 мл', 265, 15),
    alts: [m('Творог 5% 150 г', 180, 25), m('Молоко 400 мл', 220, 12)],
  },
]

export const NUTRITION_RULES: string[] = [
  'В дни отдыха ешь так же.',
  'Креатин 5 г каждый день.',
  'Готовь 2 раза в неделю (вс и ср) на 3 дня: курица в духовке 35–40 минут и кастрюля крупы, по контейнерам.',
  'Овощи — нарезанные или замороженные смеси. 2–3 фрукта или порции овощей в день, вода около 3 л.',
  'Взвешивайся утром 3–4 раза в неделю и смотри среднее за неделю.',
  'Прибавка меньше 0,2 кг в неделю две недели подряд — добавь 200 ккал (хлеб с сыром или 30 г орехов).',
  'Прибавка больше 0,6 кг в неделю — убери хлеб и мёд.',
]

// ---------- мышцы и восстановление ----------

export type Muscle = 'chest' | 'shoulders' | 'rearDelt' | 'back' | 'biceps' | 'triceps' | 'quads' | 'glutes' | 'hams' | 'lowerBack' | 'calves' | 'core'

export const MUSCLE_NAME: Record<Muscle, string> = {
  chest: 'грудь',
  shoulders: 'плечи',
  rearDelt: 'задняя дельта',
  back: 'спина',
  biceps: 'бицепс',
  triceps: 'трицепс',
  quads: 'квадрицепс',
  glutes: 'ягодицы',
  hams: 'бицепс бедра',
  lowerBack: 'поясница',
  calves: 'икры',
  core: 'пресс',
}

/** Мышцы упражнения: первая — главная, остальные помогают. */
export const MUSCLES: Record<string, Muscle[]> = {
  bench: ['chest', 'triceps', 'shoulders'],
  pauseBench: ['chest', 'triceps', 'shoulders'],
  closeGrip: ['triceps', 'chest'],
  smithBench: ['chest', 'triceps'],
  dbBench: ['chest', 'shoulders'],
  machineChest: ['chest', 'triceps'],
  dips: ['chest', 'triceps'],
  inclineDb: ['chest', 'shoulders'],
  inclineBarbell: ['chest', 'shoulders'],
  smithIncline: ['chest', 'shoulders'],
  seatedDbPress: ['shoulders', 'triceps'],
  militaryPress: ['shoulders', 'triceps'],
  machineShoulder: ['shoulders', 'triceps'],
  lateralRaise: ['shoulders'],
  cableLateral: ['shoulders'],
  facePull: ['rearDelt', 'back'],
  reverseFly: ['rearDelt'],
  rearDeltDb: ['rearDelt'],
  pullup: ['back', 'biceps'],
  neutralPullup: ['back', 'biceps'],
  latPulldown: ['back', 'biceps'],
  closeLatPulldown: ['back', 'biceps'],
  chestRow: ['back', 'rearDelt'],
  cableRow: ['back', 'biceps'],
  oneArmRow: ['back', 'biceps'],
  machineRow: ['back'],
  triPushdown: ['triceps'],
  overheadTri: ['triceps'],
  frenchPress: ['triceps'],
  barbellCurl: ['biceps'],
  inclineCurl: ['biceps'],
  dbCurl: ['biceps'],
  hammerCurl: ['biceps'],
  cableCurl: ['biceps'],
  armsSuperset: ['biceps', 'triceps'],
  squat: ['quads', 'glutes', 'lowerBack'],
  smithSquat: ['quads', 'glutes'],
  hackSquat: ['quads', 'glutes'],
  gobletSquat: ['quads', 'glutes'],
  legPress: ['quads', 'glutes'],
  legExt: ['quads'],
  bulgarian: ['quads', 'glutes'],
  dbLunge: ['quads', 'glutes'],
  stepUp: ['quads', 'glutes'],
  rdl: ['hams', 'glutes', 'lowerBack'],
  dbRdl: ['hams', 'glutes', 'lowerBack'],
  backExt: ['lowerBack', 'glutes', 'hams'],
  hipThrust: ['glutes', 'hams'],
  legCurl: ['hams'],
  seatedLegCurl: ['hams'],
  calfRaise: ['calves'],
  seatedCalf: ['calves'],
  legPressCalf: ['calves'],
  plank: ['core'],
  hangingLeg: ['core'],
  cableCrunch: ['core'],
  machineCrunch: ['core'],
  kneeRaise: ['core'],
}

/** Как упражнение прописано в программе (первое вхождение) — для замены на другую группу мышц. */
export function prescriptionOf(exerciseId: string): Prescription | undefined {
  for (const d of Object.values(DAYS)) {
    const pr = d.items.find((x) => x.exerciseId === exerciseId)
    if (pr) return pr
  }
  return undefined
}
