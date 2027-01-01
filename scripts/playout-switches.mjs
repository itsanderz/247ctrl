// Fault injection belongs only to the disposable benchmark host. The relay
// and the independent driver continue on their own clocks during a rename.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {readFile} from 'node:fs/promises'
import {basename,dirname,join,resolve} from 'node:path'
import {setTimeout as wait} from 'node:timers/promises'

export function installSwitchFaults({dir=process.env.DATA_DIR,files=fs,hold}={}){
 assert(dir&&basename(dir).startsWith('247-playout-'),'Switch faults require a disposable benchmark library')
 if(files===fs)assert(process.send&&process.env.BIND==='127.0.0.1'&&dir===process.env.DATA_DIR)
 const root=resolve(dir),rename=files.renameSync,gate=new Int32Array(new SharedArrayBuffer(4))
 const recentHolds=[]
 let attempts=0,holds=0,rollbacks=0,promoted=0,pending
 files.renameSync=function(from,to){
  if(typeof from==='string'&&typeof to==='string'&&dirname(resolve(from))===root){
   if(resolve(to)===join(root,'queue.txt')&&/^next-\d+-[\da-f-]+\.txt$/.test(basename(from))){
    if(pending){
     // The backup is another next-*.txt. Never delay or fault its restore.
     const result=rename.call(this,from,to)
     pending.rollback=true
     pending=null
     rollbacks++
     return result
    }
    const at=Date.now(),start=performance.now(),attempt=++attempts
    if(hold)hold()
    else Atomics.wait(gate,0,0,1500)
    const entry={attempt,at,ms:Math.round(performance.now()-start),rollback:false}
    holds++
    recentHolds.push(entry)
    if(recentHolds.length>8)recentHolds.shift()
    const result=rename.call(this,from,to)
    pending=entry
    return result
   }
   if(pending&&resolve(to)===join(root,'state.json')&&basename(from).startsWith('state.json.switch-')){
    // Fail after playlist promotion, forcing the real restore path to run.
    if(pending.attempt%2===0)throw Error('Simulated switch-state promotion failure')
    const result=rename.call(this,from,to)
    pending=null
    promoted++
    return result
   }
  }
  return rename.call(this,from,to)
 }
 return ()=>({attempts,holds,rollbacks,promoted,recentHolds})
}

// Leave room for a full 60 s clip between successful handoffs, including
// in the shortest rehearsal. Keep the archive restart burst free of edits.
function* offsets(){
 yield 3000
 yield 38000
 yield 80000
 yield 109000
 for(let offset=165000;;offset+=311000){
  const hourly=offset%3600000
  if(hourly<45000||hourly>=150000)yield offset
 }
}

function serial(){
 let tail=Promise.resolve()
 return action=>{
  const result=tail.then(action)
  tail=result.catch(()=>{})
  return result
 }
}

export function startSwitches({api,now,fail,until,dir,getFaults,sleep=wait}){
 const start=now(),controller=new AbortController()
 const counts={attempts:0,applied:0,rollbacks:0,cancelled:0}
 const queue=()=>readFile(join(dir,'queue.txt'),'utf8')
 // Persistent promotion deliberately rejects intervening library revisions.
 // Queries require a consistent catalog order but can safely overlap the
 // entire switch after the move. Keep polling and decoding independent.
 const run=serial(),search=serial()
 let active
 async function verify(ids){
  const expected=ids.map(id=>"file '"+id+".mp4'\n").join('')
  assert(await queue()===expected,'Unexpected playlist on disk after a scheduled switch')
 }
 async function change(){
  let state=await api('state')
  assert(state.queueEditable&&!state.relay.pending,'Another switch is pending or playback is unhealthy')
  active??=state.videos.map(v=>v.id)
  await verify(active)
  if(!state.queueChanged){
   await search(()=>api('move',{id:active.at(-1),front:true}))
   state=await api('state')
  }
  const draft=state.videos.map(v=>v.id)
  assert(state.queueChanged&&draft[0]!==active[0]&&draft.length===active.length,'Missing reordered playlist')
  if(!counts.cancelled){
   await api('queue',{review:state.review,when:'time',at:Date.now()+30000})
   const plan=(await api('state')).relay.pending
   assert(plan?.id&&plan.persistent)
   await api('queue/cancel',{id:plan.id})
   state=await api('state')
   assert(!state.relay.pending&&state.relay.update==='cancelled'&&state.queueChanged)
   await verify(active)
   counts.cancelled++
  }
  // Do not race a natural clip's durable air-history revision with the
  // switch-state snapshot. The old clip remains live during validation.
  const remaining=state.relay.clip.remainingMs
  const lead=remaining>=3500&&remaining<=8000?remaining+2500:5000
  const at=Date.now()+lead
  await api('queue',{review:state.review,when:'time',at})
  const plan=(await api('state')).relay.pending
  assert(plan?.persistent&&plan.when==='time'&&plan.at===at&&Date.now()<at,'Missing timed switch')
  await verify(active)
  await sleep(Math.max(0,at-Date.now()+1600))
  const deadline=now()+8000
  for(;;){
   state=await api('state')
   if(!state.relay.pending&&state.queueEditable&&state.audience.nowPlaying)break
   assert(!state.relay.pending||state.relay.pending.id===plan.id,'Unexpected switch identity')
   assert(now()<deadline,'Switch did not complete or recover')
   await sleep(250)
  }
  const rollback=++counts.attempts%2===0
  assert.equal(state.relay.update,rollback?'rejected':'applied')
  assert.equal(state.queueChanged,rollback)
  if(getFaults){
   // The 250 ms host sample can arrive just after the HTTP response.
   const waitUntil=now()+2000
   while(getFaults().holds<counts.attempts&&now()<waitUntil)await sleep(50)
   const event=getFaults().recentHolds.at(-1)
   assert.equal(event?.attempt,counts.attempts,'Missing or duplicate rename')
   assert(event.at>=at,'Playlist promotion began before the scheduled time')
   assert(event.ms>=1490,'Missing switch delay')
   assert.equal(event.rollback,rollback,'Incorrect switch verdict')
  }
  if(!rollback)active=draft
  await verify(active)
  const pos=state.relay.clip.position
  if(!rollback)assert.equal(pos,1,'New playlist did not start from the first clip')
  assert.equal(state.audience.nowPlaying.id,active[pos-1],'On-air and committed queue diverged')
  counts[rollback?'rollbacks':'applied']++
 }
 async function drive(){
  for(const offset of offsets()){
   const due=start+offset
   if(due+20000>until)return
   try{await sleep(Math.max(0,due-now()),undefined,{signal:controller.signal})}
   catch(e){if(e.name==='AbortError'&&controller.signal.aborted)return;throw e}
   if(controller.signal.aborted)return
   await run(change)
  }
 }
 const task=drive()
 task.catch(fail)
 async function stop(){
  controller.abort()
  await task
  assert(counts.cancelled&&counts.applied>=2&&counts.rollbacks>=2,'Missing scheduled switch checks')
  return counts
 }
 stop.run=run
 stop.search=search
 stop.cancel=()=>controller.abort()
 return stop
}
