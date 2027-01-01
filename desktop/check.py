"""Run on a disposable, idle desktop runner using a new private library."""
import base64,http.server,json,os,pathlib,socket,subprocess,sys,tempfile,threading,time,urllib.request

win=os.name=='nt'
mac=sys.platform=='darwin'
url='http://127.0.0.1:3247'
def read(route,body=None,headers=None):
    req=urllib.request.Request(url+route,data=body,headers={'X-247':'1',**(headers or {})})
    with urllib.request.urlopen(req,timeout=25) as response:
        return response.read()

def state():
    return json.loads(read('/api/state'))

def first_play():
    assert b'channelMode' in read('/dashboard')
    assert b'channelMode' in read('/')
    assert b'Archive' in read('/docs')
    assert b'installerReady=true' in read('/payload.js')
    assert read('/license')
    assert b'cmFirstPick' in read('/channel-mode.js')
    fresh=state()
    assert fresh['mode']=='idle' and not fresh['outputs'] and not fresh['videos']
    demo=json.loads(read('/api/rehearse',b'{}'))
    assert demo['frames']>=144
    clip=base64.b64decode(demo['clip'],validate=True)
    upload=json.loads(read('/api/upload',clip,{
        'X-Name':'First.mp4','X-Prepare':'conform','X-First-Review':state()['review']}))
    saved=state()
    assert [v['id'] for v in saved['videos']]==[upload['id']]
    assert read('/video/'+upload['id'],headers={'Range':'bytes=0-15'})==clip[:16]
    read('/api/start',json.dumps({'test':True,'review':saved['review']}).encode())
    try:
        # Show progress through a full three-second loop. Some FFmpeg builds
        # report output time without incrementing a stream-copy frame counter.
        first=None
        for _ in range(80):
            current=state()
            assert current['mode']=='test' and not current['outputs']
            job=current['jobs'][0]
            frames=job.get('frame') or 0
            us=job.get('outputUs') or 0
            if first is None and (frames or us):
                first=(frames,us)
            if first and (frames-first[0]>72 or us-first[1]>3000000):
                break
            time.sleep(.25)
        else:
            raise AssertionError(f'No private loop progress, frames={frames} us={us}')
    finally:
        read('/api/stop',b'{}')
    for _ in range(80):
        stopped=state()
        if stopped['mode']=='idle' and not stopped['jobs'] and not stopped['outputs']:
            break
        time.sleep(.125)
    else:
        raise AssertionError('Private playback did not stop')
    print('Private sample, first upload, preview, loop and Stop passed')

with socket.socket() as probe:
    probe.settimeout(1)
    if probe.connect_ex(('127.0.0.1',3247))==0:
        raise RuntimeError('Use an idle runner with port 3247 free')

with tempfile.TemporaryDirectory(prefix='247 desktop ') as tmp:
    root=pathlib.Path(tmp)
    env=dict(os.environ,NO_BROWSER='1',SETUP_MODE='native',SETUP_ACCEPT_DOWNLOADS='1',
             DATA_DIR=str(root/'Channel data'),LOCALAPPDATA=tmp,XDG_DATA_HOME=tmp)
    if win:
        # Exercise the actual Windows bootstrap without relying on runner software.
        env['PATH']=os.pathsep.join([os.environ['SystemRoot']+suffix for suffix in
            [r'\System32','',r'\System32\WindowsPowerShell\v1.0']])
        cmd=['cmd.exe','/d','/c','Start 247.cmd']
        env['SETUP_ACCEPT_DOWNLOADS']='0'
        cancel=subprocess.run(cmd,env=env,input=b'N\r\n',capture_output=True,timeout=20)
        assert cancel.returncode==0 and b'Setup cancelled' in cancel.stdout,cancel.stdout
        assert not (root/'247ctrl'/'tools').exists()
        print('Windows decline installs nothing')
    elif mac:
        cmd=['./Start 247.command']
    else:
        cmd=['sh','./Start 247.sh']
        if '--installed' in sys.argv:
            cmd=['/usr/lib/247ctrl/Start 247.sh']
            env['PATH']='/usr/bin:/bin'
    with (root/'startup.log').open('w') as log:
        child=subprocess.Popen(cmd,env=env,stdout=log,stderr=subprocess.STDOUT,
                               stdin=subprocess.PIPE if win else subprocess.DEVNULL,start_new_session=not win)
        try:
            if win:
                # One answer must cover both tool downloads. Do not let a
                # second prompt wait indefinitely on the runner's console.
                child.stdin.write(b'Y\r\n')
                child.stdin.close()
            for attempt in range(360):
                if child.poll() is not None:raise RuntimeError('Startup exited early')
                try:
                    health=json.loads(read('/api/health'))
                    if health['app']=='247' and health['ready']:break
                except OSError:pass
                time.sleep(1)
            else:raise RuntimeError('No ready dashboard')
            assert (root/'Channel data'/'.vault.key').is_file()
            if win:
                tools=root/'247ctrl'/'tools'
                for executable in ['node.exe','ffmpeg.exe','ffprobe.exe']:
                    assert any(tools.rglob(executable)),executable
                print('Windows single approval installed Node.js, FFmpeg and ffprobe')
            first_play()
            repeat=subprocess.run(cmd,env=env,capture_output=True,timeout=30)
            assert repeat.returncode==0 and (b'is ready' if mac else b'already running') in repeat.stdout,repeat.stdout
            assert state()['mode']=='idle'
            print('Startup and repeat launch passed')
        finally:
            if child.poll() is None:
                if win:subprocess.run(['taskkill','/pid',str(child.pid),'/t','/f'],check=True)
                else:os.killpg(child.pid,15)
                child.wait(timeout=20)
            print((root/'startup.log').read_text(errors='replace')[-1400:])
    class Other(http.server.BaseHTTPRequestHandler):
        def do_GET(self):
            self.send_response(200)
            self.end_headers()
            self.wfile.write(b'{"port":3247}')
    with http.server.HTTPServer(('127.0.0.1',3247),Other) as server:
        threading.Thread(target=server.serve_forever,daemon=True).start()
        conflict=subprocess.run(cmd,env=env,capture_output=True,timeout=30)
        assert conflict.returncode!=0 and (b'already responds' if mac else b'Another app') in conflict.stdout+conflict.stderr,conflict.stdout
        server.shutdown()
    print('Port conflict handled safely')
