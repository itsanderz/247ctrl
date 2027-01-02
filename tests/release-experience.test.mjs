import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
import {site} from '../src/site.mjs'

const stable=JSON.parse(fs.readFileSync('release/stable.json','utf8'))
const source=fs.readFileSync('public/app.js','utf8')
const loader=source.slice(source.indexOf('function desktopDownloads('))
const windows={kind:'nsis',file:'247ctrl.exe',bytes:120500000,signed:true,sha256:'a'.repeat(64)}
const mac={...windows,kind:'dmg',file:'247ctrl.dmg'}
const release={schema:1,version:'3.2.1',downloads:{windows,mac}}
const base='https://github.com/itsanderz/247ctrl/releases/download/v3.2.1/'

test('setup videos require a hosted site, a valid ID and a deliberate click',t=>{
 const copy={...process.env}
 for(const key of ['WINDOWS_TUTORIAL_ID','LINUX_TUTORIAL_ID']){
  t.after(()=>{if(copy[key]===undefined)delete process.env[key];else process.env[key]=copy[key]})
  delete process.env[key]
 }
 function get(serve,path){
  let result
  serve({method:'GET'},{setHeader(){},end:value=>result=value},path)
  return result
 }
 assert.equal(get(site(true),'/tutorial.js'),undefined)
 process.env.WINDOWS_TUTORIAL_ID='A-1234567_B'
 process.env.LINUX_TUTORIAL_ID='"><script>'
 assert.equal(get(site(false),'/tutorial.js'),undefined)
 const serve=site(true)
 for(const path of ['/','/docs','/docs/']){
  const html=get(serve,path)
  assert.equal(html.match(/data-tutorial=/g)?.length,1)
  assert.match(html,/data-tutorial="A-1234567_B"/)
  assert.doesNotMatch(html,/<iframe|youtube-nocookie|ytimg\.com/)
 }
 const listeners={},players=[],hint={}
 const dialog={addEventListener:(event,fn)=>listeners[event]=fn}
 const panel={querySelector:key=>key==='small'?hint:players.find(p=>p.tag===key),closest:()=>dialog,append:(...nodes)=>players.push(...nodes)}
 const button={dataset:{tutorial:process.env.WINDOWS_TUTORIAL_ID},textContent:'Watch',closest:()=>panel,setAttribute(){}}
 const document={querySelectorAll:()=>[button],getElementById:()=>dialog,createElement:tag=>({tag,remove(){players.splice(players.indexOf(this),1)}})}
 vm.runInNewContext(get(serve,'/tutorial.js'),{document})
 assert.equal(players.length,0)
 for(const stop of [button.onclick,listeners.change,listeners.close]){
  button.onclick()
  assert.equal(players[1].href,'https://www.youtube.com/watch?v=A-1234567_B')
  assert.equal(players[1].rel,'noopener noreferrer')
  assert.match(players[0].src,/^https:\/\/www\.youtube-nocookie\.com\/embed\/A-1234567_B\?/)
  stop()
  assert.equal(players.length,0)
  assert.equal(button.textContent,'Watch')
 }
})

test('setup steps close the sample and stop private playback before editing destinations',()=>{
 const plans=source.slice(source.indexOf('const goalMeta='),source.indexOf("if($('#openWorkspace')){",source.indexOf('const goalMeta=')))
 const {goalMeta,runMeta}=vm.runInNewContext(plans+';({goalMeta,runMeta})')
 assert.match(runMeta.local.step1,/Play sample video.*Done/)
 for(const {step2,step3} of [goalMeta.twitch,goalMeta.youtube,goalMeta.both]){
  assert.match(step2+' '+step3,/privately.*Stop test.*Destinations.*Review stream/)
 }
 const home=fs.readFileSync('public/index.html','utf8')
 for(const step of [runMeta.local.step1,goalMeta.twitch.step2,goalMeta.twitch.step3])assert.ok(home.includes('<li>'+step+'</li>'))
})

test('the hosted download list only exposes public fields from the stable release',()=>{
 const hosted=site(true),headers={}
 let body
 const response={setHeader:(key,value)=>headers[key]=value,end:value=>body=value}
 assert.equal(hosted({method:'GET'},response,'/release.json'),true)
 assert.match(headers['Content-Type'],/^application\/json/)
 assert.equal(headers['Cache-Control'],'no-cache')
 const record=JSON.parse(body)
 assert.deepEqual(Object.keys(record).sort(),['downloads','schema','version'])
 assert.equal(record.version,stable.version)
 assert.equal(record.schema,1)
 for(const [system,{file,bytes,kind,sha256,signed}] of Object.entries(stable.downloads)){
  assert.deepEqual(record.downloads[system],{file,bytes,kind,sha256,signed})
 }
 assert.equal(hosted({method:'HEAD'},response,'/release.json'),true)
 assert.equal(body,undefined)
 assert.equal(site(false)({method:'GET'},response,'/release.json'),false)
})

// Run the actual download controls with a tiny DOM and an offline release fixture.
async function render(record,navigator={platform:'Win32',userAgent:''}){
 const nodes=new Map()
 function $(selector){
  if(selector==='#openWorkspace')return null
  if(!nodes.has(selector))nodes.set(selector,{
   hidden:true,options:[],setAttribute(){},removeAttribute(key){delete this[key]},
   addEventListener(event,handler){this[event]=handler},
   showModal(){this.open=true},querySelector(child){return $(selector+' '+child)},
   replaceChildren(...children){this.children=children}
  })
  return nodes.get(selector)
 }
 async function fetch(url){
  assert.equal(url,'/release.json')
  return {ok:!!record,json:async()=>record}
 }
 const context=vm.createContext({$,navigator,fetch,AbortSignal,document:{createElement:()=>({})}})
 await vm.runInContext(loader,context)
 return {$,describe:context.desktopDownloads}
}

test('one click downloads the detected installer and shows steps for that file',async()=>{
 const {$}=await render(release)
 const hero=$('#heroLaunchBtn'),picker=$('#computerOS')
 assert.equal(hero.href,base+windows.file)
 assert.equal($('#downloadFacts').textContent,'Installer · 121 MB · Signed')
 assert.equal($('#downloadOptions').hidden,false)
 hero.onclick()
 assert.equal($('#install').open,true)
 assert.equal($('#installTitle').textContent,'Open your download')
 assert.match($('#osSteps').children[0].textContent,/installer/)
 $('#install').close()
 assert.equal($('#installTitle').textContent,'Get 247ctrl')
 picker.value='mac'
 picker.onchange()
 assert.equal($('#osDownload').href,base+mac.file)
 assert.match($('#osSteps').children[1].textContent,/Applications/)
 hero.onclick()
 assert.equal($('#osDownload').href,hero.href)
})

test('Windows offers a separate launcher only when a matching ZIP is present',async()=>{
 const windowsZip={...windows,kind:'zip',file:'247ctrl-windows.zip',signed:false}
 const {$,describe}=await render({...release,downloads:{windows,windowsZip}})
 assert.equal($('#heroLaunchBtn').href,base+windows.file)
 const picker=$('#computerOS')
 picker.value='windowsZip'
 picker.onchange()
 assert.equal($('#osDownload').href,base+windowsZip.file)
 assert.match($('#osSteps').children[1].textContent,/Start 247.cmd/)
 assert.equal(describe({...release,downloads:{windowsZip}}).windowsZip,undefined)
 assert.equal(describe({...release,downloads:{windows,windowsZip:{...windowsZip,file:'other.zip'}}}).windowsZip,undefined)
})
test('mobile devices and unidentified systems never assume a desktop download',async()=>{
 for(const navigator of [{platform:'MacIntel',maxTouchPoints:5},{platform:'Linux',userAgent:'Android'},{platform:''}]){
  const {$}=await render(release,navigator)
  assert.equal($('#heroLaunchBtn').href,undefined)
  assert.equal($('#downloadOptions').hidden,true)
  assert.equal($('#computerOS').disabled,false)
  assert.equal($('#computerOS').value,'')
  assert.equal($('#osDownload').hidden,true)
 }
})

test('desktop recommendations use platform hints and skip mobile and ChromeOS Linux lookalikes',async()=>{
 const downloads={windows,mac,linux:{...windows,kind:'zip',file:'linux.zip'},debian:{...windows,kind:'deb',file:'ubuntu.deb'}}
 for(const [navigator,expected] of [
  [{userAgentData:{platform:'macOS'},platform:'Win32'},'mac'],
  [{platform:'Linux x86_64'},'linux'],
  [{userAgentData:{platform:'Linux'},userAgent:'Ubuntu'},'debian'],
  [{userAgent:'Mozilla/5.0 (Windows NT 10.0; Win64; x64)'},'windows'],
  [{platform:'Linux x86_64',userAgent:'Mozilla/5.0 (X11; CrOS x86_64)'},''],
  [{platform:'Linux',userAgentData:{platform:'Android',mobile:false}},''],
  [{platform:'MacIntel',maxTouchPoints:5},''],
  [{platform:'Linux',userAgentData:{mobile:true}},'']
 ]){
  const {$}=await render({...release,downloads},navigator)
  assert.equal($('#computerOS').value,expected)
  assert.equal($('#heroLaunchBtn').href,expected?base+downloads[expected].file:undefined)
 }
})

test('a missing or invalid list falls back to GitHub without offering broken or unsigned installers',async()=>{
 for(const record of [null,{...release,version:'../3'},{...release,schema:2},{...release,downloads:{mac:{...mac,signed:false}}}]){
  const {$}=await render(record)
  assert.equal($('#downloadFallback').hidden,false)
  assert.equal($('#osDownload').href,undefined)
 }
 const {describe}=await render(release)
 for(const bad of [{file:'../other.exe'},{file:'https://other.test/file.exe'},{file:'malware.zip'},
  {kind:'dmg'},{kind:'toString'},{signed:false},{signed:'false'},{bytes:0},{sha256:'short'}]){
  const items=describe({...release,downloads:{mac,windows:{...windows,...bad}}})
  assert.deepEqual(Object.keys(items),['mac'])
 }
 assert.deepEqual(Object.keys(describe(stable)).sort(),Object.keys(stable.downloads).sort())
})
