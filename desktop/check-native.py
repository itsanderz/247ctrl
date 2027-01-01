"""Test the packaged Windows app on an idle machine without installing or publishing it."""
import json
import os
from pathlib import Path
import socket
import subprocess
import sys
import tempfile
import time
from urllib.request import Request, urlopen


def api(route, data=None):
    request = Request('http://127.0.0.1:3247' + route, data=data, headers={'X-247': '1'})
    with urlopen(request, timeout=20) as response:
        return json.load(response)


if os.name != 'nt':
    raise SystemExit('Use the Windows x64 build host.')
with socket.socket() as probe:
    probe.bind(('127.0.0.1', 3247))

exe = Path(__file__).resolve().parent / 'app/dist/win-unpacked/247ctrl.exe'
if len(sys.argv) > 1:
    if sys.argv[1:] != ['--installed'] or os.environ.get('RUNNER_ENVIRONMENT') != 'github-hosted':
        raise SystemExit('Installed checks run on disposable GitHub-hosted machines only.')
    exe = Path(os.environ['RUNNER_TEMP']) / '247ctrl-installed/247ctrl.exe'
with tempfile.TemporaryDirectory(prefix='247-native-') as temp:
    # Exclude any system Node, FFmpeg, channel credentials or existing library.
    keep = {'SYSTEMROOT', 'WINDIR', 'COMSPEC', 'PATHEXT', 'PROGRAMFILES', 'PROGRAMFILES(X86)',
            'USERPROFILE', 'HOMEDRIVE', 'HOMEPATH'}
    env = {k: v for k, v in os.environ.items() if k.upper() in keep}
    windows = Path(os.environ['SystemRoot'])
    env.update(PATH=os.pathsep.join([str(windows / 'System32'), str(windows)]),
               APPDATA=temp, LOCALAPPDATA=temp, TEMP=temp, TMP=temp, HOME=temp, USERPROFILE=temp)
    info = subprocess.STARTUPINFO()
    info.dwFlags |= subprocess.STARTF_USESHOWWINDOW
    info.wShowWindow = subprocess.SW_HIDE
    child = subprocess.Popen([exe, '--user-data-dir=' + str(Path(temp) / 'profile')],
                             cwd=temp, env=env, startupinfo=info)
    try:
        for _ in range(100):
            if child.poll() is not None:
                raise RuntimeError('App exited during setup')
            try:
                if api('/api/health').get('ready'):
                    break
            except OSError:
                pass
            time.sleep(.25)
        else:
            raise RuntimeError('Packaged playback engine did not start')
        assert (Path(temp) / '247ctrl/data/.vault.key').exists()
        state = api('/api/state')
        assert state['mode'] == 'idle' and not state['outputs'] and not state['videos']
        assert api('/api/rehearse', b'{}')['frames'] >= 144
        print('Packaged Windows app started and played the sample with bundled tools.')
    finally:
        if child.poll() is None:
            child.terminate()
        child.wait(timeout=8)
        time.sleep(1)
