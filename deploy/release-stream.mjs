// Invoked only by the opt-in major release drill. Importing this module does no I/O.
import {isIPv4} from 'node:net'

function check(ok, message) {
  if (!ok) throw Error(message)
}

// The receiver's FFmpeg writes 2x2 grayscale frames at 4 fps and mono 8 kHz
// s16le. Require sustained samples so a single transition artifact can't count
// as another clip. Night and Day have different brightness AND tone.
function sequence(bytes, size, classify) {
  let prior = '', result = ''
  for (let i = 0; i + size <= bytes.length; i += size) {
    const tag = classify(i)
    if (tag && tag === prior && result.at(-1) !== tag) result += tag
    prior = tag
  }
  return result
}

function decode(luma, pcm) {
  const video = sequence(luma, 4, i => {
    const mean = (luma[i] + luma[i+1] + luma[i+2] + luma[i+3]) / 4
    return mean < 95 ? 'A' : mean > 160 ? 'B' : ''
  })
  const audio = sequence(pcm, 3200, i => {
    // Count rising zero crossings per 200 ms, expecting 440 or 880 Hz.
    let count = 0
    for (let j = i+2; j < i+3200; j += 2)
      if (pcm.readInt16LE(j-2) < 0 && pcm.readInt16LE(j) >= 0) count++
    return Math.abs(count-88) < 10 ? 'A' : Math.abs(count-176) < 14 ? 'B' : ''
  })
  return {video, audio}
}

export async function verifyStream({base, pass, clips, source, destination, wait, log, reboot, record, fetchImpl = fetch}) {
  const sender = new URL(base).hostname
  check(isIPv4(sender) && base === 'https://' + sender && process.env.NODE_TLS_REJECT_UNAUTHORIZED !== '0',
    'A verified HTTPS origin is required')
  check(source !== destination && [source, destination].every(ip => isIPv4(ip) && ip.startsWith('10.247.1.')),
    'Expected distinct private test hosts')
  check(typeof pass === 'string' && pass, 'Missing temporary test password')
  check(clips.length === 2 && clips[0].name === 'Night' && clips[1].name === 'Day', 'Expected Night and Day fixtures')
  const headers = {Authorization: 'Basic ' + Buffer.from('247:' + pass).toString('base64'), Origin: base, 'X-247': '1'}
  const request = (path, options = {}) => fetchImpl(base + path, {
    headers, redirect: 'error', signal: AbortSignal.timeout(18000), ...options
  })
  async function api(route, data) {
    const res = await request('/api/' + route, data && {
      method: 'POST', body: JSON.stringify(data), headers: {...headers, 'Content-Type': 'application/json'}
    })
    check(res.ok, route + ' returned HTTP ' + res.status)
    return res.json()
  }
  async function proof(field) {
    const path = field === 'sender' ? '/qa-boot' : '/receive247/' + field
    const res = await request(path)
    // Only the per-connection files can be absent until the first publisher.
    if (res.status === 404 && ['generation','audio','luma'].includes(field)) return Buffer.alloc(0)
    check(res.status === 200, field + ' proof returned HTTP ' + res.status)
    return Buffer.from(await res.arrayBuffer())
  }
  const text = async field => (await proof(field)).toString().trim()
  async function ready() {
    try {
      const res = await request('/_ready', {headers: {}, signal: AbortSignal.timeout(5000)})
      return res.ok && (await res.json()).ready === true
    } catch { return false }
  }
  const boots = new Set()
  async function requireNewBoot(host) {
    const id = await wait(290, host + ' new kernel boot', async () => {
      if (!await ready()) return false
      const next = await text(host === 'sender' ? 'sender' : 'boot').catch(() => '')
      return /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(next) && !boots.has(next) && next
    }, 3000)
    boots.add(id)
  }

  await wait(900, 'HTTPS readiness', ready, 6000)
  await requireNewBoot('sender')
  await requireNewBoot('receiver')
  for (const path of ['/api/state','/qa-boot','/receive247/boot']) {
    const anon = await request(path, {headers: {}})
    check(anon.status === 401, path + ' must require authentication')
  }
  const state = () => api('state')
  const fresh = await state()
  check(fresh.tools && fresh.resume && !fresh.jobs.length && !fresh.outputs.length && !fresh.videos.length,
    'Expected a fresh channel with automatic resume enabled')
  record({stage: 'authenticated HTTPS', distinctBoots: true})
  for (const {name, bytes} of clips) {
    const res = await request('/api/upload', {method: 'POST', body: bytes, headers: {...headers, 'X-Name': name + '.mp4'}})
    check(res.ok, 'Upload returned HTTP ' + res.status)
    await res.json()
  }
  const playlistOK = s => s.videos.length === 2 && clips.every(({name}, i) => s.videos[i].name === name + '.mp4')
  check(playlistOK(await state()), 'Unexpected playlist order')
  async function stop() {
    await api('stop', {})
    await wait(20, 'publisher shutdown', async () => !(await state()).jobs.length, 1000)
  }
  await api('start', {test: true})
  await wait(35, 'private rehearsal', async () => {
    const s = await state()
    const job = s.jobs[0]
    return s.mode === 'test' && !s.outputs.length && (job?.frame > 40 || job?.outputUs > 1600000)
  }, 1000)
  await stop()
  check(!await text('generation') && !await text('active'), 'Unexpected connection during private rehearsal')
  record({stage: 'private rehearsal'})

  const url = 'rtmp://' + destination + ':33255/live/check'
  await api('output', {name: 'Private QA', url, monitor: url, autoCheck: true})
  const reviewed = await state()
  const id = reviewed.outputs[0]?.id
  const retained = s => s.resume && playlistOK(s) && s.outputs.length === 1 && s.outputs[0].id === id
  check(id && retained(reviewed) && !reviewed.jobs.length && reviewed.review, 'Unexpected broadcast configuration')
  await api('start', {review: reviewed.review})

  const connections = new Set()
  let connection
  let checked = 0
  async function capture(stage) {
    log('Checking private RTMP delivery ' + stage)
    const sample = await wait(180, stage + ' independent A/V decode', async () => {
      const gen = await text('generation')
      if (!/^\d+$/.test(gen) || connections.has(gen)) return false
      const s = await state()
      const job = s.jobs[0]
      if (s.mode !== 'broadcast' || job?.status !== 'running' || job.delivery !== 'confirmed' || !(job.checked > checked)) return false
      const [luma, pcm, peers, listener] = await Promise.all([proof('luma'), proof('audio'), text('peers'), text('listener')])
      // A reconnect replaces both files. Never combine evidence across connections.
      if (await text('generation') !== gen) return false
      check(peers.split(/\s+/).includes(source) && listener === destination + ':33255', 'Unexpected RTMP peer or listener')
      const {video, audio} = decode(luma, pcm)
      if (![video, audio].every(order => /ABABA|BABAB/.test(order))) return false
      check(job.issues?.length === 0, 'Receiver reported media issues')
      connections.add(gen)
      connection = gen
      checked = job.checked
      return {stage, video, audio, privatePeer: true, delivery: 'confirmed', retries: job.retries, recoveryMs: job.recoveryMs || 0}
    }, 1500)
    record(sample)
    return sample
  }
  async function restart(host, stage) {
    log('Rebooting ' + host + ' ' + stage)
    const before = await state()
    const publishing = stage === 'while publishing'
    check(before.mode === (publishing ? 'broadcast' : 'idle') &&
      Boolean(await text('active')) === publishing && await text('generation') === connection,
      'Unexpected connection before reboot')
    await reboot(host)
    await requireNewBoot(host)
    const after = await state()
    check(retained(after), 'Lost playlist, destination or resume preference on reboot')
    if (host === 'sender') check(after.review && after.review !== before.review, 'Sender process did not restart')
    record({stage: host + ' reboot ' + stage, changedBoot: true, retained: true})
  }

  await capture('initial')
  await restart('receiver', 'while publishing')
  const recovery = await capture('after receiver reboot')
  check(recovery.retries > 0 && recovery.recoveryMs > 0, 'Missing sender reconnection evidence')
  await restart('sender', 'while publishing')
  await capture('after sender reboot')
  await stop()
  await wait(30, 'receiver disconnected', async () => !await text('active'), 1000)
  await restart('sender', 'after Stop')
  let checks = 0
  await wait(60, 'Stop persistence', async () => {
    const s = await state()
    check(s.mode === 'idle' && !s.jobs.length, 'Publisher resumed after Stop')
    check(await text('generation') === connection && !await text('active'), 'RTMP reconnected after Stop')
    return ++checks >= 13
  }, 2000)
  record({stage: 'stayed stopped', checks, noNewConnections: true})
}
