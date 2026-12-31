import {randomUUID} from 'node:crypto'
import {closeSync,openSync,readdirSync,readSync,unlink} from 'node:fs'
import {join} from 'node:path'

// Keep concat lists beside the clips so FFmpeg resolves relative filenames.
export function temporaryPlaylist(dir,kind){
 return join(dir,kind+'-'+process.pid+'-'+randomUUID()+'.txt')
}

export function removePlaylist(file,note,attempt=0){
 unlink(file,error=>{
  if(!error||error.code==='ENOENT')return
  // An orphaned FFmpeg process can hold its Windows handle until its pipe closes.
  if(attempt<6&&['EBUSY','EPERM','EACCES'].includes(error.code)){
   setTimeout(()=>removePlaylist(file,note,attempt+1),100*2**attempt).unref()
   return
  }
  note('Could not remove a temporary playlist. Check storage permissions.','warning')
 })
}

const temporary=/^(reader|next-reader|next)-(?:([1-9]\d{0,9})-)?[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.txt$/

export function isLegacyPending(name){
 const match=temporary.exec(name)
 return match?.[1]==='next'&&!match[2]
}

// Legacy Windows copies had no owner. Check the first generated concat
// entry without reading an entire file on the strength of its name alone.
function legacyReader(file){
 try{
  const fd=openSync(file,'r')
  try{
   const line=Buffer.alloc(48)
   return readSync(fd,line)===line.length&&/^file '[a-f0-9-]{36}\.mp4'\n$/.test(line.toString())
  }finally{closeSync(fd)}
 }catch{return false}
}

// Call once after binding, before any new readers or scheduled switches exist.
// Take a fixed list of names so retries can never sweep newly created files.
export function reclaimPlaylists(dir,note){
 let entries
 try{entries=readdirSync(dir,{withFileTypes:true})}
 catch{return note('Could not check for temporary playlists. Check storage permissions.','warning')}
 for(const entry of entries){
  if(!entry.isFile())continue
  const match=temporary.exec(entry.name)
  if(!match)continue
  const [,kind,owner]=match
  const file=join(dir,entry.name)
  if(!owner){
   // An untagged next-UUID.txt could still be awaiting a scheduled rename.
   if(kind==='next'||!legacyReader(file))continue
  }else if(Number(owner)!==process.pid){
   // Signal zero only checks existence. Leave inaccessible owners alone.
   try{process.kill(Number(owner),0);continue}
   catch(error){if(error.code!=='ESRCH')continue}
  }
  removePlaylist(file,note)
 }
}
