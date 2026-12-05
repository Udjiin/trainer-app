// Программа v1: 12 недель, 5 тренировок в неделю. Источник: документ «Персональный тренер: программа v1».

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
  bodyweight?: boolean
}

export interface Prescription {
  exerciseId: string
  sets: number
  repsMin: number
  repsMax: number
  rir: number | null
  restSec: number
  startKg: number | null
}

export interface DayPlan {
  id: DayId
  title: string
  subtitle: string
  focus: string
  items: Prescription[]
}

export const EXERCISES: Record<string, Exercise> = {
  bench: { id: 'bench', name: 'Жим штанги лёжа', short: 'Жим лёжа', group: 'hpress', progression: 'bench_heavy', stepKg: 2.5 },
  chestRow: { id: 'chestRow', name: 'Тяга Т-грифа / гантелей с упором грудью', short: 'Тяга с упором', group: 'hpull', progression: 'double', stepKg: 2.5 },
  seatedDbPress: { id: 'seatedDbPress', name: 'Жим гантелей сидя', group: 'vpress', progression: 'double', stepKg: 2, dumbbellPair: true },
  pullup: { id: 'pullup', name: 'Подтягивания', group: 'vpull', progression: 'pullup', stepKg: 2.5, bodyweight: true },
  triPushdown: { id: 'triPushdown', name: 'Разгибания рук на блоке (канат)', short: 'Разгибания на блоке', group: 'arms', progression: 'double', stepKg: 2.5 },
  facePull: { id: 'facePull', name: 'Тяга каната к лицу (face pull)', short: 'Face pull', group: 'reardelt', progression: 'double', stepKg: 2.5 },

  squat: { id: 'squat', name: 'Приседания со штангой', short: 'Присед', group: 'squat', progression: 'linear', stepKg: 2.5 },
  rdl: { id: 'rdl', name: 'Румынская тяга со штангой', short: 'Румынская тяга', group: 'hinge', progression: 'linear', stepKg: 2.5 },
  bulgarian: { id: 'bulgarian', name: 'Болгарские выпады с гантелями', short: 'Болгарские выпады', group: 'single', progression: 'double', stepKg: 2, perSide: true, dumbbellPair: true },
  legCurl: { id: 'legCurl', name: 'Сгибание ног в тренажёре', short: 'Сгибание ног', group: 'hams', progression: 'double', stepKg: 5 },
  calfRaise: { id: 'calfRaise', name: 'Подъём на носки стоя', short: 'Икры', group: 'other', progression: 'double', stepKg: 5 },
  pallof: { id: 'pallof', name: 'Паллоф-пресс на блоке', short: 'Паллоф-пресс', group: 'core', progression: 'double', stepKg: 2.5, perSide: true },

  pauseBench: { id: 'pauseBench', name: 'Жим лёжа с паузой 1 с', short: 'Жим с паузой', group: 'hpress', progression: 'linear', stepKg: 2.5 },
  inclineDb: { id: 'inclineDb', name: 'Жим гантелей на наклонной (30°)', short: 'Наклонный жим гантелей', group: 'incline', progression: 'double', stepKg: 2, dumbbellPair: true },
  latPulldown: { id: 'latPulldown', name: 'Тяга верхнего блока широким хватом', short: 'Верхний блок', group: 'vpull', progression: 'double', stepKg: 5 },
  cableRow: { id: 'cableRow', name: 'Тяга горизонтального блока к поясу', short: 'Горизонтальный блок', group: 'hpull', progression: 'double', stepKg: 5 },
  lateralRaise: { id: 'lateralRaise', name: 'Махи гантелями в стороны', short: 'Махи в стороны', group: 'other', progression: 'double', stepKg: 1, dumbbellPair: true },
  inclineCurl: { id: 'inclineCurl', name: 'Сгибания с гантелями на наклонной', short: 'Бицепс на наклонной', group: 'arms', progression: 'double', stepKg: 1, dumbbellPair: true },

  trapBar: { id: 'trapBar', name: 'Тяга трэп-грифа', group: 'hinge', progression: 'linear', stepKg: 2.5 },
  legPress: { id: 'legPress', name: 'Жим ногами', group: 'squat', progression: 'double', stepKg: 10 },
  hipThrust: { id: 'hipThrust', name: 'Ягодичный мост со штангой', short: 'Ягодичный мост', group: 'hinge', progression: 'double', stepKg: 5 },
  legExt: { id: 'legExt', name: 'Разгибание ног в тренажёре', short: 'Разгибание ног', group: 'other', progression: 'double', stepKg: 5 },
  hangingLeg: { id: 'hangingLeg', name: 'Подъём ног в висе', group: 'core', progression: 'double', stepKg: 0, bodyweight: true },
  farmer: { id: 'farmer', name: 'Прогулка фермера', group: 'other', progression: 'double', stepKg: 2, unit: 'm', dumbbellPair: true },

  closeGrip: { id: 'closeGrip', name: 'Жим лёжа узким хватом', short: 'Узкий жим', group: 'hpress', progression: 'linear', stepKg: 2.5 },
  neutralPullup: { id: 'neutralPullup', name: 'Подтягивания нейтральным хватом', short: 'Подтягивания нейтр.', group: 'vpull', progression: 'pullup', stepKg: 2.5, bodyweight: true },
  dips: { id: 'dips', name: 'Отжимания на брусьях', short: 'Брусья', group: 'hpress', progression: 'pullup', stepKg: 2.5, bodyweight: true },
  oneArmRow: { id: 'oneArmRow', name: 'Тяга гантели одной рукой', short: 'Тяга гантели', group: 'hpull', progression: 'double', stepKg: 2, perSide: true },
  reverseFly: { id: 'reverseFly', name: 'Обратная разводка в тренажёре', short: 'Задняя дельта', group: 'reardelt', progression: 'double', stepKg: 2.5 },
  armsSuperset: { id: 'armsSuperset', name: 'Суперсет: сгибания штанги + французский жим', short: 'Суперсет на руки', group: 'arms', progression: 'double', stepKg: 2.5 },
  bandPullApart: { id: 'bandPullApart', name: 'Разведение резинки перед собой', short: 'Разведение резинки', group: 'reardelt', progression: 'none', stepKg: 0, bodyweight: true },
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

export const DAYS: Record<DayId, DayPlan> = {
  upperA: {
    id: 'upperA',
    title: 'Верх A',
    subtitle: 'Тяжёлый жим',
    focus: 'тяжёлый жим лёжа, горизонтальная тяга',
    items: [
      p('bench', 4, 5, 5, 2, 180, 62.5),
      p('chestRow', 4, 6, 10, 2, 120),
      p('seatedDbPress', 3, 8, 12, 2, 120, 18),
      p('pullup', 3, 6, 10, 2, 120),
      p('triPushdown', 3, 10, 15, 1, 75),
      p('facePull', 3, 12, 20, 1, 60),
    ],
  },
  lowerA: {
    id: 'lowerA',
    title: 'Низ A',
    subtitle: 'Присед',
    focus: 'присед, ягодицы, кор',
    items: [
      p('squat', 3, 8, 8, 3, 180, 40),
      p('rdl', 3, 8, 10, 2, 120, 40),
      p('bulgarian', 3, 8, 12, 2, 90, 12),
      p('legCurl', 3, 10, 15, 1, 75),
      p('calfRaise', 3, 10, 15, 1, 60),
      p('pallof', 3, 10, 12, null, 45),
    ],
  },
  upperB: {
    id: 'upperB',
    title: 'Верх B',
    subtitle: 'Объёмный жим',
    focus: 'жим с паузой, плечи, широчайшие',
    items: [
      p('pauseBench', 4, 6, 6, 2, 150, 52.5),
      p('inclineDb', 3, 8, 12, 2, 120, 24),
      p('latPulldown', 3, 8, 12, 2, 120, 80),
      p('cableRow', 3, 10, 12, 2, 90),
      p('lateralRaise', 4, 12, 20, 1, 60),
      p('inclineCurl', 3, 10, 15, 1, 60),
    ],
  },
  lowerB: {
    id: 'lowerB',
    title: 'Низ B',
    subtitle: 'Тяга',
    focus: 'тяга трэп-грифа, задняя поверхность, переноски',
    items: [
      p('trapBar', 3, 5, 5, 3, 180, 60),
      p('legPress', 3, 10, 15, 2, 120),
      p('hipThrust', 3, 8, 12, 2, 90, 60),
      p('legExt', 2, 12, 15, 1, 60),
      p('hangingLeg', 3, 8, 15, 1, 60),
      p('farmer', 3, 30, 40, null, 90, 24),
    ],
  },
  upperC: {
    id: 'upperC',
    title: 'Верх C',
    subtitle: 'Руки и осанка',
    focus: 'узкий жим, руки, задняя дельта',
    items: [
      p('closeGrip', 3, 8, 8, 2, 150, 50),
      p('neutralPullup', 3, 5, 8, 2, 120),
      p('dips', 3, 8, 12, 2, 90),
      p('oneArmRow', 3, 10, 12, 2, 90, 30),
      p('reverseFly', 3, 15, 20, 1, 60),
      p('armsSuperset', 3, 10, 15, 1, 60),
      p('bandPullApart', 2, 15, 20, null, 30),
    ],
  },
}

/** Неделя начинается с воскресенья 2026-12-06. Индекс = день недели от старта (0 = Вс). */
export const WEEK_SLOTS: SlotId[] = ['upperA', 'lowerA', 'rest', 'upperB', 'lowerB', 'upperC', 'restPadel']
export const START_DATE = '2026-12-06'
export const CYCLE_WEEKS = 12

export interface BenchWeek {
  sets: number
  reps: number
  kg: number
  rir: number
  block: string
}

/** Тяжёлый жим (Верх A) по неделям. */
export const BENCH_TABLE: Record<number, BenchWeek> = {
  1: { sets: 4, reps: 5, kg: 62.5, rir: 3, block: 'Накопление' },
  2: { sets: 4, reps: 5, kg: 65, rir: 2, block: 'Накопление' },
  3: { sets: 4, reps: 5, kg: 67.5, rir: 2, block: 'Накопление' },
  4: { sets: 3, reps: 5, kg: 57.5, rir: 4, block: 'Разгрузка' },
  5: { sets: 5, reps: 3, kg: 70, rir: 2, block: 'Сила + объём' },
  6: { sets: 5, reps: 3, kg: 72.5, rir: 2, block: 'Сила + объём' },
  7: { sets: 5, reps: 3, kg: 75, rir: 1, block: 'Сила + объём' },
  8: { sets: 3, reps: 3, kg: 62.5, rir: 4, block: 'Разгрузка' },
  9: { sets: 4, reps: 2, kg: 75, rir: 2, block: 'Интенсификация' },
  10: { sets: 4, reps: 2, kg: 77.5, rir: 1, block: 'Интенсификация' },
  11: { sets: 4, reps: 2, kg: 80, rir: 1, block: 'Интенсификация' },
  12: { sets: 3, reps: 3, kg: 60, rir: 4, block: 'Разгрузка + тест' },
}

/** Строка тяжёлого жима для цикла: таблица масштабируется под базовый 1ПМ цикла. */
export function benchRow(week: number, base: number = START_E1RM): BenchWeek {
  const row = BENCH_TABLE[week]
  if (Math.abs(base - START_E1RM) < 0.01) return row
  return { ...row, kg: Math.round((row.kg * base) / START_E1RM / 2.5) * 2.5 }
}

/** Цель цикла: +7% к базе (для цикла 1 — 82,5). */
export function cycleGoal(base: number = START_E1RM): number {
  return Math.abs(base - START_E1RM) < 0.01 ? BENCH_CYCLE_GOAL : Math.round((base * 1.07) / 2.5) * 2.5
}

/** RIR вспомогательных упражнений по неделям (из таблицы блоков). */
export const WEEK_RIR: Record<number, number> = { 1: 3, 2: 2, 3: 2, 4: 4, 5: 2, 6: 2, 7: 1, 8: 4, 9: 2, 10: 1, 11: 1, 12: 4 }

export const DELOAD_WEEKS = [4, 8, 12]
export const TEST_DATE = '2027-02-26'
export const BENCH_GOAL = 100
export const BENCH_CYCLE_GOAL = 82.5
export const START_E1RM = 77
export const BODY_START = 81
export const BODY_GOAL: [number, number] = [85, 90]

/** Замены по группам движения. */
export const SUBSTITUTES: Record<MovementGroup, string[]> = {
  hpress: ['Жим в Смите', 'Жим гантелей лёжа', 'Отжимания с весом'],
  incline: ['Жим штанги на наклонной', 'Разводка гантелей на наклонной', 'Кроссовер снизу вверх'],
  vpress: ['Армейский жим стоя', 'Жим в тренажёре', 'Жим Ландмайна'],
  vpull: ['Тяга верхнего блока', 'Тяга в рычажном тренажёре'],
  hpull: ['Тяга горизонтального блока', 'Тяга гантели одной рукой', 'Тяга в тренажёре'],
  squat: ['Гоблет-присед', 'Присед в Смите', 'Хакк-присед', 'Жим ногами'],
  hinge: ['Становая с плинтов', 'Румынская с гантелями', 'Гиперэкстензия с весом'],
  single: ['Выпады в ходьбе', 'Зашагивания на тумбу'],
  hams: ['Скандинавские сгибания', 'Румынская на одной ноге'],
  reardelt: ['Разведение резинки', 'Тяга к лицу с резинкой'],
  core: ['Планка с весом', '«Колесо»', 'Мёртвый жук'],
  arms: ['Аналог на блоке', 'Аналог с гантелями'],
  other: ['Аналог в тренажёре', 'Аналог с гантелями'],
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
  {
    id: 'trapBar',
    title: 'Тяга трэп-грифа',
    points: [
      'Вдох и напряжение пресса до отрыва',
      'Спина нейтральная',
      'Плечи над грифом или чуть впереди',
      'Толчок ногами в пол',
      'Вверху таз и колени выпрямлены одновременно, без прогиба назад',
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

export const WARMUP: Record<'upper' | 'lower', string[]> = {
  upper: ['3 мин велотренажёр или гребля', 'Разведение резинки', '«Ангел» у стены', 'Вращения в грудном отделе', '2–4 разминочных подхода в первом упражнении'],
  lower: [
    '3 мин велотренажёр или гребля',
    'Глубокий присед с удержанием',
    'Растяжка 90/90',
    'Ягодичный мост',
    '2 × 5 румынской тяги с пустым грифом',
    '2 × 5 гоблет-приседа 16–20 кг',
  ],
}

export const NUTRITION = {
  kcal: '3000–3100 ккал',
  protein: '150–165 г',
  fat: '70–80 г',
  carbs: '380–430 г',
  gainPerWeek: '+0,25–0,5 кг/нед',
}
