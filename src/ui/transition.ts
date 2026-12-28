import { flushSync } from 'react-dom'
import { useNavigate } from 'react-router-dom'

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** Переход, при котором фото плавно перетекает с одного экрана на другой. Где браузер не умеет — обычный переход. */
export function useHeroNav() {
  const nav = useNavigate()
  return (to: string, opts?: { replace?: boolean }) => {
    if (!document.startViewTransition) {
      nav(to, opts)
      return
    }
    const old = document.querySelector('[data-screen-ready]')
    document.startViewTransition(async () => {
      const path = to.split('?')[0]
      flushSync(() => nav(to, opts))
      // новый экран сначала читает базу: ждём, пока появится его фото, но не дольше 0,4 с
      for (let i = 0; i < 25; i++) {
        const cur = document.querySelector('[data-screen-ready]')
        if (location.pathname === path && cur && cur !== old) break
        await wait(16)
      }
      window.scrollTo(0, 0)
    })
  }
}
