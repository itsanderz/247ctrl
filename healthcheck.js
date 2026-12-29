fetch('http://127.0.0.1:3247/api/health',{signal:AbortSignal.timeout(3000)})
 .then(r=>r.json()).then(s=>process.exit(s.app==='247'&&s.ready?0:1))
 .catch(()=>process.exit(1))
