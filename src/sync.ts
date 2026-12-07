import { db, exportAll, importAll } from './db'

/**
 * Синхронизация всей базы (кроме видео) одним снимком в Netlify Blobs через /api/sync.
 * Правило: побеждает более свежая сторона. Изменения на телефоне отправляются через пару секунд.
 */

const LS = {
  key: 'sync-key',
  etag: 'sync-etag',
  changedAt: 'sync-changed-at',
  syncedAt: 'sync-synced-at',
}

export type SyncStatus = { state: 'off' | 'idle' | 'busy' | 'ok' | 'error'; at?: number; error?: string }

let status: SyncStatus = { state: localStorage.getItem(LS.key) ? 'idle' : 'off', at: Number(localStorage.getItem(LS.syncedAt)) || undefined }
const listeners = new Set<(s: SyncStatus) => void>()
const setStatus = (s: SyncStatus) => {
  status = s
  listeners.forEach((l) => l(s))
}
export const getSyncStatus = () => status
export const onSyncStatus = (l: (s: SyncStatus) => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}

export const getSyncKey = () => localStorage.getItem(LS.key) ?? ''
export function setSyncKey(k: string) {
  if (k) localStorage.setItem(LS.key, k.trim())
  else {
    localStorage.removeItem(LS.key)
    localStorage.removeItem(LS.etag)
  }
  setStatus({ state: k ? 'idle' : 'off' })
}

let applyingRemote = false
let timer: ReturnType<typeof setTimeout> | undefined

function markChanged() {
  if (applyingRemote) return
  localStorage.setItem(LS.changedAt, String(Date.now()))
  if (!getSyncKey()) return
  clearTimeout(timer)
  timer = setTimeout(() => void syncNow(), 3000)
}

for (const t of ['workouts', 'sets', 'states', 'body', 'events', 'meta'] as const) {
  const table = db.table(t)
  table.hook('creating', markChanged)
  table.hook('updating', markChanged)
  table.hook('deleting', markChanged)
}

const ERR: Record<number, string> = {
  401: 'Неверный ключ синхронизации',
  404: 'На сайте нет функции синхронизации (сайт выложен без неё)',
  503: 'На Netlify не задан SYNC_KEY',
}

/**
 * 401 бывает двух видов: наша функция отказала по ключу (JSON {error:'unauthorized'})
 * или Netlify сам не пустил запрос — сайт стал приватным (Project visibility / Team login).
 */
async function errorText(res: Response): Promise<string> {
  if (res.status === 401 || res.status === 403) {
    const body = await res.text().catch(() => '')
    if (!body.includes('"unauthorized"')) return 'Netlify закрыл сайт: в настройках проекта включена приватность (Visitor access). Поставь Public'
  }
  return ERR[res.status] ?? `Ошибка ${res.status}`
}

async function call(method: 'GET' | 'PUT', body?: unknown) {
  const headers: Record<string, string> = { authorization: `Bearer ${getSyncKey()}` }
  if (method === 'PUT') {
    headers['content-type'] = 'application/json'
    const etag = localStorage.getItem(LS.etag)
    if (etag) headers['if-match'] = etag
  }
  const res = await fetch('/api/sync', { method, headers, body: body ? JSON.stringify(body) : undefined, cache: 'no-store' })
  return res
}

let running: Promise<void> | null = null

export function syncNow(): Promise<void> {
  if (!getSyncKey()) return Promise.resolve()
  running ??= doSync().finally(() => (running = null))
  return running
}

async function doSync() {
  setStatus({ state: 'busy', at: status.at })
  try {
    const res = await call('GET')
    if (!res.ok) throw new Error(await errorText(res))
    const remote = (await res.json()) as { empty?: boolean; exportedAt?: string }
    const remoteAt = remote.empty ? 0 : new Date(remote.exportedAt ?? 0).getTime()
    const localAt = Number(localStorage.getItem(LS.changedAt)) || 0
    const etag = res.headers.get('etag')

    if (remoteAt > localAt) {
      applyingRemote = true
      try {
        await importAll(remote)
      } finally {
        applyingRemote = false
      }
      localStorage.setItem(LS.changedAt, String(remoteAt))
      if (etag) localStorage.setItem(LS.etag, etag)
    } else if (localAt > remoteAt) {
      if (etag) localStorage.setItem(LS.etag, etag)
      else localStorage.removeItem(LS.etag)
      const snap = await exportAll()
      snap.exportedAt = new Date(localAt).toISOString()
      const put = await call('PUT', snap)
      if (put.status === 412) {
        localStorage.removeItem(LS.etag)
        throw new Error('Данные изменились на другом устройстве, повтори')
      }
      if (!put.ok) throw new Error(await errorText(put))
      const newTag = put.headers.get('etag')
      if (newTag) localStorage.setItem(LS.etag, newTag)
    }
    const at = Date.now()
    localStorage.setItem(LS.syncedAt, String(at))
    setStatus({ state: 'ok', at })
  } catch (e) {
    setStatus({ state: 'error', at: status.at, error: navigator.onLine ? (e as Error).message : 'Нет интернета' })
  }
}

/** Запуск: синк при открытии, возврате в приложение и появлении сети. */
export function startSync() {
  void syncNow()
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && void syncNow())
  window.addEventListener('online', () => void syncNow())
}
