import { routes } from './generated.mjs'
import { deliver, maintainNews, news, submit, json } from './subscriptions.mjs'
import { diagnostics, expireTotals } from './diagnostics.mjs'

function policy(path, entry) {
  if (path === '/deploy') return "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self' https:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"
  const ga = entry.analytics ? ' https://*.google-analytics.com https://*.analytics.google.com https://www.googletagmanager.com' : ''
  const scripts = entry.analytics ? ' https://www.googletagmanager.com' : ''
  const frames = entry.tutorials ? 'https://www.youtube-nocookie.com' : "'none'"
  return `default-src 'self'; script-src 'self'${scripts}; connect-src 'self'${ga}; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:${ga}; frame-src ${frames}; frame-ancestors 'none'; base-uri 'none'`
}

export default {
  scheduled(_event, env, ctx) {
    ctx.waitUntil(Promise.all([deliver(env), maintainNews(env), expireTotals(env)]))
  },
  async fetch(req, env, ctx) {
    const url = new URL(req.url)
    if (url.hostname === 'www.get247ctrl.com') {
      url.hostname = 'get247ctrl.com'
      return Response.redirect(url.href, 308)
    }
    try {
      if (url.pathname === '/api/diagnostics') return await diagnostics(req, env)
      if (url.pathname === '/api/newsletter') return await news(req, env, ctx)
      if (['/api/join', '/api/feedback'].includes(url.pathname)) return await submit(req, env, url, ctx)
    } catch {
      return json({ ok: false }, 503)
    }
    if (!['GET', 'HEAD'].includes(req.method)) return json({}, 405)
    const path = url.pathname.replace(/\/$/, '') || '/'
    if (path === '/source') return Response.redirect('https://github.com/itsanderz/247ctrl/archive/refs/heads/main.zip', 302)
    if (!Object.hasOwn(routes, path)) return new Response('Page not found', { status: 404 })
    const entry = routes[path]
    url.pathname = entry.file
    url.search = ''
    const result = await env.ASSETS.fetch(new Request(url, { method: req.method }))
    const headers = new Headers(result.headers)
    headers.set('Content-Type', entry.type)
    headers.set('Cache-Control', 'public, max-age=0, must-revalidate')
    headers.set('X-Content-Type-Options', 'nosniff')
    headers.set('Referrer-Policy', 'no-referrer')
    headers.set('Content-Security-Policy', policy(path, entry))
    if (path.startsWith('/newsletter')) headers.set('X-Robots-Tag', 'noindex, nofollow')
    return new Response(result.body, { status: result.status, headers })
  }
}
