import { useNavigate } from 'react-router-dom'
import { startWorkout } from '../actions'
import type { DayId } from '../data/program'
import { unlockAudio } from './hooks'

/** Старт в одно касание: без анкет. */
export function useStart() {
  const nav = useNavigate()
  return async (date: string, dayId: DayId, short = false) => {
    unlockAudio()
    const id = await startWorkout(date, dayId, undefined, false, short)
    nav(`/workout/${id}`)
  }
}
