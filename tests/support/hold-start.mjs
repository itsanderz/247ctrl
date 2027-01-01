// Hold the first recording check until the parent test has sent Stop.
import fs from 'node:fs'

const lstat=fs.lstat
fs.lstat=(file,...options)=>{
 if(typeof file==='string'&&file.endsWith('/clip0.mp4')){
  fs.lstat=lstat
  process.once('message',()=>lstat(file,...options))
  process.send('checking')
  return
 }
 return lstat(file,...options)
}
await import('../../server.js')
