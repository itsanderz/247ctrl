import {execFileSync} from 'node:child_process'
import fs from 'node:fs'
import {fileURLToPath} from 'node:url'
process.chdir(fileURLToPath(new URL('..',import.meta.url)))
const git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trim()
if(fs.realpathSync(git('rev-parse','--show-toplevel'))!==process.cwd())throw Error('Use the standalone product repository')
if(git('status','--porcelain','--untracked-files=no'))throw Error('Commit reviewed changes before packaging')
const revision=git('rev-parse','HEAD')
const source=new Set(JSON.parse(fs.readFileSync('docs/source.json')))
const common=JSON.parse(fs.readFileSync('docs/runtime.json'))
const tracked=new Set(git('ls-files','-z').split('\0'))
const launchers={
 windows:['Start 247.cmd','bin/desktop.mjs'],
 macos:['Start 247.command'],
 linux:['Start 247.sh','bin/desktop.mjs']
}
for(const [os,extra] of Object.entries(launchers)){
 const files=[...common,...extra]
 for(const file of files){
  if(!source.has(file)||!tracked.has(file)||!fs.lstatSync(file).isFile())throw Error('Unreviewed or missing runtime file '+file)
 }
 const zip='247ctrl-'+os+'.zip'
 git('archive','--format=zip','--prefix=247/','--output='+zip,
  '--add-virtual-file=247/docs/revision.txt:'+revision,revision,'--',...files)
 console.log(zip,files.length+1,'files,',fs.statSync(zip).size,'bytes')
}
