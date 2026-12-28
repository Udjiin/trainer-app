import { useEffect } from 'react'

let audio: AudioContext | null = null

/** Разбудить звук. На iPhone он засыпает после звонка, блокировки или ухода в другое приложение. */
async function wake(): Promise<AudioContext | null> {
  try {
    if (!audio || audio.state === 'closed') {
      // «transient» — короткий сигнал поверх чужой музыки: она не останавливается
      const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession
      if (session) session.type = 'transient'
      audio = new AudioContext()
    }
    const ctx = audio
    // на iOS кроме suspended бывает interrupted; без касания resume может зависнуть, поэтому ждём недолго
    if (ctx.state !== 'running') await Promise.race([ctx.resume(), new Promise((r) => setTimeout(r, 800))])
    return ctx
  } catch {
    return null
  }
}

export function unlockAudio() {
  void wake()
}

/** Пока экран открыт, любое касание и возврат в приложение снова включают звук. */
export function useAudioReady() {
  useEffect(() => {
    const onVis = () => {
      if (document.visibilityState === 'visible') unlockAudio()
    }
    document.addEventListener('pointerup', unlockAudio)
    document.addEventListener('visibilitychange', onVis)
    return () => {
      document.removeEventListener('pointerup', unlockAudio)
      document.removeEventListener('visibilitychange', onVis)
    }
  }, [])
}

/** Мягкий колокольчик из трёх нот вверх (соль, до, ми), около двух секунд. */
export function chime(ctx: BaseAudioContext, at: number) {
  const notes = [783.99, 1046.5, 1318.51]
  notes.forEach((freq, i) => {
    const t = at + i * 0.2
    // основной тон и тихий обертон, который гаснет быстрее
    for (const [ratio, level, decay] of [
      [1, 0.28, 1.4],
      [2, 0.06, 0.6],
    ]) {
      const o = ctx.createOscillator()
      const g = ctx.createGain()
      o.frequency.value = freq * ratio
      g.gain.setValueAtTime(0.0001, t)
      g.gain.exponentialRampToValueAtTime(level, t + 0.03)
      g.gain.exponentialRampToValueAtTime(0.0001, t + decay)
      o.connect(g).connect(ctx.destination)
      o.start(t)
      o.stop(t + decay + 0.05)
    }
  })
}

/** Отдых закончился. */
export async function playRestOver() {
  navigator.vibrate?.([200, 100, 200])
  const ctx = await wake()
  // спящий звук не планируем: иначе сигнал прозвучал бы позже, при следующем касании
  if (ctx?.state === 'running') chime(ctx, ctx.currentTime + 0.05)
}
