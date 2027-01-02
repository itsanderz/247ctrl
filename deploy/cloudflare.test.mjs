import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { DatabaseSync } from 'node:sqlite'
import { build } from './cloudflare/build.mjs'
import { createSharing } from '../src/sharing.mjs'
import { capture } from '../src/crash.cjs'

const origin = 'https://get247ctrl.com'
const ids = { windows: 'TestingWin1', linux: 'TestingLin2' }
const read = name => fs.readFileSync(name, 'utf8')
const stable = JSON.parse(read('release/stable.json'))
const payload = 'const installerReady=true\nconst cloudInit="__DIGEST__"'
const gitShow = ref => {
  assert.equal(ref, stable.revision + ':deploy/payload.js')
  return payload
}

async function fixture(t, videos = {}) {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), '247-cloudflare-'))
  t.after(() => fs.rmSync(out, { recursive: true, force: true }))
  const routes = build(out, videos, gitShow)
  const { default: worker } = await import(pathToFileURL(path.join(out, 'worker.mjs')))
  const db = new DatabaseSync(':memory:')
  t.after(() => db.close())
  db.exec(read('deploy/cloudflare/bootstrap.sql'))
  for (let n = 0; n < 2; n++) db.exec(read('deploy/cloudflare/schema.sql'))
  const prepare = (sql, args = []) => {
    const stmt = db.prepare(sql)
    return {
      bind: (...values) => prepare(sql, values),
      run: () => ({ meta: stmt.run(...args) }),
      first: () => stmt.get(...args),
      all: () => ({ results: stmt.all(...args) })
    }
  }
  const queue = [], confirms = [], alerts = []
  const ctx = { waitUntil: promise => queue.push(promise) }
  const env = {
    ASSETS: {
      fetch(req) {
        const file = path.join(out, 'dist', new URL(req.url).pathname)
        assert(file.startsWith(path.join(out, 'dist') + path.sep))
        return new Response(req.method === 'HEAD' ? null : fs.readFileSync(file))
      }
    },
    DB: { prepare, batch: rows => rows.map(row => row.run()) },
    LIMIT: { limit: () => ({ success: true }) },
    OWNER_INBOX: 'private@example.invalid',
    CONFIRM: { send(m) { confirms.push(m); return { messageId: 'ok' } } },
    EMAIL: { send(m) { alerts.push(m); return { messageId: 'ok' } } }
  }
  async function request(route, data, headers = {}) {
    const body = data && JSON.stringify(data)
    const init = body ? { method: 'POST', body, headers: {
      'Content-Type': 'application/json', 'Content-Length': String(Buffer.byteLength(body)),
      ...(route === '/api/diagnostics' ? {} : { Origin: origin, 'X-247': '1' }), ...headers
    } } : undefined
    const result = await worker.fetch(new Request(origin + route, init), env, ctx)
    await Promise.all(queue.splice(0))
    return result
  }
  async function scheduled() {
    worker.scheduled({}, env, ctx)
    await Promise.all(queue.splice(0))
  }
  return { routes, request, scheduled, db, env, confirms, alerts, out, worker, ctx }
}

test('Cloudflare public routes include every sitemap page and only opt-in tutorial embeds', async t => {
  const { routes, request, out, env } = await fixture(t, ids)
  const config = JSON.parse(read(path.join(out, 'wrangler.json')))
  assert.equal(config.name, 'get247ctrl')
  assert.equal(config.assets.run_worker_first, true)
  assert.deepEqual(config.unsafe.bindings, ['DB', 'EMAIL', 'CONFIRM', 'LIMIT'].map(name => ({ name, type: 'inherit' })))
  assert.deepEqual(config.triggers.crons, ['*/15 * * * *'])
  const sitemap = await (await request('/sitemap.xml')).text()
  for (const [, url] of sitemap.matchAll(/<loc>(.*?)<\/loc>/g)) assert(routes[new URL(url).pathname], url)
  for (const route of Object.keys(routes)) {
    const response = await request(route)
    assert.equal(response.status, 200, route)
    const content = Buffer.from(await response.arrayBuffer())
    assert(content.length > 0 && !content.includes(env.OWNER_INBOX), route)
    const csp = response.headers.get('Content-Security-Policy')
    assert.equal(csp.includes('youtube-nocookie.com'), ['/', '/docs'].includes(route), route)
    if (['/', '/docs'].includes(route)) {
      assert(content.includes('/tutorial.js') && content.includes(ids.windows) && content.includes(ids.linux))
      assert(!content.includes('<iframe') && !content.includes('youtube-nocookie.com'))
    }
    if (['/newsletter', '/newsletter-privacy', '/deploy', '/privacy'].includes(route)) {
      assert(!content.includes('/analytics.js') && !csp.includes('googletagmanager.com'))
    }
  }
  assert.equal(await (await request('/payload.js')).text(), payload)
  assert.deepEqual((await (await request('/release.json')).json()).downloads, stable.downloads)
  for (const route of ['/dashboard', '/api/state', '/api/crash-report', '/mcp', '/wrangler.json',
    '/worker.mjs', '/.env', '/generated.mjs', '/remote', '/data', '/__proto__', '/index.html']) {
    assert.equal((await request(route)).status, 404, route)
  }
})

test('Cloudflare build fails closed on bad IDs or payload and omits unused players', async t => {
  const { request, out } = await fixture(t)
  assert.throws(() => build(out, { windows: 'invalid' }, gitShow), /YouTube/)
  assert.throws(() => build(out, ids, () => 'const installerReady=false'), /installer payload/)
  assert.equal((await request('/tutorial.js')).status, 404)
  for (const route of ['/', '/docs']) {
    const response = await request(route)
    assert(!response.headers.get('Content-Security-Policy').includes('youtube'))
    assert.doesNotMatch(await response.text(), /tutorial\.js|data-tutorial/)
  }
})

test('Cloudflare newsletter keeps addresses private, deduplicates, retries and expires independently', async t => {
  const { db, request, scheduled, env, confirms, alerts } = await fixture(t)
  const row = () => db.prepare('SELECT * FROM news_subscribers').get()
  const send = async (data, headers) => {
    const response = await request('/api/newsletter', data, headers)
    const text = await response.text()
    assert(!text.includes(env.OWNER_INBOX) && !text.includes('reader@'))
    return response.status
  }
  const register = { action: 'subscribe', email: 'reader@example.invalid' }
  assert.equal(await send(register, { Origin: 'https://other.invalid' }), 403)
  assert.equal(await send({ ...register, other: true }), 400)
  assert.equal(await send(register), 202)
  assert.equal(await send(register), 202)
  assert.equal(confirms.length, 1)
  assert.equal(alerts.length, 0)
  assert(!JSON.stringify(confirms).includes(env.OWNER_INBOX))
  const token = () => confirms.at(-1).text.match(/#confirm\/(\S+)/)[1]
  const leave = confirms[0].text.match(/#leave\/(\S+)/)[1]
  const consent = { action: 'confirm', token: token(), platform: 'Twitch', content: 'Gaming', viewers: '10–49' }
  assert.equal(await send({ ...consent, platform: 'free text' }), 400)
  assert.deepEqual(await Promise.all([send(consent), send(consent)]), [200, 200])
  assert.equal(alerts.length, 1)
  assert.equal(alerts[0].to, env.OWNER_INBOX)
  assert(alerts[0].text.includes(consent.viewers) && row().notified)
  assert(!JSON.stringify(row()).includes(token().split('.')[1]))
  await send({ action: 'leave', token: token() })
  assert(row())
  await send({ action: 'leave', token: leave })
  assert(!row())
  await send(register)
  const email = env.EMAIL
  env.EMAIL = { send() { throw Error('fixture') } }
  await send({ action: 'confirm', token: token() })
  assert.equal(row().notified, null)
  env.EMAIL = email
  db.exec('UPDATE news_subscribers SET retry_at=0')
  await scheduled()
  await scheduled()
  assert.equal(alerts.length, 2)
  db.exec('UPDATE news_subscribers SET confirmed=unixepoch()-31536001')
  await scheduled()
  assert(!row())
  await send(register)
  db.exec('UPDATE news_subscribers SET requested=unixepoch()-86401')
  assert.equal(await send({ action: 'confirm', token: token() }), 400)
  await scheduled()
  assert(!row())
  await request('/api/join', { email: register.email })
  await request('/api/join', { email: register.email })
  assert.equal(alerts.length, 3)
  assert.equal((await request('/api/feedback', { kind: 'Idea', message: 'fixture' })).status, 200)
})

test('Cloudflare stores daily diagnostics aggregates only and removes old buckets', async t => {
  const { db, request, scheduled, env } = await fixture(t)
  const usage = { schema: 1, kind: 'usage', os: 'linux', version: '0.12.0', counts: { preview: 2, uploadFailed: 1 } }
  const crash = { schema: 1, kind: 'crash', os: 'win32', version: '0.12.0', component: 'server',
    reason: 'exception', code: 'Error', mode: 'test', file: 'server.js', line: 14 }
  const send = async (report, headers) => (await request('/api/diagnostics', report, headers)).status
  assert.equal(await send(usage, { Origin: origin }), 403)
  assert.equal(await send(usage, { Cookie: 'invalid' }), 403)
  assert.equal(await send(usage, { 'Content-Type': 'text/plain' }), 415)
  assert.equal(await send(usage, { 'Content-Length': '9999' }), 413)
  assert.equal(await send(), 405)
  for (const invalid of [{ ...usage, schema: 2 }, { ...usage, os: 'custom' }, { ...usage, version: '1.1.1/custom' },
    ...[{}, { preview: -1 }, { preview: 10000 }, { preview: 0.5 }, { preview: '2' },
      { upload: 1, unexpected: 2 }].map(counts => ({ ...usage, counts })),
    { ...crash, id: 'anything' }, { ...crash, file: '/path' }, { ...crash, reason: 'invalid' },
    { ...crash, file: 'unknown' }, { ...crash, line: 1000000 }]) assert.equal(await send(invalid), 400)
  const totals = () => db.prepare('SELECT * FROM diagnostics_daily ORDER BY signature').all()
  assert.equal(totals().length, 0)
  for (const report of [usage, usage, crash]) assert.equal(await send(report), 204)
  assert.deepEqual(totals().map(({ signature, total }) => [signature, total]),
    [['preview', 4], ['server/exception/Error/test/server.js/14', 1], ['uploadFailed', 2]])
  db.exec("UPDATE diagnostics_daily SET day=date('now','-30 days') WHERE kind='crash'")
  await scheduled()
  assert.equal(totals().length, 2)
  env.LIMIT.limit = () => ({ success: false })
  assert.equal(await send(usage), 429)
  db.exec('DROP TABLE diagnostics_daily')
  env.LIMIT.limit = () => ({ success: true })
  assert.equal(await send(usage), 503)
})

test('real sharing client and Worker agree across an outage and app restart', async t => {
  const { worker, ctx, db, env, out } = await fixture(t)
  let now = Date.now() - 1000
  const request = (url, options) => {
    const headers = new Headers(options.headers)
    headers.set('Content-Length', String(Buffer.byteLength(options.body)))
    return worker.fetch(new Request(url, { ...options, headers }), env, ctx)
  }
  const open = () => createSharing(out, stable.version, { request, now: () => now })
  const app = open()
  app.configure('usage', true)
  app.configure('crashes', true)
  app.count('broadcast', true)
  app.count('archive', false)
  capture(out, stable.version, 'renderer', 'oom')
  env.LIMIT.limit = () => ({ success: false })
  now += 86400000
  await app.flush()
  assert.equal(app.view().failed, true)
  app.close()
  const reopened = open()
  env.LIMIT.limit = () => ({ success: true })
  await reopened.flush()
  assert.deepEqual(reopened.view(), { usage: true, crashes: true, failed: false, pending: [] })
  reopened.close()
  const rows = db.prepare('SELECT signature FROM diagnostics_daily ORDER BY signature').all()
  assert.deepEqual(rows.map(row => row.signature), ['archiveFailed', 'broadcast', 'renderer/oom/unknown/unknown/unknown/0'])
})
