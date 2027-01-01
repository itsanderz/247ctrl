// Only the isolated playback utility process loads this entry point.
const {pathToFileURL}=require('node:url')
const {resolve}=require('node:path')
if(process.platform==='win32'){
 // Set the Windows console flag for every media helper, including promisified execFile.
 const cp=require('node:child_process')
 const {promisify}=require('node:util')
 const hidden=fn=>(file,args,options,...rest)=>{
  if(!Array.isArray(args)){rest.unshift(options);options=args;args=[]}
  if(typeof options==='function'){rest.unshift(options);options={}}
  return fn(file,args,{...options,windowsHide:true},...rest)
 }
 const run=promisify(cp.execFile)
 cp.execFile=hidden(cp.execFile)
 cp.execFile[promisify.custom]=hidden(run)
 cp.execFileSync=hidden(cp.execFileSync)
 cp.spawn=hidden(cp.spawn)
 require('node:module').syncBuiltinESMExports()
}
import(pathToFileURL(resolve('server.js')).href).catch(error=>{
 console.error('Could not start playback',error.code||error.name)
 process.exit(1)
})
