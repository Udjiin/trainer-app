import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useState } from 'react'
import { db } from '../db'
import type { ExerciseState } from '../engine/types'
import { START_E1RM } from '../data/program'

export function useStates(): Record<string, ExerciseState> {
  return (
    useLiveQuery(async () => {
      const rows = await db.states.toArray()
      return Object.fromEntries(rows.map((r) => [r.exerciseId, r]))
    }) ?? {}
  )
}

export function useWorkouts() {
  return useLiveQuery(() => db.workouts.orderBy('startedAt').toArray()) ?? []
}

export function useNow(intervalMs = 1000) {
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), intervalMs)
    return () => clearInterval(t)
  }, [intervalMs])
  return now
}

/** Держит экран включённым, пока компонент на экране. */
export function useWakeLock(active: boolean) {
  useEffect(() => {
    if (!active || !('wakeLock' in navigator)) return
    let lock: WakeLockSentinel | null = null
    let dead = false
    const acquire = async () => {
      try {
        lock = await navigator.wakeLock.request('screen')
      } catch {
        /* ignore */
      }
    }
    acquire()
    const onVis = () => {
      if (document.visibilityState === 'visible' && !dead) acquire()
    }
    document.addEventListener('visibilitychange', onVis)
    return () => {
      dead = true
      document.removeEventListener('visibilitychange', onVis)
      lock?.release().catch(() => {})
    }
  }, [active])
}

/** База 1ПМ жима для цикла (для предпросмотра плана). */
export function useCycleBase(cycle: number): number {
  const saved = useLiveQuery(() => db.meta.get(`cycleBase-${cycle}`), [cycle])?.value as number | undefined
  const best = useStates().bench?.bestE1rm
  if (cycle <= 1) return START_E1RM
  return saved ?? Math.max(START_E1RM, Math.round((best ?? START_E1RM) * 2) / 2)
}

/** Максимум в жиме для показа: не ниже стартовой оценки. Одна цифра на всех экранах. */
export function benchMax(states: Record<string, ExerciseState | undefined>): number {
  return Math.max(START_E1RM, states.bench?.bestE1rm ?? 0)
}

/**
 * Прячет панели, как Instagram: листаешь вниз — уехали, чуть вверх — вернулись.
 * У самого верха и у самого низа страницы панели всегда на месте.
 */
export function useBarsHidden(resetKey?: string): boolean {
  const [state, setState] = useState({ key: resetKey, hidden: false })
  useEffect(() => {
    let last = window.scrollY
    let turn = last // где палец сменил направление
    let down = false
    const onScroll = () => {
      const max = document.documentElement.scrollHeight - window.innerHeight
      // за краями страницы iOS «пружинит» — эти значения не считаем движением
      const y = Math.min(Math.max(window.scrollY, 0), Math.max(max, 0))
      if (y === last) return
      if (y > last !== down) {
        down = y > last
        turn = last
      }
      last = y
      if (y < 48 || y > max - 24) set(false)
      else if (Math.abs(y - turn) > 12) set(down)
    }
    const set = (hidden: boolean) => setState((s) => (s.hidden === hidden && s.key === resetKey ? s : { key: resetKey, hidden }))
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [resetKey])
  // на новой вкладке панели сразу видны
  return state.key === resetKey && state.hidden
}
