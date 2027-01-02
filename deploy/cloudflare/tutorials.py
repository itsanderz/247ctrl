"""Exercise both setup paths in an isolated browser against a local Worker build.

Requires Python Playwright and Chrome. Intercept all requests, including YouTube.
"""
import json
from pathlib import Path
import subprocess
import sys
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright


root = Path(sys.argv[1]).resolve()
site = 'https://get247ctrl.com'
routes = json.loads(subprocess.check_output([
    'node', '--input-type=module', '-e', """
    import worker from './worker.mjs'
    import { routes } from './generated.mjs'
    const env = { ASSETS: { fetch: async () => new Response('') } }
    for (const path of ['/', '/docs', '/privacy']) {
      const response = await worker.fetch(new Request('https://get247ctrl.com' + path), env)
      routes[path].headers = Object.fromEntries(response.headers)
    }
    console.log(JSON.stringify(routes))
    """
], cwd=root))
assert routes['/']['tutorials'] and routes['/docs']['tutorials']


def check(browser, width):
    page = browser.new_page(viewport={'width': width, 'height': 850}, reduced_motion='reduce')
    page.set_default_timeout(7000)
    embeds, errors = [], []
    page.on('pageerror', lambda err: errors.append(str(err)))

    def respond(route):
        url = urlparse(route.request.url)
        if url.hostname == 'get247ctrl.com' and url.path in routes:
            entry = routes[url.path]
            route.fulfill(path=root / 'dist' / entry['file'].lstrip('/'),
                          headers=entry.get('headers', {}), content_type=entry['type'])
        elif url.hostname == 'www.youtube-nocookie.com' and url.path.startswith('/embed/'):
            embeds.append((url.path, route.request.headers.get('referer')))
            route.fulfill(body='<title>Offline player fixture</title>', content_type='text/html')
        else:
            errors.append(url.path)
            route.abort()

    page.route('**/*', respond)
    page.goto(site + '/')
    page.locator('#downloadOptions:not([hidden])').wait_for()
    page.locator('#privacyChoice button').first.click()
    page.locator('button[data-open="install"]').first.click()
    assert not embeds and not page.locator('iframe').count()
    ids = {}
    for key in ('windows', 'debian', 'mac', 'linux'):
        page.select_option('#computerOS', key, force=True)
        assert not page.locator('iframe').count()
        buttons = page.locator('[data-tutorial]:visible')
        if key in ('debian', 'mac'):
            assert not buttons.count()
            continue
        assert buttons.count() == 1
        ids[key] = buttons.get_attribute('data-tutorial')
        buttons.click()
        page.frame_locator('iframe').locator('title').wait_for(state='attached')
        assert embeds[-1] == ('/embed/' + ids[key], site + '/'), embeds
        frame = page.locator('iframe').bounding_box()
        assert frame['width'] > 200 and frame['x'] + frame['width'] <= width + 1
        assert page.locator('.setupFilm a').get_attribute('href').endswith(ids[key])
    assert len(embeds) == 2 and ids['linux'] != ids['windows']
    page.locator('#install .close').click()
    page.locator('iframe').wait_for(state='detached')
    page.goto(site + '/docs')
    assert len(embeds) == 2
    for name, section in [('windows', 'windows-setup'), ('linux', 'local-setup')]:
        button = page.locator('#' + section + ' [data-tutorial]')
        assert button.get_attribute('data-tutorial') == ids[name]
        button.focus()
        button.press('Enter')
        page.frame_locator('iframe').locator('title').wait_for(state='attached')
        assert page.locator('iframe').count() == 1
        assert embeds[-1] == ('/embed/' + ids[name], site + '/')
    page.locator('#query').fill('zzzz-no-match')
    assert not page.locator('iframe').count()
    page.goto(site + '/privacy')
    assert page.locator('h1').inner_text() == 'Privacy'
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1')
    assert not errors, errors
    assert len(embeds) == 4
    page.close()
    print('Tutorials passed at', width)


with sync_playwright() as driver:
    chrome = driver.chromium.launch(channel='chrome', headless=True)
    for size in (1360, 390, 320):
        check(chrome, size)
    chrome.close()
