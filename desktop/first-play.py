"""Optional browser smoke test. Run with Python Playwright, Chrome, Node and FFmpeg."""
import json
import os
from pathlib import Path
import socket
import sys
import subprocess
import tempfile
import time
from urllib.request import urlopen

from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
screens = root / 'output' / 'playwright'
screens.mkdir(parents=True, exist_ok=True)


def wait_for_picture(page, selector):
    video = page.locator(selector)
    video.wait_for(state='visible')
    for _ in range(100):
        if video.evaluate('v => v.currentTime > 0 && v.videoWidth > 0 && !v.paused'):
            return
        time.sleep(.05)
    raise AssertionError('Preview did not advance')


def check(browser, folder, convert):
    with socket.socket() as sock:
        sock.bind(('127.0.0.1', 0))
        port = sock.getsockname()[1]
    base = f'http://127.0.0.1:{port}'
    clip = folder / 'First replay.mp4'
    subprocess.run(['ffmpeg', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc2=s=640x360:r=24',
                    '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000', '-ac', '2', '-t', '4', '-c:v',
                    'mpeg4' if convert else 'libx264', '-c:a', 'aac', str(clip)], check=True)
    env = dict(os.environ, DATA_DIR=str(folder / 'blank'), BIND='127.0.0.1', PORT=str(port),
               SITE_ONLY='0', ADMIN_DIGEST='', PUBLIC_ORIGIN='', OPEN_247='0', RESUME_BROADCAST='0')
    start = time.monotonic()
    page = browser.new_page(has_touch=convert, is_mobile=convert)
    page.set_default_timeout(20000)
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    server = subprocess.Popen(['node', 'server.js'], cwd=root, env=env, stdout=subprocess.DEVNULL)
    try:
        for _ in range(100):
            assert server.poll() is None
            try:
                with urlopen(base + '/api/health', timeout=1) as response:
                    health = json.load(response)
                    if health.get('app') == '247' and health.get('ready'):
                        break
            except OSError:
                pass
            time.sleep(.1)
        else:
            raise AssertionError('Local dashboard did not start')
        page.goto(base)
        if not convert:
            # The marketing preview must work with no network access after page load.
            page.context.set_offline(True)
            try:
                page.set_input_files('#demoFiles', [
                    dict(name=name, mimeType='video/mp4', buffer=clip.read_bytes())
                    for name in ['First.mp4', 'Second.mp4']
                ])
                page.locator('#localTracks .clipPick').nth(1).wait_for()
                wait_for_picture(page, '#localPreview')
                assert page.locator('#localPreview').evaluate("v => v.src.startsWith('blob:')")
                page.click('#localTracks [aria-label^="Move up"]:enabled')
                assert 'Second.mp4' in page.locator('#localTracks .clipPick').first.inner_text()
                page.click('#reviewDemo')
                assert '2 videos' in page.inner_text('#reviewCount')
                page.click('#demoReview form button')
                page.click('#restoreSamples')
                assert not page.locator('#localPreview').get_attribute('src')
                assert page.is_visible('#tracks')
            finally:
                page.context.set_offline(False)
        page.click('#heroLaunchBtn')
        page.wait_for_url(base + '/dashboard')
        page.wait_for_selector('#cmFirstPick')
        print('Dashboard ready in %.2fs' % (time.monotonic() - start))
        if not convert:
            for width in [320, 375, 390, 1280, 1366]:
                page.set_viewport_size(dict(width=width, height=844))
                assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
                assert not page.locator('#destinations').is_visible()
                page.screenshot(path=screens / f'first-{width}.png', animations='disabled')
                if width in (375, 1280):
                    page.click('#cmDaylightBtn')
                    page.screenshot(path=screens / f'first-light-{width}.png', animations='disabled')
                    page.click('#cmDaylightBtn')
            page.keyboard.press('Control+k')
            page.fill('#cmQuery', 'studio overview')
            page.keyboard.press('Enter')
            page.wait_for_selector('#canvas')
            page.screenshot(path=screens / 'studio-overview.png', animations='disabled')
            page.click('#cmJump')
            page.fill('#cmQuery', 'control room')
            page.keyboard.press('ArrowDown')
            page.keyboard.press('Enter')
            page.wait_for_selector('#cmFirstPick')
            page.click('#cmSkip')
            page.wait_for_selector('#cmAdd')
            assert not page.locator('#cmWelcome').is_visible()
            page.reload()
            page.wait_for_selector('#cmFirstPick')
            page.locator('#cmFirstFile').set_input_files(dict(name='empty.mp4', mimeType='video/mp4', buffer=b''))
            assert 'content' in page.inner_text('#cmFirstStatus')
            page.locator('#cmFirstFile').set_input_files(dict(name='broken.mp4', mimeType='video/mp4', buffer=b'bad'))
            page.locator('#cmFirstStatus').filter(has_text='Try another').wait_for()
            assert page.request.get(base + '/api/state').json()['mode'] == 'idle'
            page.click('#cmFirstDemo')
            wait_for_picture(page, '#demoPlayer video')
            assert page.request.get(base + '/api/state').json()['videos'] == []
            pick = '#demoAdd'
        else:
            page.set_viewport_size(dict(width=390, height=844))
            page.screenshot(path=screens / 'first-phone.png', animations='disabled')
            page.click('#cmJump')
            page.fill('#cmQuery', 'no such workspace')
            page.wait_for_selector('#cmNoMatch')
            page.click('#cmDismiss')
            assert not page.locator('#cmPalette').is_visible()
            for section in ['playlist', 'destinations']:
                page.click('#cmMenu')
                page.click(f'#cmNav a[href="#{section}"]')
                page.wait_for_function("""id => {
                    const target = document.getElementById(id)
                    return document.activeElement === target && target.getBoundingClientRect().top < innerHeight
                }""", arg=section)
                page.click('#cmMenu')
                page.click('#cmNav a[href="#room"]')
                page.wait_for_selector('#cmFirstPick')
            pick = '#cmFirstPick'
        with page.expect_file_chooser() as chooser:
            page.click(pick)
        picked = time.monotonic()
        chooser.value.set_files(clip)
        wait_for_picture(page, '#cmFirstPlayer')
        print('Selection to moving picture in %.2fs (conversion=%s)' % (time.monotonic() - picked, convert))
        state = page.request.get(base + '/api/state').json()
        assert state['mode'] == 'test' and not state['outputs'] and len(state['videos']) == 1
        assert 'Conforming' not in page.inner_text('#cmMediaMsg')
        player = page.locator('#cmFirstPlayer')
        assert player.evaluate('(v,id) => v.muted && v.src.endsWith("/video/" + id)', state['videos'][0]['id'])
        page.screenshot(path=screens / ('playing-mobile.png' if convert else 'playing-desktop.png'))
        player.evaluate('v => {v.muted = false}')
        page.wait_for_function("""() => {
            const v = document.querySelector('#cmFirstPlayer')
            return !v.muted && !v.paused && v.webkitAudioDecodedByteCount > 0
        }""")
        page.click('#cmStopBtn')
        page.wait_for_selector('#cmLocalTestBtn')
        player.wait_for(state='hidden')
        stopped = page.request.get(base + '/api/state').json()
        assert stopped['mode'] == 'idle' and not stopped['jobs']
        if '--workspaces' in sys.argv:
            from workspace import review
            review(page, base, clip, convert, screens)
        assert not errors, errors
    except Exception:
        print(errors, page.locator('#cmFirstStatus, #cmNotice, #cmMediaMsg').all_text_contents())
        page.screenshot(path=screens / 'first-failure.png')
        raise
    finally:
        try:
            page.close()
        finally:
            server.terminate()
            server.wait(timeout=10)


with sync_playwright() as p:
    browser = p.chromium.launch(channel='chrome')
    for convert in [False, True]:
        with tempfile.TemporaryDirectory() as tmp:
            check(browser, Path(tmp), convert)
    browser.close()
