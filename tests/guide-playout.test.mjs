import test from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync,spawn} from 'node:child_process'
import {once} from 'node:events'
import fs from 'node:fs'
import {createServer} from 'node:net'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {setTimeout as delay} from 'node:timers/promises'
import {defaults} from '../src/workflow.mjs'

async function rehearsal(t,shared){
 // FFmpeg treats a '#' in the Windows sandbox temp path as a URL fragment.
 const dir=fs.mkdtempSync(join(tmpdir().includes('#')?process.cwd():tmpdir(),'247-guide-'))
 let child
 t.after(async()=>{
  if(child?.exitCode===null&&child.kill())await once(child,'exit')
  fs.rmSync(dir,{recursive:true,force:true,maxRetries:6})
 })
 const videos=['A','B','C'].map((id,i)=>{
  const file=join(dir,id+'.mp4')
  execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','color=c='+['red','green','blue'][i]+':s=160x90:r=30',
   '-f','lavfi','-i','sine=frequency='+(400+i*100),'-t','5','-c:v','libx264','-threads','1','-g','30','-c:a','aac',file])
  return {id,name:'Show '+id,profile:'160/90/30/1/1/15360/44100/1',frames:150,duration:5,size:fs.statSync(file).size}
 })
 // A conflicting guide order makes a second application of "recent" visible at any hour.
 const epgBlocks=[{id:'recent',name:'Reverse',startHour:0,endHour:24,rule:'recent'}]
 fs.writeFileSync(join(dir,'state.json'),JSON.stringify({videos,epgBlocks,outputs:[]}))
 const probe=createServer().listen(0,'127.0.0.1')
 await once(probe,'listening')
 const port=probe.address().port
 await new Promise(resolve=>probe.close(resolve))
 const env={...process.env,PORT:String(port),BIND:'127.0.0.1',DATA_DIR:dir,SHARED_READER:shared,
  PUBLIC_ORIGIN:'',ADMIN_DIGEST:'',ALERT_WEBHOOK_URL:'',RESUME_BROADCAST:'0',SITE_ONLY:'0',NO_BROWSER:'1'}
 child=spawn(process.execPath,['server.js'],{env,stdio:['ignore','pipe','inherit']})
 await Promise.race([once(child.stdout,'data'),once(child,'exit').then(()=>assert.fail('Server exited before listening'))])
 async function api(route,body){
  const response=await fetch('http://127.0.0.1:'+port+'/'+route,{
   signal:AbortSignal.timeout(5000),
   ...(body?{method:'POST',headers:{'X-247':'1'},body:JSON.stringify(body)}:{})
  })
  assert.ok(response.ok,route+' returned '+response.status)
  return route==='epg.xml'?response.text():response.json()
 }
 return api
}

for(const shared of ['0','1'])test('Guide follows the committed rehearsal with SHARED_READER='+shared,{timeout:35000},async t=>{
 const api=await rehearsal(t,shared)
 const recipe={...defaults,continuous:true,target:'rehearsal',order:'recent',limit:2}
 for(const id of ['A','B','C']){
  await api('api/cues',{videoId:id,type:'chapter',title:'Chapter '+id,atSec:0,durationSec:5})
 }
 const plan=await api('api/workflow',{action:'preview',recipe})
 assert.deepEqual(plan.first,['Show C','Show B'])
 await api('api/workflow',{action:'arm',recipe})
 try{
  // Wait for actual media progress and enough time to sample all three endpoints.
  async function checkPlaying(id,next){
   const end=Date.now()+13000
   let guide
   do{
    guide=await api('api/public/guide')
    if(guide.nowPlaying?.id===id&&guide.nowPlaying.elapsedSec>0&&guide.nowPlaying.remainingMs>=2000)break
    await delay(100)
   }while(Date.now()<end)
   assert.equal(guide.mode,'test')
   assert.equal(guide.nowPlaying?.id,id)
   assert.ok(guide.nowPlaying.elapsedSec>0)
   assert.ok(guide.nowPlaying.remainingMs>=2000)
   assert.deepEqual(guide.upNext.map(v=>v.id),[next])
   assert.equal(guide.activeCue?.title,'Chapter '+id)
   assert.deepEqual(guide.nowPlaying.chapters.map(c=>c.title),['Chapter '+id])
   const epg=await api('api/public/epg')
   assert.deepEqual(epg.slots.slice(0,4).map(s=>s.videoId),[id,next,id,next])
   assert.ok(epg.slots.every(s=>s.videoId==='C'||s.videoId==='B'))
   assert.equal(epg.slots[1].durationSec,5)
   const xml=await api('epg.xml')
   assert.deepEqual([...xml.matchAll(/<title lang="en">Show (.)<\/title>/g)].slice(0,2).map(m=>m[1]),[id,next])
   assert.equal((await api('api/public/rate',{stars:4})).videoId,id)
  }
  await checkPlaying('C','B')
  await api('api/move',{id:'C'})
  assert.deepEqual((await api('api/state')).videos.map(v=>v.id),['A','C','B'])
  // A fresh selection would now give B, C. The running queue is still C, B.
  await checkPlaying('C','B')
  await checkPlaying('B','C')
 }finally{
  await api('api/stop',{})
  for(let i=0;i<50&&(await api('api/state')).jobs.length;i++)await delay(50)
 }
})
