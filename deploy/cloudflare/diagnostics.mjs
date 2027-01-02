import { counters, crash } from './generated.mjs'
import { json } from './subscriptions.mjs'

// The site only receives server-to-server reports. No cookies, client ID,
// raw exceptions, timestamps or arbitrary strings are part of the protocol.
const record = x => x && typeof x === 'object' && !Array.isArray(x)
function aggregate(data) {
  if (!record(data) || data.schema !== 1 ||
      typeof data.version !== 'string' || !/^\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(data.version) ||
      !['win32', 'darwin', 'linux', 'other'].includes(data.os)) return
  const { schema, kind, version, os, ...fields } = data
  if (kind === 'usage' && Object.keys(fields).length === 1 && record(fields.counts)) {
    const rows = Object.entries(fields.counts)
    if (rows.length && rows.every(([name, n]) =>
      counters.includes(name) && Number.isSafeInteger(n) && n > 0 && n <= 9999)) return rows
  }
  if (kind === 'crash' && Object.keys(fields).length === 6) {
    const { component, reason, code, mode, file, line } = fields
    const known = (values, value) => value === 'unknown' || values.includes(value)
    if (crash.components.includes(component) && known(crash.reasons, reason) &&
        known(crash.codes, code) && known(crash.modes, mode) && known(crash.files, file) &&
        Number.isSafeInteger(line) && line >= 0 && line <= 999999 && (file !== 'unknown' || line === 0)) {
      return [[[component, reason, code, mode, file, line].join('/'), 1]]
    }
  }
}

export async function diagnostics(req, env) {
  if (req.method !== 'POST') return json({}, 405)
  if (req.headers.has('Origin') || req.headers.has('Cookie')) return json({}, 403)
  if (!/^application\/json(?:;|$)/i.test(req.headers.get('Content-Type') || '')) return json({}, 415)
  const size = Number(req.headers.get('Content-Length'))
  if (!Number.isSafeInteger(size) || size < 1 || size > 2048 || req.headers.has('Content-Encoding')) return json({}, 413)
  const key = 'diagnostics:' + (req.headers.get('CF-Connecting-IP') || 'local')
  if (!(await env.LIMIT.limit({ key })).success) return json({}, 429)
  const body = await req.arrayBuffer()
  if (body.byteLength !== size) return json({}, 413)
  let data
  try { data = JSON.parse(new TextDecoder().decode(body)) } catch { return json({}, 400) }
  const rows = aggregate(data)
  if (!rows) return json({}, 400)
  const sql = `INSERT INTO diagnostics_daily (day,version,os,kind,signature,total)
    VALUES (date('now'),?,?,?,?,?) ON CONFLICT DO UPDATE SET total=total+excluded.total`
  await env.DB.batch(rows.map(([signature, total]) =>
    env.DB.prepare(sql).bind(data.version, data.os, data.kind, signature, total)))
  return new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } })
}

export function expireTotals(env) {
  return env.DB.prepare("DELETE FROM diagnostics_daily WHERE day < date('now','-29 days')").run()
}
