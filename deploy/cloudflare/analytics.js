(() => {
  if (location.hostname !== 'get247ctrl.com' || navigator.globalPrivacyControl || navigator.doNotTrack === '1') return
  for (const [name,value] of new URLSearchParams(location.search)) {
    if (!/^utm_(source|medium|campaign|content|term)$/.test(name) || !/^[a-z0-9_-]{1,64}$/i.test(value)) return
  }
  const id = 'G-VXJZ1ZGVP0'
  const key = '247ctrl-analytics-v1'
  let choice
  try { choice = localStorage.getItem(key) } catch { return }
  const panel = document.createElement('aside')
  panel.id = 'privacyChoice'
  panel.setAttribute('aria-label', 'Optional analytics')
  panel.innerHTML = '<strong>Help improve 247ctrl</strong><p>Allow Google Analytics cookies to measure page visits and Cloud waitlist signups? We don’t send your email. You can change this choice below.</p><div><button type="button">Decline</button><button type="button">Allow analytics</button></div>'
  const settings = document.createElement('button')
  settings.id = 'privacySettings'
  settings.type = 'button'
  settings.textContent = 'Analytics preferences'
  document.body.append(settings, panel)
  panel.hidden = !!choice
  const [decline, accept] = panel.querySelectorAll('button')
  settings.onclick = () => { panel.hidden = false; decline.focus({preventScroll:true}) }
  function save(value) {
    try { localStorage.setItem(key, value) } catch {}
    panel.hidden = true
    if (value === 'yes') start()
    else {
      window['ga-disable-' + id] = true
      for (const pair of document.cookie.split(';')) {
        const name = pair.split('=')[0].trim()
        if (/^_ga(?:_|$)/.test(name)) {
          for (const scope of ['', '; Domain=get247ctrl.com']) document.cookie = name + '=; Max-Age=0; Path=/; Secure; SameSite=Lax' + scope
        }
      }
      if (choice === 'yes') location.reload()
    }
    choice = value
  }
  decline.onclick = () => save('no')
  accept.onclick = () => save('yes')
  let started = false
  function start() {
    if (started) return
    started = true
    window['ga-disable-' + id] = false
    window.dataLayer = window.dataLayer || []
    function tag(){window.dataLayer.push(arguments)}
    tag('consent','default',{analytics_storage:'granted',ad_storage:'denied',ad_user_data:'denied',ad_personalization:'denied'})
    tag('js',new Date())
    let referrer = ''
    try { referrer = new URL(document.referrer).origin } catch {}
    tag('set',{page_location:location.origin + location.pathname,page_referrer:referrer})
    tag('config',id,{send_page_view:false,page_location:location.origin + location.pathname,page_referrer:referrer,
      allow_google_signals:false,allow_ad_personalization_signals:false,cookie_domain:'none',cookie_flags:'SameSite=Lax;Secure'})
    window.addEventListener('cloud-waitlist-success',()=>{
      if (choice==='yes') tag('event','generate_lead',{send_to:id,lead_source:'cloud_waitlist'})
    },{once:true})
    const script = document.createElement('script')
    script.async = true
    script.src = 'https://www.googletagmanager.com/gtag/js?id=' + id
    document.head.append(script)
  }
  if (choice==='yes') start()
})()
