import { useNavigate } from 'react-router-dom'
import { startWorkout } from '../actions'
import type { DayId } from '../data/program'
import { unlockAudio } from './hooks'

/** Старт в одно касание: без анкет. */
export function useStart() {
  const nav = useNavigate()
  return async (date: string, dayId: DayId) => {
    unlockAudio()
    const id = await startWorkout(date, dayId)
    nav(`/workout/${id}`)
  }
}
