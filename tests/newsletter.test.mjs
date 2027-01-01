import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync,readdirSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {execFileSync} from 'node:child_process'
import {site} from '../src/site.mjs'
import {settings,subscriptionLink,openNewsletter} from '../src/newsletter.mjs'
const sqlite=await import('node:sqlite').catch(()=>null)
const env={SITE_ONLY:'1',NEWSLETTER_ENABLED:'1',SITE_URL:'https://example.org',
 NEWSLETTER_FROM:'updates@example.org',NEWSLETTER_CONTACT:'privacy@example.org',
 NEWSLETTER_ADDRESS:'Test office',NEWSLETTER_PRIVACY:'https://example.org/privacy',
 NEWSLETTER_KEY:'a'.repeat(64),RESEND_API_KEY:'fake-secret'}
const config=settings(env),day=86400000
const email='person@example.org'
const signup={action:'subscribe',email}
const command=(id,action='confirm')=>({action,token:subscriptionLink(config,id,action).split('/').at(-1)})
function get(render,path){
 let body,headers={}
 render({method:'GET'},{setHeader:(k,v)=>headers[k]=v,end:v=>body=v},path)
 return {body,headers}
}
async function setup(t,send){
 const dir=mkdtempSync(join(tmpdir(),'247-news-'))
 const sent=[]
 let time=Date.now()
 const options={now:()=>time,send:send|| (async (_config,address,id)=>sent.push({address,id}))}
 const news=await openNewsletter(dir,config,options)
 const db=new sqlite.DatabaseSync(join(dir,'newsletter.sqlite'),{readOnly:true})
 t.after(()=>{db.close();news.close();rmSync(dir,{recursive:true,force:true})})
 return {news,dir,sent,advance:ms=>time+=ms,rows:()=>db.prepare('SELECT * FROM subscribers').all()}
}

test('subscriptions require a configured public site, independent of Cloud',()=>{
 assert.equal(settings({}),null)
 assert.equal(settings({...env,SITE_ONLY:'0'}),null)
 for(const key of ['NEWSLETTER_FROM','NEWSLETTER_PRIVACY','NEWSLETTER_KEY','NEWSLETTER_CONTACT','NEWSLETTER_ADDRESS','RESEND_API_KEY','SITE_URL'])
  assert.throws(()=>settings({...env,[key]:''}))
 for(const hosted of [false,true]){
  const render=site(hosted)
  assert.doesNotMatch(get(render,'/').body,/id="newsForm"/)
  assert.equal(get(render,'/newsletter').body,undefined)
  assert.match(get(render,'/').body,/Beta[\s\S]*crash/)
 }
 assert.match(get(site(true),'/').body,/Follow beta releases/)
})

test('mailbox confirmation, optional answers, replay and unsubscribe',{skip:!sqlite},async t=>{
 const {news,sent,rows,dir}=await setup(t)
 const render=site(true,news)
 const home=get(render,'/').body
 assert.match(home,/id="newsForm"/)
 assert.match(home,/id="cloudForm"/)
 assert.doesNotMatch(home,/fake-secret|PRIVACY_URL/)
 const submit=news.handle
 assert.equal((await submit({...signup,email:email.toUpperCase()})).status,202)
 await submit(signup)
 assert.equal(sent.length,1)
 const {id,address}=sent[0]
 assert.equal(address,email)
 const page=get(render,'/newsletter')
 assert.match(page.headers['X-Robots-Tag'],/noindex/)
 assert.match(page.body,/YouTube/)
 assert.doesNotMatch(page.body,/fake-secret|person@|<!--contact-->/)
 assert.equal(rows()[0].confirmed,null)
 const confirm=command(id)
 for(const bad of [null,{...signup,platform:'Kick'},{...signup,email:'a@b.c\ncc:test'},{...confirm,content:'an exact channel name'},
  {...confirm,viewers:100},{...confirm,token:'bad'},{...confirm,action:'leave'},{...confirm,email}]){
  assert.equal((await submit(bad)).status,400)
 }
 assert.equal(rows()[0].confirmed,null)
 const result=await submit({...confirm,platform:'YouTube',content:'Education',viewers:'10–49'})
 assert.equal(result.body.leave,subscriptionLink(config,id,'leave'))
 await submit({...confirm,platform:'Kick'})
 await submit(signup)
 assert.equal(sent.length,1)
 assert.equal(rows()[0].platform,'YouTube')
 assert.equal(rows()[0].notice,'news-v1')
 assert.ok(rows()[0].confirmed)
 const summary=execFileSync(process.execPath,['docs/newsletter.mjs'],{env:{...process.env,DATA_DIR:dir},encoding:'utf8'})
 assert.match(summary,/Confirmed subscribers 1/)
 assert.doesNotMatch(summary,/YouTube|Education|person@|10–49/)
 assert.ok(!readdirSync(dir).includes('waitlist.jsonl'))
 for(let i=0;i<2;i++)assert.equal((await submit(command(id,'leave'))).status,200)
 assert.deepEqual(rows(),[])
 assert.equal((await submit(confirm)).status,400)
})

test('retries, optional skips, expiry and cancellation remain independent',{skip:!sqlite},async t=>{
 const {news,sent,rows,advance}=await setup(t)
 await news.handle(signup)
 advance(day-1)
 await news.handle(signup)
 assert.equal(sent.length,1)
 advance(1)
 assert.equal((await news.handle(command(sent[0].id))).status,400)
 news.purge()
 assert.equal(rows().length,0)
 await news.handle(signup)
 const confirm=command(sent[1].id)
 assert.equal((await news.handle(confirm)).status,200)
 const row=rows()[0]
 for(const key of ['platform','content','viewers'])assert.equal(row[key],null)
 assert.equal((await news.handle(command(sent[0].id,'leave'))).status,200)
 assert.equal(rows().length,1)
 advance(365*day)
 news.purge()
 assert.equal(rows().length,0)
})
test('mail errors do not leak credentials or leave subscriptions and bursts are limited',{skip:!sqlite},async t=>{
 const {news,rows}=await setup(t,async()=>{throw Error('fake-secret')})
 for(let i=0;i<20;i++)assert.deepEqual(await news.handle(signup),{status:503,body:{ok:false}})
 assert.equal((await news.handle(signup)).status,429)
 assert.deepEqual(rows(),[])
})
