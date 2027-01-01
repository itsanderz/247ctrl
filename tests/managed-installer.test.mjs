import test from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync,spawnSync} from 'node:child_process'
import {existsSync,mkdirSync,mkdtempSync,readFileSync,readdirSync,realpathSync,rmSync,writeFileSync} from 'node:fs'
import {createServer} from 'node:net'
import {once} from 'node:events'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'

const bash=process.platform==='win32'
 ?join(execFileSync('git',['--exec-path'],{encoding:'utf8'}).trim(),'../../../bin/bash.exe')
 :'bash'
const source=readFileSync(new URL('../install.sh',import.meta.url),'utf8').replaceAll('\r\n','\n')
const read=file=>readFileSync(file,'utf8').trim()
const unix=file=>file.replaceAll('\\','/')

// Only the two pins and the remote change. Git refuses every transport except
// local files, and the fixture's CLI records the launch without running a server.
function fixture(t){
 const root=realpathSync(mkdtempSync(join(tmpdir(),'247 managed test ')))
 t.after(()=>rmSync(root,{recursive:true,force:true,maxRetries:5,retryDelay:100}))
 const repo=join(root,'local releases'),dir=join(root,'my app')
 const env={...process.env,HOME:root,GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:join(root,'empty'),
  GIT_ALLOW_PROTOCOL:'file',GIT_TERMINAL_PROMPT:'0',DATA_DIR:'',BIND:'0.0.0.0',PORT:'3247',REPO_URL:unix(repo)}
 for(const key of ['GIT_DIR','GIT_WORK_TREE','GIT_INDEX_FILE','GIT_OBJECT_DIRECTORY','BASH_ENV'])delete env[key]
 const git=(...args)=>execFileSync('git',args,{cwd:repo,env,encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim()
 for(const sub of ['bin','docs','public'])mkdirSync(join(repo,sub),{recursive:true})
 git('init','-q')
 writeFileSync(join(repo,'.gitignore'),'ignored.txt\n')
 writeFileSync(join(repo,'server.js'),'export const server = true\n')
 writeFileSync(join(repo,'public/dashboard.html'),'<title>Channel</title>')
 writeFileSync(join(repo,'docs/runtime.json'),JSON.stringify(['public/dashboard.html','bin/test.wasm','server.js','bin/247.mjs']))
 writeFileSync(join(repo,'bin/test.wasm'),Buffer.from('0061736d01000000','hex'))
 writeFileSync(join(repo,'bin/247.mjs'),`
 import {writeFileSync} from 'node:fs'
 const {DATA_DIR,BIND,PORT}=process.env
 writeFileSync('launch.json',JSON.stringify({DATA_DIR,BIND,PORT,args:process.argv.slice(2),entry:process.argv[1]}))
 `)
 function release(version){
  writeFileSync(join(repo,'package.json'),JSON.stringify({version,type:'module'}))
  git('add','.')
  git('-c','user.name=Fixture','-c','user.email=test@example.invalid','commit','-qm',version)
  return {version,revision:git('rev-parse','HEAD')}
 }
 function run({version,revision},args=[],extra={},success=true){
  // Simulate silent Git errors and a locked current file. No real media tools.
  const mocks=`
ffmpeg(){ return 99; }
ffprobe(){ return 99; }
git(){
  if [[ \${FAIL_STATUS:-} && $* == *" status "* ]]; then return 91; fi
  command git "$@"
}
mv(){
  if [[ \${LOCK_CURRENT:-} && $* == "-f .install-lock/current current" ]]; then return 92; fi
  command mv "$@"
}
`
  const script=source.replace(/^VERSION=.*$/m,'VERSION='+version).replace(/^REVISION=.*$/m,'REVISION='+revision)
  assert.ok(script.includes('REVISION='+revision))
  writeFileSync(join(root,'setup.sh'),mocks+script)
  const result=spawnSync(bash,['setup.sh','--dir',unix(dir),...args],
   {cwd:root,env:{...env,...extra},encoding:'utf8',timeout:45000})
  assert.ifError(result.error)
  const out=result.stdout+'\n'+result.stderr
  assert.equal(result.status,success?0:1,out)
  assert.ok(!existsSync(join(dir,'.install-lock')),out)
  const versions=join(dir,'versions')
  if(existsSync(versions))assert.ok(!readdirSync(versions).some(name=>name.startsWith('.staging.')),out)
  return out
 }
 return {repo,dir,release,run,offline:{REPO_URL:unix(join(root,'never fetch from here'))},
  current:()=>read(join(dir,'current')),previous:()=>read(join(dir,'previous')),
  file:(pin,name)=>join(dir,'versions',pin.revision,name)}
}

test('managed upgrades preserve data, start offline and swap verified versions on rollback',async t=>{
 const {dir,run,release,offline,current,previous,file}=fixture(t)
 const first=release('1.0.0'),second=release('2.0.0')
 run(first,['--no-start'])
 assert.equal(current(),first.revision)
 assert.match(run(first,['--rollback','--no-start'],offline,false),/no previous version/)
 mkdirSync(join(dir,'data'))
 const state=join(dir,'data','state.json')
 writeFileSync(state,'{"channel":"preserve me"}')
 run(second,['--no-start'])
 run(second,['--no-start'],offline)
 assert.equal(current(),second.revision)
 assert.equal(previous(),first.revision)
 const launched=join(dir,'launch.json')
 assert.ok(!existsSync(launched))

 const busy=createServer()
 busy.listen(0,'127.0.0.1')
 await once(busy,'listening')
 const port=String(busy.address().port)
 try{
  assert.match(run(first,['--rollback','--port',port],offline,false),/Port .* unavailable/)
  assert.equal(current(),second.revision)
  assert.ok(!existsSync(launched))
 }finally{
  await new Promise(done=>busy.close(done))
 }
 run(first,['--start-current','--port',port],offline)
 const log=JSON.parse(read(launched))
 assert.equal(resolve(log.entry),file(second,'bin/247.mjs'))
 assert.equal(resolve(log.DATA_DIR),join(dir,'data'))
 assert.equal(log.BIND,'127.0.0.1')
 assert.equal(log.PORT,port)
 assert.deepEqual(log.args,['start'])
 assert.match(run(second,['--rollback','--no-start'],{...offline,LOCK_CURRENT:'yes'},false),/Could not switch/)
 assert.equal(current(),second.revision)
 assert.equal(previous(),first.revision)
 run(second,['--rollback','--no-start'],offline)
 assert.equal(current(),first.revision)
 assert.equal(previous(),second.revision)
 run(first,['--rollback','--no-start'],offline)
 assert.equal(current(),second.revision)
 assert.equal(read(state),'{"channel":"preserve me"}')
})

test('managed installer rejects a failed download, incorrect version and corrupt runtime before activation',t=>{
 const {repo,run,release,offline,current,file}=fixture(t)
 const first=release('1.0.0'),next=release('1.1.0')
 run(first,['--no-start'])
 assert.match(run(next,['--no-start'],offline,false),/Download failed/)
 assert.match(run({...next,version:'9.9.9'},['--no-start'],{},false),/verification failed/)
 assert.ok(!existsSync(file(next,'server.js')))
 writeFileSync(join(repo,'bin/test.wasm'),'damaged')
 const broken=release('1.2.0')
 assert.match(run(broken,['--no-start'],{},false),/verification failed/)
 assert.ok(!existsSync(file(broken,'server.js')))
 assert.equal(current(),first.revision)
})

test('managed installer refuses changed trees, silent git errors and unsafe pointers without overwriting local files',t=>{
 const {dir,run,release,current,file,offline}=fixture(t)
 const first=release('1.0.0'),second=release('1.1.0')
 run(first,['--no-start'])
 assert.match(run(first,['--start-current','--no-start'],{...offline,FAIL_STATUS:'yes'},false),/unreadable/)
 run(second,['--no-start'])
 const edited=file(first,'ignored.txt')
 writeFileSync(edited,'local file')
 assert.match(run(first,['--rollback','--no-start'],offline,false),/unreadable/)
 assert.equal(read(edited),'local file')
 writeFileSync(file(second,'public/dashboard.html'),'local edits')
 assert.match(run(second,['--no-start'],offline,false),/unreadable/)
 assert.equal(read(file(second,'public/dashboard.html')),'local edits')
 writeFileSync(join(dir,'previous'),first.revision+'\n../../unsafe\n')
 assert.match(run(second,['--rollback','--no-start'],offline,false),/Invalid previous version/)
 assert.equal(current(),second.revision)
})
