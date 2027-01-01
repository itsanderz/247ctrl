import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {createReadStream,existsSync,mkdtempSync,readFileSync,readdirSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {Readable} from 'node:stream'
import {setTimeout as wait} from 'node:timers/promises'
import {createModelSetup} from '../src/whisper-setup.mjs'
import {createWhisperSetup,mediaCapabilities} from '../src/archive-media.mjs'

const sample=Buffer.from('local-test-model')
const artifact={size:sample.length,sha256:createHash('sha256').update(sample).digest('hex')}
const official='https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-tiny.en.bin'
const name='ggml-tiny.en.bin'
const probe=async()=>({engine:'ffmpeg',signature:true})

function fixture(t){
 const dir=mkdtempSync(join(tmpdir(),'247-whisper-setup-')),path=join(dir,name)
 const previous=process.env.WHISPER_MODEL
 delete process.env.WHISPER_MODEL
 const create=(fetchImpl,extra)=>createModelSetup({dir,probe,artifact,fetchImpl,...extra})
 t.after(()=>{
  if(previous===undefined)delete process.env.WHISPER_MODEL
  else process.env.WHISPER_MODEL=previous
  rmSync(dir,{recursive:true,force:true,maxRetries:4})
 })
 return {dir,path,create}
}
async function complete(setup){
 const deadline=performance.now()+30000
 do{
  const state=await setup.status()
  if(!['downloading','verifying'].includes(state.setup.phase))return state
  await wait(10)
 }while(performance.now()<deadline)
 assert.fail('Whisper setup did not finish.')
}

test('local checks need no network and installation requires an explicit confirmation and a local engine',async t=>{
 const {create,dir}=fixture(t)
 let requests=0
 const fetchImpl=()=>{requests++;throw Error()}
 const controller=create(fetchImpl)
 const state=await controller.status()
 assert.equal(state.whisper,false)
 assert.equal(state.setup.canInstall,true)
 assert.match(state.setup.message,/ggml-tiny.en.bin/)
 for(const invalid of [undefined,false,1,'true',{}])await assert.rejects(controller.start(invalid),/Confirm/)
 const noEngine=create(fetchImpl,{probe:()=>({signature:true,engine:null})})
 assert.equal((await noEngine.status()).setup.canInstall,false)
 await assert.rejects(noEngine.start(true),/whisper-cli/)
 assert.equal(requests,0)
 assert.deepEqual(readdirSync(dir),[])
})

test('one verified download survives a restart, stays private and is invalidated by a same-length edit',async t=>{
 const {create,path,dir}=fixture(t)
 const requests=[]
 const fetchImpl=async(target,init)=>{
  requests.push(target)
  assert.equal(init.redirect,'manual')
  assert.equal(init.credentials,'omit')
  assert.equal(init.referrerPolicy,'no-referrer')
  assert.equal(init.body,undefined)
  assert.equal(init.headers,undefined)
  if(target===official)return Response.redirect('https://us.aws.cdn.hf.co/weights?private=redacted',302)
  return new Response(sample,{headers:{'Content-Length':String(sample.length)}})
 }
 const controller=create(fetchImpl)
 const result=await Promise.allSettled([controller.start(true),controller.start(true)])
 assert.equal(result.filter(v=>v.status==='fulfilled').length,1)
 const state=await complete(controller)
 assert.equal(state.setup.phase,'ready',state.setup.message)
 assert.equal(state.whisper,true)
 assert.equal(state.setup.bytes,sample.length)
 assert.equal(state.setup.canInstall,false)
 assert.deepEqual(readFileSync(path),sample)
 assert.deepEqual(readdirSync(dir),[name])
 assert.equal((await create(fetchImpl).status()).setup.model,'verified')
 await assert.rejects(controller.start(true),/ready/)
 writeFileSync(path,Buffer.alloc(sample.length))
 const changed=await controller.status()
 assert.equal(changed.setup.model,'invalid')
 assert.equal(changed.whisper,false)
 await assert.rejects(controller.start(true),/move the existing/)
 assert.deepEqual(readFileSync(path),Buffer.alloc(sample.length))
 assert.equal(requests.length,2)
})

test('explicit local override takes priority even when invalid, with no paths or secrets returned',async t=>{
 const {path,dir,create}=fixture(t)
 writeFileSync(path,sample)
 let downloaded=false
 const controller=create(()=>{downloaded=true})
 assert.equal((await controller.status()).setup.model,'verified')
 for(const value of ['relative-model.bin','https://example.invalid/model',join(dir,'private-model.bin'),dir]){
  process.env.WHISPER_MODEL=value
  const state=await controller.status()
  assert.equal(state.whisper,false)
  assert.equal(state.setup.model,'invalid')
  assert.equal(state.setup.canInstall,false)
  assert.ok(!JSON.stringify(state).includes('private-model'))
  assert.ok(!JSON.stringify(state).includes('247-whisper-setup-'))
  await assert.rejects(controller.start(true),/Check WHISPER_MODEL/)
 }
 process.env.WHISPER_MODEL=join(dir,'custom-model.bin')
 writeFileSync(process.env.WHISPER_MODEL,'custom')
 const state=await controller.status()
 assert.equal(state.setup.model,'custom')
 assert.equal(state.whisper,true)
 assert.equal(state.setup.canInstall,false)
 assert.equal(downloaded,false)
})

test('rejects insecure, unfamiliar or credentialed redirects before following, and limits the redirect chain',async t=>{
 const {create,dir}=fixture(t)
 for(const location of ['http://huggingface.co/model','https://evil.example/model','https://us.aws.cdn.hf.co.example','https://token@huggingface.co','https://huggingface.co:444','https://127.0.0.1/model',official]){
  let count=0
  const ctl=create(()=>{count++;return Response.redirect(location)})
  await ctl.start(true)
  const state=await complete(ctl)
  assert.equal(state.setup.phase,'failed')
  assert.equal(count,location===official?5:1)
  assert.deepEqual(readdirSync(dir),[])
  assert.doesNotMatch(JSON.stringify(state),/token|evil|127\.0\.0\.1/)
 }
})

test('fails closed on bad digest, truncated, oversized and partial responses, then retries cleanly',async t=>{
 const {create,dir}=fixture(t)
 const replies=[new Response(Buffer.alloc(sample.length)),new Response('short'),
  new Response(Buffer.alloc(sample.length+1)),new Response(sample,{headers:{'Content-Length':'1'}}),
  new Response(sample,{status:206}),new Response('upstream credential',{status:503})]
 const controller=create(()=>{
  const response=replies.shift()
  if(response)return response
  throw Error('private path and host')
 })
 for(let i=0;i<7;i++){
  await controller.start(true)
  const state=await complete(controller)
  assert.equal(state.setup.phase,'failed')
  assert.equal(state.setup.canInstall,true)
  assert.equal(state.whisper,false)
  assert.deepEqual(readdirSync(dir),[])
  assert.doesNotMatch(JSON.stringify(state),/credential|private path/)
 }
 replies.push(new Response(sample))
 await controller.start(true)
 assert.equal((await complete(controller)).whisper,true)
})

test('cancel and shutdown remove partial bytes, avoid publishing and allow a later retry',async t=>{
 const {create,dir,path}=fixture(t)
 let signal
 const controller=create((url,init)=>{
  signal=init.signal
  return new Response(new ReadableStream({
   start(stream){
    stream.enqueue(sample.subarray(0,4))
    signal.addEventListener('abort',()=>stream.error(signal.reason),{once:true})
   }
  }))
 })
 for(const method of ['cancel','shutdown']){
  await controller.start(true)
  for(let i=0;i<100&&!(await controller.status()).setup.bytes;i++)await wait(10)
  assert.equal((await controller.status()).setup.bytes,4)
  assert.equal(existsSync(path),false)
  await controller[method]()
  assert.equal(signal.aborted,true)
  assert.equal((await controller.status()).setup.phase,'idle')
  assert.deepEqual(readdirSync(dir),[])
 }
})

test('a timed-out request cleans up and never exposes the upstream response',async t=>{
 const {create,dir}=fixture(t)
 const controller=create((url,{signal})=>new Promise((resolve,reject)=>{
  signal.addEventListener('abort',()=>reject(signal.reason),{once:true})
 }),{timeout:40})
 await controller.start(true)
 const state=await complete(controller)
 assert.equal(state.setup.phase,'failed')
 assert.match(state.setup.message,/timed out/)
 assert.deepEqual(readdirSync(dir),[])
})

test('polls cannot report ready or invalid while an install is still publishing',async t=>{
 const {create,path}=fixture(t)
 let release,waiting
 const blocked=new Promise(resolve=>{waiting=resolve})
 const controller=create(()=>new Promise(resolve=>{
  writeFileSync(path,'still changing')
  release=()=>resolve(new Response(sample))
  waiting()
 }))
 await controller.start(true)
 await blocked
 try{
  const state=await controller.status()
  assert.equal(state.setup.phase,'downloading')
  assert.equal(state.setup.model,'missing')
  assert.equal(state.whisper,false)
  assert.equal(state.setup.canInstall,false)
 }finally{release()}
 const final=await complete(controller)
 assert.equal(final.setup.model,'invalid')
 assert.equal(readFileSync(path,'utf8'),'still changing')
})

test('install never replaces a user file arriving between confirmation and publication',async t=>{
 const {create,dir,path}=fixture(t)
 const controller=create(()=>{
  writeFileSync(path,'private-operator-file')
  return new Response(sample)
 })
 await controller.start(true)
 const state=await complete(controller)
 assert.equal(state.setup.model,'invalid')
 assert.equal(state.whisper,false)
 assert.equal(readFileSync(path,'utf8'),'private-operator-file')
 assert.deepEqual(readdirSync(dir),[name])
})

test('offline full-size official model activates in both the setup and transcription probes',{
 skip:!process.env.TEST_WHISPER_MODEL,timeout:90000
},async t=>{
 const {dir,create}=fixture(t)
 const file=process.env.TEST_WHISPER_MODEL
 const hash=createHash('sha256')
 for await(const chunk of createReadStream(file))hash.update(chunk)
 if(hash.digest('hex')!=='921e4cf8686fdd993dcd081a5da5b6c365bfde1162e72b08d75ac75289920b1f')return t.skip('This optional check uses Tiny English.')
 const controller=create(()=>new Response(Readable.toWeb(createReadStream(file))),{artifact:undefined})
 await controller.start(true)
 const state=await complete(controller)
 assert.equal(state.setup.phase,'ready',state.setup.message)
 assert.equal(state.setup.bytes,77704715)
 assert.equal((await createWhisperSetup({dir}).status()).whisper,true)
 assert.equal((await mediaCapabilities({dir})).whisper,true)
})
