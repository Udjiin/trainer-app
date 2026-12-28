import { startWorkout } from '../actions'
import type { DayId } from '../data/program'
import { unlockAudio } from './sound'
import { useHeroNav } from './transition'

/** Старт в одно касание: без анкет. */
export function useStart() {
  const nav = useHeroNav()
  return async (date: string, dayId: DayId, short = false) => {
    unlockAudio()
    const id = await startWorkout(date, dayId, undefined, false, short)
    nav(`/workout/${id}`)
  }
}
