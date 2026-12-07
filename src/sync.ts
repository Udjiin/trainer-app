import { recomputeStates } from './actions'
import { db, exportAll, importAll, writeAll } from './db'
import { mergeSnapshots, tombOf, wKey, type Snapshot } from './merge'

/**
 * Синхронизация всей базы одним снимком в Netlify Blobs через /api/sync.
 * Правило: слияние по записям (см. merge.ts) — ничего не теряется, удаления не воскресают.
 * Изменения отправляются через пару секунд.
 */

const LS = {
  key: 'sync-key',
  etag: 'sync-etag',
  changedAt: 'sync-changed-at',
  syncedAt: 'sync-synced-at',
  backup: 'sync-backup',
  backupAt: 'sync-backup-at',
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

async function doSync(attempt = 0): Promise<void> {
  setStatus({ state: 'busy', at: status.at })
  try {
    const res = await call('GET')
    if (!res.ok) throw new Error(await errorText(res))
    const remote = (await res.json()) as { empty?: boolean; data?: Snapshot }
    const etag = res.headers.get('etag')
    const local = (await exportAll()).data as unknown as Snapshot
    const { data, pushNeeded, localChanged } = mergeSnapshots(local, remote.empty || !remote.data ? null : remote.data)

    if (localChanged) {
      // страховка: копия базы до применения облака — можно откатить в «Ещё»
      try {
        localStorage.setItem(LS.backup, JSON.stringify({ app: 'trainer', version: 1, exportedAt: new Date().toISOString(), data: local }))
        localStorage.setItem(LS.backupAt, String(Date.now()))
      } catch {
        /* мало места — пропускаем */
      }
      applyingRemote = true
      try {
        await writeAll(data as unknown as Record<string, unknown[]>)
        await recomputeStates()
      } finally {
        applyingRemote = false
      }
    }

    const localAt = Number(localStorage.getItem(LS.changedAt)) || 0
    const syncedAt = Number(localStorage.getItem(LS.syncedAt)) || 0
    if (pushNeeded || localAt > syncedAt) {
      if (etag) localStorage.setItem(LS.etag, etag)
      else localStorage.removeItem(LS.etag)
      const snap = await exportAll()
      const put = await call('PUT', snap)
      if (put.status === 412) {
        // облако успело измениться — сливаем ещё раз
        localStorage.removeItem(LS.etag)
        if (attempt < 2) return doSync(attempt + 1)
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

/** Есть ли копия базы до последней синхронизации. */
export function syncBackupAt(): number | null {
  return Number(localStorage.getItem(LS.backupAt)) || null
}

/** Вернуть базу, какой она была до последнего применения облака. */
export async function restoreSyncBackup() {
  const raw = localStorage.getItem(LS.backup)
  if (!raw) return
  const backup = JSON.parse(raw) as { app: string; data: Snapshot }
  // всё, что пришло из облака после копии, помечаем удалённым — иначе синк вернёт это обратно
  const cur = (await exportAll()).data as unknown as Snapshot
  const keep = new Set(backup.data.workouts.map((w) => wKey(w)))
  const extra = cur.workouts.filter((w) => !keep.has(wKey(w))).map((w) => wKey(w))
  const tomb = [...new Set([...tombOf(backup.data.meta), ...tombOf(cur.meta), ...extra])]
  backup.data.meta = [...backup.data.meta.filter((m) => m.key !== 'tomb'), { key: 'tomb', value: tomb }]
  await importAll(backup)
  localStorage.removeItem(LS.backup)
  localStorage.removeItem(LS.backupAt)
  void syncNow()
}

/** Запуск: синк при открытии, возврате в приложение и появлении сети. */
export function startSync() {
  void syncNow()
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && void syncNow())
  window.addEventListener('online', () => void syncNow())
}
