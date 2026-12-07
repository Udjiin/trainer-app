/** Настройки зала (хранятся на устройстве). */
const KEY = 'db-step'
const ls = () => (typeof localStorage === 'undefined' ? null : localStorage)

/** Шаг гантелей в зале: 2 или 2,5 кг (лёгкие гантели до 10 кг — через 1 кг). */
export function getDbStep(): number {
  const v = Number(ls()?.getItem(KEY))
  return v === 2.5 ? 2.5 : 2
}
export function setDbStep(v: number) {
  ls()?.setItem(KEY, String(v))
}
