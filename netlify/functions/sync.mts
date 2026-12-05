import { getStore } from '@netlify/blobs'
import type { Config, Context } from '@netlify/functions'

// Один пользователь, один снимок базы. Доступ — только с ключом SYNC_KEY из настроек сайта.
const store = () => getStore({ name: 'trainer-sync', region: 'eu-central-1', consistency: 'strong' })
const KEY = 'snapshot'

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers } })

export default async (req: Request, _ctx: Context) => {
  const secret = Netlify.env.get('SYNC_KEY')
  if (!secret) return json({ error: 'no-key-configured' }, 503)
  const auth = req.headers.get('authorization') ?? ''
  if (auth !== `Bearer ${secret}`) return json({ error: 'unauthorized' }, 401)

  if (req.method === 'GET') {
    const entry = await store().getWithMetadata(KEY, { type: 'json' })
    if (entry === null) return json({ empty: true })
    return json(entry.data, 200, { etag: entry.etag ?? '' })
  }

  if (req.method === 'PUT') {
    const body = (await req.json()) as { app?: string; exportedAt?: string }
    if (body?.app !== 'trainer' || !body.exportedAt) return json({ error: 'bad-payload' }, 400)
    const ifMatch = req.headers.get('if-match')
    const res = ifMatch
      ? await store().setJSON(KEY, body, { onlyIfMatch: ifMatch })
      : await store().setJSON(KEY, body)
    if (!res.modified) return json({ error: 'stale' }, 412)
    return json({ ok: true }, 200, { etag: res.etag ?? '' })
  }

  return json({ error: 'method' }, 405)
}

export const config: Config = { path: '/api/sync' }
