"""Package the browser client only. No state, credentials or server process required."""
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
import subprocess
src = Path(__file__).resolve().parent
subprocess.run(['node', str(src/'build.mjs')], check=True)
html=(src/'index.html').read_text().replace('<head>',"""<head><meta name="referrer" content="no-referrer"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self'; style-src 'self'; connect-src https:; base-uri 'none'; form-action 'none'">""")
with ZipFile(src.parent.parent/'247-deploy-site.zip','w',compression=ZIP_DEFLATED) as z:
    z.writestr('index.html',html)
    for name in ('deploy.css','payload.js','deploy.js'):
        z.write(src/name,name)
    z.writestr('_headers',"""/*
  X-Frame-Options: DENY
  X-Content-Type-Options: nosniff
  Referrer-Policy: no-referrer
  Cache-Control: no-store
""")
