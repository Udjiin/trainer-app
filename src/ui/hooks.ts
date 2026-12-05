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

let audio: AudioContext | null = null
export function unlockAudio() {
  try {
    audio ??= new AudioContext()
    if (audio.state === 'suspended') audio.resume()
  } catch {
    /* ignore */
  }
}

export function beep(times = 3) {
  try {
    audio ??= new AudioContext()
    const ctx = audio
    for (let i = 0; i < times; i++) {
      const o = ctx.createOscillator()
      const g = ctx.createGain()
      o.type = 'sine'
      o.frequency.value = i === times - 1 ? 1320 : 880
      const t = ctx.currentTime + i * 0.25
      g.gain.setValueAtTime(0.0001, t)
      g.gain.exponentialRampToValueAtTime(0.4, t + 0.02)
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18)
      o.connect(g).connect(ctx.destination)
      o.start(t)
      o.stop(t + 0.2)
    }
  } catch {
    /* ignore */
  }
  navigator.vibrate?.([200, 100, 200])
}

/** База 1ПМ жима для цикла (для предпросмотра плана). */
export function useCycleBase(cycle: number): number {
  const saved = useLiveQuery(() => db.meta.get(`cycleBase-${cycle}`), [cycle])?.value as number | undefined
  const best = useStates().bench?.bestE1rm
  if (cycle <= 1) return START_E1RM
  return saved ?? Math.max(START_E1RM, Math.round((best ?? START_E1RM) * 2) / 2)
}
