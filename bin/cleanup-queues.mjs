import fs from 'node:fs'
import {join} from 'node:path'
import {createServer} from 'node:net'
import {once} from 'node:events'
import {isLegacyPending} from '../src/playlists.mjs'

// Timed switches can wait seven days. Allow an additional day for clock skew.
// End-of-clip switches have no deadline, so removal is an offline operation.
function oldQueue(file,cutoff,buffer,valid){
 const stat=fs.lstatSync(file,{bigint:true})
 if(!stat.isFile()||stat.nlink!==1n||stat.mtimeMs<=0n||stat.mtimeMs>=cutoff)return
 const size=Number(stat.size)
 if(!size||size>1024*1024||size%48)return
 const unchanged=s=>s.isFile()&&s.nlink===1n&&s.dev===stat.dev&&s.ino===stat.ino&&
  s.size===stat.size&&s.mtimeNs===stat.mtimeNs&&s.ctimeNs===stat.ctimeNs
 const {O_RDONLY,O_NOFOLLOW,O_NONBLOCK}=fs.constants
 const fd=fs.openSync(file,O_RDONLY|O_NOFOLLOW|O_NONBLOCK)
 try{
  if(!unchanged(fs.fstatSync(fd,{bigint:true})))return
  for(let left=size;left>0;){
   const bytes=Math.min(left,buffer.length)
   if(fs.readSync(fd,buffer,0,bytes,null)!==bytes||!valid(bytes))return
   left-=bytes
  }
 }finally{fs.closeSync(fd)}
 if(unchanged(fs.lstatSync(file,{bigint:true})))return size
}

function scan(dir,apply){
 const cutoff=BigInt(Date.now()-8*86400000)
 const module=new WebAssembly.Module(fs.readFileSync(new URL('./queue-format.wasm',import.meta.url)))
 const {memory,input,capacity,valid}=new WebAssembly.Instance(module).exports
 // Read directly into the C++ validator's fixed buffer, reused across files.
 const buffer=Buffer.from(memory.buffer,input(),capacity())
 let eligible=0,bytes=0,removed=0,errors=0
 const entries=fs.opendirSync(dir)
 try{
  for(let entry;(entry=entries.readSync());){
   if(!entry.isFile()||!isLegacyPending(entry.name))continue
   const file=join(dir,entry.name)
   try{
    const size=oldQueue(file,cutoff,buffer,valid)
    if(!size)continue
    eligible++;bytes+=size
    // Never retry a path after the identity check or the offline guard expires.
    if(apply){fs.unlinkSync(file);removed++}
   }catch(error){if(error.code!=='ENOENT')errors++}
  }
 }finally{entries.closeSync()}
 if(apply)console.log('Removed '+removed+' of '+eligible+' eligible legacy queue files.')
 else console.log('Preview found '+eligible+' eligible legacy queue files ('+bytes+' bytes). Stop all servers using this library before running with --apply.')
 if(errors){
  console.error('Could not safely process '+errors+' files. Check access and preview again.')
  process.exitCode=1
 }
}

export async function cleanupQueues(dir,port,args){
 if(args.length>1||args.length&&!['--dry-run','--apply'].includes(args[0])){
  console.error('Usage: 247 cleanup-queues [--dry-run | --apply]')
  process.exitCode=1
  return
 }
 const apply=args[0]==='--apply'
 if(process.env.SITE_ONLY==='1'){
  console.error('Queue cleanup is only available for a private server library.')
  process.exitCode=1
  return
 }
 let guard
 try{
  if(apply){
   // Reserve the local port for the entire pass. An active server or a
   // concurrent cleanup using this port must prevent any deletion.
   const host=process.env.BIND||'127.0.0.1'
   if(!['127.0.0.1','::1'].includes(host)){
    console.error('Offline cleanup requires a loopback BIND of 127.0.0.1 or ::1.')
    process.exitCode=1
    return
   }
   if(!Number.isInteger(port)||port<1||port>65535)throw Error()
   guard=createServer(socket=>socket.destroy())
   guard.listen({host,port,exclusive:true})
   await once(guard,'listening')
  }
  scan(dir,apply)
 }catch(error){
  console.error(error.code==='EADDRINUSE'?'Dashboard port is in use. Stop the server before cleanup.':
   'Cannot check legacy queues. Verify DATA_DIR, PORT and the installed files.')
  process.exitCode=1
 }finally{if(guard?.listening)guard.close()}
}
