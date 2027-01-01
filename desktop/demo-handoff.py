from pathlib import Path
from playwright.sync_api import sync_playwright, expect
import json, socket, os, tempfile, subprocess, time
from urllib.request import urlopen
from contextlib import contextmanager
root=Path(__file__).resolve().parents[1]
out=root/'output'/'playwright'
out.mkdir(parents=True,exist_ok=True)

@contextmanager
def server(folder,hosted=False,preview_port=''):
    with socket.socket() as sock:
        sock.bind(('127.0.0.1',0))
        port=sock.getsockname()[1]
    base=f'http://127.0.0.1:{port}'
    env=dict(os.environ,PORT=str(port),BIND='127.0.0.1',SITE_ONLY=str(int(hosted)),SITE_URL='',DATA_DIR=str(folder),ADMIN_DIGEST='',PUBLIC_ORIGIN='',OPEN_247='0',RESUME_BROADCAST='0')
    env['DEMO_PREVIEW_PORT']=preview_port
    proc=subprocess.Popen(['node','server.js'],cwd=root,env=env,stdout=subprocess.DEVNULL)
    try:
        for _ in range(100):
            assert proc.poll() is None
            try:
                with urlopen(base+'/api/site',timeout=1) as r:
                    if r.status==200: break
            except OSError: time.sleep(.1)
        else: raise RuntimeError('Server not ready')
        yield base
    finally:
        proc.terminate()
        proc.wait(timeout=10)

def check(browser,folder,site,app):
    errors=[]
    context=browser.new_context(viewport=dict(width=1280,height=920),reduced_motion='reduce')
    context.set_default_timeout(6000)
    context.on('weberror',lambda err:errors.append(str(err.error)))
    page=context.new_page()
    page.goto(site+'/')
    assert page.locator('meta[name="demo-preview-port"]').get_attribute('content')==app.rsplit(':',1)[1]
    # Reduced motion starts still. Opting into the skyline must not start
    # the sample player, and pausing must freeze the whole scene.
    sky=page.locator('.skyline')
    toggle=page.locator('#skyMotion')
    expect(toggle).to_have_accessible_name('Play skyline animation')
    page.evaluate('document.fonts.ready')
    frame=sky.evaluate('c=>c.toDataURL()')
    toggle.click()
    page.wait_for_function("still=>document.querySelector('.skyline').toDataURL()!==still",arg=frame)
    expect(toggle).to_have_accessible_name('Pause skyline animation')
    toggle.click()
    assert sky.evaluate('''async c=>{
        const paused=c.toDataURL()
        await new Promise(resolve=>setTimeout(resolve,300))
        return c.toDataURL()===paused
    }''')
    expect(page.locator('#togglePlay')).to_have_accessible_name('Play preview')
    # The three illustrated scenes share one light layer. It must freeze
    # with playback and disappear completely for reduced motion.
    layer=page.locator('.sceneLight')
    for effect in ['rain','beacon','aurora']:
        page.click(f'[data-effect="{effect}"]')
        expect(layer).to_be_hidden()
        page.emulate_media(reduced_motion='no-preference')
        expect(layer).to_be_visible()
        frame=layer.evaluate('c=>c.toDataURL()')
        page.wait_for_function("still=>document.querySelector('.sceneLight').toDataURL()!==still",arg=frame)
        page.click('#togglePlay')
        assert layer.evaluate('''async c=>{
            const paused=c.toDataURL()
            await new Promise(resolve=>setTimeout(resolve,200))
            return c.toDataURL()===paused
        }''')
        page.emulate_media(reduced_motion='reduce')
        expect(layer).to_be_hidden()
    page.locator('#tracks button').first.click()
    page.click('#togglePlay')
    # Exercise both outcomes without touching the user's clipboard.
    page.evaluate("()=>{navigator.clipboard.writeText=async text=>{window.copiedSteps=text}}")
    page.click('[data-wgoal="both"]')
    page.click('#copySteps')
    expect(page.locator('#copySteps')).to_have_text('Copied')
    assert 'Twitch and YouTube' in page.evaluate('window.copiedSteps')
    page.click('[data-wgoal="shield"]')
    expect(page.locator('#copySteps')).to_have_text('Copy steps')
    page.evaluate("()=>{navigator.clipboard.writeText=async()=>{throw Error()}}")
    page.click('#copySteps')
    expect(page.locator('#copyHelp')).to_be_visible()
    page.evaluate("()=>{delete navigator.clipboard.writeText}")
    page.click('[data-wgoal="twitch"]')
    expect(page.locator('#copyHelp')).to_be_hidden()
    expect(page.locator('#wizPlanEta')).to_have_text('Free and open source')
    page.click('#setupMethodButton')
    page.keyboard.press('ArrowDown')
    page.keyboard.press('Enter')
    assert page.input_value('#setupMethod')=='hetzner'
    expect(page.locator('#wizPlanEta')).to_have_text('Paid hosting')
    page.click('#setupMethodButton')
    page.keyboard.press('Home')
    page.keyboard.press('Enter')
    expect(page.locator('#wizPlanEta')).to_have_text('Free and open source')
    for n in [1,2]:
        subprocess.run(['ffmpeg','-loglevel','error','-f','lavfi','-i',f'testsrc2=size={320*n}x{180*n}:rate=24','-t','8','-c:v','libx264','-preset','ultrafast',str(folder/f'Video {n}.mp4')],check=True)
    page.set_input_files('#demoFiles',[folder/'Video 1.mp4',folder/'Video 2.mp4'])
    page.locator('#localTracks .clipPick').nth(1).wait_for()
    page.click('#localTracks [aria-label^="Move up"]:enabled')
    page.click('#repeat')
    page.click('.routes [data-icon="youtube"]')
    page.locator('#localPreview').evaluate('v=>{v.pause(); v.currentTime=2.5}')
    page.click('#reviewDemo')
    page.click('#reviewKeep')
    expect(page.locator('#installTitle')).to_have_text('Keep your playlist')
    page.keyboard.press('Escape')
    page.click('#keepDemo')
    page.screenshot(path=out/'transfer-continue.png')
    page.click('#getDesktop')
    page.click('#computerOSButton')
    page.screenshot(path=out/'transfer-picker.png')
    page.keyboard.press('ArrowDown')
    page.keyboard.press('Enter')
    assert page.input_value('#computerOS')=='mac'
    page.click('#computerOSButton')
    page.keyboard.press('Home')
    page.keyboard.press('Enter')
    page.locator('#installTitle').click()
    page.screenshot(path=out/'transfer-download.png')
    page.set_viewport_size(dict(width=360,height=760))
    page.click('#computerOSButton')
    page.screenshot(path=out/'transfer-mobile-picker.png')
    page.keyboard.press('Escape')
    assert page.is_visible('#install')
    page.locator('#demoName').evaluate("el=>el.textContent='Long video name '.repeat(25)+'.mp4'")
    assert page.locator('#install').evaluate('el=>el.scrollWidth<=el.clientWidth')
    page.screenshot(path=out/'transfer-mobile-download.png')
    page.set_viewport_size(dict(width=1280,height=920))
    # Exercise download guidance without requesting a release.
    page.locator('#osDownload').evaluate("a=>a.addEventListener('click',e=>e.preventDefault())")
    page.click('#osDownload')
    expect(page.locator('#osSteps')).to_be_visible()
    page.screenshot(path=out/'transfer-steps.png')
    page.click('#returnToDemo')
    project=folder/'example.247demo'
    with page.expect_download() as download:
        page.click('#saveDemo')
    download.value.save_as(project)
    assert project.stat().st_size>sum(x.stat().st_size for x in folder.glob('*.mp4'))
    with page.expect_popup() as popup:
        page.click('#openDemoApp')
    room=popup.value
    room.wait_for_load_state()
    print('Opened',room.url.split('#')[0],errors,flush=True)
    room.locator('#cmDemoAccept:enabled').wait_for()
    expect(room.locator('#cmDemoClips li span')).to_have_text(['Video 2.mp4','Video 1.mp4'])
    expect(room.locator('#cmDemoClips [aria-current]')).to_contain_text('Resume at 0:02')
    room.locator('#cmDemoClips video').first.wait_for()
    room.screenshot(path=out/'transfer-review.png')
    room.set_viewport_size(dict(width=360,height=740))
    room.locator('#cmDemoClips li span').last.evaluate("el=>el.textContent='Long video name '.repeat(25)+'.mp4'")
    room.locator('body').evaluate("el=>el.classList.add('daylight')")
    assert room.locator('#cmImportDemo').evaluate('el=>el.scrollWidth<=el.clientWidth')
    room.screenshot(path=out/'transfer-mobile-review.png')
    state=lambda:room.request.get(app+'/api/state').json()
    assert not state()['videos']
    room.click('#cmDemoCancel')
    assert not state()['videos']
    room.set_input_files('#cmDemoFile',dict(name='broken.247demo',mimeType='application/octet-stream',buffer=b'garbage'))
    expect(room.locator('#cmDemoStatus')).to_contain_text('complete')
    room.click('#cmDemoCancel')
    room.set_input_files('#cmDemoFile',project)
    room.locator('#cmDemoAccept:enabled').wait_for()
    room.click('#cmDemoCancel')
    # A readable project with a damaged second recording must not leave the
    # first one behind, even if the first has already been prepared.
    body=bytearray(project.read_bytes())
    end=4+int.from_bytes(body[:4],'big')
    offset=end+json.loads(body[4:end])['clips'][0]['size']
    body[offset:]=bytes(len(body)-offset)
    damaged=folder/'damaged.247demo'
    damaged.write_bytes(body)
    room.set_input_files('#cmDemoFile',damaged)
    room.click('#cmDemoAccept')
    room.locator('#cmDemoAccept:enabled').wait_for(timeout=20000)
    assert room.locator('#cmDemoStatus').inner_text()
    assert not state()['videos'] and not list((folder/'local').glob('*.mp4*'))
    room.click('#cmDemoCancel')
    room.close()
    with page.expect_popup() as popup:
        page.click('#openDemoApp')
    room=popup.value
    room.locator('#cmDemoAccept:enabled').wait_for()
    room.click('#cmDemoAccept')
    try:
        room.locator('#cmDemoWatch[open], #cmDemoAccept:enabled').wait_for(timeout=20000)
        assert room.is_visible('#cmDemoWatch')
    except Exception:
        print('Import',room.locator('#cmDemoStatus').inner_text(),errors)
        raise
    saved=state()
    assert saved['mode']=='idle' and not saved['jobs'] and not saved['outputs'] and not saved['armed']
    assert saved['demo']['index']==1 and saved['demo']['destinations']==['Twitch']
    assert not saved['demo']['loop'] and abs(saved['demo']['seconds']-2.5)<.2
    assert [v['name'] for v in saved['videos']]==['Video 2.mp4','Video 1.mp4']
    expect(room.locator('#cmDemoVideo')).to_have_js_property('paused',False)
    assert room.locator('#cmDemoVideo').evaluate('v=>v.currentTime>=2.4')
    room.screenshot(path=out/'transfer-resumed.png')
    room.reload()
    room.locator('#cmDemoResume').wait_for()
    expect(room.locator('#cmLiveHeadline')).to_have_text('Video 1.mp4')
    assert not room.is_visible('#cmOpenDemo')
    room.screenshot(path=out/'transfer-library.png')
    room.click('#cmDemoResume')
    expect(room.locator('#cmDemoWatch')).to_be_visible()
    assert not errors,errors
    print('Transfer, saved project review, cancel, invalid file, playback and reload passed')
    context.close()

def reopen(browser,folder,app):
    page=browser.new_page()
    page.goto(app+'/dashboard')
    page.locator('#cmOpenDemo').wait_for(timeout=10000)
    page.set_input_files('#cmDemoFile',folder/'example.247demo')
    page.click('#cmDemoAccept')
    page.locator('#cmDemoWatch[open]').wait_for(timeout=20000)
    assert page.request.get(app+'/api/state').json()['demo']['index']==1
    page.close()

if __name__=='__main__':
    with sync_playwright() as p,tempfile.TemporaryDirectory() as tmp:
        folder=Path(tmp)
        with server(folder/'local') as app,server(folder/'host',True,app.rsplit(':',1)[1]) as site:
            browser=p.chromium.launch(channel='chrome')
            check(browser,folder,site,app)
            with server(folder/'restored') as fresh:
                reopen(browser,folder,fresh)
            print('Saved project imported into a new local library')
            browser.close()
