"""Run on a disposable, idle desktop runner using a new private library."""
import http.server,json,os,pathlib,shutil,subprocess,sys,tempfile,threading,time,urllib.request

win=os.name=='nt'
url='http://127.0.0.1:3247'
def read(route,body=None):
    req=urllib.request.Request(url+route,data=body,headers={'X-247':'1'})
    with urllib.request.urlopen(req,timeout=25) as response:
        return response.read()

with tempfile.TemporaryDirectory(prefix='247 desktop ') as tmp:
    root=pathlib.Path(tmp)
    env=dict(os.environ,NO_BROWSER='1',SETUP_MODE='native',SETUP_ACCEPT_DOWNLOADS='1',
             DATA_DIR=str(root/'Channel data'),LOCALAPPDATA=tmp,XDG_DATA_HOME=tmp)
    if win:
        # Exercise the actual Windows bootstrap without relying on runner software.
        env['PATH']=os.pathsep.join([os.environ['SystemRoot']+suffix for suffix in
            [r'\System32','',r'\System32\WindowsPowerShell\v1.0']])
        cmd=['cmd.exe','/d','/c','Start 247.cmd']
    else:
        cmd=['sh','./Start 247.sh']
        if '--installed' in sys.argv:
            cmd=['/usr/lib/247ctrl/Start 247.sh']
            env['PATH']='/usr/bin:/bin'
    with (root/'startup.log').open('w') as log:
        child=subprocess.Popen(cmd,env=env,stdout=log,stderr=subprocess.STDOUT,start_new_session=not win)
        try:
            for attempt in range(360):
                if child.poll() is not None:raise RuntimeError('Startup exited early')
                try:
                    if json.loads(read('/api/health'))['ready']:break
                except OSError:pass
                time.sleep(1)
            else:raise RuntimeError('No ready dashboard')
            assert b'channelMode' in read('/dashboard')
            assert (root/'Channel data'/'.vault.key').is_file()
            assert json.loads(read('/api/rehearse',b'{}'))['frames']>=144
            repeat=subprocess.run(cmd,env=env,capture_output=True,timeout=30)
            assert repeat.returncode==0 and b'already running' in repeat.stdout,repeat.stdout
            assert json.loads(read('/api/state'))['mode']=='idle'
            print('Startup, rehearsal and repeat launch passed')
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
        assert conflict.returncode!=0 and b'Another app' in conflict.stdout,conflict.stdout
        server.shutdown()
    print('Port conflict handled safely')
