import {execFileSync} from 'node:child_process'
import fs from 'node:fs'
import {fileURLToPath} from 'node:url'
process.chdir(fileURLToPath(new URL('..',import.meta.url)))
const git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trim()
if(fs.realpathSync(git('rev-parse','--show-toplevel'))!==process.cwd())throw Error('Use the standalone product repository')
if(git('status','--porcelain','--untracked-files=no'))throw Error('Commit reviewed changes before packaging')
const files=JSON.parse(fs.readFileSync('docs/source.json'))
const tracked=new Set(git('ls-files','-z').split('\0'))
for(const file of files){
 if(!tracked.has(file)||!fs.lstatSync(file).isFile())throw Error('Missing tracked source file '+file)
}
git('archive','--format=zip','--prefix=247/','--output=247-product.zip','HEAD','--',...files)
