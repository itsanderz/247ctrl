// Public GETs only. Compare to the exact staged build, including each tutorial
// ID and the release record. No form submissions, mail or synthetic usage.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { setTimeout as delay } from 'node:timers/promises'

const dir = process.argv[2]
if (!dir) throw Error('Pass the staged Cloudflare build directory')
const { routes } = await import(pathToFileURL(path.resolve(dir, 'generated.mjs')))
const base = 'https://get247ctrl.com'
const pending = Object.entries(routes)
const marker = /data-tutorial="[\w-]{11}"/g
const failures = []
async function verify(route, entry) {
  const response = await fetch(base + route, { redirect: 'error', signal: AbortSignal.timeout(15000) })
  assert.equal(response.status, 200)
  const body = Buffer.from(await response.arrayBuffer())
  const local = fs.readFileSync(path.join(dir, 'dist', entry.file))
  const csp = response.headers.get('content-security-policy')
  assert(csp?.includes("frame-ancestors 'none'"))
  assert(!/gmail\.com|OWNER_INBOX|PRIVATE RECIPIENT/i.test(body.toString() + JSON.stringify([...response.headers])))
  if (!entry.type.startsWith('text/html')) {
    assert(body.equals(local), 'asset mismatch')
    return
  }
  const text = body.toString()
  // Cloudflare can rewrite mail links. Verify page identity and privacy
  // properties without requiring byte-identical HTML.
  const title = local.toString().match(/<title>.*?<\/title>/i)?.[0]
  assert(title && text.includes(title))
  assert.deepEqual(text.match(marker), local.toString().match(marker))
  assert.equal(text.includes('/tutorial.js'), !!entry.tutorials)
  assert.equal(csp.includes('https://www.youtube-nocookie.com'), !!entry.tutorials)
  assert.equal(text.includes('/analytics.js'), !!entry.analytics)
  if (route.startsWith('/newsletter')) assert(response.headers.get('x-robots-tag')?.includes('noindex'))
  if (route === '/') assert(text.includes('id="newsForm"') && text.includes('href="/privacy"'))
  if (route === '/privacy') assert(text.includes('30 UTC days'))
}
async function worker() {
  while (pending.length) {
    const pair = pending.shift()
    try { await verify(...pair) } catch {
      await delay(1000)
      try { await verify(...pair) } catch (error) {
        failures.push([pair[0], error.code || error.name])
      }
    }
  }
}
await Promise.all(Array.from({ length: 4 }, worker))
assert.deepEqual(failures, [])
for (const route of ['/dashboard', '/api/state', '/api/crash-report', '/api/sharing', '/api/newsletter',
  '/api/diagnostics', '/mcp', '/worker.mjs', '/generated.mjs', '/wrangler.json', '/schema.sql']) {
  const response = await fetch(base + route, { redirect: 'error', signal: AbortSignal.timeout(15000) })
  await response.body?.cancel()
  assert([403, 404, 405].includes(response.status), route)
}
const www = await fetch('https://www.get247ctrl.com/release.json', { signal: AbortSignal.timeout(15000) })
assert.equal(www.url, base + '/release.json')
assert.deepEqual(await www.json(), JSON.parse(fs.readFileSync(path.join(dir, 'dist/release.json'))))
console.log('Verified', Object.keys(routes).length, 'public routes, private route isolation and download metadata')
