// Hold the first recording check until the parent test has sent Stop.
import fs from 'node:fs'
import {once} from 'node:events'

const lstat=fs.promises.lstat
fs.promises.lstat=async(file,...options)=>{
 if(typeof file==='string'&&file.endsWith('/clip0.mp4')){
  fs.promises.lstat=lstat
  const released=once(process,'message')
  process.send('checking')
  await released
 }
 return lstat(file,...options)
}
await import('../../server.js')
