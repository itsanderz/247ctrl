import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createSharing,featureFor} from '../src/sharing.mjs'
import crash from '../src/crash.cjs'

const day=86400000,version='0.12.0'
function fixture(t){
 const dir=fs.mkdtempSync(join(tmpdir(),'247-sharing-'))
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
 const sent=[]
 let time=Date.now()-1000
 const request=async(url,options)=>{
  sent.push({url,options})
  return {status:204}
 }
 const open=(send=request)=>createSharing(dir,version,{now:()=>time,request:send})
 return {dir,open,sent,advance:ms=>time+=ms}
}

test('off by default even with existing crash files and broken preferences',async t=>{
 const {dir,open,sent}=fixture(t)
 crash.capture(dir,version,'renderer','oom')
 for(const data of [null,'{','{"schema":1,"usage":"yes","crashes":1,"start":1,"since":1}']){
  if(data)fs.writeFileSync(join(dir,'.sharing.json'),data)
  const share=open()
  share.count('broadcast',true)
  assert.throws(()=>share.configure('usage','true'))
  assert.throws(()=>share.configure('all',true))
  await share.flush()
  assert.deepEqual(share.view(),{usage:false,crashes:false,failed:false,pending:[]})
 }
 assert.equal(sent.length,0)
})

test('only named dashboard commands map to aggregate counters',()=>{
 for(const [route,d,key] of [
  ['rehearse',{},'preview'],['start',{test:true},'preview'],['start',{},'broadcast'],
  ['transfer',{action:'finish'},'upload'],['workflow',{action:'arm'},'schedule'],
  ['program',{action:'save'},'program'],['editorial',{action:'search',query:'secret'},'archive'],
  ['editorial',{action:'transcribe'},'transcribe'],['editorial',{action:'status'}],
  ['feedback',{action:'search'}],['chunk',{}],['transfer',{action:'begin'}]
 ])assert.equal(featureFor('/api/'+route,d),key)
})

test('daily preview is exactly the submitted payload, survives restart and rejects free text',async t=>{
 const {dir,open,sent,advance}=fixture(t)
 const share=open()
 share.configure('usage',true)
 share.count('archive',true)
 share.count('archive',false)
 share.count('channel-secret',false)
 for(let i=0;i<11000;i++)share.count('upload',true)
 crash.capture(dir,version,'renderer','oom')
 advance(day-1)
 await share.flush()
 assert.equal(sent.length,0)
 const file=join(dir,'.sharing.json')
 const data=JSON.parse(fs.readFileSync(file))
 Object.assign(data.counts,{secret:1,broadcast:'secret',preview:1e10})
 fs.writeFileSync(file,JSON.stringify(data))
 const restarted=open()
 const [preview]=restarted.view().pending
 assert.deepEqual(preview,{schema:1,version,os:process.platform,kind:'usage',counts:{archive:1,archiveFailed:1,upload:9999}})
 advance(1)
 await restarted.flush()
 assert.equal(sent.length,1)
 const [{url,options}]=sent
 assert.equal(url,'https://get247ctrl.com/api/diagnostics')
 assert.equal(options.redirect,'error')
 assert.equal(options.credentials,'omit')
 assert.equal(options.method,'POST')
 assert.deepEqual(JSON.parse(options.body),preview)
 assert.deepEqual(open().view().pending,[])
})

test('crash consent excludes previous reports, paths, timestamps, messages and repeats already delivered',async t=>{
 const {dir,open,sent}=fixture(t)
 crash.capture(dir,version,'server','exception')
 const share=open()
 share.configure('crashes',true)
 share.count('preview',true)
 const error={code:'EPERM',stack:'secret\n    at read (/private/user/engine.mjs:54:13)'}
 crash.capture(dir,version,'playback','error',{error,mode:'broadcast'})
 const restarted=open()
 const [body]=restarted.view().pending
 assert.deepEqual(body,{schema:1,version,os:process.platform,kind:'crash',component:'playback',reason:'error',
  code:'EPERM',mode:'broadcast',file:'engine.mjs',line:54})
 await restarted.flush()
 await open().flush()
 assert.equal(sent.length,1)
 assert.deepEqual(JSON.parse(sent[0].options.body),body)
 crash.capture(dir,version,'renderer','oom')
 restarted.configure('crashes',false)
 const fresh=open()
 fresh.configure('crashes',true)
 await fresh.flush()
 assert.equal(sent.length,1)
})

test('failed delivery backs off, concurrent requests coalesce and new counts survive',async t=>{
 const {open,advance}=fixture(t)
 let attempts=0,release
 const share=open(async()=>{
  if(++attempts===1)return {status:429}
  await new Promise(resolve=>release=resolve)
  return {status:204}
 })
 share.configure('usage',true)
 share.count('preview',false)
 advance(day)
 await share.flush()
 assert.equal(share.view().failed,true)
 await share.flush()
 assert.equal(attempts,1)
 advance(3600000)
 const sending=share.flush()
 share.count('preview',false)
 await share.flush()
 assert.equal(attempts,2)
 release()
 await sending
 assert.equal(share.view().failed,false)
 assert.deepEqual(open().view().pending[0].counts,{previewFailed:1})
 advance(7*day)
 assert.deepEqual(share.view().pending,[])
})

test('revocation aborts active delivery and purges unsent counts even across restarts',async t=>{
 const {open,advance}=fixture(t)
 let signal
 const share=open(async(url,opts)=>{
  signal=opts.signal
  return new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(Error())))
 })
 share.configure('usage',true)
 share.count('program',true)
 advance(day)
 const sending=share.flush()
 share.configure('usage',false)
 await sending
 assert.ok(signal.aborted)
 assert.equal(open().view().usage,false)
 assert.deepEqual(open().view().pending,[])
})

test('actions count only with uninterrupted consent, including after a long idle period',async t=>{
 const {open,advance,sent}=fixture(t)
 const share=open()
 const before=share.begin()
 share.configure('usage',true)
 before?.('upload',true)
 const interrupted=share.begin()
 share.configure('usage',false)
 share.configure('usage',true)
 interrupted('upload',true)
 assert.deepEqual(share.view().pending,[])
 advance(8*day)
 share.begin()('upload',true)
 await share.flush()
 assert.equal(sent.length,0)
 advance(day)
 await share.flush()
 assert.deepEqual(JSON.parse(sent[0].options.body).counts,{upload:1})
})

test('local consent survives atomic replacements and restarts but a copied library starts off',async t=>{
 const {open,dir}=fixture(t)
 const copy=fixture(t)
 const share=open()
 share.configure('usage',true)
 share.configure('crashes',true)
 for(let i=0;i<3;i++){
  const resumed=open()
  assert.equal(resumed.view().crashes,true)
  assert.equal(resumed.view().usage,true)
  resumed.count('program',true)
  await resumed.flush()
 }
 assert.deepEqual(open().view().pending[0].counts,{program:3})
 fs.copyFileSync(join(dir,'.sharing.json'),join(copy.dir,'.sharing.json'))
 assert.deepEqual(copy.open().view(),{usage:false,crashes:false,failed:false,pending:[]})
})
