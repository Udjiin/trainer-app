import { registerSW } from 'virtual:pwa-register'

// Новая версия ставится сама: при открытии приложения проверяем обновление, при наличии — перезагружаемся.
const update = registerSW({
  immediate: true,
  onRegisteredSW(_url, reg) {
    if (!reg) return
    const check = () => document.visibilityState === 'visible' && reg.update().catch(() => {})
    document.addEventListener('visibilitychange', check)
    setInterval(check, 30 * 60 * 1000)
  },
})
export default update
