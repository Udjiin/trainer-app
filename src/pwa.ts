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

/** Принудительно: снять сервис-воркер, очистить кэш и загрузить свежую версию. Данные (IndexedDB, ключ) не трогаем. */
export async function hardRefresh() {
  const regs = (await navigator.serviceWorker?.getRegistrations?.()) ?? []
  await Promise.all(regs.map((r) => r.unregister()))
  if ('caches' in window) {
    const keys = await caches.keys()
    await Promise.all(keys.map((k) => caches.delete(k)))
  }
  location.reload()
}
