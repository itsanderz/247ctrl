import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { site } from '../../src/site.mjs'
import { SUPPORT_LINKS, ONE_LINE_INSTALL, getHostingProviders } from '../../src/providers.mjs'
import { questions } from '../../src/newsletter.mjs'
import { features } from '../../src/sharing.mjs'
import { components, reasons, codes, modes, files } from '../../src/crash.cjs'

const origin = 'https://get247ctrl.com'
const read = name => fs.readFileSync(name, 'utf8')
const source = name => 'deploy/cloudflare/' + name
const mime = {
  '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.json': 'application/json',
  '.html': 'text/html; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml',
  '.sh': 'text/x-shellscript; charset=utf-8'
}

// Use the same renderer as SITE_ONLY mode, without running a server or loading
// local.env. Only explicitly listed assets can be copied into the public tree.
function renderer(ids) {
  const overrides = { SITE_URL: origin, WINDOWS_TUTORIAL_ID: ids.windows || '', LINUX_TUTORIAL_ID: ids.linux || '' }
  const previous = Object.fromEntries(Object.keys(overrides).map(k => [k, process.env[k]]))
  try {
    Object.assign(process.env, overrides)
    return site(true, { questions, contact: 'hello@get247ctrl.com', privacy: '/newsletter-privacy' })
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
  }
}

function readPublished(ref) {
  return execFileSync('git', ['show', ref], { encoding: 'utf8' })
}

export function build(out, ids = {}, gitShow = readPublished) {
  const videos = [ids.windows, ids.linux].filter(Boolean)
  assert(videos.every(id => /^[\w-]{11}$/.test(id)) && new Set(videos).size === videos.length,
    'Use different 11-character YouTube IDs for each configured tutorial.')
  const render = renderer(ids)
  const stable = JSON.parse(read('release/stable.json'))
  assert.match(stable.version, /^\d+\.\d+\.\d+$/)
  assert.match(stable.revision, /^[a-f0-9]{40}$/)
  const installer = read('install.sh')
  assert(installer.includes('\nVERSION=' + stable.version + '\nREVISION=' + stable.revision + '\n'),
    'Published installer and release/stable.json differ')
  // A new dashboard build can disable the local installer until its pins are
  // public. Never substitute that work in progress for the verified payload.
  const payload = gitShow(stable.revision + ':deploy/payload.js')
  assert(payload.startsWith('const installerReady=true\n') && payload.includes('__DIGEST__') &&
    Buffer.byteLength(payload) < 32768, 'Published installer payload unavailable')
  const routes = Object.create(null)
  const dist = path.join(out, 'dist')
  fs.mkdirSync(dist) // a fresh destination prevents serving leftovers
  function write(route, body, type, file = route, extra = {}) {
    assert(!Object.hasOwn(routes, route))
    assert(/^\/[a-zA-Z0-9./_-]+$/.test(file) && !file.includes('..'))
    assert(body.length && type)
    const output = path.join(dist, file)
    fs.mkdirSync(path.dirname(output), { recursive: true })
    fs.writeFileSync(output, body, { flag: 'wx' })
    routes[route] = { file, type, ...extra }
  }
  function page(route) {
    let body, type
    assert(render({ method: 'GET' }, {
      setHeader(key, value) { if (key === 'Content-Type') type = value },
      end(content) { body = content }
    }, route), 'Missing hosted route ' + route)
    if (type.startsWith('text/html')) {
      const analytics = !/^\/(?:newsletter|community|setup\/|tools\/)/.test(route)
      if (analytics) body = body.replace('</head>', '<link rel="stylesheet" href="/analytics.css"><script defer src="/analytics.js"></script></head>')
      if (route === '/') {
        body = body.replace('<a href="/community">Feedback &amp; help', '<a href="mailto:support@get247ctrl.com">Email support ↗</a><a href="/community">Feedback &amp; help')
          .replace('<a href="/community">Contact us</a> to leave the list.', 'To leave the list, <a href="mailto:hello@get247ctrl.com?subject=Remove%20me%20from%20the%20Cloud%20waitlist">email us</a> from the address you used to join.')
          .replace('Separate from the Cloud waitlist.', 'Separate from the Cloud waitlist. We privately notify our team when you confirm.')
          .replace('<a href="/license">', '<a href="/privacy">Privacy</a><a href="/license">')
        assert(body.includes('/newsletter.js') && body.includes('href="/privacy"') && !body.includes('id="openWorkspace"'))
      }
      if (route === '/community') body = body.replace(/<label>Email for a reply.*?<\/label>/, '<small>If you want a reply, include your email in the message.</small>')
      if (route === '/newsletter') {
        body = body.replace('uses Resend to deliver email', 'uses Cloudflare to deliver your confirmation and privately notifies our team once you confirm')
          .replace('Skip any question.', 'Skip any question. If you share answers, our team also receives them by email.')
        assert(!body.includes('Resend') && !body.includes('PRIVACY_URL'))
      }
      body = body.replaceAll(SUPPORT_LINKS.repo + '/releases/latest', SUPPORT_LINKS.repo + '/releases/tag/v' + stable.version)
      const tutorials = videos.length > 0 && ['/', '/docs'].includes(route)
      if (tutorials) assert(videos.every(id => body.includes('data-tutorial="' + id + '"')) && body.includes('/tutorial.js'))
      write(route, body, type, (route === '/' ? '/index' : route) + '.html', { analytics, tutorials })
    } else write(route, body, type)
    return body
  }
  const sitemap = page('/sitemap.xml')
  for (const [, url] of sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)) {
    const { origin: host, pathname } = new URL(url)
    assert(host === origin && /^\/[a-z0-9/-]*$/.test(pathname))
    page(pathname)
  }
  for (const route of ['/newsletter', '/newsletter.js', '/robots.txt', '/llms-full.txt', '/llms.txt', '/llm.txt',
    '/setup-skill.md', '/operate-skill.md', '/playlist.js', '/midnight-line.webp', '/ember-coast.webp', '/the-quiet-north.webp']) page(route)
  routes['/LLM.txt'] = routes['/llm.txt']
  if (videos.length) page('/tutorial.js')
  const release = JSON.parse(page('/release.json'))
  assert.equal(release.version, stable.version)
  assert.deepEqual(release.downloads, stable.downloads)

  for (const name of ['docs.css', 'docs.js', 'agents.js', 'channel.js', 'signal.svg', 'countdown.js', 'creator.css',
    'pseo.css', 'tools-pseo.js', 'style.css', 'community.js', 'mark.svg', 'dashboard-preview.png', 'dusk.png',
    'geist.woff2', 'geist-mono.woff2', 'icons.js', 'demo-project.js']) {
    write('/' + name, fs.readFileSync('public/' + name), mime[path.extname(name)])
  }
  const app = read('public/app.js').replace('cloudForm.reset()', "cloudForm.reset();window.dispatchEvent(new Event('cloud-waitlist-success'))")
  write('/app.js', app, mime['.js'])
  write('/payload.js', payload, mime['.js'])
  write('/install.sh', installer, mime['.sh'])
  for (const name of ['deploy.js', 'deploy.css', 'providers-ui.js']) write('/' + name, read('deploy/' + name), mime[path.extname(name)])
  write('/deploy', read('deploy/index.html'), mime['.html'], '/deploy.html')
  for (const name of ['analytics.js', 'analytics.css']) write('/' + name, read(source(name)), mime[path.extname(name)])
  for (const name of ['privacy', 'newsletter-privacy']) write('/' + name, read(source(name + '.html')), mime['.html'], '/' + name + '.html')
  for (const [route, file] of Object.entries({
    '/setup-prompt': 'docs/SETUP.txt', '/license': 'LICENSE',
    '/roadmap': 'docs/roadmap.md', '/changes': 'CHANGELOG.md', '/known-issues': 'docs/KNOWN_ISSUES.md',
    '/openapi.json': 'openapi.json', '/docs.md': 'docs/guide.md'
  })) write(route, read(file), mime[path.extname(file)] || 'text/plain; charset=utf-8')
  const { coffee, twitch: twitchSupport, repo } = SUPPORT_LINKS
  write('/api/site', JSON.stringify({ hosted: true, community: '', coffee, twitchSupport, sponsor: '', repo }), mime['.json'])
  write('/api/providers', JSON.stringify({ providers: getHostingProviders(), oneLineInstall: ONE_LINE_INSTALL, support: SUPPORT_LINKS }), mime['.json'])

  const counters = [...features, ...features.map(k => k + 'Failed')]
  const crash = { components, reasons, codes, modes, files }
  const generated = Object.entries({ routes, counters, crash, questions })
    .map(([key, value]) => 'export const ' + key + ' = ' + JSON.stringify(value) + '\n').join('')
  fs.writeFileSync(path.join(out, 'generated.mjs'), generated)
  for (const name of ['worker.mjs', 'subscriptions.mjs', 'diagnostics.mjs', 'wrangler.json']) fs.copyFileSync(source(name), path.join(out, name))
  return routes
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  fs.mkdirSync('release/out', { recursive: true })
  const out = fs.mkdtempSync('release/out/cloudflare-')
  const approved = JSON.parse(read(source('tutorials.json')))
  const routes = build(out, {
    windows: process.env.WINDOWS_TUTORIAL_ID ?? approved.windows,
    linux: process.env.LINUX_TUTORIAL_ID ?? approved.linux
  })
  console.log('Built', Object.keys(routes).length, 'routes in', out)
}
