// Preloaded only in the two fixture servers. Windows cannot spawn a POSIX
// shebang script, so use real Node children for the simulated media processes.
import childProcess from 'node:child_process'
import {syncBuiltinESMExports} from 'node:module'
import fs from 'node:fs'
import path from 'node:path'
import threads from 'node:worker_threads'

if(threads.isMainThread){
 const {Worker}=threads
 threads.Worker=class extends Worker{
  constructor(script,options){
   super(script,options?.workerData?.playoutEngine?{...options,execArgv:['--import',import.meta.url]}:options)
  }
 }
}

const {spawn}=childProcess
const delay=path.join(process.env.DATA_DIR,'delay')
childProcess.spawn=(command,args,options)=>{
 if(command==='yt-dlp'){
  const url=args.at(-1)
  const code=url==='https://www.twitch.tv/videos/123'
   ?"require('node:fs').createReadStream(process.env.DATA_DIR+'/fixture.ts').pipe(process.stdout)"
   :url==='https://www.twitch.tv/videos/124'?'setInterval(()=>{},1000)':'process.exit(1)'
  return spawn(process.execPath,['-e',code],options)
 }
 // Hold just the first replacement reader. All other reads use real FFmpeg.
 if(command==='ffmpeg'&&args.some(a=>/next-[\w-]+\.txt$/.test(a))&&fs.existsSync(delay)){
  fs.unlinkSync(delay)
  return spawn(process.execPath,['-e','setTimeout(()=>{},10000)'],options)
 }
 return spawn(command,args,options)
}
syncBuiltinESMExports()
