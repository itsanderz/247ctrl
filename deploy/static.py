"""Package the browser client only. No state, credentials or server process required."""
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
import subprocess
src = Path(__file__).resolve().parent
subprocess.run(['node', str(src/'build.mjs')], check=True)
# This host has no provider API, terminal installer, or documentation routes.
# Retain the unavailable-build and no-JavaScript notices above the wizard.
html = (src/'index.html').read_text(encoding='utf-8')
html = html[:html.index('<div class="paths">')] + '</section>\n' + html[html.index('<section id="hetzner-installer"'):]
html = html.replace('<script defer src="/providers-ui.js"></script>', '')
html = html.replace('<body>', '<body data-standalone="true">')
html = html.replace('href="/" aria-label="247ctrl home"', 'href="#hetzner-installer" aria-label="247ctrl setup"')
html = html.replace('<a class="back" href="#choices">← Server options</a>', '')
html = html.replace('Where will your channel run?', 'Hetzner Cloud setup')
html = html.replace('/docs#server-setup', 'https://github.com/itsanderz/247ctrl/blob/main/docs/guide.md#server-setup')
html = html.replace('href="/', 'href="./').replace('src="/', 'src="./')
html = html.replace('<head>',"""<head><meta name="referrer" content="no-referrer"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src https:; base-uri 'none'; form-action 'none'">""")
with ZipFile(src.parent.parent/'247-deploy-site.zip','w',compression=ZIP_DEFLATED) as z:
    z.writestr('index.html',html)
    z.write(src.parent/'public'/'mark.svg','mark.svg')
    for name in ('deploy.css','payload.js','deploy.js'):
        z.write(src/name,name)
    z.writestr('_headers',"""/*
  X-Frame-Options: DENY
  X-Content-Type-Options: nosniff
  Referrer-Policy: no-referrer
  Cache-Control: no-store
""")
